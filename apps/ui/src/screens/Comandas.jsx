import { useState, useEffect, useMemo, useRef } from 'react';
import { Paper, Group, Button, Text, Badge, Stack, Select, Table, ActionIcon, NumberInput, SegmentedControl, Divider, Alert, Modal, TextInput, PasswordInput, Textarea, ScrollArea, Title, SimpleGrid, UnstyledButton, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Plus, Trash2, ReceiptText, Banknote, QrCode, CreditCard, Wallet, Undo2, XCircle, KeyRound, Scissors, Package, CheckCircle2, Printer, NotebookPen } from 'lucide-react';
import { DateField } from '../kit/datetime.jsx';
import { usePrint, printComanda } from '../kit/print.jsx';
import { api, commandId, fmtDateTime } from '../api.js';
import { MoneyInput, PercentInput, PageHeader, brl, toCents, fromCents } from '../kit/fields.jsx';

const METHODS = [['cash', 'Dinheiro', Banknote], ['pix', 'Pix', QrCode], ['debit', 'Débito', CreditCard], ['credit', 'Crédito', CreditCard], ['other', 'Outro', Wallet], ['account', 'Fiado', NotebookPen]];
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const br = day => day ? day.split('-').reverse().join('/') : '';
const STATUS = { open: ['Aberta', 'artisys'], closed: ['Fechada', 'teal'], refunded: ['Estornada', 'red'], cancelled: ['Cancelada', 'gray'] };
const itemsBody = items => items.map(i => ({ kind: i.kind, refId: i.refId, barberId: i.barberId, qty: i.qty }));

export function Comandas({ me, selectedId, go, settings }) {
  const [list, setList] = useState(null), [barbers, setBarbers] = useState([]), [services, setServices] = useState([]), [products, setProducts] = useState([]);
  const [cash, setCash] = useState(undefined);
  const load = () => Promise.all([api('/api/comandas').then(setList), api('/api/cash').then(r => setCash(r.current))]);
  useEffect(() => { load(); api('/api/barbers').then(setBarbers); api('/api/services').then(setServices); api('/api/stock').then(setProducts); }, []);
  const selected = list?.find(c => c.id === selectedId);
  const open = list?.filter(c => c.status === 'open') ?? [], done = list?.filter(c => c.status !== 'open') ?? [];
  const select = id => go(id ? `comandas/${id}` : 'comandas');

  async function create() {
    try { const k = await api('/api/comandas', { method: 'POST', body: { commandId: commandId(), clientName: 'Cliente avulso' } }); await load(); select(k.id); }
    catch (e) { notifications.show({ color: 'red', message: e.message }); }
  }
  const replace = k => setList(l => l.map(x => x.id === k.id ? k : x));

  return <Stack gap="md">
    <PageHeader icon={ReceiptText} title="Comandas" text="Tudo o que o cliente consumiu: serviços, produtos, desconto, gorjeta e pagamento.">
      {cash === null && <Button variant="light" color="orange" onClick={() => go('caixa')}>Caixa fechado: abrir</Button>}
      <Button id="cmd-new" leftSection={<Plus size={18} />} onClick={create}>Nova comanda</Button>
    </PageHeader>
    <Group align="flex-start" wrap="nowrap" gap="md">
      <Stack w={280} gap="xs" style={{ flex: 'none' }}>
        <Text size="sm" fw={600} c="dimmed">ABERTAS ({open.length})</Text>
        {open.length === 0 && <Text size="sm" c="dimmed">Nenhuma comanda aberta. Elas também abrem pela agenda.</Text>}
        {open.map(k => <ComandaCard key={k.id} k={k} active={k.id === selectedId} onClick={() => select(k.id)} />)}
        <Text size="sm" fw={600} c="dimmed" mt="sm">HOJE</Text>
        {done.map(k => <ComandaCard key={k.id} k={k} active={k.id === selectedId} onClick={() => select(k.id)} />)}
      </Stack>
      <div style={{ flex: 1, minWidth: 0 }}>
        {selected ? <Editor key={selected.id} k={selected} me={me} settings={settings} barbers={barbers} services={services} products={products} cashOpen={!!cash} onChange={k => { replace(k); if (k.status !== 'open') load(); }} go={go} />
          : <Paper withBorder p="xl"><Stack align="center" gap="xs"><span className="empty-icon"><ReceiptText size={22} /></span><Text c="dimmed">Escolha uma comanda ao lado ou abra uma nova.</Text></Stack></Paper>}
      </div>
    </Group>
  </Stack>;
}

