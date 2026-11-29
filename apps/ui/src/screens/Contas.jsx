import { useState, useEffect } from 'react';
import { Paper, Group, Button, Text, Badge, Stack, Table, Modal, TextInput, Textarea, Alert, SimpleGrid, SegmentedControl, Select, NumberInput, Switch, ScrollArea, ActionIcon, Tooltip, Autocomplete } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Landmark, Plus, ArrowDownCircle, ArrowUpCircle, AlarmClock, CalendarClock, CheckCircle2, XCircle, NotebookPen, Banknote } from 'lucide-react';
import { api, commandId, fmtDateTime } from '../api.js';
import { Kpi, Empty } from '../kit/ui.jsx';
import { MoneyInput, PageHeader, brl, toCents, fromCents } from '../kit/fields.jsx';
import { DateField } from '../kit/datetime.jsx';

const br = day => day ? day.split('-').reverse().join('/') : '—';
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const SITUATION = { overdue: ['Vencida', 'red'], today: ['Vence hoje', 'orange'], soon: ['Vence em breve', 'yellow'], open: ['Em dia', 'blue'], paid: ['Paga', 'teal'], cancelled: ['Cancelada', 'gray'] };
const METHODS = [{ value: 'cash', label: 'Dinheiro' }, { value: 'pix', label: 'Pix' }, { value: 'debit', label: 'Débito' }, { value: 'credit', label: 'Crédito' }, { value: 'other', label: 'Outro (boleto, transferência…)' }];

