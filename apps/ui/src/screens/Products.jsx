import { useState, useEffect, useMemo } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, Autocomplete, NumberInput, Switch, Alert, ScrollArea, SegmentedControl } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Plus, Barcode, Package } from 'lucide-react';
import { api, commandId } from '../api.js';
import { MoneyInput, PercentInput, PageHeader, ActiveBadge, brl, pct, toCents, toBp, fromCents, fromBp } from '../kit/fields.jsx';

const EMPTY = { name: '', barcode: '', category: '', cost: '', price: '', commission: '', minStock: 0, active: true };

export function Products({ canEdit }) {
  const [rows, setRows] = useState(null), [show, setShow] = useState('active');
  const [edit, setEdit] = useState(null), [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = () => api('/api/products?inactive=1').then(setRows).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const categories = useMemo(() => [...new Set((rows ?? []).map(p => p.category))], [rows]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const cost = toCents(f.cost) ?? 0, price = toCents(f.price) ?? 0;
  const margin = price > 0 ? Math.round((price - cost) / price * 100) : null;

  function open(row) {
    setError(''); setEdit(row ?? 'new');
    setF(row ? { name: row.name, barcode: row.barcode, category: row.category, cost: fromCents(row.costCents), price: fromCents(row.priceCents), commission: fromBp(row.commissionBp), minStock: row.minStock, active: row.active } : EMPTY);
  }
  async function save(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const body = { commandId: commandId(), name: f.name, barcode: f.barcode, category: f.category || 'Geral', costCents: cost, priceCents: toCents(f.price),
      commissionBp: toBp(f.commission), minStock: Number(f.minStock) || 0, active: f.active };
    try {
      if (edit === 'new') await api('/api/products', { method: 'POST', body });
      else await api(`/api/products/${edit.id}`, { method: 'PATCH', body: { ...body, revision: edit.revision } });
      notifications.show({ color: 'teal', message: 'Produto salvo' }); setEdit(null); load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return <Stack gap="lg">
    <PageHeader icon={Package} title="Produtos" text="Pomadas, óleos e bebidas vendidos na comanda. O saldo e as entradas ficam na tela Estoque.">
      <SegmentedControl size="xs" value={show} onChange={setShow} data={[{ value: 'active', label: 'Ativos' }, { value: 'all', label: 'Todos' }]} />
      {canEdit && <Button id="prd-new" leftSection={<Plus size={18} />} onClick={() => open(null)}>Novo produto</Button>}
    </PageHeader>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={760} highlightOnHover={canEdit}>
        <Table.Thead><Table.Tr><Table.Th>Produto</Table.Th><Table.Th>Categoria</Table.Th><Table.Th ta="right">Custo</Table.Th><Table.Th ta="right">Preço</Table.Th><Table.Th ta="right">Margem</Table.Th><Table.Th ta="right">Comissão</Table.Th><Table.Th ta="right">Mínimo</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{(rows ?? []).filter(p => show === 'all' || p.active).map(p => <Table.Tr key={p.id} onClick={canEdit ? () => open(p) : undefined} style={{ cursor: canEdit ? 'pointer' : 'default', opacity: p.active ? 1 : .55 }}>
          <Table.Td fw={500}>{p.name}<ActiveBadge active={p.active} />{p.barcode && <Text size="xs" c="dimmed" className="mono"><Barcode size={12} style={{ verticalAlign: -1 }} /> {p.barcode}</Text>}</Table.Td>
          <Table.Td><Badge variant="light" color="gray">{p.category}</Badge></Table.Td>
          <Table.Td ta="right" className="mono">{brl(p.costCents)}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(p.priceCents)}</Table.Td>
          <Table.Td ta="right">{p.priceCents ? Math.round((p.priceCents - p.costCents) / p.priceCents * 100) + '%' : '—'}</Table.Td>
          <Table.Td ta="right">{p.commissionBp === null ? <Text span size="sm" c="dimmed">padrão</Text> : pct(p.commissionBp)}</Table.Td>
          <Table.Td ta="right">{p.minStock}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {rows?.length === 0 && <Text p="lg" c="dimmed" ta="center">Nenhum produto cadastrado.</Text>}
    </ScrollArea></Paper>

    <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo produto' : 'Editar produto'} centered size="lg">
      <Stack component="form" onSubmit={save}>
        <Group grow align="flex-start">
          <TextInput id="prd-name" label="Nome" placeholder="Pomada modeladora 120 g" value={f.name} onChange={e => set('name', e.currentTarget.value)} required data-autofocus />
          <Autocomplete id="prd-cat" label="Categoria" placeholder="Finalizadores" data={categories} value={f.category} onChange={v => set('category', v)} />
        </Group>
        <TextInput id="prd-barcode" label="Código de barras" description="Opcional. Use o leitor ou digite os números." leftSection={<Barcode size={16} />} value={f.barcode} onChange={e => set('barcode', e.currentTarget.value.replace(/\D/g, ''))} maxLength={14} />
        <Group grow align="flex-start">
          <MoneyInput id="prd-cost" label="Custo" value={f.cost} onChange={v => set('cost', v)} />
          <MoneyInput id="prd-price" label="Preço de venda" value={f.price} onChange={v => set('price', v)} required description={margin !== null ? `Margem de ${margin}%` : ' '} />
        </Group>
        <Group grow align="flex-start">
          <PercentInput id="prd-comm" label="Comissão de quem vende" placeholder="padrão" description="Vazio = herda" value={f.commission} onChange={v => set('commission', v)} />
          <NumberInput id="prd-min" label="Estoque mínimo" description="Avisa quando ficar abaixo" min={0} value={f.minStock} onChange={v => set('minStock', v)} />
        </Group>
        {edit !== 'new' && <Switch label="Ativo (aparece na comanda)" checked={f.active} onChange={e => set('active', e.currentTarget.checked)} />}
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setEdit(null)}>Cancelar</Button><Button id="prd-save" type="submit" loading={busy}>Salvar</Button></Group>
      </Stack>
    </Modal>
  </Stack>;
}
