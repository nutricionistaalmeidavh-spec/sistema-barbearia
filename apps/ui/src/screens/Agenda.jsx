import { useState, useEffect, useMemo, useCallback } from 'react';
import { Paper, Group, Button, ActionIcon, Text, Badge, Stack, Drawer, Switch, Tooltip, TextInput, Textarea, Select, MultiSelect, Alert, Divider, Indicator, Title } from '@mantine/core';
import { ResourcesDayView } from '@mantine/schedule';
import { DatePickerInput } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { ChevronLeft, ChevronRight, Plus, ListTodo, MessageCircle, CalendarClock, UserCheck, Scissors, CheckCircle2, XCircle, UserX, Undo2, Pencil, Trash2, AlertTriangle, ReceiptText, CircleHelp } from 'lucide-react';
import { DateField } from '../kit/datetime.jsx';
import { api, commandId } from '../api.js';
import { brl } from '../kit/fields.jsx';
import { useGuard } from '../kit/guard.jsx';
import { AppointmentForm } from './AppointmentForm.jsx';

// Hoje: abre a agenda ~30 min antes da hora atual (em telas baixas só caberia a manhã).
const scrollTime = date => { const d = new Date(); if (date !== todayStr()) return '08:45:00'; const m = Math.max(7 * 60, Math.min(19 * 60, d.getHours() * 60 + d.getMinutes() - 30)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };
const longDate = date => { const t = new Date(date + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const STATUS_STYLE = {
  scheduled: { variant: 'light' }, confirmed: { variant: 'light' }, arrived: { variant: 'filled' }, in_service: { variant: 'filled' },
  done: { variant: 'light', color: 'gray' }, no_show: { variant: 'light', color: 'gray' }, cancelled: { variant: 'light', color: 'gray' },
};
const ACTIONS = {
  scheduled: [['confirmed', 'Confirmar', UserCheck], ['arrived', 'Chegou', UserCheck]],
  confirmed: [['arrived', 'Chegou', UserCheck], ['scheduled', 'Desfazer confirmação', Undo2]],
  arrived: [['in_service', 'Iniciar atendimento', Scissors], ['confirmed', 'Ainda não chegou', Undo2]],
  in_service: [['arrived', 'Voltar para "chegou"', Undo2]],
  no_show: [['scheduled', 'Desfazer falta', Undo2]],
};
const LABELS = { today: 'Hoje', next: 'Próximo dia', previous: 'Dia anterior', day: 'Dia', week: 'Semana', month: 'Mês', year: 'Ano', more: 'mais', noEvents: 'Sem agendamentos', timeSlot: 'Horário', allDay: 'Dia todo', resource: 'Barbeiro', resources: 'Barbeiros', resourceSlot: 'Horário livre', moreLabel: n => `+${n}` };

export function Agenda({ settings, isAdmin, canWrite, canComanda, myBarberId, go }) {
  const [date, setDate] = useState(todayStr()), [data, setData] = useState(null), [error, setError] = useState('');
  const [barbers, setBarbers] = useState([]), [services, setServices] = useState([]);
  const [form, setForm] = useState(null), [open, setOpen] = useState(null), [showClosed, setShowClosed] = useState(false);
  const [wait, setWait] = useState(null), [cancel, setCancel] = useState(null), [onlyMine, setOnlyMine] = useState(!!myBarberId);
  const mine = b => !onlyMine || !myBarberId || b === myBarberId;
  const guard = useGuard({ isAdmin });

  const load = useCallback(() => api(`/api/agenda?date=${date}`).then(setData).catch(e => setError(e.message)), [date]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api('/api/barbers').then(setBarbers); api('/api/services').then(setServices); }, []);
  const current = open && data?.appointments.find(a => a.id === open);

  const resources = useMemo(() => (data?.barbers ?? []).filter(b => mine(b.id)).map(b => ({ id: b.id, label: b.name, color: b.color, payload: b })), [data, onlyMine]);
  const events = useMemo(() => {
    if (!data) return [];
    const appts = data.appointments.filter(a => mine(a.barberId) && (showClosed || (a.status !== 'cancelled' && a.status !== 'no_show'))).map(a => ({
      id: a.id, title: a.clientName, start: `${date} ${a.start}:00`, end: `${date} ${a.end}:00`, resourceId: a.barberId,
      color: STATUS_STYLE[a.status].color ?? data.barbers.find(b => b.id === a.barberId)?.color ?? 'blue', variant: STATUS_STYLE[a.status].variant, payload: a,
    }));
    // Bloqueios e fora da jornada aparecem como fundo, para a recepção ver onde não dá para marcar.
    const background = data.barbers.filter(b => mine(b.id)).flatMap(b => [
      ...b.blocks.map((x, i) => ({ id: `blk-${b.id}-${i}`, title: x.reason, start: `${date} ${x.start}:00`, end: `${date} ${x.end}:00`, resourceId: b.id, color: 'gray', display: 'background' })),
      ...(b.day.length === 0 ? [{ id: `off-${b.id}`, title: 'Não trabalha', start: `${date} 07:00:00`, end: `${date} 22:00:00`, resourceId: b.id, color: 'gray', display: 'background' }] : []),
    ]);
    return [...background, ...appts];
  }, [data, showClosed, date, onlyMine]);

  async function move({ eventId, newStart, newEnd, resourceId }) {
    const a = data.appointments.find(x => x.id === eventId); if (!a) return;
    const start = newStart.slice(11, 16), durationMin = (toMin(newEnd.slice(11, 16)) || 1440) - toMin(start);
    try {
      const saved = await guard.run(extra => api(`/api/appointments/${a.id}`, { method: 'PATCH', body: { commandId: commandId(), revision: a.revision, barberId: resourceId ?? a.barberId, date: newStart.slice(0, 10), start, durationMin, ...extra } }));
      if (saved) notifications.show({ color: 'teal', message: `${saved.clientName} passou para ${saved.start}` });
    } catch (e) { notifications.show({ color: 'red', message: e.message }); }
    load();
  }
  async function status(a, to, reason) {
    try { await api(`/api/appointments/${a.id}/status`, { method: 'POST', body: { commandId: commandId(), revision: a.revision, status: to, reason } }); load(); return true; }
    catch (e) { notifications.show({ color: 'red', message: e.message }); return false; }
  }
  async function openComanda(a) {
    try { const k = await api('/api/comandas', { method: 'POST', body: { commandId: commandId(), appointmentId: a.id } }); go(`comandas/${k.id}`); }
    catch (e) { if (e.code === 'COMANDA_EXISTS') go(`comandas/${e.details.id}`); else notifications.show({ color: 'red', message: e.message }); }
  }
  const canDrag = e => canWrite && e.display !== 'background' && ['scheduled', 'confirmed', 'arrived'].includes(e.payload?.status);
  const confirmText = a => `Olá, ${a.clientName.split(' ')[0]}! Confirmando seu horário na ${settings?.displayName ?? 'barbearia'}: ${new Date(a.date + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })} às ${a.start}. Posso confirmar?`;
  const counts = data ? data.appointments.reduce((m, a) => ({ ...m, [a.status]: (m[a.status] ?? 0) + 1 }), {}) : {};

  return <Stack gap="md">
    <Group justify="space-between" wrap="wrap">
      <Group gap="xs">
        <ActionIcon variant="default" size="lg" onClick={() => setDate(addDays(date, -1))} aria-label="Dia anterior"><ChevronLeft size={18} /></ActionIcon>
        <Button variant="default" onClick={() => setDate(todayStr())}>Hoje</Button>
        <ActionIcon variant="default" size="lg" onClick={() => setDate(addDays(date, 1))} aria-label="Próximo dia"><ChevronRight size={18} /></ActionIcon>
        <DatePickerInput id="ag-date" value={date} onChange={v => v && setDate(v)} valueFormat="DD/MM/YYYY" w={140} aria-label="Escolher dia" />
        <Title order={3} ml="xs">{longDate(date)}</Title>
      </Group>
      <Group gap="xs">
        {myBarberId && <Switch id="ag-only-mine" size="sm" label="Só a minha agenda" checked={onlyMine} onChange={e => setOnlyMine(e.currentTarget.checked)} />}
        <Switch size="sm" label="Mostrar cancelados e faltas" checked={showClosed} onChange={e => setShowClosed(e.currentTarget.checked)} />
        <Indicator label={data?.waiting} size={18} disabled={!data?.waiting} color="orange">
          <Button id="ag-wait" variant="default" leftSection={<ListTodo size={18} />} onClick={() => setWait(true)}>Fila de espera</Button>
        </Indicator>
        {canWrite && <Button id="ag-new" leftSection={<Plus size={18} />} onClick={() => setForm({ date, start: '' })}>Agendar</Button>}
      </Group>
    </Group>
    {data && <Group gap="xs">
      <Badge variant="light" size="lg">{data.appointments.filter(a => !['cancelled', 'no_show'].includes(a.status)).length} atendimentos</Badge>
      {counts.arrived > 0 && <Badge color="teal" variant="light" size="lg">{counts.arrived} esperando</Badge>}
      {counts.in_service > 0 && <Badge color="artisys" variant="light" size="lg">{counts.in_service} na cadeira</Badge>}
      {counts.done > 0 && <Badge color="gray" variant="light" size="lg">{counts.done} concluídos</Badge>}
      {counts.no_show > 0 && <Badge color="red" variant="light" size="lg">{counts.no_show} faltas</Badge>}
      <Tooltip label="Clique num horário vazio para agendar. Arraste para remarcar ou trocar de barbeiro." multiline w={260} withArrow><ActionIcon variant="subtle" color="gray" radius="xl" ml="auto" aria-label="Como usar a agenda"><CircleHelp size={18} /></ActionIcon></Tooltip>
    </Group>}
    {error && <Alert color="red" variant="light">{error}</Alert>}
    {data && data.barbers.length === 0 && <Paper withBorder p="xl"><Text ta="center" c="dimmed">Cadastre os barbeiros (com a jornada) para montar a agenda.</Text></Paper>}
    {data && data.barbers.length > 0 && <Paper withBorder p={0} style={{ overflow: 'hidden' }}>
      <ResourcesDayView
        date={date} onDateChange={setDate} resources={resources} events={events} withHeader={false} locale="pt-br" labels={LABELS}
        startTime="07:00:00" endTime="22:00:00" startScrollTime={scrollTime(date)} slotWidth={64} rowHeight={86} intervalMinutes={data.slotMinutes} slotLabelFormat="HH:mm"
        highlightBusinessHours businessHours={['09:00:00', '19:00:00']} withCurrentTimeIndicator={date === todayStr()}
        mode={canWrite ? 'default' : 'static'} withEventsDragAndDrop={canWrite} canDragEvent={canDrag} eventDragInterval={5}
        withEventResize={canWrite} canResizeEvent={canDrag} eventResizeInterval={5}
        onEventDrop={move} onEventResize={d => move({ ...d, resourceId: d.event.resourceId })}
        onTimeSlotClick={({ slotStart, resourceId }) => canWrite && setForm({ date, start: slotStart.slice(11, 16), barberId: resourceId })}
        onEventClick={e => e.display !== 'background' && setOpen(e.id)}
        renderResourceLabel={r => <Group gap={8} wrap="nowrap"><span style={{ width: 10, height: 10, borderRadius: 5, background: r.color, flex: 'none' }} /><div>
          <Text fw={600} size="sm">{r.label}</Text>
          <Text size="xs" c="dimmed">{r.payload.day.length ? r.payload.day.map(i => `${i.start}–${i.end}`).join(' · ') : 'folga'}</Text></div></Group>}
        renderEventBody={e => e.display === 'background' ? <Text size="xs" c="dimmed" fs="italic">{e.title}</Text> : <div style={{ lineHeight: 1.2, overflow: 'hidden' }}>
          <Text size="xs" fw={700} truncate td={e.payload.status === 'cancelled' ? 'line-through' : undefined}>{e.payload.overbooked ? '⚡ ' : ''}{e.title}</Text>
          <Text size="xs" truncate opacity={0.85}>{e.payload.start} · {e.payload.items.map(i => i.name).join(' + ')}</Text>
          <Text size="xs" truncate opacity={0.85}>{e.payload.statusLabel}{e.payload.noShows >= (settings?.noShowWarn || 99) ? ' · ⚠ faltas' : ''}</Text></div>}
      />
    </Paper>}

    <AppointmentForm initial={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); setWait(w => w && true); load(); }}
      barbers={barbers} services={services} guard={guard} noShowWarn={settings?.noShowWarn ?? 3} />
    {guard.modal}

    <Drawer opened={!!current} onClose={() => setOpen(null)} position="right" size="md" title={<Text fw={700}>Atendimento</Text>}>
      {current && <Stack>
        <div>
          <Text size="xl" fw={700}>{current.clientName}</Text>
          {current.clientPhone && <Text c="dimmed">{current.clientPhone}</Text>}
          {current.noShows >= (settings?.noShowWarn || 99) && <Badge color="orange" variant="light" mt={4} leftSection={<AlertTriangle size={12} />}>{current.noShows} faltas</Badge>}
        </div>
        <Group gap="xs">
          <Badge size="lg" variant="filled" color={data.barbers.find(b => b.id === current.barberId)?.color}>{data.barbers.find(b => b.id === current.barberId)?.name}</Badge>
          <Badge size="lg" variant="light">{current.start}–{current.end}</Badge>
          <Badge size="lg" variant="light" color="gray">{current.statusLabel}</Badge>
          {current.overbooked && <Badge size="lg" color="orange" variant="light">encaixe</Badge>}
        </Group>
        <Paper withBorder p="sm">{current.items.map((i, k) => <Group key={k} justify="space-between"><Text size="sm">{i.name} · {i.durationMin} min</Text><Text size="sm" className="mono">{brl(i.priceCents)}</Text></Group>)}
          <Divider my={6} /><Group justify="space-between"><Text fw={600}>Previsto</Text><Text fw={600} className="mono">{brl(current.totalCents)}</Text></Group></Paper>
        {current.notes && <Text size="sm"><b>Obs.:</b> {current.notes}</Text>}
        {current.cancelReason && <Text size="sm" c="red"><b>Cancelado:</b> {current.cancelReason}</Text>}
        {current.whatsapp && <Button component="a" href={`${current.whatsapp}?text=${encodeURIComponent(confirmText(current))}`} target="_blank" rel="noreferrer" variant="light" color="teal" leftSection={<MessageCircle size={18} />}>Confirmar pelo WhatsApp</Button>}
        {canWrite && <>
          <Group gap="xs">{(ACTIONS[current.status] ?? []).map(([to, label, Icon], i) => <Button key={to} id={`st-${to}`} variant={i === 0 ? 'filled' : 'default'} leftSection={<Icon size={16} />} onClick={() => status(current, to)}>{label}</Button>)}</Group>
          <Group gap="xs">
            {['scheduled', 'confirmed', 'arrived'].includes(current.status) && <Button variant="default" leftSection={<Pencil size={16} />} onClick={() => { setForm({ appointment: current }); setOpen(null); }}>Editar / remarcar</Button>}
            {['scheduled', 'confirmed'].includes(current.status) && <Button id="st-no_show" variant="default" color="red" leftSection={<UserX size={16} />} onClick={() => status(current, 'no_show')}>Faltou</Button>}
            {['scheduled', 'confirmed', 'arrived'].includes(current.status) && <Button id="st-cancel" variant="subtle" color="red" leftSection={<XCircle size={16} />} onClick={() => setCancel({ a: current, reason: '' })}>Cancelar</Button>}
          </Group>
          {canComanda && ['arrived', 'in_service', 'confirmed', 'scheduled'].includes(current.status) && <Button id="ag-comanda" size="md" leftSection={<ReceiptText size={18} />} onClick={() => openComanda(current)}>
            {current.status === 'in_service' ? 'Fechar a conta (comanda)' : 'Abrir comanda'}</Button>}
        </>}
      </Stack>}
    </Drawer>

    <Drawer opened={!!cancel} onClose={() => setCancel(null)} position="right" size="sm" title="Cancelar agendamento">
      {cancel && <Stack>
        <Text>{cancel.a.clientName} · {cancel.a.start}</Text>
        <Textarea id="cancel-reason" label="Motivo" placeholder="Cliente desmarcou pelo WhatsApp" value={cancel.reason} onChange={e => setCancel({ ...cancel, reason: e.currentTarget.value })} data-autofocus required />
        <Button id="cancel-ok" color="red" disabled={!cancel.reason.trim()} onClick={async () => { if (await status(cancel.a, 'cancelled', cancel.reason)) { setCancel(null); setOpen(null); } }}>Cancelar agendamento</Button>
      </Stack>}
    </Drawer>

    <Waitlist opened={!!wait} onClose={() => setWait(null)} barbers={barbers} services={services} date={date} canWrite={canWrite}
      onBook={w => { setWait(null); setForm({ date: w.date ?? date, barberId: w.barberId ?? undefined, clientId: w.clientId, clientName: w.clientName, serviceIds: w.serviceIds, waitlistId: w.id, start: '' }); }}
      onChange={load} />
  </Stack>;
}
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function Waitlist({ opened, onClose, barbers, services, date, canWrite, onBook, onChange }) {
  const [rows, setRows] = useState([]), [f, setF] = useState(null), [error, setError] = useState('');
  const load = () => api('/api/waitlist').then(setRows);
  useEffect(() => { if (opened) load(); }, [opened]);
  async function add(e) {
    e.preventDefault(); setError('');
    try { await api('/api/waitlist', { method: 'POST', body: { commandId: commandId(), ...f, barberId: f.barberId || null, date: f.date || null } }); setF(null); load(); onChange(); }
    catch (err) { setError(err.message); }
  }
  async function remove(w) { await api(`/api/waitlist/${w.id}/status`, { method: 'POST', body: { commandId: commandId(), status: 'removed' } }); load(); onChange(); }
  const svcName = id => services.find(s => s.id === id)?.name ?? '';
  return <Drawer opened={opened} onClose={onClose} position="right" size="md" title={<Text fw={700}>Fila de espera</Text>}>
    <Stack>
      <Text size="sm" c="dimmed">Quem quer um horário que ainda não existe. Quando abrir uma vaga, clique em Agendar.</Text>
      {rows.length === 0 && <Text c="dimmed" ta="center" py="md">Ninguém na fila.</Text>}
      {rows.map(w => <Paper key={w.id} withBorder p="sm"><Group justify="space-between" wrap="nowrap" align="flex-start">
        <div><Text fw={600}>{w.clientName}</Text>
          <Text size="sm" c="dimmed">{[w.phone, w.barberName ?? 'qualquer barbeiro', w.date ? w.date.split('-').reverse().join('/') : 'qualquer dia'].filter(Boolean).join(' · ')}</Text>
          <Text size="sm">{w.serviceIds.map(svcName).join(' + ')}{w.preference && ` · ${w.preference}`}</Text></div>
        {canWrite && <Group gap={4} wrap="nowrap"><Button size="xs" leftSection={<CalendarClock size={14} />} onClick={() => onBook(w)}>Agendar</Button>
          <Tooltip label="Tirar da fila"><ActionIcon variant="subtle" color="red" onClick={() => remove(w)} aria-label="Tirar da fila"><Trash2 size={16} /></ActionIcon></Tooltip></Group>}
      </Group></Paper>)}
      {canWrite && !f && <Button id="wait-new" variant="light" leftSection={<Plus size={16} />} onClick={() => setF({ clientName: '', phone: '', barberId: '', serviceIds: [], date, preference: '' })}>Colocar na fila</Button>}
      {f && <Stack component="form" onSubmit={add} gap="xs">
        <Group grow><TextInput id="wait-name" label="Nome" value={f.clientName} onChange={e => setF({ ...f, clientName: e.currentTarget.value })} required data-autofocus />
          <TextInput id="wait-phone" label="Celular" value={f.phone} onChange={e => setF({ ...f, phone: e.currentTarget.value })} /></Group>
        <Group grow><Select label="Barbeiro" data={[{ value: '', label: 'Qualquer um' }, ...barbers.map(b => ({ value: b.id, label: b.name }))]} value={f.barberId} onChange={v => setF({ ...f, barberId: v ?? '' })} allowDeselect={false} />
          <DateField label="Dia" value={f.date} onChange={v => setF({ ...f, date: v })} clearable /></Group>
        <MultiSelect label="Serviços" data={services.map(s => ({ value: s.id, label: s.name }))} value={f.serviceIds} onChange={v => setF({ ...f, serviceIds: v })} />
        <TextInput id="wait-pref" label="Preferência" placeholder="Depois das 17h" value={f.preference} onChange={e => setF({ ...f, preference: e.currentTarget.value })} />
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setF(null)}>Cancelar</Button><Button id="wait-save" type="submit">Colocar na fila</Button></Group>
      </Stack>}
    </Stack>
  </Drawer>;
}
