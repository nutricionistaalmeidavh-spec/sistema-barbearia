/**
 * Estoque por movimentos (RN-24 a RN-26). Venda e estorno de comanda geram movimentos automaticamente.
 */
import { randomUUID } from 'node:crypto';
import { HttpError, bad, missing, requireString } from './http-errors.mjs';
import { audit } from './audit.mjs';
import { clockIso as iso } from './clock.mjs';
import { weightedCost, stockStatus } from '../../../packages/domain/src/stock.mjs';

const KIND = { entry: 'Entrada', sale: 'Venda', refund: 'Estorno', adjust: 'Ajuste de contagem', loss: 'Perda / uso interno' };

export const balanceOf = (db, productId) => db.prepare('SELECT COALESCE(SUM(qty),0) AS n FROM stock_movement WHERE product_id=?').get(productId).n;

function insert(db, actor, { productId, kind, qty, unitCostCents = null, reason = '', comandaId = null }) {
  db.prepare('INSERT INTO stock_movement(id,product_id,kind,qty,unit_cost_cents,reason,comanda_id,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(randomUUID(), productId, kind, qty, unitCostCents, reason, comandaId, actor.id, iso());
}

export function listStock(db, { includeInactive = false } = {}) {
  return db.prepare(`SELECT p.*, COALESCE(SUM(m.qty),0) AS balance, MAX(m.created_at) AS last_move FROM product p LEFT JOIN stock_movement m ON m.product_id=p.id
    ${includeInactive ? '' : 'WHERE p.active=1'} GROUP BY p.id ORDER BY p.category, p.name COLLATE NOCASE`).all()
    .map(r => ({ id: r.id, name: r.name, category: r.category, barcode: r.barcode ?? '', costCents: r.cost_cents, priceCents: r.price_cents,
      minStock: r.min_stock, balance: r.balance, status: stockStatus(r.balance, r.min_stock), valueCents: Math.max(r.balance, 0) * r.cost_cents,
      lastMove: r.last_move, active: r.active === 1 }));
}

export function productHistory(db, productId, limit = 100) {
  db.prepare('SELECT 1 FROM product WHERE id=?').get(productId) ?? missing('Produto');
  return db.prepare(`SELECT m.kind, m.qty, m.unit_cost_cents AS unitCostCents, m.reason, m.created_at AS createdAt, c.number AS comandaNumber, o.display_name AS by
    FROM stock_movement m LEFT JOIN comanda c ON c.id=m.comanda_id LEFT JOIN operator_account o ON o.id=m.created_by
    WHERE m.product_id=? ORDER BY m.created_at DESC, m.rowid DESC LIMIT ?`).all(productId, limit).map(m => ({ ...m, label: KIND[m.kind] }));
}

/**
 * Movimento manual: entrada de mercadoria (com custo, atualiza o custo médio), ajuste pela contagem
 * (informa o saldo contado; o sistema lança a diferença) ou perda/uso interno.
 */
export function addStockMovement(db, actor, body) {
  const p = db.prepare('SELECT * FROM product WHERE id=?').get(body?.productId) ?? missing('Produto');
  const balance = balanceOf(db, p.id);
  if (body.kind === 'entry') {
    const qty = body.qty, unitCostCents = body.unitCostCents ?? p.cost_cents;
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100000) bad('Quantidade deve ser maior que zero');
    if (!Number.isSafeInteger(unitCostCents) || unitCostCents < 0 || unitCostCents > 100_000_000) bad('Custo inválido');
    const cost = weightedCost({ balance, costCents: p.cost_cents, qty, unitCostCents });
    insert(db, actor, { productId: p.id, kind: 'entry', qty, unitCostCents, reason: String(body.reason ?? '').trim().slice(0, 200) });
    db.prepare('UPDATE product SET cost_cents=?, revision=revision+1, updated_at=? WHERE id=?').run(cost, iso(), p.id);
    audit(db, p.id, 'STOCK_ENTRY', { name: p.name, qty, unitCostCents, newCostCents: cost }, actor.id);
  } else if (body.kind === 'adjust') {
    const counted = body.counted;
    if (!Number.isSafeInteger(counted) || counted < 0 || counted > 100000) bad('Quantidade contada inválida');
    const reason = requireString(body.reason, 'Motivo', 200);
    if (counted === balance) bad('A contagem bate com o saldo; nada a ajustar', 'NOTHING_TO_ADJUST');
    insert(db, actor, { productId: p.id, kind: 'adjust', qty: counted - balance, reason });
    audit(db, p.id, 'STOCK_ADJUSTED', { name: p.name, from: balance, to: counted, reason }, actor.id);
  } else if (body.kind === 'loss') {
    const qty = body.qty;
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100000) bad('Quantidade deve ser maior que zero');
    const reason = requireString(body.reason, 'Motivo', 200);
    insert(db, actor, { productId: p.id, kind: 'loss', qty: -qty, reason });
    audit(db, p.id, 'STOCK_LOSS', { name: p.name, qty, reason }, actor.id);
  } else bad('Tipo de movimento inválido');
  return listStock(db, { includeInactive: true }).find(x => x.id === p.id);
}

/** Baixa da venda ao fechar a comanda. RN-25: só bloqueia saldo insuficiente se a configuração mandar. */
export function saleMovements(db, actor, comandaId, items) {
  const block = db.prepare("SELECT block_negative_stock AS b FROM shop_settings WHERE id='local'").get().b === 1;
  const byProduct = new Map();
  for (const it of items.filter(i => i.kind === 'product')) byProduct.set(it.refId, (byProduct.get(it.refId) ?? 0) + it.qty);
  if (block) {
    const short = [...byProduct].map(([id, qty]) => ({ id, qty, balance: balanceOf(db, id) })).filter(x => x.balance < x.qty);
    if (short.length) {
      const names = short.map(x => db.prepare('SELECT name FROM product WHERE id=?').get(x.id).name + ` (tem ${x.balance})`).join(', ');
      throw new HttpError(409, 'OUT_OF_STOCK', `Sem estoque suficiente: ${names}`, { products: short });
    }
  }
  for (const [productId, qty] of byProduct) insert(db, actor, { productId, kind: 'sale', qty: -qty, comandaId });
}

/** Estorno devolve ao estoque exatamente o que a venda baixou. */
export function refundMovements(db, actor, comandaId) {
  const sold = db.prepare("SELECT product_id, SUM(qty) AS qty FROM stock_movement WHERE comanda_id=? AND kind IN ('sale','refund') GROUP BY product_id").all(comandaId);
  for (const s of sold) if (s.qty < 0) insert(db, actor, { productId: s.product_id, kind: 'refund', qty: -s.qty, comandaId, reason: 'Estorno da comanda' });
}
