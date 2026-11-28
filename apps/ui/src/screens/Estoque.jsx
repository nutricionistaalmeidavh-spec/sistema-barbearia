import { useState, useEffect } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, NumberInput, TextInput, Alert, ScrollArea, SegmentedControl, Drawer, SimpleGrid, Menu, ActionIcon, TextInput as Search } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { PackagePlus, ClipboardCheck, PackageMinus, MoreHorizontal, Search as SearchIcon, AlertTriangle } from 'lucide-react';
import { api, commandId, fmtDateTime } from '../api.js';
import { MoneyInput, PageHeader, brl, toCents, fromCents } from '../kit/fields.jsx';

const STATUS = { empty: ['Zerado', 'red'], low: ['Repor', 'orange'], ok: ['Ok', 'teal'] };
const TITLE = { entry: 'Entrada de mercadoria', adjust: 'Ajustar pela contagem', loss: 'Perda ou uso interno' };

export function Estoque({ canEdit }) {
  const [rows, setRows] = useState(null), [filter, setFilter] = useState('all'), [q, setQ] = useState('');
  const [mov, setMov] = useState(null), [hist, setHist] = useState(null);
  const load = () => api('/api/stock').then(setRows);
  useEffect(() => { load(); }, []);
  if (!rows) return null;

  const alerts = rows.filter(r => r.status !== 'ok');
  const shown = rows.filter(r => (filter === 'all' || r.status !== 'ok') && (!q || (r.name + ' ' + r.barcode).toLowerCase().includes(q.toLowerCase())));
  const openMov = (p, kind) => setMov({ p, kind, qty: '', cost: kind === 'entry' ? fromCents(p.costCents) : '', counted: kind === 'adjust' ? Math.max(p.balance, 0) : '', reason: '', error: '' });
  const openHist = p => api(`/api/stock/${p.id}`).then(items => setHist({ p, items }));

  async function save() {
    const body = { commandId: commandId(), productId: mov.p.id, kind: mov.kind, reason: mov.reason };
    if (mov.kind === 'entry') Object.assign(body, { qty: Number(mov.qty), unitCostCents: toCents(mov.cost) ?? 0 });
    if (mov.kind === 'adjust') body.counted = Number(mov.counted);
    if (mov.kind === 'loss') body.qty = Number(mov.qty);
    try {
      const p = await api('/api/stock/movements', { method: 'POST', body });
      notifications.show({ color: 'teal', message: `${p.name}: saldo ${p.balance}` }); setMov(null); load();
    } catch (e) { setMov({ ...mov, error: e.message }); }
  }

  return <Stack gap="lg">
    <PageHeader title="Estoque" text="O saldo é a soma das entradas, vendas, estornos e ajustes. A venda na comanda já dá baixa sozinha." />
    <SimpleGrid cols={{ base: 2, md: 4 }}>
      <Kpi label="Produtos ativos" value={rows.length} />
      <Kpi label="Unidades em estoque" value={rows.reduce((t, r) => t + Math.max(r.balance, 0), 0)} />
      <Kpi label="Valor em estoque (custo)" value={brl(rows.reduce((t, r) => t + r.valueCents, 0))} />
      <Kpi label="Precisam de reposição" value={alerts.length} color={alerts.length ? 'orange.8' : undefined} />
    </SimpleGrid>
    <Group justify="space-between">
      <Search placeholder="Buscar produto ou código" leftSection={<SearchIcon size={16} />} value={q} onChange={e => setQ(e.currentTarget.value)} w={300} />
      <SegmentedControl value={filter} onChange={setFilter} data={[{ value: 'all', label: 'Todos' }, { value: 'alert', label: `Repor (${alerts.length})` }]} />
    </Group>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={900} highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Produto</Table.Th><Table.Th>Categoria</Table.Th><Table.Th ta="right">Saldo</Table.Th><Table.Th ta="right">Mínimo</Table.Th><Table.Th>Situação</Table.Th><Table.Th ta="right">Custo médio</Table.Th><Table.Th ta="right">Valor</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{shown.map(p => <Table.Tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => openHist(p)}>
          <Table.Td fw={500} miw={220}>{p.name}{p.barcode && <Text size="xs" c="dimmed" className="mono">{p.barcode}</Text>}</Table.Td>
          <Table.Td c="dimmed" fz="sm">{p.category}</Table.Td>
          <Table.Td ta="right" fw={700} c={p.balance < 0 ? 'red.7' : undefined}>{p.balance}</Table.Td>
          <Table.Td ta="right" c="dimmed">{p.minStock}</Table.Td>
          <Table.Td><Badge variant="light" color={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge></Table.Td>
          <Table.Td ta="right" className="mono">{brl(p.costCents)}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(p.valueCents)}</Table.Td>
          <Table.Td ta="right" onClick={e => e.stopPropagation()}>{canEdit && <Group gap={4} justify="flex-end" wrap="nowrap">
            <Button size="xs" variant="light" leftSection={<PackagePlus size={14} />} className="stk-entry" onClick={() => openMov(p, 'entry')}>Entrada</Button>
            <Menu position="bottom-end"><Menu.Target><ActionIcon variant="subtle" color="gray" aria-label={`Mais ações de ${p.name}`}><MoreHorizontal size={16} /></ActionIcon></Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<ClipboardCheck size={14} />} onClick={() => openMov(p, 'adjust')}>Ajustar pela contagem</Menu.Item>
                <Menu.Item leftSection={<PackageMinus size={14} />} onClick={() => openMov(p, 'loss')}>Perda ou uso interno</Menu.Item>
              </Menu.Dropdown></Menu>
          </Group>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {shown.length === 0 && <Text p="lg" c="dimmed" ta="center">{rows.length ? 'Nada para repor.' : 'Cadastre os produtos primeiro.'}</Text>}
    </ScrollArea></Paper>

    <Modal opened={!!mov} onClose={() => setMov(null)} title={mov && `${TITLE[mov.kind]} · ${mov.p.name}`} centered>
      {mov && <Stack>
        <Text size="sm" c="dimmed">Saldo atual: <b>{mov.p.balance}</b> · custo médio {brl(mov.p.costCents)}</Text>
        {mov.kind === 'entry' && <Group grow align="flex-start">
          <NumberInput id="stk-qty" label="Quantidade" min={1} value={mov.qty} onChange={v => setMov({ ...mov, qty: v })} data-autofocus />
          <MoneyInput id="stk-cost" label="Custo de cada" value={mov.cost} onChange={v => setMov({ ...mov, cost: v })} description="O custo médio é recalculado" />
        </Group>}
        {mov.kind === 'adjust' && <NumberInput id="stk-counted" label="Quantas unidades você contou" min={0} value={mov.counted} onChange={v => setMov({ ...mov, counted: v })} data-autofocus
          description={mov.counted !== '' && Number(mov.counted) !== mov.p.balance ? `Diferença de ${Number(mov.counted) - mov.p.balance > 0 ? '+' : ''}${Number(mov.counted) - mov.p.balance}` : 'Igual ao saldo'} />}
        {mov.kind === 'loss' && <NumberInput id="stk-qty" label="Quantidade" min={1} value={mov.qty} onChange={v => setMov({ ...mov, qty: v })} data-autofocus />}
        <TextInput id="stk-reason" label={mov.kind === 'entry' ? 'Observação' : 'Motivo'} placeholder={mov.kind === 'entry' ? 'Nota do fornecedor (opcional)' : mov.kind === 'adjust' ? 'Contagem do fim do mês' : 'Quebrou, usado no salão…'}
          value={mov.reason} onChange={e => setMov({ ...mov, reason: e.currentTarget.value })} required={mov.kind !== 'entry'} />
        {mov.error && <Alert color="red" variant="light">{mov.error}</Alert>}
        <Button id="stk-save" onClick={save} disabled={(mov.kind === 'adjust' ? mov.counted === '' : !mov.qty) || (mov.kind !== 'entry' && !mov.reason.trim())}>Registrar</Button>
      </Stack>}
    </Modal>

    <Drawer opened={!!hist} onClose={() => setHist(null)} position="right" size="lg" title={hist && <Text fw={700}>{hist.p.name}: movimentos</Text>}>
      {hist && <Stack>
        <Group gap="xs"><Badge size="lg" variant="light" color={STATUS[hist.p.status][1]}>Saldo {hist.p.balance}</Badge>{hist.p.status !== 'ok' && <Text size="sm" c="orange.8"><AlertTriangle size={14} style={{ verticalAlign: -2 }} /> mínimo {hist.p.minStock}</Text>}</Group>
        <Table verticalSpacing={6}><Table.Thead><Table.Tr><Table.Th>Quando</Table.Th><Table.Th>Movimento</Table.Th><Table.Th ta="right">Qtd</Table.Th><Table.Th>Detalhe</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{hist.items.map((m, i) => <Table.Tr key={i}>
            <Table.Td>{fmtDateTime(m.createdAt)}</Table.Td><Table.Td>{m.label}</Table.Td>
            <Table.Td ta="right" fw={600} c={m.qty < 0 ? 'red.7' : 'teal.8'}>{m.qty > 0 ? '+' : '−'}{Math.abs(m.qty)}</Table.Td>
            <Table.Td c="dimmed" fz="sm">{[m.comandaNumber && `Comanda nº ${m.comandaNumber}`, m.unitCostCents != null && `custo ${brl(m.unitCostCents)}`, m.reason, m.by].filter(Boolean).join(' · ')}</Table.Td>
          </Table.Tr>)}</Table.Tbody></Table>
        {hist.items.length === 0 && <Text c="dimmed">Nenhum movimento ainda.</Text>}
      </Stack>}
    </Drawer>
  </Stack>;
}
export const Kpi = ({ label, value, hint, color }) => <Paper withBorder p="md"><Text size="sm" c="dimmed">{label}</Text><Text fw={800} size="xl" c={color}>{value}</Text>{hint && <Text size="xs" c="dimmed">{hint}</Text>}</Paper>;
