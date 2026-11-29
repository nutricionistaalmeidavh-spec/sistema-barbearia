import { useState, useEffect } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, SimpleGrid, Title, SegmentedControl, ScrollArea, Tooltip, Box, Grid } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { FileSpreadsheet, ChartColumn, Wallet, Receipt, Percent, ReceiptText, FileText, Download, Banknote, Landmark, NotebookPen } from 'lucide-react';
import { download, exportUrl } from '../kit/export.jsx';
import { api } from '../api.js';
import { PageHeader, brl } from '../kit/fields.jsx';
import { Kpi } from './Estoque.jsx';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const br = day => day.split('-').reverse().join('/');
function preset(kind) {
  const t = new Date(), d = new Date(t);
  if (kind === 'today') return [iso(t), iso(t)];
  if (kind === '7d') { d.setDate(d.getDate() - 6); return [iso(d), iso(t)]; }
  if (kind === 'month') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)];
  if (kind === 'last') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
}
const money = c => (c / 100).toFixed(2).replace('.', ',');

/** CSV com ponto e vírgula e BOM: abre certo no Excel em português. */
function downloadCsv(name, header, rows) {
  const esc = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = '﻿' + [header, ...rows].map(r => r.map(esc).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const EXPORTS = [
  { id: 'comandas', label: 'Comandas', icon: ReceiptText, tone: 'blue', text: 'Uma linha por comanda: itens, desconto, total, gorjeta e pagamento.' },
  { id: 'caixa', label: 'Caixa', icon: Banknote, tone: 'green', text: 'Todos os movimentos: vendas, sangrias, suprimentos, estornos e contas.' },
  { id: 'comissoes', label: 'Comissões', icon: Percent, tone: 'violet', text: 'Item a item, por barbeiro, com a regra usada e o acerto.' },
  { id: 'contas', label: 'Contas', icon: Landmark, tone: 'orange', text: 'A pagar e a receber (inclui fiado) com vencimento no período.' },
];

export function Relatorios() {
  const [range, setRange] = useState(preset('month')), [kind, setKind] = useState('month'), [r, setR] = useState(null);
  useEffect(() => { if (range[0] && range[1] && range[0] <= range[1]) api(`/api/reports?from=${range[0]}&to=${range[1]}`).then(setR); }, [range]);
  const pick = k => { setKind(k); if (k !== 'custom') setRange(preset(k)); };
  if (!r) return null;
  const max = Math.max(1, ...r.byDay.map(d => d.revenueCents)), maxM = Math.max(1, ...r.byMethod.map(m => m.amountCents));
  const tag = `${r.from}_a_${r.to}`;

  function exportAll() {
    downloadCsv(`vendas-por-dia_${tag}.csv`, ['Dia', 'Comandas', 'Faturamento (R$)', 'Gorjetas (R$)'], r.byDay.map(d => [br(d.day), d.comandas, money(d.revenueCents), money(d.tipsCents)]));
    downloadCsv(`por-barbeiro_${tag}.csv`, ['Barbeiro', 'Serviços', 'Produtos', 'Vendas (R$)', 'Comissão (R$)', 'Gorjetas (R$)'], r.byBarber.map(b => [b.name, b.services, b.products, money(b.revenueCents), money(b.commissionCents), money(b.tipsCents)]));
    downloadCsv(`por-item_${tag}.csv`, ['Tipo', 'Item', 'Quantidade', 'Vendas (R$)'], r.byItem.map(i => [i.kind === 'service' ? 'Serviço' : 'Produto', i.name, i.qty, money(i.revenueCents)]));
  }

  return <Stack gap="lg">
    <PageHeader icon={ChartColumn} title="Relatórios" text="Faturamento das comandas fechadas (estornos saem; gorjetas ficam à parte, porque são dos barbeiros).">
      <Button id="rp-csv" variant="default" leftSection={<FileText size={18} />} onClick={exportAll}>Resumo em CSV</Button>
      <Button id="rp-export" variant="light" leftSection={<Download size={18} />} onClick={() => document.getElementById('rp-exports')?.scrollIntoView({ behavior: 'smooth' })}>Exportar planilhas</Button>
    </PageHeader>
    <Group align="flex-end">
      <SegmentedControl value={kind} onChange={pick} data={[{ value: 'today', label: 'Hoje' }, { value: '7d', label: '7 dias' }, { value: 'month', label: 'Este mês' }, { value: 'last', label: 'Mês passado' }, { value: 'custom', label: 'Escolher' }]} />
      {kind === 'custom' && <DatePickerInput type="range" label="Período" valueFormat="DD/MM/YYYY" w={250} value={range} onChange={v => v[0] && v[1] && setRange(v)} />}
      <Text c="dimmed" size="sm" pb={6}>{br(r.from)} a {br(r.to)}</Text>
    </Group>
    <SimpleGrid cols={{ base: 2, md: 4 }}>
      <Kpi label="Faturamento" cents={r.totals.revenueCents} icon={Wallet} tone="green" hint={`Serviços ${brl(r.totals.servicesCents)} · produtos ${brl(r.totals.productsCents)}`} />
      <Kpi label="Comandas" count={r.totals.comandas} icon={ReceiptText} tone="blue" hint={r.totals.refunds ? `${r.totals.refunds} estornada(s): ${brl(r.totals.refundedCents)}` : null} />
      <Kpi label="Ticket médio" cents={r.totals.averageTicketCents} icon={Receipt} tone="brand" hint={r.totals.discountsCents ? `Descontos: ${brl(r.totals.discountsCents)}` : null} />
      <Kpi label="Comissões geradas" cents={r.totals.commissionCents} icon={Percent} tone="violet" hint={`Gorjetas: ${brl(r.totals.tipsCents)}${r.totals.creditCents ? ` · no fiado: ${brl(r.totals.creditCents)}` : ''}`} />
    </SimpleGrid>

    <Paper withBorder p="md">
      <Title order={5} mb="sm">Faturamento por dia</Title>
      <ScrollArea><Group gap={6} align="flex-end" h={200} wrap="nowrap" miw={r.byDay.length * 22} key={tag}>
        {r.byDay.map(d => <Tooltip key={d.day} label={`${br(d.day)}: ${brl(d.revenueCents)} · ${d.comandas} comanda(s)`} withArrow>
          <Stack gap={4} align="center" style={{ flex: 1, minWidth: 16 }}>
            <Box className={d.revenueCents ? 'chart-bar' : 'chart-bar empty'} w="100%" maw={44} h={Math.max(3, Math.round(d.revenueCents / max * 170))} />
            <Text size="10px" c="dimmed">{d.day.slice(8)}</Text>
          </Stack></Tooltip>)}
      </Group></ScrollArea>
    </Paper>

    <Grid>
      <Grid.Col span={{ base: 12, lg: 7 }}><Paper withBorder p="md" h="100%">
        <Title order={5} mb="xs">Por barbeiro</Title>
        <Table verticalSpacing={6}><Table.Thead><Table.Tr><Table.Th>Barbeiro</Table.Th><Table.Th ta="right">Serviços</Table.Th><Table.Th ta="right">Vendas</Table.Th><Table.Th ta="right">Comissão</Table.Th><Table.Th ta="right">Gorjetas</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{r.byBarber.map(b => <Table.Tr key={b.barberId}><Table.Td fw={500} style={{ whiteSpace: 'nowrap' }}>{b.name}</Table.Td><Table.Td ta="right">{b.services}</Table.Td><Table.Td ta="right" className="mono">{brl(b.revenueCents)}</Table.Td><Table.Td ta="right" className="mono">{brl(b.commissionCents)}</Table.Td><Table.Td ta="right" className="mono">{brl(b.tipsCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
        {!r.byBarber.length && <Text c="dimmed" size="sm">Sem vendas no período.</Text>}
      </Paper></Grid.Col>
      <Grid.Col span={{ base: 12, lg: 5 }}><Paper withBorder p="md" h="100%">
        <Title order={5} mb="xs">Formas de pagamento</Title>
        <Stack gap="xs">{r.byMethod.map(m => <div key={m.method}>
          <Group justify="space-between"><Text size="sm">{m.label}</Text><Text size="sm" className="mono">{brl(m.amountCents)}</Text></Group>
          <Box h={8} className="chart-track"><Box h={8} className="chart-bar-h" w={`${Math.round(m.amountCents / maxM * 100)}%`} /></Box>
        </div>)}</Stack>
        {!r.byMethod.length && <Text c="dimmed" size="sm">Sem recebimentos no período.</Text>}
      </Paper></Grid.Col>
    </Grid>

    <Paper withBorder p="md">
      <Title order={5} mb="xs">Serviços e produtos mais vendidos</Title>
      <Table verticalSpacing={6}><Table.Thead><Table.Tr><Table.Th>Item</Table.Th><Table.Th>Tipo</Table.Th><Table.Th ta="right">Quantidade</Table.Th><Table.Th ta="right">Vendas</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{r.byItem.slice(0, 15).map(i => <Table.Tr key={i.kind + i.refId}><Table.Td fw={500}>{i.name}</Table.Td><Table.Td><Badge variant="light" color={i.kind === 'service' ? 'blue' : 'grape'}>{i.kind === 'service' ? 'Serviço' : 'Produto'}</Badge></Table.Td><Table.Td ta="right">{i.qty}</Table.Td><Table.Td ta="right" className="mono">{brl(i.revenueCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
    </Paper>
    <Paper withBorder p="md" id="rp-exports">
      <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><Download size={18} />Exportar planilhas de {br(r.from)} a {br(r.to)}</Title>
        <Text size="xs" c="dimmed">Excel com valores em reais e datas de verdade (dá para somar e filtrar). CSV para o contador.</Text></Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>{EXPORTS.map(x => <Paper key={x.id} withBorder p="sm" className="exp-card">
        <Group gap={8} mb={4} wrap="nowrap"><span className={`kpi-icon tone-${x.tone}`} style={{ width: 30, height: 30 }}><x.icon size={16} /></span><Text fw={600}>{x.label}</Text></Group>
        <Text size="xs" c="dimmed" mb="xs" mih={34}>{x.text}</Text>
        <Group gap={6}><Button size="xs" id={`exp-${x.id}-xlsx`} leftSection={<FileSpreadsheet size={14} />} onClick={() => download(exportUrl(x.id, 'xlsx', [r.from, r.to]))}>Excel</Button>
          <Button size="xs" variant="default" id={`exp-${x.id}-csv`} onClick={() => download(exportUrl(x.id, 'csv', [r.from, r.to]))}>CSV</Button></Group>
      </Paper>)}</SimpleGrid>
    </Paper>
  </Stack>;
}
