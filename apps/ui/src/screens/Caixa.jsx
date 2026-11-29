import { useState, useEffect } from 'react';
import { Paper, Group, Button, Text, Badge, Stack, Table, Modal, Textarea, Alert, SimpleGrid, Title, ThemeIcon, Checkbox, ScrollArea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Lock, LockOpen, ArrowDownCircle, ArrowUpCircle, Banknote, QrCode, CreditCard, Wallet, Receipt } from 'lucide-react';
import { api, commandId, fmtDateTime } from '../api.js';
import { Kpi } from '../kit/ui.jsx';
import { MoneyInput, PageHeader, brl, toCents } from '../kit/fields.jsx';

const METHOD = { cash: ['Dinheiro', Banknote], pix: ['Pix', QrCode], debit: ['Débito', CreditCard], credit: ['Crédito', CreditCard], other: ['Outro', Wallet] };
const KIND = { opening: 'Troco inicial', sale: 'Venda', refund: 'Estorno', supply: 'Suprimento', withdrawal: 'Sangria', receipt: 'Recebimento', bill: 'Conta paga' };

export function Caixa({ canHistory }) {
  const [cur, setCur] = useState(undefined), [history, setHistory] = useState([]);
  const [opening, setOpening] = useState(''), [mov, setMov] = useState(null), [closing, setClosing] = useState(null), [error, setError] = useState('');
  const load = () => { api('/api/cash').then(r => setCur(r.current)); if (canHistory) api('/api/cash/sessions').then(setHistory); };
  useEffect(() => { load(); }, []);

  async function open() {
    setError('');
    try { await api('/api/cash/open', { method: 'POST', body: { commandId: commandId(), openingCents: toCents(opening) ?? 0 } }); notifications.show({ color: 'teal', message: 'Caixa aberto' }); load(); }
    catch (e) { setError(e.message); }
  }
  async function saveMov() {
    try { await api('/api/cash/movements', { method: 'POST', body: { commandId: commandId(), kind: mov.kind, amountCents: toCents(mov.amount) ?? 0, reason: mov.reason } }); setMov(null); load(); }
    catch (e) { setMov({ ...mov, error: e.message }); }
  }
  async function close() {
    try {
      const s = await api('/api/cash/close', { method: 'POST', body: { commandId: commandId(), countedCashCents: toCents(closing.counted) ?? 0, note: closing.note, ignoreOpenComandas: closing.ignore } });
      setClosing(null); notifications.show({ color: 'teal', message: s.differenceCents === 0 ? 'Caixa fechado e conferido' : 'Caixa fechado com diferença registrada' }); load();
    } catch (e) { setClosing({ ...closing, error: e.message, needIgnore: e.code === 'OPEN_COMANDAS' || closing.needIgnore }); }
  }

  if (cur === undefined) return null;
  const diff = closing && closing.counted !== '' ? (toCents(closing.counted) ?? 0) - cur.expected.cash : null;
  return <Stack gap="lg">
    <PageHeader icon={Banknote} title="Caixa" text="Abertura, sangria, suprimento e fechamento com conferência do dinheiro.">
      {cur && <>
        <Button id="cx-supply" variant="default" leftSection={<ArrowDownCircle size={18} />} onClick={() => setMov({ kind: 'supply', amount: '', reason: '' })}>Suprimento</Button>
        <Button id="cx-withdraw" variant="default" leftSection={<ArrowUpCircle size={18} />} onClick={() => setMov({ kind: 'withdrawal', amount: '', reason: '' })}>Sangria</Button>
        <Button id="cx-close" color="dark" leftSection={<Lock size={18} />} onClick={() => setClosing({ counted: '', note: '', ignore: false })}>Fechar caixa</Button>
      </>}
    </PageHeader>

    {!cur && <Paper withBorder p="xl"><Group align="flex-end" justify="center" gap="md">
      <ThemeIcon size={48} variant="light" radius="xl"><LockOpen size={26} /></ThemeIcon>
      <div><Title order={4}>O caixa está fechado</Title><Text c="dimmed" size="sm">Informe o troco que está na gaveta para começar o dia.</Text></div>
      <MoneyInput id="cx-opening" label="Troco inicial" w={160} value={opening} onChange={setOpening} />
      <Button id="cx-open" onClick={open}>Abrir caixa</Button>
    </Group>{error && <Alert color="red" variant="light" mt="md">{error}</Alert>}</Paper>}

    {cur && <>
      <Group gap={8}><Badge variant="dot" color="teal" size="lg">Aberto</Badge><Text c="dimmed" size="sm">{cur.openedBy} · {fmtDateTime(cur.openedAt)} · troco {brl(cur.openingCents)}</Text></Group>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        {['cash', 'pix', 'debit', 'credit'].map(m => { const [label, Icon] = METHOD[m]; return <Kpi key={m} label={label + (m === 'cash' ? ' na gaveta' : '')} cents={cur.expected[m] ?? 0} icon={Icon} tone={{ cash: 'green', pix: 'brand', debit: 'blue', credit: 'violet' }[m]} />; })}
      </SimpleGrid>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Stat label="Comandas fechadas" value={cur.sales.count} /><Stat label="Faturamento" value={brl(cur.sales.totalCents - cur.sales.refundedCents)} />
        <Stat label="Gorjetas (dos barbeiros)" value={brl(cur.sales.tipsCents)} /><Stat label="Descontos dados" value={brl(cur.sales.discountsCents)} />
      </SimpleGrid>
      {(cur.sales.creditCents > 0 || cur.sales.receiptsCents > 0 || cur.sales.billsCents > 0) && <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Stat label="Vendido no fiado (não está na gaveta)" value={brl(cur.sales.creditCents)} />
        <Stat label="Fiado e contas recebidos" value={brl(cur.sales.receiptsCents)} />
        <Stat label="Contas pagas com o caixa" value={brl(cur.sales.billsCents)} />
      </SimpleGrid>}
      <Paper withBorder><ScrollArea><Table verticalSpacing="xs" miw={600}>
        <Table.Thead><Table.Tr><Table.Th>Hora</Table.Th><Table.Th>Movimento</Table.Th><Table.Th>Forma</Table.Th><Table.Th>Detalhe</Table.Th><Table.Th>Quem</Table.Th><Table.Th ta="right">Valor</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{[...cur.movements].reverse().map(m => <Table.Tr key={m.id}>
          <Table.Td>{new Date(m.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</Table.Td>
          <Table.Td><Badge variant="light" color={m.amountCents < 0 ? 'red' : m.kind === 'sale' ? 'teal' : m.kind === 'receipt' ? 'orange' : 'gray'}>{KIND[m.kind]}</Badge></Table.Td>
          <Table.Td>{METHOD[m.method][0]}</Table.Td>
          <Table.Td c="dimmed">{m.comandaNumber ? `Comanda nº ${m.comandaNumber}` : ''}{m.reason && m.kind !== 'opening' ? (m.comandaNumber ? ' · ' : '') + m.reason : ''}</Table.Td>
          <Table.Td>{m.by}</Table.Td>
          <Table.Td ta="right" className="mono" c={m.amountCents < 0 ? 'red.7' : undefined}>{m.amountCents < 0 ? '−' : ''}{brl(Math.abs(m.amountCents))}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table></ScrollArea></Paper>
    </>}

    {canHistory && history.filter(h => h.status === 'closed').length > 0 && <Paper withBorder p="md">
      <Title order={5} mb="xs">Caixas anteriores</Title>
      <Table verticalSpacing={4}><Table.Thead><Table.Tr><Table.Th>Abertura</Table.Th><Table.Th>Fechamento</Table.Th><Table.Th ta="right">Comandas</Table.Th><Table.Th ta="right">Dinheiro esperado</Table.Th><Table.Th ta="right">Contado</Table.Th><Table.Th ta="right">Diferença</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{history.filter(h => h.status === 'closed').map(h => <Table.Tr key={h.id}>
          <Table.Td>{fmtDateTime(h.openedAt)}</Table.Td><Table.Td>{fmtDateTime(h.closedAt)}</Table.Td><Table.Td ta="right">{h.sales.count}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(h.expected.cash)}</Table.Td><Table.Td ta="right" className="mono">{brl(h.countedCashCents)}</Table.Td>
          <Table.Td ta="right"><Badge variant="light" color={h.differenceCents === 0 ? 'teal' : 'red'}>{h.differenceCents === 0 ? 'conferido' : (h.differenceCents > 0 ? '+' : '−') + brl(Math.abs(h.differenceCents))}</Badge>{h.closeNote && <Text size="xs" c="dimmed">{h.closeNote}</Text>}</Table.Td>
        </Table.Tr>)}</Table.Tbody></Table>
    </Paper>}

    <Modal opened={!!mov} onClose={() => setMov(null)} title={mov?.kind === 'withdrawal' ? 'Sangria (tirar dinheiro do caixa)' : 'Suprimento (colocar dinheiro no caixa)'} centered>
      {mov && <Stack>
        <MoneyInput id="mov-amount" label="Valor" value={mov.amount} onChange={v => setMov({ ...mov, amount: v })} data-autofocus />
        <Textarea id="mov-reason" label="Motivo" placeholder={mov.kind === 'withdrawal' ? 'Depósito no banco, compra de material…' : 'Reforço de troco'} value={mov.reason} onChange={e => setMov({ ...mov, reason: e.currentTarget.value })} required />
        {mov.error && <Alert color="red" variant="light">{mov.error}</Alert>}
        <Button id="mov-save" onClick={saveMov} disabled={!mov.amount || !mov.reason.trim()}>Registrar</Button>
      </Stack>}
    </Modal>

    <Modal opened={!!closing} onClose={() => setClosing(null)} title="Fechar caixa" centered>
      {closing && <Stack>
        <Paper withBorder p="sm" bg="#f8fafc"><Group justify="space-between"><Text>Dinheiro que deveria estar na gaveta</Text><Text fw={700} className="mono">{brl(cur.expected.cash)}</Text></Group>
          <Text size="xs" c="dimmed">Para conferir no extrato da maquininha/banco: Pix {brl(cur.expected.pix)} · Débito {brl(cur.expected.debit)} · Crédito {brl(cur.expected.credit)}</Text></Paper>
        <MoneyInput id="close-counted" label="Quanto você contou em dinheiro" value={closing.counted} onChange={v => setClosing({ ...closing, counted: v })} data-autofocus />
        {diff !== null && <Badge size="xl" variant="light" color={diff === 0 ? 'teal' : 'red'}>{diff === 0 ? 'Bateu certinho' : diff > 0 ? `Sobra de ${brl(diff)}` : `Falta de ${brl(-diff)}`}</Badge>}
        {diff !== null && diff !== 0 && <Textarea id="close-note" label="Observação (obrigatória quando há diferença)" value={closing.note} onChange={e => setClosing({ ...closing, note: e.currentTarget.value })} required />}
        {closing.needIgnore && <Checkbox label="Fechar mesmo com comandas abertas" checked={closing.ignore} onChange={e => setClosing({ ...closing, ignore: e.currentTarget.checked })} />}
        {closing.error && <Alert color="red" variant="light">{closing.error}</Alert>}
        <Text size="xs" c="dimmed">Caixa fechado não reabre. O que ficar esquecido entra como ajuste no próximo.</Text>
        <Button id="close-ok" color="dark" leftSection={<Receipt size={18} />} disabled={closing.counted === ''} onClick={close}>Fechar caixa</Button>
      </Stack>}
    </Modal>
  </Stack>;
}
const Stat = ({ label, value }) => <Paper withBorder p="sm" className="kpi"><Text size="xs" c="dimmed">{label}</Text><Text fw={700} size="lg" className="mono">{value}</Text></Paper>;