function ComandaCard({ k, active, onClick }) {
  return <UnstyledButton onClick={onClick} style={{ display: 'block' }}>
    <Paper withBorder p="sm" className="pick-card" data-active={active || undefined}>
      <Group justify="space-between" wrap="nowrap"><Text fw={600} truncate>nº {k.number} · {k.clientName}</Text><Badge size="xs" variant="light" color={STATUS[k.status][1]}>{STATUS[k.status][0]}</Badge></Group>
      <Group justify="space-between"><Text size="xs" c="dimmed">{k.items.length} item(ns)</Text><Text size="sm" fw={600} className="mono">{brl(k.dueCents)}</Text></Group>
    </Paper>
  </UnstyledButton>;
}

/** Cliente da comanda: busca no cadastro ou digita só o nome (cliente sem hora marcada). */
function ClientPicker({ k, onPick }) {
  const [q, setQ] = useState(''), [found, setFound] = useState([]);
  useEffect(() => { if (!q.trim()) { setFound([]); return; } const t = setTimeout(() => api(`/api/clients?q=${encodeURIComponent(q)}&limit=8`).then(r => setFound(r.items)).catch(() => {}), 200); return () => clearTimeout(t); }, [q]);
  const typed = q.trim();
  const data = [...found.map(c => ({ value: c.id, label: c.phone ? `${c.name} · ${c.phone}` : c.name })),
    ...(typed && !found.some(c => c.name.toLowerCase() === typed.toLowerCase()) ? [{ value: 'nome:' + typed, label: `Só o nome: "${typed}"` }] : [])];
  return <Select id="cmd-client" aria-label="Cliente da comanda" size="xs" w={300} mt={4} searchable placeholder={k.clientName === 'Cliente avulso' ? 'Quem é o cliente? Nome ou celular' : 'Trocar o cliente: nome ou celular'}
    data={data} value={null} searchValue={q} onSearchChange={setQ} filter={({ options }) => options} nothingFoundMessage={q ? 'Ninguém encontrado' : 'Digite para buscar'}
    onChange={v => { if (!v) return; setQ(''); onPick(v.startsWith('nome:') ? { name: v.slice(5) } : { id: v }); }} />;
}

/** Sem o dono por perto: libera com motivo (fica na auditoria e aparece no Início do dono). */
function ReasonBox({ onOk, busy, label }) {
  const [r, setR] = useState('');
  return <Group align="flex-end" gap="xs" mb="xs">
    <TextInput id="appr-reason" size="xs" label="Motivo (o dono vê depois)" placeholder="Ex.: cliente amigo do Carlos" value={r} onChange={e => setR(e.currentTarget.value)} style={{ flex: 1 }} />
    <Button id="appr-ok" size="xs" color="orange" loading={busy} disabled={!r.trim()} onClick={() => onOk(r.trim())}>{label}</Button>
  </Group>;
}

function AdminBox({ onAuth, busy, label }) {
  const [c, setC] = useState({ username: '', password: '' });
  return <Group align="flex-end" gap="xs">
    <TextInput id="adm-user" size="xs" label="Usuário do administrador" value={c.username} onChange={e => setC({ ...c, username: e.currentTarget.value })} />
    <PasswordInput id="adm-pass" size="xs" label="Senha" value={c.password} onChange={e => setC({ ...c, password: e.currentTarget.value })} w={160} />
    <Button id="adm-ok" size="xs" color="orange" leftSection={<KeyRound size={14} />} loading={busy} disabled={!c.username || !c.password} onClick={() => onAuth(c)}>{label}</Button>
  </Group>;
}