/** Contas a pagar e a receber (só o dono). O fiado aparece aqui como conta a receber. */
export function Contas({ go }) {
  const [kind, setKind] = useState('payable'), [status, setStatus] = useState('open'), [data, setData] = useState(null), [cats, setCats] = useState(null);
  const [form, setForm] = useState(null), [pay, setPay] = useState(null), [cancel, setCancel] = useState(null);
  const load = () => api(`/api/bills?kind=${kind}&status=${status}`).then(setData);
  useEffect(() => { load(); }, [kind, status]);
  useEffect(() => { api('/api/bills/categories').then(setCats); }, []);
  if (!data) return null;
  const s = data.summary[kind], isPay = kind === 'payable';

  return <Stack gap="lg">
    <PageHeader icon={Landmark} title="Contas" text="O que a barbearia tem a pagar (aluguel, fornecedor, energia) e a receber (fiado e outras). Conta paga com o dinheiro da gaveta sai do caixa aberto.">
      <Button id="bill-new" leftSection={<Plus size={18} />} onClick={() => setForm({ kind, description: '', category: isPay ? 'Aluguel' : 'Outros', counterparty: '', amount: '', dueDate: todayIso(), repeatMonths: 1, notes: '' })}>{isPay ? 'Nova conta a pagar' : 'Nova conta a receber'}</Button>
    </PageHeader>
    <Group justify="space-between">
      <SegmentedControl id="bill-kind" value={kind} onChange={setKind} data={[{ value: 'payable', label: 'A pagar' }, { value: 'receivable', label: 'A receber' }]} />
      <SegmentedControl size="xs" value={status} onChange={setStatus} data={[{ value: 'open', label: 'Em aberto' }, { value: 'paid', label: 'Pagas' }, { value: 'cancelled', label: 'Canceladas' }]} />
    </Group>
    <SimpleGrid cols={{ base: 2, md: 4 }}>
      <Kpi label="Vencidas" cents={s.overdue.cents} icon={AlarmClock} tone="red" color={s.overdue.n ? 'red.7' : undefined} hint={`${s.overdue.n} conta(s)`} />
      <Kpi label="Vencem hoje" cents={s.today.cents} icon={CalendarClock} tone="orange" hint={`${s.today.n} conta(s)`} />
      <Kpi label="Próximos 7 dias" cents={s.week.cents} icon={isPay ? ArrowUpCircle : ArrowDownCircle} tone="blue" hint={`${s.week.n} conta(s)`} />
      {isPay ? <Kpi label="Total em aberto" cents={s.open.cents} icon={Landmark} tone="violet" hint={`${s.open.n} conta(s)`} />
        : <Kpi label="Fiado em aberto" cents={data.summary.credit.cents} icon={NotebookPen} tone="violet" hint={`${data.summary.credit.clients} cliente(s)`} onClick={() => go('fiado')} />}
    </SimpleGrid>

    <Paper withBorder>{data.items.length ? <ScrollArea><Table verticalSpacing="sm" miw={760} highlightOnHover>
      <Table.Thead><Table.Tr><Table.Th>Vencimento</Table.Th><Table.Th>Descrição</Table.Th><Table.Th>Categoria</Table.Th><Table.Th>{isPay ? 'Fornecedor' : 'Cliente'}</Table.Th><Table.Th ta="right">Valor</Table.Th><Table.Th ta="right">Falta</Table.Th><Table.Th>Situação</Table.Th><Table.Th w={150} /></Table.Tr></Table.Thead>
      <Table.Tbody>{data.items.map(b => <Table.Tr key={b.id} className="bill-row">
        <Table.Td className="mono" fw={600}>{br(b.dueDate)}</Table.Td>
        <Table.Td><Text size="sm" fw={500}>{b.description}</Text>{b.notes && <Text size="xs" c="dimmed">{b.notes}</Text>}{b.cancelReason && <Text size="xs" c="dimmed">Cancelada: {b.cancelReason}</Text>}</Table.Td>
        <Table.Td><Badge variant="default" fw={500}>{b.category}</Badge></Table.Td>
        <Table.Td><Text size="sm">{b.counterparty || '—'}</Text></Table.Td>
        <Table.Td ta="right" className="mono">{brl(b.amountCents)}</Table.Td>
        <Table.Td ta="right" className="mono" fw={600}>{b.status === 'open' ? brl(b.openCents) : '—'}</Table.Td>
        <Table.Td><Badge variant="light" color={SITUATION[b.situation][1]}>{SITUATION[b.situation][0]}</Badge>{b.paidCents > 0 && b.status === 'open' && <Text size="xs" c="dimmed">pago {brl(b.paidCents)}</Text>}</Table.Td>
        <Table.Td><Group gap={4} justify="flex-end" wrap="nowrap">
          {b.status === 'open' && <Button size="xs" className="bill-pay" variant="light" color={isPay ? 'red' : 'teal'} onClick={() => setPay({ bill: b, amount: fromCents(b.openCents), method: 'cash', viaCash: !isPay || false, paidOn: todayIso() })}>{isPay ? 'Pagar' : 'Receber'}</Button>}
          {b.status === 'open' && <Tooltip label="Cancelar conta" withArrow><ActionIcon variant="subtle" color="gray" onClick={() => setCancel({ bill: b, reason: '' })} aria-label="Cancelar conta"><XCircle size={16} /></ActionIcon></Tooltip>}
        </Group></Table.Td>
      </Table.Tr>)}</Table.Tbody></Table></ScrollArea>
      : <Empty icon={CheckCircle2} text={status === 'open' ? (isPay ? 'Nenhuma conta a pagar em aberto.' : 'Nenhuma conta a receber em aberto.') : 'Nada por aqui.'} />}</Paper>

    <BillForm form={form} setForm={setForm} cats={cats} onSaved={n => { notifications.show({ color: 'teal', message: n > 1 ? `${n} contas lançadas` : 'Conta lançada' }); load(); }} />
    <PayModal pay={pay} setPay={setPay} onDone={b => { notifications.show({ color: 'teal', message: b.status === 'paid' ? `${b.description}: ${b.kind === 'payable' ? 'paga' : 'recebida'}` : 'Pagamento parcial registrado' }); load(); }} go={go} />
    <Modal opened={!!cancel} onClose={() => setCancel(null)} title="Cancelar conta" centered>
      {cancel && <Stack>
        <Text size="sm"><b>{cancel.bill.description}</b> · falta {brl(cancel.bill.openCents)}. A conta fica no histórico como cancelada.{cancel.bill.comandaId ? ' Por ser fiado, cancelar é o mesmo que perdoar a dívida.' : ''}</Text>
        <Textarea id="bill-cancel-reason" label="Motivo" value={cancel.reason} onChange={e => setCancel({ ...cancel, reason: e.currentTarget.value })} data-autofocus />
        {cancel.error && <Alert color="red" variant="light">{cancel.error}</Alert>}
        <Button color="red" disabled={!cancel.reason.trim()} onClick={async () => {
          try { await api(`/api/bills/${cancel.bill.id}/cancel`, { method: 'POST', body: { commandId: commandId(), revision: cancel.bill.revision, reason: cancel.reason } }); setCancel(null); load(); }
          catch (e) { setCancel({ ...cancel, error: e.message }); }
        }}>Cancelar conta</Button>
      </Stack>}
    </Modal>
  </Stack>;
}

