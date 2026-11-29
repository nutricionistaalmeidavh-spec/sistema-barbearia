import { useState, useEffect } from 'react';
import { Paper, Group, Button, Text, Badge, Stack, Table, Modal, Alert, SimpleGrid, ScrollArea, ActionIcon, Tooltip, Select, Divider } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { NotebookPen, AlarmClock, Users2, MessageCircle, HandCoins, CheckCircle2 } from 'lucide-react';
import { api, commandId, fmtDateTime } from '../api.js';
import { Kpi, Empty } from '../kit/ui.jsx';
import { MoneyInput, PageHeader, brl, toCents, fromCents } from '../kit/fields.jsx';
import { SITUATION } from './Contas.jsx';

const br = day => day ? day.split('-').reverse().join('/') : '—';
const METHODS = [{ value: 'cash', label: 'Dinheiro' }, { value: 'pix', label: 'Pix' }, { value: 'debit', label: 'Débito' }, { value: 'credit', label: 'Crédito' }, { value: 'other', label: 'Outro' }];

/** Fiado: quem deve, quanto e desde quando. A recepção recebe no balcão e o valor entra no caixa. */
export function Fiado({ go, clientId }) {
  const [list, setList] = useState(null), [sel, setSel] = useState(null);
  const load = () => api('/api/credit').then(setList);
  useEffect(() => { load(); }, []);
  useEffect(() => { if (clientId) api(`/api/credit/${clientId}`).then(setSel).catch(() => {}); else setSel(null); }, [clientId]);
  if (!list) return null;
  const open = id => go(id ? `fiado/${id}` : 'fiado');

  return <Stack gap="lg">
    <PageHeader icon={NotebookPen} title="Fiado" text="Comandas fechadas no fiado viram conta a receber do cliente. O que o cliente paga entra no caixa aberto e quita primeiro o que vence antes." />
    {!list.enabled && <Alert color="gray" variant="light">O fiado está desligado nas Configurações: dá para receber o que já existe, mas não lançar fiado novo.</Alert>}
    <SimpleGrid cols={{ base: 2, md: 3 }}>
      <Kpi label="Total no fiado" cents={list.totalCents} icon={NotebookPen} tone="orange" hint={list.limitCents ? `limite por cliente ${brl(list.limitCents)}` : 'sem limite por cliente'} />
      <Kpi label="Vencido" cents={list.overdueCents} icon={AlarmClock} tone="red" color={list.overdueCents ? 'red.7' : undefined} />
      <Kpi label="Clientes devendo" count={list.items.length} icon={Users2} tone="blue" />
    </SimpleGrid>
    <Paper withBorder>{list.items.length ? <ScrollArea><Table verticalSpacing="sm" miw={640} highlightOnHover>
      <Table.Thead><Table.Tr><Table.Th>Cliente</Table.Th><Table.Th>Celular</Table.Th><Table.Th ta="right">Comandas</Table.Th><Table.Th>Vence</Table.Th><Table.Th ta="right">Deve</Table.Th><Table.Th w={130} /></Table.Tr></Table.Thead>
      <Table.Tbody>{list.items.map(c => <Table.Tr key={c.clientId} className="credit-row" style={{ cursor: 'pointer' }} onClick={() => open(c.clientId)}>
        <Table.Td fw={600}>{c.name}</Table.Td><Table.Td>{c.phone || '—'}</Table.Td><Table.Td ta="right">{c.bills}</Table.Td>
        <Table.Td><Group gap={6}><Text size="sm" className="mono">{br(c.oldestDue)}</Text>{c.overdue && <Badge size="sm" color="red" variant="light">vencido</Badge>}</Group></Table.Td>
        <Table.Td ta="right" className="mono" fw={700}>{brl(c.openCents)}</Table.Td>
        <Table.Td><Group gap={4} justify="flex-end" wrap="nowrap" onClick={e => e.stopPropagation()}>
          {c.whatsapp && <Tooltip label="Lembrar pelo WhatsApp (mensagem pronta)" withArrow><ActionIcon component="a" href={c.whatsapp} target="_blank" variant="subtle" color="teal" aria-label="WhatsApp"><MessageCircle size={18} /></ActionIcon></Tooltip>}
          <Button size="xs" variant="light" color="teal" className="credit-receive" onClick={() => open(c.clientId)}>Receber</Button>
        </Group></Table.Td>
      </Table.Tr>)}</Table.Tbody></Table></ScrollArea>
      : <Empty icon={CheckCircle2} text="Ninguém devendo. No fechamento da comanda, escolha Fiado para lançar." />}</Paper>
    {sel && <ClientCredit c={sel} onClose={() => open(null)} onChanged={next => { setSel(next); load(); }} go={go} />}
  </Stack>;
}