function Editor({ k, me, settings, barbers, services, products, cashOpen, onChange, go }) {
  const editable = k.status === 'open', isAdmin = me.role === 'admin';
  const [error, setError] = useState(''), [needAdmin, setNeedAdmin] = useState(null), [busy, setBusy] = useState(false);
  const [addSvc, setAddSvc] = useState({ serviceId: null, barberId: k.items.find(i => i.barberId)?.barberId ?? barbers[0]?.id ?? null });
  const [disc, setDisc] = useState({ kind: k.discount.value ? k.discount.kind : 'pct', value: !k.discount.value ? '' : k.discount.kind === 'pct' ? k.discount.value / 100 : fromCents(k.discount.value) });
  const [tip, setTip] = useState({ value: fromCents(k.tipCents) || '', barberId: k.tipBarberId ?? k.items.find(i => i.barberId)?.barberId ?? null });
  const [pay, setPay] = useState(false), [refund, setRefund] = useState(null), [cancel, setCancel] = useState(null);
  const print = usePrint();
  const queue = useRef(Promise.resolve()), latest = useRef(k);
  latest.current = k;

  // Cada mudança vai para o servidor em fila (uma de cada vez), com a revisão mais recente.
  const save = (patch, adminAuth) => { queue.current = queue.current.then(async () => {
    const cur = latest.current; setBusy(true); setError('');
    try {
      const next = await api(`/api/comandas/${cur.id}`, { method: 'PUT', body: { commandId: commandId(), revision: cur.revision, items: itemsBody(cur.items),
        discount: cur.discount, tipCents: cur.tipCents, tipBarberId: cur.tipBarberId, ...patch, ...(adminAuth ? { adminAuth } : {}) } });
      latest.current = next; onChange(next); setNeedAdmin(null);
    } catch (e) {
      if (e.code === 'DISCOUNT_NEEDS_ADMIN') setNeedAdmin({ patch, message: e.message, byReason: !!e.details?.byReason });
      else if (e.code === 'REVISION_CONFLICT') {
        // Outra tela mexeu nesta comanda: traz a versão atual em vez de pedir para "recarregar".
        try { const fresh = await api(`/api/comandas/${cur.id}`); latest.current = fresh; onChange(fresh); } catch { /* mantém a mensagem abaixo */ }
        setError('Esta comanda foi alterada em outra tela. Atualizamos para a versão mais recente: confira e refaça a última mudança.');
      } else setError(e.message);
    }
    finally { setBusy(false); }
  }); return queue.current; };

  const addService = () => { if (!addSvc.serviceId || !addSvc.barberId) return; save({ items: [...itemsBody(k.items), { kind: 'service', refId: addSvc.serviceId, barberId: addSvc.barberId, qty: 1 }] }); setAddSvc({ ...addSvc, serviceId: null }); };
  const addProduct = id => id && save({ items: [...itemsBody(k.items), { kind: 'product', refId: id, barberId: addSvc.barberId, qty: 1 }] });
  const setItem = (idx, patch) => save({ items: itemsBody(k.items).map((it, i) => i === idx ? { ...it, ...patch } : it) });
  const removeItem = idx => save({ items: itemsBody(k.items).filter((_, i) => i !== idx) });
  const applyDiscount = () => save(discPatch());
  const tipBarber = () => tip.barberId ?? k.items.find(i => i.barberId)?.barberId ?? barbers[0]?.id ?? null;
  const applyTip = () => save({ tipCents: toCents(tip.value) ?? 0, tipBarberId: tipBarber() });
  // Gorjeta ou desconto digitados e não aplicados entram sozinhos ao clicar em Receber (piloto: a gorjeta se perdia).
  const discPatch = () => ({ discount: disc.kind === 'pct' ? { kind: 'pct', value: Math.round((Number(disc.value) || 0) * 100) } : { kind: 'cents', value: toCents(disc.value) ?? 0 } });
  async function receive() {
    const patch = {};
    const d = discPatch().discount;
    if (disc.value !== '' && (d.kind !== k.discount.kind || d.value !== k.discount.value)) Object.assign(patch, { discount: d });
    if ((toCents(tip.value) ?? 0) !== k.tipCents || (k.tipCents > 0 && tipBarber() !== k.tipBarberId)) Object.assign(patch, { tipCents: toCents(tip.value) ?? 0, tipBarberId: tipBarber() });
    if (Object.keys(patch).length) { await save(patch); if (latest.current.revision === k.revision) return; }
    setPay(true);
  }
  const pickClient = c => save(c.id ? { clientId: c.id } : { clientName: c.name });
  const barberName = id => barbers.find(b => b.id === id)?.name ?? '—';

  return <Paper withBorder p="lg">
    <Group justify="space-between" mb="md">
      <div><Group gap="xs"><Title order={3}>Comanda nº {k.number}</Title><Badge variant="light" color={STATUS[k.status][1]}>{STATUS[k.status][0]}</Badge>{busy && <Text size="xs" c="dimmed">salvando…</Text>}</Group>
        <Text c="dimmed">{k.clientName} · aberta {fmtDateTime(k.openedAt)}{k.closedAt && ` · fechada ${fmtDateTime(k.closedAt)} por ${k.closedBy}`}</Text>
        {editable && <ClientPicker k={k} onPick={pickClient} />}</div>
      <Group gap="xs">
        {k.items.length > 0 && <Button id="cmd-print" variant="default" leftSection={<Printer size={16} />} loading={print.busy} onClick={() => print.run(k.id, { copy: k.status !== 'open' })}>{editable ? 'Imprimir conferência' : 'Imprimir recibo'}</Button>}
        {editable && <Button variant="subtle" color="red" leftSection={<XCircle size={16} />} onClick={() => setCancel({ reason: '' })}>Cancelar comanda</Button>}
        {k.status === 'closed' && <Button id="cmd-refund" variant="light" color="red" leftSection={<Undo2 size={16} />} onClick={() => setRefund({ reason: '' })}>Estornar</Button>}
      </Group>
    </Group>

    {editable && <Group align="flex-end" gap="xs" mb="md" wrap="wrap">
      <Select id="cmd-svc" label="Serviço" placeholder="Escolha" searchable data={services.map(s => ({ value: s.id, label: s.name }))} value={addSvc.serviceId} onChange={v => setAddSvc({ ...addSvc, serviceId: v })} w={220} leftSection={<Scissors size={14} />} />
      <Select id="cmd-barber" label="Barbeiro" data={barbers.map(b => ({ value: b.id, label: b.name }))} value={addSvc.barberId} onChange={v => setAddSvc({ ...addSvc, barberId: v })} w={170} allowDeselect={false} />
      <Button id="cmd-add-svc" variant="light" onClick={addService} disabled={!addSvc.serviceId}>Adicionar</Button>
      <Select id="cmd-prd" label="Produto (nome ou código de barras)" placeholder="Buscar" searchable value={null} onChange={addProduct} w={300} leftSection={<Package size={14} />}
        data={products.map(p => ({ value: p.id, label: `${p.name} · ${brl(p.priceCents)} · estoque ${p.balance}${p.barcode ? ' · ' + p.barcode : ''}` }))} />
    </Group>}

    <ScrollArea><Table verticalSpacing={6} miw={620}>
      <Table.Thead><Table.Tr><Table.Th>Item</Table.Th><Table.Th>Barbeiro / vendedor</Table.Th><Table.Th ta="center">Qtd</Table.Th><Table.Th ta="right">Unitário</Table.Th><Table.Th ta="right">Desconto</Table.Th><Table.Th ta="right">Total</Table.Th>{!editable && <Table.Th ta="right">Comissão</Table.Th>}<Table.Th w={36} /></Table.Tr></Table.Thead>
      <Table.Tbody>{k.items.map((i, idx) => <Table.Tr key={idx}>
        <Table.Td><Group gap={6} wrap="nowrap">{i.kind === 'service' ? <Scissors size={14} color="#64748b" /> : <Package size={14} color="#64748b" />}<Text size="sm" fw={500}>{i.name}</Text></Group></Table.Td>
        <Table.Td>{editable ? <Select size="xs" w={150} data={[...(i.kind === 'product' ? [{ value: '', label: 'Sem vendedor' }] : []), ...barbers.map(b => ({ value: b.id, label: b.name }))]} value={i.barberId ?? ''} onChange={v => setItem(idx, { barberId: v || null })} allowDeselect={false} aria-label="Barbeiro" />
          : <Text size="sm">{i.barberName ?? '—'}</Text>}</Table.Td>
        <Table.Td ta="center">{editable && i.kind === 'product' ? <NumberInput size="xs" w={64} min={1} max={999} value={i.qty} onBlur={e => { const q = Number(e.currentTarget.value); if (q >= 1 && q !== i.qty) setItem(idx, { qty: q }); }} aria-label="Quantidade" /> : i.qty}</Table.Td>
        <Table.Td ta="right" className="mono">{brl(i.unitCents)}</Table.Td>
        <Table.Td ta="right" className="mono" c={i.discountCents ? 'red.7' : 'dimmed'}>{i.discountCents ? '−' + brl(i.discountCents) : '—'}</Table.Td>
        <Table.Td ta="right" className="mono" fw={600}>{brl(i.netCents)}</Table.Td>
        {!editable && <Table.Td ta="right" className="mono" c="dimmed">{i.commissionCents ? brl(i.commissionCents) : '—'}</Table.Td>}
        <Table.Td>{editable && <ActionIcon variant="subtle" color="red" onClick={() => removeItem(idx)} aria-label={`Tirar ${i.name}`}><Trash2 size={16} /></ActionIcon>}</Table.Td>
      </Table.Tr>)}</Table.Tbody>
    </Table></ScrollArea>
    {k.items.length === 0 && <Text c="dimmed" ta="center" py="md">Adicione serviços e produtos.</Text>}

    <SimpleGrid cols={{ base: 1, md: 2 }} mt="md" spacing="lg">
      <Stack gap="sm">
        {editable && <>
          <Group align="flex-end" gap="xs">
            <SegmentedControl size="xs" value={disc.kind} onChange={v => setDisc({ kind: v, value: '' })} data={[{ value: 'pct', label: '%' }, { value: 'cents', label: 'R$' }]} />
            {disc.kind === 'pct' ? <PercentInput id="cmd-disc" label="Desconto" w={110} value={disc.value} onChange={v => setDisc({ ...disc, value: v })} />
              : <MoneyInput id="cmd-disc" label="Desconto" w={130} value={disc.value} onChange={v => setDisc({ ...disc, value: v })} />}
            <Button id="cmd-disc-ok" variant="default" size="sm" onClick={applyDiscount}>Aplicar</Button>
          </Group>
          {needAdmin && <Alert color="orange" variant="light" title={needAdmin.byReason ? 'Desconto acima do limite' : 'Precisa do administrador'}>{needAdmin.message}
            {needAdmin.byReason && <ReasonBox busy={busy} label="Liberar desconto" onOk={r => save({ ...needAdmin.patch, approvalReason: r })} />}
            <AdminBox busy={busy} label="Autorizar desconto" onAuth={c => save(needAdmin.patch, c)} /></Alert>}
          <Group align="flex-end" gap="xs" wrap="nowrap">
            <MoneyInput id="cmd-tip" label="Gorjeta" w={110} value={tip.value} onChange={v => setTip({ ...tip, value: v })} />
            <Select label="Para" style={{ flex: 1, minWidth: 0 }} data={barbers.map(b => ({ value: b.id, label: b.name }))} value={tip.barberId} onChange={v => setTip({ ...tip, barberId: v })} allowDeselect={false} />
            <Button id="cmd-tip-ok" variant="default" size="sm" style={{ flexShrink: 0 }} onClick={applyTip}>Aplicar</Button>
          </Group>
          <Text size="xs" c="dimmed">A gorjeta vai inteira para o barbeiro e não entra no faturamento.</Text>
        </>}
        {!editable && k.payments.length > 0 && <Paper withBorder p="sm"><Text size="sm" fw={600} mb={4}>Pagamentos</Text>
          {k.payments.map((p, i) => <Group key={i} justify="space-between"><Text size="sm">{p.label}{p.changeCents ? ` (recebeu ${brl(p.receivedCents)}, troco ${brl(p.changeCents)})` : ''}
            {p.method === 'account' && k.credit && <Badge ml={6} size="sm" variant="light" color={k.credit.status === 'paid' ? 'teal' : k.credit.status === 'cancelled' ? 'gray' : 'orange'}>{k.credit.status === 'paid' ? 'pago' : k.credit.status === 'cancelled' ? 'cancelado' : `vence ${br(k.credit.dueDate)}`}</Badge>}</Text><Text size="sm" className="mono">{brl(p.amountCents)}</Text></Group>)}</Paper>}
        {k.refundReason && <Alert color={k.status === 'refunded' ? 'red' : 'gray'} variant="light">{k.status === 'refunded' ? `Estornada por ${k.refundedBy}: ` : 'Cancelada: '}{k.refundReason}</Alert>}
        {k.discountAuthorizedBy && <Text size="xs" c="dimmed">Desconto autorizado por {k.discountAuthorizedBy}.</Text>}
      </Stack>
      <Paper p="md" withBorder className="total-box">
        <Group justify="space-between"><Text>Subtotal</Text><Text className="mono">{brl(k.subtotalCents)}</Text></Group>
        <Group justify="space-between"><Text>Desconto{k.discount.kind === 'pct' && k.discount.value ? ` (${(k.discount.value / 100).toLocaleString('pt-BR')}%)` : ''}</Text><Text className="mono" c={k.discountCents ? 'red.7' : undefined}>{k.discountCents ? '−' : ''}{brl(k.discountCents)}</Text></Group>
        <Group justify="space-between"><Text fw={600}>Total</Text><Text fw={600} className="mono">{brl(k.totalCents)}</Text></Group>
        {k.tipCents > 0 && <Group justify="space-between"><Text>Gorjeta ({barberName(k.tipBarberId)})</Text><Text className="mono">{brl(k.tipCents)}</Text></Group>}
        <Divider my="xs" />
        <Group justify="space-between"><Text size="xl" fw={800}>A pagar</Text><Text size="xl" fw={800} className="mono">{brl(k.dueCents)}</Text></Group>
        {editable && <Button id="cmd-pay" fullWidth size="md" mt="md" leftSection={<Banknote size={20} />} disabled={!k.items.length || busy} onClick={receive}>Receber</Button>}
        {editable && !cashOpen && <Text size="xs" c="orange.8" mt={6}>O caixa está fechado. <UnstyledButton c="artisys" fz="xs" onClick={() => go('caixa')}>Abrir caixa</UnstyledButton></Text>}
      </Paper>
    </SimpleGrid>
    {error && <Alert color="red" variant="light" mt="md">{error}</Alert>}

    <Payment opened={pay} k={k} isAdmin={isAdmin} settings={settings} onClose={() => setPay(false)} go={go} onDone={next => {
      setPay(false); onChange(next); notifications.show({ color: 'teal', message: `Comanda nº ${next.number} fechada` });
      if (settings?.printOnClose) printComanda(next.id).catch(e => notifications.show({ color: 'red', message: e.message, autoClose: 8000 }));
    }} />
    {print.modal}

    <Modal opened={!!refund} onClose={() => setRefund(null)} title={`Estornar comanda nº ${k.number}`} centered>
      {refund && <Stack>
        <Text size="sm">O valor volta pelas mesmas formas de pagamento, sai do caixa aberto e as comissões são anuladas. A comanda fica no histórico como estornada.</Text>
        <Textarea id="refund-reason" label="Motivo" value={refund.reason} onChange={e => setRefund({ ...refund, reason: e.currentTarget.value })} required data-autofocus />
        {refund.error && <Alert color="red" variant="light">{refund.error}</Alert>}
        {isAdmin ? <Button id="refund-ok" color="red" disabled={!refund.reason.trim()} onClick={() => doRefund()}>Estornar</Button>
          : <AdminBox label="Autorizar estorno" onAuth={c => doRefund(c)} />}
      </Stack>}
    </Modal>
    <Modal opened={!!cancel} onClose={() => setCancel(null)} title="Cancelar comanda" centered>
      {cancel && <Stack>
        <Textarea label="Motivo" placeholder="Aberta por engano" value={cancel.reason} onChange={e => setCancel({ reason: e.currentTarget.value })} required data-autofocus />
        <Button color="red" disabled={!cancel.reason.trim()} onClick={async () => { try { onChange(await api(`/api/comandas/${k.id}/cancel`, { method: 'POST', body: { commandId: commandId(), revision: k.revision, reason: cancel.reason } })); setCancel(null); } catch (e) { setError(e.message); setCancel(null); } }}>Cancelar comanda</Button>
      </Stack>}
    </Modal>
  </Paper>;

  async function doRefund(adminAuth) {
    if (!refund.reason.trim()) { setRefund({ ...refund, error: 'Escreva o motivo' }); return; }
    try { const next = await api(`/api/comandas/${k.id}/refund`, { method: 'POST', body: { commandId: commandId(), revision: k.revision, reason: refund.reason, ...(adminAuth ? { adminAuth } : {}) } }); setRefund(null); onChange(next); notifications.show({ color: 'orange', message: `Comanda nº ${k.number} estornada` }); }
    catch (e) { setRefund({ ...refund, error: e.message }); }
  }
}

