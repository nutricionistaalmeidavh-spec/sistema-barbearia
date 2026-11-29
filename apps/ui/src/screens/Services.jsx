import { useState, useEffect, useMemo } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, Autocomplete, NumberInput, Switch, MultiSelect, Alert, ScrollArea, SegmentedControl } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Plus, Layers, ClipboardList } from 'lucide-react';
import { api, commandId } from '../api.js';
import { comboSavings } from '../../../../packages/domain/src/catalog.mjs';
import { MoneyInput, PercentInput, PageHeader, ActiveBadge, brl, pct, toCents, toBp, fromCents, fromBp } from '../kit/fields.jsx';

const EMPTY = { name: '', category: '', price: '', durationMin: 30, commission: '', isCombo: false, comboItems: [], active: true };

export function Services({ canEdit, shopCommissionBp }) {
  const [rows, setRows] = useState(null), [show, setShow] = useState('active');
  const [edit, setEdit] = useState(null), [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = () => api('/api/services?inactive=1').then(setRows).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);

  const singles = useMemo(() => (rows ?? []).filter(s => !s.isCombo && s.active), [rows]);
  const byId = useMemo(() => Object.fromEntries((rows ?? []).map(s => [s.id, s])), [rows]);
  const categories = useMemo(() => [...new Set((rows ?? []).map(s => s.category))], [rows]);
  const visible = (rows ?? []).filter(s => show === 'all' || s.active);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  function open(row) {
    setError('');
    setEdit(row ?? 'new');
    setF(row ? { name: row.name, category: row.category, price: fromCents(row.priceCents), durationMin: row.durationMin, commission: fromBp(row.commissionBp), isCombo: row.isCombo, comboItems: row.comboItems, active: row.active } : EMPTY);
  }
  // Ao montar um combo, a duração e o preço sugeridos vêm da soma dos serviços.
  function pickItems(ids) {
    const items = ids.map(id => byId[id]).filter(Boolean);
    setF(x => ({ ...x, comboItems: ids, durationMin: items.reduce((s, i) => s + i.durationMin, 0) || x.durationMin,
      price: x.price === '' ? fromCents(items.reduce((s, i) => s + i.priceCents, 0)) : x.price }));
  }
  const savings = f.isCombo && f.comboItems.length ? comboSavings(toCents(f.price) ?? 0, f.comboItems.map(id => byId[id]).filter(Boolean)) : null;

  async function save(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const body = { commandId: commandId(), name: f.name, category: f.category || 'Geral', priceCents: toCents(f.price), durationMin: Number(f.durationMin),
      commissionBp: toBp(f.commission), isCombo: f.isCombo, active: f.active, ...(f.isCombo ? { comboItems: f.comboItems } : {}) };
    try {
      if (edit === 'new') await api('/api/services', { method: 'POST', body });
      else await api(`/api/services/${edit.id}`, { method: 'PATCH', body: { ...body, revision: edit.revision } });
      notifications.show({ color: 'teal', message: f.isCombo ? 'Combo salvo' : 'Serviço salvo' });
      setEdit(null); load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return <Stack gap="lg">
    <PageHeader icon={ClipboardList} title="Serviços e combos" text={`Preço, duração e comissão. Sem comissão definida, vale a do barbeiro ou a padrão da barbearia (${pct(shopCommissionBp)}).`}>
      <SegmentedControl size="xs" value={show} onChange={setShow} data={[{ value: 'active', label: 'Ativos' }, { value: 'all', label: 'Todos' }]} />
      {canEdit && <Button id="svc-new" leftSection={<Plus size={18} />} onClick={() => open(null)}>Novo serviço</Button>}
    </PageHeader>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={720} highlightOnHover={canEdit}>
        <Table.Thead><Table.Tr><Table.Th>Serviço</Table.Th><Table.Th>Categoria</Table.Th><Table.Th ta="right">Preço</Table.Th><Table.Th ta="right">Duração</Table.Th><Table.Th ta="right">Comissão</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{visible.map(s => <Table.Tr key={s.id} onClick={canEdit ? () => open(s) : undefined} style={{ cursor: canEdit ? 'pointer' : 'default', opacity: s.active ? 1 : .55 }}>
          <Table.Td fw={500}>{s.isCombo && <Layers size={15} style={{ verticalAlign: -2, marginRight: 6 }} color="#0b6cff" />}{s.name}<ActiveBadge active={s.active} />
            {s.isCombo && <Text size="xs" c="dimmed">{s.comboItems.map(id => byId[id]?.name).join(' + ')}</Text>}</Table.Td>
          <Table.Td><Badge variant="light" color="gray">{s.isCombo ? 'Combo' : s.category}</Badge></Table.Td>
          <Table.Td ta="right" className="mono">{brl(s.priceCents)}</Table.Td>
          <Table.Td ta="right">{s.durationMin} min</Table.Td>
          <Table.Td ta="right">{s.commissionBp === null ? <Text span size="sm" c="dimmed">padrão</Text> : pct(s.commissionBp)}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {rows === null && <Text p="md" c="dimmed">Carregando…</Text>}
      {rows?.length === 0 && <Text p="lg" c="dimmed" ta="center">Nenhum serviço ainda. Comece pelo corte mais pedido.</Text>}
    </ScrollArea></Paper>

    <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo serviço' : 'Editar serviço'} centered size="lg">
      <Stack component="form" onSubmit={save}>
        <Switch id="svc-combo" label="É um combo (pacote de serviços com preço especial)" checked={f.isCombo} onChange={e => set('isCombo', e.currentTarget.checked)} disabled={edit !== 'new'} />
        {f.isCombo && <MultiSelect id="svc-items" label="Serviços do combo" placeholder="Escolha 2 ou mais" data={singles.map(s => ({ value: s.id, label: `${s.name} · ${brl(s.priceCents)}` }))} value={f.comboItems} onChange={pickItems} searchable />}
        <Group grow align="flex-start">
          <TextInput id="svc-name" label="Nome" placeholder={f.isCombo ? 'Corte + Barba' : 'Corte degradê'} value={f.name} onChange={e => set('name', e.currentTarget.value)} required data-autofocus />
          {!f.isCombo && <Autocomplete id="svc-cat" label="Categoria" placeholder="Cabelo" data={categories} value={f.category} onChange={v => set('category', v)} />}
        </Group>
        <Group grow align="flex-start">
          <MoneyInput id="svc-price" label="Preço" value={f.price} onChange={v => set('price', v)} required />
          <NumberInput id="svc-dur" label="Duração" suffix=" min" step={5} min={5} max={600} value={f.durationMin} onChange={v => set('durationMin', v)} required />
          <PercentInput id="svc-comm" label="Comissão" placeholder="padrão" description="Vazio = herda" value={f.commission} onChange={v => set('commission', v)} />
        </Group>
        {savings && <Text size="sm" c={savings.savingsCents > 0 ? 'teal.8' : 'dimmed'}>Avulsos somam {brl(savings.fullCents)}. {savings.savingsCents > 0 ? `O cliente economiza ${brl(savings.savingsCents)}.` : 'O combo não dá desconto.'}</Text>}
        {edit !== 'new' && <Switch label="Ativo (aparece na agenda e na comanda)" checked={f.active} onChange={e => set('active', e.currentTarget.checked)} />}
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setEdit(null)}>Cancelar</Button><Button id="svc-save" type="submit" loading={busy}>Salvar</Button></Group>
      </Stack>
    </Modal>
  </Stack>;
}