function BillForm({ form, setForm, cats, onSaved }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => setError(''), [form?.kind]);
  if (!form) return null;
  const set = (k, v) => setForm({ ...form, [k]: v }), isPay = form.kind === 'payable';
  async function save() {
    setBusy(true); setError('');
    try {
      const r = await api('/api/bills', { method: 'POST', body: { commandId: commandId(), kind: form.kind, description: form.description, category: form.category || 'Outros', counterparty: form.counterparty,
        amountCents: toCents(form.amount) ?? 0, dueDate: form.dueDate, repeatMonths: Number(form.repeatMonths) || 1, notes: form.notes } });
      setForm(null); onSaved(r.items.length);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <Modal opened onClose={() => setForm(null)} title={isPay ? 'Nova conta a pagar' : 'Nova conta a receber'} centered size="lg">
    <Stack>
      <SimpleGrid cols={2}>
        <TextInput id="bill-desc" label="Descrição" placeholder={isPay ? 'Aluguel do salão' : 'Aluguel da cadeira do Bruno'} value={form.description} onChange={e => set('description', e.currentTarget.value)} data-autofocus required />
        <Autocomplete id="bill-cat" label="Categoria" data={cats?.[form.kind] ?? []} value={form.category} onChange={v => set('category', v)} />
        <TextInput id="bill-who" label={isPay ? 'Fornecedor (opcional)' : 'De quem (opcional)'} value={form.counterparty} onChange={e => set('counterparty', e.currentTarget.value)} />
        <MoneyInput id="bill-amount" label="Valor" value={form.amount} onChange={v => set('amount', v)} required />
        <DateField id="bill-due" label={form.repeatMonths > 1 ? 'Primeiro vencimento' : 'Vencimento'} value={form.dueDate} onChange={v => set('dueDate', v)} required />
        <NumberInput id="bill-repeat" label="Repetir todo mês" description="1 = só esta vez" suffix=" mês(es)" min={1} max={24} value={form.repeatMonths} onChange={v => set('repeatMonths', Number(v) || 1)} />
      </SimpleGrid>
      <Textarea label="Observações" value={form.notes} onChange={e => set('notes', e.currentTarget.value)} autosize minRows={1} />
      {form.repeatMonths > 1 && form.amount && <Text size="xs" c="dimmed">Serão lançadas {form.repeatMonths} contas de {brl(toCents(form.amount))}, uma por mês, a partir de {br(form.dueDate)}.</Text>}
      {error && <Alert color="red" variant="light">{error}</Alert>}
      <Group justify="flex-end"><Button variant="default" onClick={() => setForm(null)}>Voltar</Button><Button id="bill-save" loading={busy} disabled={!form.description.trim() || !form.amount || !form.dueDate} onClick={save}>Lançar</Button></Group>
    </Stack>
  </Modal>;
}

function PayModal({ pay, setPay, onDone, go }) {
  const [busy, setBusy] = useState(false);
  if (!pay) return null;
  const b = pay.bill, isPay = b.kind === 'payable', set = (k, v) => setPay({ ...pay, [k]: v, error: '' });
  async function save() {
    setBusy(true);
    try {
      const r = await api(`/api/bills/${b.id}/pay`, { method: 'POST', body: { commandId: commandId(), revision: b.revision, amountCents: toCents(pay.amount) ?? 0, method: pay.method, viaCash: pay.viaCash, paidOn: pay.paidOn } });
      setPay(null); onDone(r);
    } catch (e) { setPay({ ...pay, error: e.message, code: e.code }); } finally { setBusy(false); }
  }
  return <Modal opened onClose={() => setPay(null)} title={isPay ? 'Pagar conta' : 'Receber conta'} centered>
    <Stack>
      <Paper withBorder p="sm" bg="var(--nb-bg)"><Text fw={600}>{b.description}</Text><Text size="sm" c="dimmed">Vence {br(b.dueDate)} · falta {brl(b.openCents)}</Text></Paper>
      <SimpleGrid cols={2}>
        <MoneyInput id="pay-bill-amount" label="Valor" description="Pode ser parcial" value={pay.amount} onChange={v => set('amount', v)} />
        <Select id="pay-bill-method" label="Forma" data={METHODS} value={pay.method} onChange={v => set('method', v)} allowDeselect={false} />
      </SimpleGrid>
      <Switch id="pay-bill-cash" checked={pay.viaCash} onChange={e => set('viaCash', e.currentTarget.checked)}
        label={isPay ? 'Paguei com o dinheiro da gaveta (sai do caixa aberto)' : 'Recebi no balcão (entra no caixa aberto)'}
        description={isPay ? 'Desligado: pago pelo banco, fora do caixa.' : 'Desligado: caiu direto no banco, fora do caixa.'} />
      {!pay.viaCash && <DateField label="Data do pagamento" value={pay.paidOn} onChange={v => set('paidOn', v || todayIso())} />}
      {pay.error && <Alert color={pay.code === 'CASH_CLOSED' ? 'orange' : 'red'} variant="light">{pay.error}{pay.code === 'CASH_CLOSED' && <Button size="xs" variant="subtle" onClick={() => go('caixa')}>Abrir caixa</Button>}</Alert>}
      <Button id="pay-bill-ok" color={isPay ? 'red' : 'teal'} leftSection={<Banknote size={18} />} loading={busy} disabled={!pay.amount} onClick={save}>{isPay ? 'Registrar pagamento' : 'Registrar recebimento'}</Button>
    </Stack>
  </Modal>;
}
