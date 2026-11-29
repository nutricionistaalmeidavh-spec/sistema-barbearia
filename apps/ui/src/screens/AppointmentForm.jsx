import { useState, useEffect, useMemo } from 'react';
import { Modal, Stack, Group, Select, MultiSelect, TextInput, Textarea, Button, Alert, Text, Chip, Badge, ScrollArea } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { AlertTriangle } from 'lucide-react';
import { DateField, TimeField } from '../kit/datetime.jsx';
import { api, commandId } from '../api.js';
import { brl } from '../kit/fields.jsx';

const NEW = '__sem_cadastro__';

/** Novo agendamento ou edição. "initial" pode vir de um clique na grade, da fila de espera ou de um atendimento existente. */
export function AppointmentForm({ initial, onClose, onSaved, barbers, services, guard, noShowWarn }) {
  const editing = initial?.appointment;
  const [f, setF] = useState(null);
  const [search, setSearch] = useState(''), [debounced] = useDebouncedValue(search, 200), [found, setFound] = useState([]);
  const [free, setFree] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [client, setClient] = useState(null); // cliente escolhido (para mostrar faltas)

  useEffect(() => {
    if (!initial) return;
    const a = initial.appointment;
    setError(''); setSearch('');
    setF({
      barberId: a?.barberId ?? initial.barberId ?? barbers[0]?.id ?? null, date: a?.date ?? initial.date, start: a?.start ?? initial.start ?? '',
      clientId: a?.clientId ?? initial.clientId ?? null, clientName: a?.clientName ?? initial.clientName ?? '',
      serviceIds: a?.items.map(i => i.serviceId) ?? initial.serviceIds ?? [], notes: a?.notes ?? '',
    });
    setClient(a?.clientId ? { id: a.clientId, name: a.clientName, phone: a.clientPhone, noShows: a.noShows } : null);
    setFound(a?.clientId ? [{ id: a.clientId, name: a.clientName, phone: a.clientPhone }] : []);
  }, [initial]);

  useEffect(() => {
    if (!debounced.trim()) return;
    api(`/api/clients?q=${encodeURIComponent(debounced)}&limit=8`).then(r => setFound(r.items)).catch(() => {});
  }, [debounced]);

  const barber = barbers.find(b => b.id === f?.barberId);
  const offered = useMemo(() => services.filter(s => barber?.services.find(o => o.serviceId === s.id)?.enabled !== false), [services, barber]);
  const chosen = (f?.serviceIds ?? []).map(id => {
    const s = services.find(x => x.id === id), o = barber?.services.find(x => x.serviceId === id);
    return s && { ...s, priceCents: o?.priceCents ?? s.priceCents, durationMin: o?.durationMin ?? s.durationMin };
  }).filter(Boolean);
  const duration = chosen.reduce((t, s) => t + s.durationMin, 0), total = chosen.reduce((t, s) => t + s.priceCents, 0);

  useEffect(() => {
    if (!f?.barberId || !f?.date || !duration) { setFree([]); return; }
    api(`/api/agenda/free?barberId=${f.barberId}&date=${f.date}&duration=${duration}`).then(setFree).catch(() => setFree([]));
  }, [f?.barberId, f?.date, duration]);

  if (!f) return null;
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const clientOptions = [
    ...found.map(c => ({ value: c.id, label: c.phone ? `${c.name} · ${c.phone}` : c.name })),
    ...(search.trim() && !found.some(c => c.name.toLowerCase() === search.trim().toLowerCase()) ? [{ value: NEW, label: `Sem cadastro: "${search.trim()}"` }] : []),
  ];
  function pickClient(v) {
    if (v === NEW) { setF(x => ({ ...x, clientId: null, clientName: search.trim() })); setClient(null); return; }
    const c = found.find(x => x.id === v);
    setF(x => ({ ...x, clientId: v, clientName: c?.name ?? '' }));
    if (v) api(`/api/clients/${v}/appointments`).then(h => setClient({ ...c, noShows: h.filter(a => a.status === 'no_show').length, last: h.find(a => a.status === 'done') })).catch(() => setClient(c));
  }

  async function save(e) {
    e?.preventDefault(); if (busy) return;
    if (!f.clientId && !f.clientName.trim()) { setError('Escolha o cliente ou digite o nome'); return; }
    if (!f.start) { setError('Escolha o horário'); return; }
    setBusy(true); setError('');
    // Cliente novo com celular: cadastra na hora, para dar para confirmar pelo WhatsApp depois.
    let clientId = f.clientId;
    if (!clientId && f.phone?.trim()) {
      try { const c = await api('/api/clients', { method: 'POST', body: { commandId: commandId(), name: f.clientName.trim(), phone: f.phone.trim() } }); clientId = c.id; setF(x => ({ ...x, clientId: c.id, phone: '' })); }
      catch (err) { setError(err.message); setBusy(false); return; }
    }
    const body = { barberId: f.barberId, date: f.date, start: f.start, serviceIds: f.serviceIds, notes: f.notes,
      ...(clientId ? { clientId } : { clientName: f.clientName.trim() }), ...(initial.waitlistId ? { waitlistId: initial.waitlistId } : {}) };
    try {
      const saved = await guard.run(extra => editing
        ? api(`/api/appointments/${editing.id}`, { method: 'PATCH', body: { commandId: commandId(), revision: editing.revision, ...body, ...extra } })
        : api('/api/appointments', { method: 'POST', body: { commandId: commandId(), ...body, ...extra } }),
        { onPick: start => set('start', start) });
      if (saved) { notifications.show({ color: 'teal', message: editing ? 'Agendamento alterado' : `${saved.clientName} agendado às ${saved.start}` }); onSaved(saved); }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const warn = client && noShowWarn > 0 && client.noShows >= noShowWarn;
  return <Modal opened={!!initial} onClose={onClose} title={editing ? 'Editar agendamento' : 'Novo agendamento'} centered size="lg">
    <Stack component="form" onSubmit={save}>
      <Select id="ap-client" label="Cliente" placeholder="Digite nome ou celular" searchable data={clientOptions} filter={({ options }) => options}
        value={f.clientId ?? (f.clientName ? NEW : null)} searchValue={search} onSearchChange={v => setSearch(v.replace(/^Sem cadastro: "(.*)"$/, '$1'))} onChange={pickClient}
        nothingFoundMessage={search ? 'Ninguém encontrado' : 'Digite para buscar'} data-autofocus
        description={!f.clientId && f.clientName ? `Sem cadastro: ${f.clientName}` : client?.last ? `Último atendimento: ${client.last.date.split('-').reverse().join('/')} com ${client.last.barberName}` : ' '} />
      {!f.clientId && f.clientName && !editing && <TextInput id="ap-phone" label="Celular do cliente novo" description="Opcional. Com ele, o cliente já fica cadastrado e dá para confirmar pelo WhatsApp." placeholder="(31) 99999-0000" value={f.phone ?? ''} onChange={e => set('phone', e.currentTarget.value)} />}
      {warn && <Alert color="orange" variant="light" icon={<AlertTriangle size={18} />} py={6}>{client.name} já faltou {client.noShows} vez(es). Vale confirmar pelo WhatsApp.</Alert>}
      <Group grow align="flex-start">
        <Select id="ap-barber" label="Barbeiro" data={barbers.map(b => ({ value: b.id, label: b.name }))} value={f.barberId} onChange={v => set('barberId', v)} allowDeselect={false} />
        <DateField id="ap-date" label="Dia" value={f.date} onChange={v => set('date', v)} required />
        <TimeField id="ap-start" label="Horário" value={f.start} onChange={v => set('start', v)} required />
      </Group>
      <MultiSelect id="ap-services" label="Serviços" placeholder="Escolha um ou mais" searchable data={offered.map(s => ({ value: s.id, label: s.name }))} value={f.serviceIds} onChange={v => set('serviceIds', v)} required />
      {duration > 0 && <Group gap="xs"><Badge variant="light" size="lg">{duration} min</Badge><Badge variant="light" color="gray" size="lg">{brl(total)}</Badge>
        {f.start && <Text size="sm" c="dimmed">termina às {endOf(f.start, duration)}</Text>}</Group>}
      {free.length > 0 && <div>
        <Text size="sm" fw={500} mb={4}>Horários livres de {barber?.name} neste dia</Text>
        <ScrollArea.Autosize mah={96}><Group gap={6}>{free.slice(0, 40).map(s => <Chip key={s} size="xs" checked={f.start === s} onChange={() => set('start', s)}>{s}</Chip>)}</Group></ScrollArea.Autosize>
      </div>}
      {f.date && duration > 0 && free.length === 0 && <Text size="sm" c="dimmed">Nenhum horário livre para {duration} min neste dia com {barber?.name}.</Text>}
      <Textarea id="ap-notes" label="Observações" placeholder="Opcional" autosize minRows={1} maxLength={500} value={f.notes} onChange={e => set('notes', e.currentTarget.value)} />
      {error && <Alert color="red" variant="light">{error}</Alert>}
      <Group justify="flex-end"><Button variant="default" onClick={onClose}>Cancelar</Button><Button id="ap-save" type="submit" loading={busy} disabled={!f.serviceIds.length}>{editing ? 'Salvar' : 'Agendar'}</Button></Group>
    </Stack>
  </Modal>;
}

export function endOf(start, minutes) {
  const [h, m] = start.split(':').map(Number), t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
