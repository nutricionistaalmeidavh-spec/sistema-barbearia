/**
 * Celular do barbeiro (pelo Wi-Fi da barbearia): só consulta. A agenda do dia dele e as comissões
 * desde o último acerto. Nada é lançado daqui; o servidor recusa qualquer outra rota.
 */
import { useState, useEffect, useCallback } from 'react';
import { Paper, Text, Group, Stack, Badge, Button, ActionIcon, SegmentedControl, Title, Alert, Divider, Loader, Center } from '@mantine/core';
import { ChevronLeft, ChevronRight, CalendarDays, Percent, LogOut, RefreshCw, Clock } from 'lucide-react';
import { api } from '../api.js';
import { brl } from '../kit/fields.jsx';

const pad = n => String(n).padStart(2, '0');
const dayStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dayStr(d); };
const longDay = s => new Date(s + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const br = s => s ? s.split('-').reverse().join('/') : '';
const COLOR = { scheduled: 'gray', confirmed: 'blue', arrived: 'teal', in_service: 'violet', done: 'green', no_show: 'red', cancelled: 'gray' };

export function Mobile({ status, onLogout }) {
  const [tab, setTab] = useState('agenda');
  const u = status.user;
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); onLogout(); };
  return <div className="nb-mobile">
    <header className="nb-mobile-top">
      <div style={{ minWidth: 0 }}><Text fw={800} size="lg" truncate>{u.displayName}</Text><Text size="xs" data-dim truncate>{status.shopName}</Text></div>
      <ActionIcon id="m-logout" variant="subtle" color="gray" size="lg" onClick={logout} aria-label="Sair"><LogOut size={20} /></ActionIcon>
    </header>
    <div className="nb-mobile-body">
      <SegmentedControl id="m-tabs" fullWidth size="md" radius="md" value={tab} onChange={setTab} mb="md"
        data={[{ value: 'agenda', label: <Group gap={6} justify="center" wrap="nowrap"><CalendarDays size={16} />Agenda</Group> }, { value: 'comissoes', label: <Group gap={6} justify="center" wrap="nowrap"><Percent size={16} />Comissões</Group> }]} />
      {!u.barberId ? <Alert color="orange" variant="light" title="Seu usuário ainda não está ligado a um barbeiro">Peça ao dono para escolher o seu usuário no seu cadastro, em Barbeiros.</Alert>
        : tab === 'agenda' ? <MyDay /> : <MyCommissions />}
      <Text size="xs" c="dimmed" ta="center" mt="lg">Só consulta. Para marcar ou mudar horário, fale com a recepção.</Text>
    </div>
  </div>;
}

