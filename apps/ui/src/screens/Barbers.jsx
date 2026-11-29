import { useState, useEffect, useMemo } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, Switch, Alert, ScrollArea, SimpleGrid, Tabs, ColorInput, Checkbox, Select, ActionIcon, Title, NumberInput, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Plus, CalendarOff, Trash2, Clock, Phone, Scissors } from 'lucide-react';
import { DateField, TimeField } from '../kit/datetime.jsx';
import { api, commandId } from '../api.js';
import { WEEKDAYS, hhmmToMin, minToHHMM, weeklyMinutes, DEFAULT_WEEK } from '../../../../packages/domain/src/schedule.mjs';
import { MoneyInput, PercentInput, PageHeader, ActiveBadge, brl, pct, toCents, toBp, fromCents, fromBp } from '../kit/fields.jsx';

const SWATCHES = ['#0b6cff', '#e8590c', '#2f9e44', '#c8202f', '#7048e8', '#0c8599', '#e64980', '#5c940d', '#495057'];
const ORDER = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro, como o barbeiro pensa a semana

/* Jornada: até 2 períodos por dia (manhã e tarde), que é o caso comum de barbearia. */
function toDays(schedule) {
  return Array.from({ length: 7 }, (_, d) => {
    const list = schedule.filter(s => s.weekday === d);
    return { on: list.length > 0, a: list[0] ? [minToHHMM(list[0].start), minToHHMM(list[0].end)] : ['09:00', '12:00'], b: list[1] ? [minToHHMM(list[1].start), minToHHMM(list[1].end)] : null };
  });
}
function fromDays(days) {
  return days.flatMap((d, weekday) => !d.on ? [] : [d.a, d.b].filter(Boolean).map(([s, e]) => ({ weekday, start: hhmmToMin(s), end: hhmmToMin(e) })));
}
const hours = m => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
function weekSummary(schedule) {
  const days = ORDER.filter(d => schedule.some(s => s.weekday === d)).map(d => WEEKDAYS[d].slice(0, 3));
  return days.length ? `${days.join(', ')} · ${hours(weeklyMinutes(schedule))} por semana` : 'Sem jornada definida';
}

function TimeRange({ value, onChange, disabled, id }) {
  return <Group gap={6} wrap="nowrap">
    <TimeField id={id && id + '-s'} value={value[0]} onChange={v => onChange([v, value[1]])} disabled={disabled} w={110} aria-label="Início" />
    <Text size="sm" c="dimmed">às</Text>
    <TimeField id={id && id + '-e'} value={value[1]} onChange={v => onChange([value[0], v])} disabled={disabled} w={110} aria-label="Fim" />
  </Group>;
}

const EMPTY = { name: '', phone: '', color: '#0b6cff', commission: '', active: true, operatorId: '' };

