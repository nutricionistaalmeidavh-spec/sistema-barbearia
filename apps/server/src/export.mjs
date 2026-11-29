/**
 * Exportação para Excel/CSV (V2): clientes, comandas, caixa, comissões e contas.
 * Só o administrador exporta; cada exportação fica na auditoria (LGPD, RN-29).
 */
import { bad } from './http-errors.mjs';
import { dayBounds } from './clock.mjs';
import { toCsv, toXlsx } from './xlsx.mjs';
import { PAY_METHODS } from '../../../packages/domain/src/comanda.mjs';

const STATUS = { open: 'Aberta', closed: 'Fechada', refunded: 'Estornada', cancelled: 'Cancelada' };
const CASH_KIND = { opening: 'Troco inicial', sale: 'Venda', refund: 'Estorno', supply: 'Suprimento', withdrawal: 'Sangria', receipt: 'Recebimento de conta', bill: 'Conta paga' };
const BILL_STATUS = { open: 'Em aberto', paid: 'Paga', cancelled: 'Cancelada' };
const range = (from, to) => { if (!from || !to || from > to) bad('Escolha o período'); try { return dayBounds(from, to); } catch { bad('Período inválido'); } };

export const DATASETS = {
  clientes: {
    title: 'Clientes', period: false,
    columns: [{ header: 'Nome', width: 30 }, { header: 'Celular', width: 18 }, { header: 'E-mail', width: 28 }, { header: 'Nascimento', type: 'date' }, { header: 'Observações', width: 40 },
      { header: 'Visitas', type: 'int', width: 9 }, { header: 'Última visita', type: 'datetime', width: 17 }, { header: 'Fiado em aberto', type: 'money', width: 15 }, { header: 'Cadastrado em', type: 'datetime', width: 17 }, { header: 'Ativo', width: 8 }],
    rows: db => db.prepare(`SELECT c.name, c.phone_display, c.email, c.birthdate, c.notes,
        (SELECT COUNT(*) FROM comanda k WHERE k.client_id=c.id AND k.status='closed') AS visits,
        (SELECT MAX(closed_at) FROM comanda k WHERE k.client_id=c.id AND k.status='closed') AS last,
        (SELECT COALESCE(SUM(amount_cents - paid_cents),0) FROM bill b WHERE b.client_id=c.id AND b.comanda_id IS NOT NULL AND b.status='open') AS credit,
        c.created_at, c.active FROM client c ORDER BY c.active DESC, c.search_key`).all()
      .map(r => [r.name, r.phone_display, r.email, r.birthdate, r.notes, r.visits, r.last, r.credit, r.created_at, r.active ? 'Sim' : 'Não']),
  },
  comandas: {
    title: 'Comandas', period: true,
    columns: [{ header: 'Nº', type: 'int', width: 7 }, { header: 'Fechada em', type: 'datetime', width: 17 }, { header: 'Cliente', width: 26 }, { header: 'Situação', width: 11 }, { header: 'Itens', width: 50 },
      { header: 'Subtotal', type: 'money' }, { header: 'Desconto', type: 'money' }, { header: 'Total', type: 'money' }, { header: 'Gorjeta', type: 'money' }, { header: 'Pagamento', width: 34 }, { header: 'Motivo do estorno', width: 30 }],
    rows: (db, a, b) => {
      const items = db.prepare('SELECT qty, name FROM comanda_item WHERE comanda_id=? ORDER BY position');
      const pays = db.prepare('SELECT method, amount_cents FROM comanda_payment WHERE comanda_id=? ORDER BY position');
      const money = c => (c / 100).toFixed(2).replace('.', ',');
      return db.prepare("SELECT * FROM comanda WHERE status IN ('closed','refunded') AND closed_at >= ? AND closed_at < ? ORDER BY closed_at").all(a, b)
        .map(r => [r.number, r.closed_at, r.client_name, STATUS[r.status], items.all(r.id).map(i => (i.qty > 1 ? `${i.qty}x ` : '') + i.name).join(' + '), r.subtotal_cents, r.discount_cents, r.total_cents, r.tip_cents,
          pays.all(r.id).map(p => `${PAY_METHODS[p.method]} ${money(p.amount_cents)}`).join(' + '), r.refund_reason ?? '']);
    },
  },
  caixa: {
    title: 'Caixa', period: true,
    columns: [{ header: 'Data e hora', type: 'datetime', width: 17 }, { header: 'Caixa aberto em', type: 'datetime', width: 17 }, { header: 'Tipo', width: 20 }, { header: 'Forma', width: 11 },
      { header: 'Valor', type: 'money' }, { header: 'Comanda', type: 'int', width: 9 }, { header: 'Motivo / descrição', width: 36 }, { header: 'Por', width: 20 }],
    rows: (db, a, b) => db.prepare(`SELECT m.created_at, s.opened_at, m.kind, m.method, m.amount_cents, c.number, m.reason, o.display_name FROM cash_movement m
        JOIN cash_session s ON s.id=m.session_id LEFT JOIN comanda c ON c.id=m.comanda_id LEFT JOIN operator_account o ON o.id=m.created_by
        WHERE m.created_at >= ? AND m.created_at < ? ORDER BY m.created_at`).all(a, b)
      .map(r => [r.created_at, r.opened_at, CASH_KIND[r.kind], PAY_METHODS[r.method], r.amount_cents, r.number, r.reason ?? '', r.display_name]),
  },
  comissoes: {
    title: 'Comissões', period: true,
    columns: [{ header: 'Fechada em', type: 'datetime', width: 17 }, { header: 'Comanda', type: 'int', width: 9 }, { header: 'Barbeiro', width: 20 }, { header: 'Tipo', width: 9 }, { header: 'Item', width: 28 },
      { header: 'Qtd', type: 'int', width: 6 }, { header: 'Valor líquido', type: 'money' }, { header: 'Regra', width: 22 }, { header: 'Comissão', type: 'money' }, { header: 'Acerto nº', type: 'int', width: 10 }],
    rows: (db, a, b) => db.prepare(`SELECT c.closed_at, c.number, br.name AS barber, i.kind, i.name, i.qty, i.net_cents, i.commission_source, i.commission_bp, i.commission_kind, i.commission_cents, p.number AS payout
        FROM comanda_item i JOIN comanda c ON c.id=i.comanda_id JOIN barber br ON br.id=i.barber_id LEFT JOIN commission_payout p ON p.id=i.payout_id
        WHERE c.status='closed' AND c.closed_at >= ? AND c.closed_at < ? ORDER BY br.name, c.closed_at, i.position`).all(a, b)
      .map(r => [r.closed_at, r.number, r.barber, r.kind === 'service' ? 'Serviço' : 'Produto', r.name, r.qty, r.net_cents,
        [r.commission_source, r.commission_kind === 'pct' && r.commission_bp != null ? `${(r.commission_bp / 100).toLocaleString('pt-BR')}%` : r.commission_kind === 'fixed' ? 'valor fixo' : ''].filter(Boolean).join(' · '),
        r.commission_cents, r.payout]),
  },
  contas: {
    title: 'Contas', period: true,
    columns: [{ header: 'Tipo', width: 10 }, { header: 'Vencimento', type: 'date' }, { header: 'Descrição', width: 32 }, { header: 'Categoria', width: 18 }, { header: 'Fornecedor / cliente', width: 24 },
      { header: 'Valor', type: 'money' }, { header: 'Pago / recebido', type: 'money', width: 15 }, { header: 'Em aberto', type: 'money' }, { header: 'Situação', width: 11 }, { header: 'Observações', width: 30 }],
    // Contas filtram pelo vencimento (dia), não pela hora do lançamento.
    rows: (db, a, b, from, to) => db.prepare('SELECT * FROM bill WHERE due_date >= ? AND due_date <= ? ORDER BY due_date, kind').all(from, to)
      .map(r => [r.kind === 'payable' ? 'A pagar' : 'A receber', r.due_date, r.description, r.category, r.counterparty, r.amount_cents, r.paid_cents,
        r.status === 'open' ? r.amount_cents - r.paid_cents : 0, BILL_STATUS[r.status], r.cancel_reason ? `Cancelada: ${r.cancel_reason}` : r.notes]),
  },
};

/** Monta o arquivo. format: csv | xlsx. Retorna { fileName, contentType, body, rows }. */
export function exportDataset(db, name, { format = 'xlsx', from, to, stamp }) {
  const ds = DATASETS[name] ?? bad('Exportação inexistente');
  if (!['csv', 'xlsx'].includes(format)) bad('Formato deve ser csv ou xlsx');
  let a, b;
  if (ds.period) [a, b] = range(from, to);
  const rows = ds.rows(db, a, b, from, to);
  const suffix = ds.period ? `${from}_a_${to}` : stamp;
  const fileName = `nexus-barber-${name}-${suffix}.${format}`;
  return format === 'csv'
    ? { fileName, contentType: 'text/csv; charset=utf-8', body: Buffer.from(toCsv(ds.columns, rows), 'utf8'), rows: rows.length }
    : { fileName, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: toXlsx(ds.columns, rows, ds.title), rows: rows.length };
}