function MyDay() {
  const [date, setDate] = useState(dayStr(new Date())), [data, setData] = useState(null), [err, setErr] = useState('');
  const load = useCallback(() => api(`/api/agenda?date=${date}`).then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message)), [date]);
  useEffect(() => { setData(null); load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const today = date === dayStr(new Date());
  const list = (data?.appointments ?? []).filter(a => a.status !== 'cancelled');
  const me = data?.barbers[0];
  return <Stack gap="sm">
    <Group justify="space-between" wrap="nowrap">
      <ActionIcon id="m-prev" variant="default" size="xl" radius="md" onClick={() => setDate(shift(date, -1))} aria-label="Dia anterior"><ChevronLeft size={22} /></ActionIcon>
      <div style={{ textAlign: 'center', minWidth: 0 }}>
        <Text fw={700} tt="capitalize" truncate>{today ? 'Hoje' : longDay(date).split(',')[0]}</Text>
        <Text size="sm" c="dimmed">{br(date)}</Text>
      </div>
      <ActionIcon id="m-next" variant="default" size="xl" radius="md" onClick={() => setDate(shift(date, 1))} aria-label="Próximo dia"><ChevronRight size={22} /></ActionIcon>
    </Group>
    {!today && <Button variant="subtle" size="xs" onClick={() => setDate(dayStr(new Date()))}>Voltar para hoje</Button>}
    {err && <Alert color="red" variant="light">{err}</Alert>}
    {!data && !err && <Center py="xl"><Loader /></Center>}
    {data && <>
      <Group justify="space-between">
        <Text size="sm" c="dimmed"><Clock size={13} style={{ verticalAlign: -2 }} /> {me?.day.length ? me.day.map(i => `${i.start}–${i.end}`).join(' · ') : 'Folga'}</Text>
        <Text size="sm" fw={600}>{list.length} atendimento(s)</Text>
      </Group>
      {list.length === 0 && <Paper withBorder p="lg" radius="md"><Text c="dimmed" ta="center">Nenhum cliente marcado neste dia.</Text></Paper>}
      {list.map(a => <Paper key={a.id} withBorder p="md" radius="md" className="nb-m-card" data-status={a.status} style={{ borderLeft: `5px solid ${me?.color ?? '#1d4ed8'}`, opacity: a.status === 'no_show' ? .6 : 1 }}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="sm" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
            <div style={{ width: 64, flex: "none" }}><Text fw={800} size="xl" className="mono" lh={1.1}>{a.start}</Text><Text size="xs" c="dimmed">até {a.end}</Text></div>
            <div style={{ minWidth: 0 }}><Text fw={700} truncate>{a.clientName}</Text><Text size="sm" c="dimmed">{a.items.map(i => i.name).join(' + ')}</Text>
              {a.notes && <Text size="xs" c="dimmed" mt={2}>{a.notes}</Text>}</div>
          </Group>
          <Badge variant="light" color={COLOR[a.status] ?? 'gray'} style={{ flex: 'none' }}>{a.statusLabel}</Badge>
        </Group>
      </Paper>)}
      <Button id="m-refresh" variant="subtle" color="gray" size="xs" leftSection={<RefreshCw size={14} />} onClick={load}>Atualizar</Button>
    </>}
  </Stack>;
}

function MyCommissions() {
  const [s, setS] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('/api/me/commissions').then(setS).catch(e => setErr(e.message)); }, []);
  if (err) return <Alert color="red" variant="light">{err}</Alert>;
  if (!s) return <Center py="xl"><Loader /></Center>;
  const t = s.totals;
  return <Stack gap="sm">
    <Paper withBorder p="lg" radius="md" className="nb-m-total">
      <Text size="sm" c="dimmed">{t.netCents < 0 ? 'Fica devendo no próximo acerto' : 'A receber no próximo acerto'}</Text>
      <Text id="m-net" fw={800} fz={34} className="mono" lh={1.2}>{brl(Math.abs(t.netCents))}</Text>
      <Text size="xs" c="dimmed">{s.from ? `Desde ${br(s.from)}` : 'Nada pendente desde o último acerto'}</Text>
      <Divider my="sm" />
      <Row label="Comissões" v={t.commissionCents} /><Row label="Gorjetas" v={t.tipsCents} />{t.ledgerCents !== 0 && <Row label="Vales e ajustes" v={t.ledgerCents} />}
    </Paper>
    {s.items.length > 0 && <Title order={6} mt="xs">Serviços e produtos</Title>}
    {s.items.slice().reverse().map((i, n) => <Paper key={n} withBorder p="sm" radius="md"><Group justify="space-between" wrap="nowrap">
      <div style={{ minWidth: 0 }}><Text size="sm" fw={600} truncate>{i.qty > 1 ? `${i.qty}× ` : ''}{i.name}</Text><Text size="xs" c="dimmed" truncate>{new Date(i.closedAt).toLocaleDateString('pt-BR')} · {i.clientName}</Text></div>
      <Text fw={700} className="mono" style={{ flex: 'none' }}>{brl(i.commissionCents)}</Text></Group></Paper>)}
    {s.tips.length > 0 && <Title order={6} mt="xs">Gorjetas</Title>}
    {s.tips.slice().reverse().map((g, n) => <Paper key={n} withBorder p="sm" radius="md"><Group justify="space-between" wrap="nowrap">
      <Text size="sm" truncate>{new Date(g.closedAt).toLocaleDateString('pt-BR')} · {g.clientName}</Text><Text fw={700} className="mono">{brl(g.tipCents)}</Text></Group></Paper>)}
    {s.payouts?.length > 0 && <><Title order={6} mt="xs">Últimos acertos pagos</Title>
      {s.payouts.map(p => <Group key={p.id} justify="space-between" px="xs"><Text size="sm">{br(p.from)} a {br(p.to)}</Text><Text size="sm" fw={600} className="mono">{brl(p.netCents)}</Text></Group>)}</>}
  </Stack>;
}
const Row = ({ label, v }) => <Group justify="space-between"><Text size="sm">{label}</Text><Text size="sm" className="mono" c={v < 0 ? 'red.7' : undefined}>{v < 0 ? '−' : ''}{brl(Math.abs(v))}</Text></Group>;