export function Barbers({ canEdit, canTimeOff, shopCommissionBp }) {
  const [rows, setRows] = useState(null), [services, setServices] = useState([]), [timeOff, setTimeOff] = useState([]);
  const [edit, setEdit] = useState(null), [tab, setTab] = useState('dados');
  const [f, setF] = useState(EMPTY), [days, setDays] = useState(toDays(DEFAULT_WEEK)), [svc, setSvc] = useState({});
  const [off, setOff] = useState(null), [noWeekOk, setNoWeekOk] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [operators, setOperators] = useState([]);
  const today = new Date().toISOString().slice(0, 10);
  const load = () => Promise.all([
    api('/api/barbers?inactive=1').then(setRows),
    api('/api/services').then(setServices),
    api(`/api/time-off?from=${today}T00:00`).then(setTimeOff),
    canEdit ? api('/api/operators').then(r => setOperators(r.filter(o => o.role === 'barber' && o.enabled))).catch(() => {}) : null,
  ]).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const byId = useMemo(() => Object.fromEntries((rows ?? []).map(b => [b.id, b])), [rows]);

  function open(row) {
    setError(''); setTab('dados'); setEdit(row ?? 'new'); setNoWeekOk(false);
    setF(row ? { name: row.name, phone: row.phone, color: row.color, commission: fromBp(row.commissionBp), active: row.active, operatorId: row.operatorId ?? '' } : EMPTY);
    setDays(toDays(row ? row.schedule : DEFAULT_WEEK));
    setSvc(Object.fromEntries((row?.services ?? []).map(s => [s.serviceId, { enabled: s.enabled, price: fromCents(s.priceCents), duration: s.durationMin ?? '', commission: fromBp(s.commissionBp) }])));
  }
  const setDay = (d, patch) => { setNoWeekOk(false); setDays(x => x.map((v, i) => i === d ? { ...v, ...patch } : v)); };
  // Repete o horário de um dia nos outros dias marcados ("terça a sábado, 9h às 19h, almoço 12h às 13h" de uma vez).
  const copyDay = d => setDays(x => x.map(v => v.on ? { ...v, a: [...x[d].a], b: x[d].b ? [...x[d].b] : null } : v));
  const setService = (id, patch) => setSvc(x => ({ ...x, [id]: { enabled: true, price: '', duration: '', commission: '', ...x[id], ...patch } }));

  async function save(e) {
    e.preventDefault(); if (busy) return;
    if (f.active && fromDays(days).length === 0 && !noWeekOk) { setTab('jornada'); setNoWeekOk(true); setError('Sem jornada o barbeiro nunca aparece livre na agenda. Marque os dias em que ele trabalha, ou clique em Salvar de novo para salvar assim mesmo.'); return; }
    setBusy(true); setError('');
    // Só vão para o banco os serviços com alguma exceção; sem linha, o barbeiro faz o serviço com o preço da tabela.
    const overrides = Object.entries(svc).map(([serviceId, s]) => ({ serviceId, enabled: s.enabled !== false, priceCents: toCents(s.price), durationMin: s.duration === '' ? null : Number(s.duration), commissionBp: toBp(s.commission) }))
      .filter(s => !s.enabled || s.priceCents !== null || s.durationMin !== null || s.commissionBp !== null);
    const body = { commandId: commandId(), name: f.name, phone: f.phone, color: f.color, commissionBp: toBp(f.commission), active: f.active, schedule: fromDays(days), operatorId: f.operatorId || null };
    try {
      if (edit === 'new') {
        const made = await api('/api/barbers', { method: 'POST', body });
        if (overrides.length) await api(`/api/barbers/${made.id}`, { method: 'PATCH', body: { commandId: commandId(), revision: made.revision, services: overrides } });
      } else await api(`/api/barbers/${edit.id}`, { method: 'PATCH', body: { ...body, revision: edit.revision, services: overrides } });
      notifications.show({ color: 'teal', message: 'Barbeiro salvo' }); setEdit(null); load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function saveOff(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const next = new Date(off.date + 'T00:00Z'); next.setUTCDate(next.getUTCDate() + 1);
    const [startsAt, endsAt] = off.allDay ? [`${off.date}T00:00`, `${next.toISOString().slice(0, 10)}T00:00`] : [`${off.date}T${off.start}`, `${off.date}T${off.end}`];
    try {
      await api('/api/time-off', { method: 'POST', body: { commandId: commandId(), barberId: off.barberId || null, startsAt, endsAt, reason: off.reason } });
      notifications.show({ color: 'teal', message: 'Bloqueio criado' }); setOff(null); load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function removeOff(t) {
    try { await api(`/api/time-off/${t.id}?commandId=${commandId()}`, { method: 'DELETE' }); load(); }
    catch (err) { notifications.show({ color: 'red', message: err.message }); }
  }
  const fmtOff = t => {
    const [d1, h1] = t.startsAt.split('T'), [d2, h2] = t.endsAt.split('T');
    const br = d => d.split('-').reverse().join('/');
    if (h1 === '00:00' && h2 === '00:00') return br(d1) + ' · dia inteiro';
    return d1 === d2 ? `${br(d1)} · ${h1} às ${h2}` : `${br(d1)} ${h1} até ${br(d2)} ${h2}`;
  };

  return <Stack gap="lg">
    <PageHeader icon={Scissors} title="Barbeiros" text={`Cada barbeiro é uma coluna da agenda. Comissão padrão da barbearia: ${pct(shopCommissionBp)}.`}>
      {canEdit && <Button id="brb-new" leftSection={<Plus size={18} />} onClick={() => open(null)}>Novo barbeiro</Button>}
    </PageHeader>

    <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
      {(rows ?? []).map(b => <Paper key={b.id} withBorder p="md" onClick={canEdit ? () => open(b) : undefined} style={{ cursor: canEdit ? 'pointer' : 'default', borderLeft: `6px solid ${b.color}`, opacity: b.active ? 1 : .55 }}>
        <Group justify="space-between" wrap="nowrap"><Text fw={600} size="lg">{b.name}<ActiveBadge active={b.active} /></Text>
          <Badge variant="light" color="gray">{b.commissionBp === null ? 'comissão padrão' : `comissão ${pct(b.commissionBp)}`}</Badge></Group>
        {b.phone && <Text size="sm" c="dimmed"><Phone size={13} style={{ verticalAlign: -2 }} /> {b.phone}</Text>}
        <Text size="sm" mt={6} c={b.active && !b.schedule.length ? 'red.7' : undefined}><Clock size={13} style={{ verticalAlign: -2 }} /> {weekSummary(b.schedule)}{b.active && !b.schedule.length ? ': não aparece livre na agenda' : ''}</Text>
        {b.services.length > 0 && <Text size="xs" c="dimmed" mt={4}>{b.services.filter(s => s.enabled).length} serviço(s) com preço ou comissão própria · {b.services.filter(s => !s.enabled).length} que não faz</Text>}
      </Paper>)}
    </SimpleGrid>
    {rows?.length === 0 && <Paper withBorder p="xl"><Text c="dimmed" ta="center">Cadastre os barbeiros para montar a agenda.</Text></Paper>}

    <Paper withBorder p="lg">
      <Group justify="space-between" mb="sm">
        <div><Title order={4}>Folgas e bloqueios</Title><Text size="sm" c="dimmed">Feriados, férias, médico. Ninguém consegue agendar nesses horários.</Text></div>
        {canTimeOff && <Button id="off-new" variant="light" leftSection={<CalendarOff size={18} />} onClick={() => { setError(''); setOff({ barberId: '', date: today, allDay: true, start: '13:00', end: '19:00', reason: '' }); }}>Novo bloqueio</Button>}
      </Group>
      {timeOff.length === 0 ? <Text size="sm" c="dimmed">Nenhum bloqueio daqui para frente.</Text> :
        <Table verticalSpacing="xs"><Table.Tbody>{timeOff.map(t => <Table.Tr key={t.id}>
          <Table.Td w={14}><div style={{ width: 10, height: 10, borderRadius: 5, background: byId[t.barberId]?.color ?? '#081a35' }} /></Table.Td>
          <Table.Td fw={500}>{t.barberName ?? 'Barbearia toda'}</Table.Td><Table.Td>{fmtOff(t)}</Table.Td><Table.Td c="dimmed">{t.reason}</Table.Td>
          <Table.Td w={40}>{canTimeOff && <Tooltip label="Remover bloqueio"><ActionIcon variant="subtle" color="red" onClick={() => removeOff(t)} aria-label="Remover bloqueio"><Trash2 size={16} /></ActionIcon></Tooltip>}</Table.Td>
        </Table.Tr>)}</Table.Tbody></Table>}
    </Paper>

    <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo barbeiro' : 'Editar barbeiro'} centered size="xl">
      <form onSubmit={save}><Tabs value={tab} onChange={setTab}>
        <Tabs.List mb="md"><Tabs.Tab value="dados">Dados</Tabs.Tab><Tabs.Tab value="jornada" id="brb-tab-week">Jornada</Tabs.Tab><Tabs.Tab value="servicos" id="brb-tab-svc">Serviços que faz</Tabs.Tab></Tabs.List>
        <Tabs.Panel value="dados"><Stack>
          <Group grow align="flex-start">
            <TextInput id="brb-name" label="Nome" placeholder="Rafael Lima" value={f.name} onChange={e => set('name', e.currentTarget.value)} required data-autofocus />
            <TextInput id="brb-phone" label="Celular" placeholder="(31) 98888-0000" value={f.phone} onChange={e => set('phone', e.currentTarget.value)} />
          </Group>
          <Group grow align="flex-start">
            <ColorInput id="brb-color" label="Cor na agenda" format="hex" swatches={SWATCHES} swatchesPerRow={9} value={f.color} onChange={v => set('color', v)} />
            <PercentInput id="brb-comm" label="Comissão padrão do barbeiro" placeholder={pct(shopCommissionBp)} description="Vazio = padrão da barbearia" value={f.commission} onChange={v => set('commission', v)} />
          </Group>
          <Select id="brb-user" label="Usuário do barbeiro no sistema" description="Para ele ver a própria agenda e as comissões. Crie em Usuários, com o perfil Barbeiro." placeholder={operators.length ? 'Nenhum' : 'Nenhum usuário com perfil Barbeiro'} clearable
            data={operators.map(o => ({ value: o.id, label: `${o.displayName} (${o.username})` }))} value={f.operatorId || null} onChange={v => set('operatorId', v ?? '')} disabled={!operators.length} />
          {edit !== 'new' && <Switch label="Ativo (aparece na agenda)" checked={f.active} onChange={e => set('active', e.currentTarget.checked)} />}
        </Stack></Tabs.Panel>
        <Tabs.Panel value="jornada"><Stack gap="xs">
          {ORDER.map(d => <Group key={d} gap="md" wrap="nowrap">
            <Checkbox id={`day-${d}`} w={110} label={WEEKDAYS[d]} checked={days[d].on} onChange={e => setDay(d, { on: e.currentTarget.checked })} />
            <TimeRange id={`day-${d}-a`} value={days[d].a} onChange={a => setDay(d, { a })} disabled={!days[d].on} />
            {days[d].b ? <><TimeRange id={`day-${d}-b`} value={days[d].b} onChange={b => setDay(d, { b })} disabled={!days[d].on} />
              <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setDay(d, { b: null })} disabled={!days[d].on}>tirar</Button></>
              : <Button size="compact-xs" variant="subtle" onClick={() => setDay(d, { b: ['13:00', '19:00'] })} disabled={!days[d].on}>+ período</Button>}
          </Group>)}
          {(() => { const first = ORDER.find(d => days[d].on); return first !== undefined && ORDER.filter(d => days[d].on).length > 1 && <Group><Button id="day-copy" size="xs" variant="light" onClick={() => copyDay(first)}>Usar o horário de {WEEKDAYS[first].toLowerCase()} nos outros dias marcados</Button></Group>; })()}
          <Text size="sm" c="dimmed" mt="xs">Total: {hours(weeklyMinutes(fromDays(days).filter(i => i.start !== null && i.end !== null && i.end > i.start)))} por semana. O intervalo entre períodos é o almoço.</Text>
        </Stack></Tabs.Panel>
        <Tabs.Panel value="servicos"><ScrollArea h={380}>
          <Text size="sm" c="dimmed" mb="xs">Deixe vazio para usar o preço, a duração e a comissão da tabela de serviços.</Text>
          <Table verticalSpacing={6} miw={640}>
            <Table.Thead><Table.Tr><Table.Th>Faz</Table.Th><Table.Th>Serviço</Table.Th><Table.Th>Preço</Table.Th><Table.Th>Duração</Table.Th><Table.Th>Comissão</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{services.map(s => { const o = svc[s.id] ?? {}; const on = o.enabled !== false; return <Table.Tr key={s.id}>
              <Table.Td><Checkbox checked={on} onChange={e => setService(s.id, { enabled: e.currentTarget.checked })} aria-label={`Faz ${s.name}`} /></Table.Td>
              <Table.Td fw={500} style={{ opacity: on ? 1 : .5 }}>{s.name}</Table.Td>
              <Table.Td><MoneyInput size="xs" w={120} placeholder={brl(s.priceCents)} value={o.price ?? ''} onChange={v => setService(s.id, { price: v })} disabled={!on} aria-label={`Preço de ${s.name}`} /></Table.Td>
              <Table.Td><NumberInput size="xs" w={90} suffix=" min" step={5} min={5} placeholder={`${s.durationMin} min`} value={o.duration ?? ''} onChange={v => setService(s.id, { duration: v })} disabled={!on} aria-label={`Duração de ${s.name}`} /></Table.Td>
              <Table.Td><PercentInput size="xs" w={90} placeholder={s.commissionBp === null ? (f.commission !== '' ? `${f.commission}%` : pct(shopCommissionBp)) : pct(s.commissionBp)} value={o.commission ?? ''} onChange={v => setService(s.id, { commission: v })} disabled={!on} aria-label={`Comissão de ${s.name}`} /></Table.Td>
            </Table.Tr>; })}</Table.Tbody>
          </Table>
          {services.length === 0 && <Text c="dimmed" size="sm">Cadastre os serviços primeiro.</Text>}
        </ScrollArea></Tabs.Panel>
      </Tabs>
      {error && <Alert color="red" variant="light" mt="md">{error}</Alert>}
      <Group justify="flex-end" mt="md"><Button variant="default" onClick={() => setEdit(null)}>Cancelar</Button><Button id="brb-save" type="submit" loading={busy}>Salvar</Button></Group>
      </form>
    </Modal>

    <Modal opened={!!off} onClose={() => setOff(null)} title="Novo bloqueio" centered>
      {off && <Stack component="form" onSubmit={saveOff}>
        <Select id="off-who" label="Quem" data={[{ value: '', label: 'Barbearia toda (fechada)' }, ...(rows ?? []).filter(b => b.active).map(b => ({ value: b.id, label: b.name }))]} value={off.barberId} onChange={v => setOff({ ...off, barberId: v ?? '' })} allowDeselect={false} />
        <DateField id="off-date" label="Dia" value={off.date} onChange={v => setOff({ ...off, date: v })} required />
        <Switch id="off-allday" label="Dia inteiro" checked={off.allDay} onChange={e => setOff({ ...off, allDay: e.currentTarget.checked })} />
        {!off.allDay && <TimeRange value={[off.start, off.end]} onChange={([start, end]) => setOff({ ...off, start, end })} />}
        <TextInput id="off-reason" label="Motivo" placeholder="Feriado, consulta médica…" value={off.reason} onChange={e => setOff({ ...off, reason: e.currentTarget.value })} required maxLength={120} />
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setOff(null)}>Cancelar</Button><Button id="off-save" type="submit" loading={busy}>Bloquear</Button></Group>
      </Stack>}
    </Modal>
  </Stack>;
}