function ClientCredit({ c, onClose, onChanged, go }) {
  const [f, setF] = useState({ amount: fromCents(c.openCents), method: 'pix', received: '' }), [busy, setBusy] = useState(false), [error, setError] = useState(null);
  useEffect(() => { setF(x => ({ ...x, amount: fromCents(c.openCents) })); }, [c.clientId]);
  const change = f.method === 'cash' && f.received !== '' ? (toCents(f.received) ?? 0) - (toCents(f.amount) ?? 0) : null;
  async function receive() {
    setBusy(true); setError(null);
    try {
      const r = await api(`/api/credit/${c.clientId}/receive`, { method: 'POST', body: { commandId: commandId(), amountCents: toCents(f.amount) ?? 0, method: f.method, ...(f.method === 'cash' && f.received !== '' ? { receivedCents: toCents(f.received) } : {}) } });
      notifications.show({ color: 'teal', message: `Recebido ${brl(r.received.amountCents)} de ${r.name}${r.received.changeCents ? ` · troco ${brl(r.received.changeCents)}` : ''}` });
      onChanged(r); setF({ amount: fromCents(r.openCents), method: f.method, received: '' });
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <Modal opened onClose={onClose} centered size="xl" title={<Group gap="xs"><Text fw={700}>Fiado de {c.name}</Text>{c.phone && <Text c="dimmed" size="sm">{c.phone}</Text>}</Group>}>
    <Stack>
      <Group justify="space-between"><div><Text size="sm" c="dimmed">Deve hoje</Text><Text id="credit-open" fw={800} size="xl" className="mono">{brl(c.openCents)}</Text></div>
        {c.whatsapp && <Button component="a" href={c.whatsapp} target="_blank" variant="light" color="teal" leftSection={<MessageCircle size={16} />}>Lembrar pelo WhatsApp</Button>}</Group>
      {c.openCents > 0 && <Paper withBorder p="md" bg="var(--nb-bg)"><Group align="flex-end" gap="sm">
        <MoneyInput id="credit-amount" label="Valor recebido" w={150} value={f.amount} onChange={v => setF({ ...f, amount: v })} />
        <Select id="credit-method" label="Forma" w={140} data={METHODS} value={f.method} onChange={v => setF({ ...f, method: v })} allowDeselect={false} />
        {f.method === 'cash' && <MoneyInput id="credit-received" label="Recebeu (troco)" w={150} value={f.received} onChange={v => setF({ ...f, received: v })} />}
        {change !== null && <Badge size="lg" variant="light" color={change >= 0 ? 'teal' : 'red'}>{change >= 0 ? `Troco ${brl(change)}` : 'Menor que o valor'}</Badge>}
        <Button id="credit-ok" color="teal" leftSection={<HandCoins size={18} />} loading={busy} disabled={!f.amount} onClick={receive} ml="auto">Receber</Button>
      </Group>
        <Text size="xs" c="dimmed" mt={6}>Entra no caixa aberto. Valor menor que o total quita primeiro o que vence antes.</Text>
        {error && <Alert color={error.code === 'CASH_CLOSED' ? 'orange' : 'red'} variant="light" mt="sm">{error.message}{error.code === 'CASH_CLOSED' && <Button size="xs" variant="subtle" onClick={() => go('caixa')}>Abrir caixa</Button>}</Alert>}
      </Paper>}
      <Divider label="Comandas no fiado" labelPosition="left" />
      <ScrollArea h={Math.min(320, 60 + c.bills.length * 64)}><Table verticalSpacing={6}>
        <Table.Thead><Table.Tr><Table.Th>Comanda</Table.Th><Table.Th>Vence</Table.Th><Table.Th ta="right">Valor</Table.Th><Table.Th ta="right">Pago</Table.Th><Table.Th>Situação</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{c.bills.map(b => <Table.Tr key={b.id}>
          <Table.Td><Button variant="subtle" size="compact-sm" onClick={() => go(`comandas/${b.comandaId}`)}>nº {b.comandaNumber}</Button><Text size="xs" c="dimmed">{fmtDateTime(b.createdAt)}</Text></Table.Td>
          <Table.Td className="mono">{br(b.dueDate)}</Table.Td><Table.Td ta="right" className="mono">{brl(b.amountCents)}</Table.Td><Table.Td ta="right" className="mono">{brl(b.paidCents)}</Table.Td>
          <Table.Td><Badge variant="light" color={SITUATION[b.situation][1]}>{SITUATION[b.situation][0]}</Badge>{b.cancelReason && <Text size="xs" c="dimmed">{b.cancelReason}</Text>}</Table.Td>
        </Table.Tr>)}</Table.Tbody></Table></ScrollArea>
    </Stack>
  </Modal>;
}