function Payment({ opened, k, isAdmin, settings, onClose, onDone, go }) {
  const [lines, setLines] = useState([]), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState(null), [due, setDue] = useState(''), [needAdmin, setNeedAdmin] = useState(false);
  useEffect(() => { if (opened) { setLines([]); setError(''); setNeedAdmin(false); setDue(addDays(settings?.creditDays ?? 30)); } }, [opened]);
  useEffect(() => { if (opened && k.clientId) api(`/api/credit/${k.clientId}`).then(setCredit).catch(() => setCredit(null)); else setCredit(null); }, [opened, k.clientId]);
  const paid = lines.reduce((s, l) => s + (toCents(l.amount) ?? 0), 0), left = k.dueCents - paid;
  const hasAccount = lines.some(l => l.method === 'account'), creditOn = settings?.creditEnabled !== false;
  const add = method => setLines(ls => [...ls, { method, amount: fromCents(Math.max(left, 0)), received: '' }]);
  const set = (i, patch) => setLines(ls => ls.map((l, j) => j === i ? { ...l, ...patch } : l));
  async function close(adminAuth) {
    setBusy(true); setError('');
    try {
      const payments = lines.map(l => ({ method: l.method, amountCents: toCents(l.amount) ?? 0, ...(l.method === 'cash' && l.received !== '' ? { receivedCents: toCents(l.received) } : {}) }));
      onDone(await api(`/api/comandas/${k.id}/close`, { method: 'POST', body: { commandId: commandId(), revision: k.revision, payments, ...(hasAccount ? { creditDueDate: due } : {}), ...(adminAuth ? { adminAuth } : {}) } }));
    } catch (e) {
      if (e.code === 'CREDIT_LIMIT') { setNeedAdmin(true); setError(e.message); }
      else setError(e.code === 'CASH_CLOSED' ? 'CASH_CLOSED' : e.message);
    } finally { setBusy(false); }
  }
  const disabledWhy = m => m !== 'account' ? null : !creditOn ? 'O fiado está desligado nas Configurações' : !k.clientId ? 'Fiado só para cliente cadastrado: escolha o cliente na comanda' : hasAccount ? 'Já tem fiado nesta comanda' : null;
  return <Modal opened={opened} onClose={onClose} title={<Text fw={700}>Receber · comanda nº {k.number}</Text>} centered size="lg">
    <Stack>
      <Group justify="space-between"><Text size="lg">A pagar</Text><Text size="xl" fw={800} className="mono">{brl(k.dueCents)}</Text></Group>
      <SimpleGrid cols={6} spacing="xs">{METHODS.map(([m, label, Icon]) => { const why = disabledWhy(m); const btn = <Button key={m} id={`pay-${m}`} variant="light" color={m === 'account' ? 'orange' : undefined} h={58} onClick={() => add(m)} disabled={left <= 0 || !!why}>
        <Stack gap={2} align="center"><Icon size={18} /><Text size="xs" fw={600}>{label}</Text></Stack></Button>;
        return why && left > 0 ? <Tooltip key={m} label={why} withArrow multiline w={220}><div>{btn}</div></Tooltip> : btn; })}</SimpleGrid>
      {lines.map((l, i) => { const change = l.method === 'cash' && l.received !== '' ? (toCents(l.received) ?? 0) - (toCents(l.amount) ?? 0) : null; return <Paper key={i} withBorder p="sm" bg={l.method === 'account' ? 'orange.0' : undefined}>
        <Group align="flex-end" gap="xs">
          <Text fw={600} w={80}>{METHODS.find(x => x[0] === l.method)[1]}</Text>
          <MoneyInput id={`pay-amount-${i}`} label="Valor" w={140} value={l.amount} onChange={v => set(i, { amount: v })} />
          {l.method === 'cash' && <MoneyInput id={`pay-received-${i}`} label="Recebido" w={140} value={l.received} onChange={v => set(i, { received: v })} />}
          {l.method === 'account' && <DateField id="pay-due" label="Vence em" w={150} value={due} onChange={v => setDue(v || addDays(settings?.creditDays ?? 30))} minDate={new Date()} />}
          {change !== null && <Badge size="lg" color={change >= 0 ? 'teal' : 'red'} variant="light">{change >= 0 ? `Troco ${brl(change)}` : 'Recebido menor que o valor'}</Badge>}
          <ActionIcon variant="subtle" color="red" ml="auto" onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} aria-label="Tirar pagamento"><Trash2 size={16} /></ActionIcon>
        </Group>
        {l.method === 'account' && credit && <Text size="xs" c="dimmed" mt={6}>{k.clientName} {credit.openCents ? `já deve ${brl(credit.openCents)}` : 'não tem fiado em aberto'}{credit.limitCents ? ` · limite ${brl(credit.limitCents)}` : ''}. O fiado vira conta a receber e não entra no caixa até ser pago.</Text>}
      </Paper>; })}
      <Group justify="space-between"><Text c={left === 0 ? 'teal.8' : left > 0 ? 'orange.8' : 'red'} fw={600}>{left === 0 ? 'Tudo certo' : left > 0 ? `Falta ${brl(left)}` : `Passou ${brl(-left)}`}</Text>
        <Text size="sm" c="dimmed">Pago {brl(paid)}</Text></Group>
      {error === 'CASH_CLOSED' ? <Alert color="orange" variant="light">O caixa está fechado. <Button size="xs" variant="subtle" onClick={() => go('caixa')}>Abrir caixa</Button></Alert>
        : error && <Alert color={needAdmin ? 'orange' : 'red'} variant="light" title={needAdmin ? 'Passa do limite do fiado' : undefined}>{error}
          {needAdmin && !isAdmin && <Stack mt="xs"><AdminBox busy={busy} label="Autorizar fiado" onAuth={c => close(c)} /></Stack>}</Alert>}
      <Button id="pay-close" size="md" leftSection={<CheckCircle2 size={18} />} disabled={left !== 0 || !lines.length} loading={busy} onClick={() => close()}>Fechar comanda</Button>
    </Stack>
  </Modal>;
}
