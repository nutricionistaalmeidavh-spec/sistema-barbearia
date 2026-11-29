import { useState, useEffect } from 'react';
import { Paper, Title, Text, Stack, Group, Badge, Alert, Button, SimpleGrid, List, Anchor, Progress, Avatar, ColorSwatch } from '@mantine/core';
import { CalendarDays, Package, Banknote, Percent, Wallet, Receipt, Users2, CalendarRange, TrendingUp, ArrowRight, Scissors, PackageCheck, CalendarCheck, ShieldAlert, Cake, MessageCircle, Landmark, NotebookPen, AlarmClock } from 'lucide-react';
import { api, fmtDateTime } from '../api.js';
import { brl } from '../kit/fields.jsx';
import { Kpi, Empty } from '../kit/ui.jsx';

const STATUS = { scheduled: ['agendado', 'gray'], confirmed: ['confirmado', 'blue'], arrived: ['chegou', 'teal'] };

export function Home({ user, settings, backup, go, can }) {
  const [d, setD] = useState(null);
  useEffect(() => { if (can('dashboard:read')) api('/api/dashboard').then(setD).catch(() => {}); }, []);
  const stale = backup && (!backup.lastBackupAt || Date.now() - new Date(backup.lastBackupAt) > 2 * 864e5);
  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return <Stack gap="lg">
    <div><Title order={2}>Olá, {user.displayName.split(' ')[0]}</Title><Text c="dimmed">{today[0].toUpperCase() + today.slice(1)}</Text></div>
    {can('backup:manage') && stale && <Alert color="orange" variant="light" title="Backup atrasado">
      {backup.lastBackupAt ? `Último: ${fmtDateTime(backup.lastBackupAt)}.` : 'Nenhum backup ainda.'} <Button size="xs" variant="subtle" onClick={() => go('backup')}>Fazer agora</Button>
    </Alert>}

    {user.role === 'barber' && <BarberHome user={user} go={go} />}
    {d && can('cash:operate') && !d.cash.open && <Alert color="orange" variant="filled" icon={<Banknote size={20} />} title="O caixa ainda está fechado">
      <Group justify="space-between">Abra o caixa antes do primeiro atendimento para poder receber dos clientes.
        <Button id="home-open-cash" size="xs" variant="white" color="orange" onClick={() => go('caixa')}>Abrir o caixa agora</Button></Group></Alert>}
    {d?.approvals?.length > 0 && <Paper withBorder p="md">
      <Group gap={6} mb="xs"><ShieldAlert size={18} /><Title order={5}>Liberado sem a sua senha</Title></Group>
      <Stack gap={4}>{d.approvals.map(a => <Group key={a.id} justify="space-between" wrap="nowrap">
        <Text size="sm" style={{ minWidth: 0 }} truncate><b>{a.kind === 'discount' ? `Desconto de ${Number(a.pct).toLocaleString('pt-BR')}%` : `Encaixe ${a.date?.split('-').reverse().join('/')} ${a.start}`}</b> · {a.by}: “{a.reason}”</Text>
        <Text size="xs" c="dimmed" style={{ flex: 'none' }}>{fmtDateTime(a.at)}</Text></Group>)}</Stack>
      <Text size="xs" c="dimmed" mt="xs">Para voltar a exigir a senha, mude em Configurações.</Text>
    </Paper>}
    {d && <>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Kpi label="Faturamento hoje" cents={d.sales.revenueCents} icon={Wallet} tone="green" hint={`${d.sales.comandas} comandas${d.sales.tipsCents ? ` · gorjetas ${brl(d.sales.tipsCents)}` : ''}`} />
        <Kpi label="Ticket médio" cents={d.sales.averageTicketCents} icon={Receipt} tone="blue" hint={d.sales.refunds ? `${d.sales.refunds} estorno(s)` : null} />
        <Kpi label="Atendimentos" value={<>{d.agenda.done}<Text span c="dimmed" fw={600} fz={18}> / {d.agenda.total}</Text></>} icon={Users2} tone="violet"
          hint={<><Progress value={d.agenda.total ? d.agenda.done / d.agenda.total * 100 : 0} size={5} radius="xl" color="violet" mt={6} mb={6} transitionDuration={700} />{d.agenda.inService} na cadeira · {d.agenda.waiting} por vir{d.agenda.noShow ? ` · ${d.agenda.noShow} falta(s)` : ''}</>} />
        {d.cash.open ? <Kpi label="Caixa" cents={d.cash.cashCents} icon={Banknote} tone="orange" hint="em dinheiro" onClick={() => go('caixa')} />
          : <Kpi label="Caixa" value="Fechado" color="orange.8" icon={Banknote} tone="orange" hint={<Anchor size="xs" component="span">Abrir o caixa</Anchor>} onClick={() => go('caixa')} />}
      </SimpleGrid>
      {d.month && <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Kpi label="Faturamento do mês" cents={d.month.revenueCents} icon={TrendingUp} tone="brand" hint={`${d.month.comandas} comandas`} />
        <Kpi label="Ticket médio do mês" cents={d.month.averageTicketCents} icon={CalendarRange} tone="blue" />
        <Kpi label="Comissões a pagar" cents={d.pendingCommissionCents} icon={Percent} tone="violet" onClick={() => go('comissoes')} hint={<Group gap={4} component="span">Ver <ArrowRight size={12} /></Group>} />
        <Kpi label="Produtos para repor" count={d.lowStock.length} color={d.lowStock.length ? 'orange.8' : undefined} icon={Package} tone={d.lowStock.length ? 'red' : 'green'} onClick={() => go('estoque')} hint={<Group gap={4} component="span">Ver <ArrowRight size={12} /></Group>} />
      </SimpleGrid>}
      {(d.birthdays?.length > 0 || d.bills || d.credit?.totalCents > 0) && <SimpleGrid cols={{ base: 1, lg: d.bills ? 3 : 2 }}>
        {d.bills && <Paper withBorder p="md" id="home-bills">
          <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><Landmark size={18} />Contas a pagar</Title>
            <Button variant="subtle" size="compact-sm" rightSection={<ArrowRight size={14} />} onClick={() => go('contas')}>Contas</Button></Group>
          <Stack gap={8}>
            <Group justify="space-between"><Group gap={6}><AlarmClock size={15} color={d.bills.payable.overdue.n ? '#e03131' : '#94a3b8'} /><Text size="sm">Vencidas</Text></Group><Text size="sm" fw={700} className="mono" c={d.bills.payable.overdue.n ? 'red.7' : 'dimmed'}>{d.bills.payable.overdue.n ? `${d.bills.payable.overdue.n} · ${brl(d.bills.payable.overdue.cents)}` : 'nenhuma'}</Text></Group>
            <Group justify="space-between"><Text size="sm">Vencem hoje</Text><Text size="sm" fw={600} className="mono">{d.bills.payable.today.n ? `${d.bills.payable.today.n} · ${brl(d.bills.payable.today.cents)}` : '—'}</Text></Group>
            <Group justify="space-between"><Text size="sm">Próximos 7 dias</Text><Text size="sm" fw={600} className="mono">{d.bills.payable.week.n ? `${d.bills.payable.week.n} · ${brl(d.bills.payable.week.cents)}` : '—'}</Text></Group>
            <Group justify="space-between"><Text size="sm">A receber em aberto</Text><Text size="sm" fw={600} className="mono">{brl(d.bills.receivable.open.cents)}</Text></Group>
          </Stack>
        </Paper>}
        <Paper withBorder p="md" id="home-credit">
          <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><NotebookPen size={18} />Fiado</Title>
            {can('credit:operate') && <Button variant="subtle" size="compact-sm" rightSection={<ArrowRight size={14} />} onClick={() => go('fiado')}>Fiado</Button>}</Group>
          {d.credit?.totalCents ? <Stack gap={6}>
            <Text fw={800} size="xl" className="mono">{brl(d.credit.totalCents)}</Text>
            <Text size="sm" c="dimmed">{d.credit.clients} cliente(s) devendo{d.credit.overdueCents ? <> · <Text span c="red.7" fw={600}>{brl(d.credit.overdueCents)} vencido</Text></> : ''}</Text>
          </Stack> : <Empty icon={NotebookPen} text="Ninguém devendo." />}
        </Paper>
        <Paper withBorder p="md" id="home-birthdays">
          <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><Cake size={18} />Aniversário hoje</Title>
            <Button variant="subtle" size="compact-sm" rightSection={<ArrowRight size={14} />} onClick={() => go('clients/aniversariantes')}>Ver todos</Button></Group>
          {d.birthdays?.length ? <Stack gap={8}>{d.birthdays.map(b => <Group key={b.id} justify="space-between" wrap="nowrap">
            <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}><Avatar size={28} radius="xl" name={b.name} color="initials" /><div style={{ minWidth: 0 }}><Text size="sm" fw={600} truncate>{b.name}</Text><Text size="xs" c="dimmed">{b.age} anos</Text></div></Group>
            {b.whatsapp && <Button component="a" href={b.whatsapp} target="_blank" rel="noreferrer" size="compact-xs" variant="light" color="teal" leftSection={<MessageCircle size={12} />}>Parabéns</Button>}
          </Group>)}</Stack> : <Empty icon={Cake} text="Ninguém faz aniversário hoje." />}
        </Paper>
      </SimpleGrid>}
      <SimpleGrid cols={{ base: 1, lg: 3 }}>
        <Paper withBorder p="md">
          <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><CalendarDays size={18} />Próximos</Title>
            <Button variant="subtle" size="compact-sm" rightSection={<ArrowRight size={14} />} onClick={() => go('agenda')}>Agenda</Button></Group>
          {d.agenda.next.length ? <Stack gap={10}>{d.agenda.next.map(a => <Group key={a.id} justify="space-between" wrap="nowrap">
            <Group gap={10} wrap="nowrap" style={{ minWidth: 0 }}><Text fw={700} className="mono" w={44}>{a.start}</Text>
              <span style={{ width: 4, alignSelf: 'stretch', borderRadius: 4, background: a.color, flex: 'none' }} />
              <div style={{ minWidth: 0 }}><Text size="sm" fw={600} truncate>{a.client}</Text><Text size="xs" c="dimmed">{a.barber}</Text></div></Group>
            <Badge size="sm" variant="light" color={STATUS[a.status]?.[1]} style={{ flex: 'none' }}>{STATUS[a.status]?.[0]}</Badge></Group>)}</Stack>
            : <Empty icon={CalendarCheck} text="Agenda de hoje concluída." />}
        </Paper>
        <Paper withBorder p="md">
          <Title order={5} className="section-title" mb="sm"><Scissors size={18} />Hoje por barbeiro</Title>
          {d.byBarber.length ? <Stack gap={12}>{d.byBarber.map(b => <div key={b.barberId}>
            <Group justify="space-between" wrap="nowrap" mb={4}>
              <Group gap={8} wrap="nowrap"><Avatar size={26} radius="xl" name={b.name} color="initials" /><Text size="sm" fw={600}>{b.name}</Text></Group>
              <Text size="sm" fw={600} className="mono">{brl(b.revenueCents)}</Text>
            </Group>
            <Progress value={b.revenueCents / Math.max(...d.byBarber.map(x => x.revenueCents), 1) * 100} size={6} radius="xl" transitionDuration={700} />
            <Group justify="space-between" mt={4}><Text size="xs" c="dimmed">{b.services} serv.{b.products ? ` · ${b.products} prod.` : ''}</Text>{b.commissionCents !== undefined && <Text size="xs" c="dimmed">comissão {brl(b.commissionCents)}</Text>}</Group>
          </div>)}</Stack>
            : <Empty icon={Scissors} text="Nenhuma comanda fechada ainda." />}
          {d.byMethod.length > 0 && <Group gap={6} mt="md">{d.byMethod.map(m => <Badge key={m.method} variant="default" size="lg" fw={500}>{m.label} <b>{brl(m.amountCents)}</b></Badge>)}</Group>}
        </Paper>
        <Paper withBorder p="md">
          <Group justify="space-between" mb="sm"><Title order={5} className="section-title"><Package size={18} />Repor</Title>
            {can('stock:read') && <Button variant="subtle" size="compact-sm" rightSection={<ArrowRight size={14} />} onClick={() => go('estoque')}>Estoque</Button>}</Group>
          {d.lowStock.length ? <Stack gap={8}>{d.lowStock.slice(0, 6).map(p => <Group key={p.id} justify="space-between" wrap="nowrap"><Text size="sm" truncate>{p.name}</Text>
            <Badge size="sm" variant="light" color={p.status === 'empty' ? 'red' : 'orange'} style={{ flex: 'none' }}>{p.balance} / {p.minStock}</Badge></Group>)}</Stack>
            : <Empty icon={PackageCheck} text="Tudo acima do mínimo." />}
        </Paper>
      </SimpleGrid>
    </>}

    {can('operators:manage') && d && d.month?.comandas === 0 && <Paper p="lg" withBorder>
      <Title order={4} mb="xs">Primeiros passos</Title>
      <List spacing="xs" size="sm">
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('settings')}>Conferir as configurações</Button> (intervalo da agenda, desconto máximo)</List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('services')}>Cadastrar os serviços e combos</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('barbers')}>Cadastrar os barbeiros e as jornadas</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('products')}>Cadastrar os produtos</Button> e <Button variant="subtle" size="compact-sm" onClick={() => go('estoque')}>dar entrada no estoque</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('clients')}>Importar a planilha de clientes</Button> (CSV do Excel)</List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('users')}>Criar o usuário da recepção</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('backup')}>Fazer o primeiro backup manual</Button></List.Item>
      </List>
    </Paper>}
  </Stack>;
}

const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Início do barbeiro: os atendimentos dele hoje e quanto tem a receber. */
function BarberHome({ user, go }) {
  const [appts, setAppts] = useState(null), [com, setCom] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    api(`/api/agenda?date=${todayStr()}`).then(r => setAppts(r.appointments.filter(a => a.barberId === user.barberId && a.status !== 'cancelled'))).catch(() => setAppts([]));
    api('/api/me/commissions').then(setCom).catch(e => setErr(e.message));
  }, []);
  if (!user.barberId) return <Alert color="orange" variant="light" title="Seu usuário ainda não está ligado a um barbeiro">Peça ao dono para escolher o seu usuário no seu cadastro, em Barbeiros. Enquanto isso, você vê a agenda de todos.
    <Group mt="xs"><Button size="xs" leftSection={<CalendarDays size={14} />} onClick={() => go('agenda')}>Abrir a agenda</Button></Group></Alert>;
  return <SimpleGrid cols={{ base: 1, md: 2 }}>
    <Paper withBorder p="md">
      <Group gap={6} mb="xs"><CalendarDays size={18} /><Title order={5}>Seus atendimentos de hoje</Title></Group>
      {appts === null ? null : appts.length ? <Stack gap={6}>{appts.map(a => <Group key={a.id} justify="space-between" wrap="nowrap">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}><Text fw={700} className="mono">{a.start}</Text><div style={{ minWidth: 0 }}><Text size="sm" fw={500} truncate>{a.clientName}</Text><Text size="xs" c="dimmed" truncate>{a.items.map(i => i.name).join(' + ')}</Text></div></Group>
        <Badge size="xs" variant="light" color={STATUS[a.status]?.[1] ?? 'gray'} style={{ flex: 'none' }}>{a.statusLabel}</Badge></Group>)}</Stack>
        : <Text size="sm" c="dimmed">Nenhum atendimento marcado para você hoje.</Text>}
      <Button variant="subtle" size="xs" mt="xs" onClick={() => go('agenda')}>Abrir a agenda</Button>
    </Paper>
    <Paper withBorder p="md">
      <Group gap={6} mb="xs"><Percent size={18} /><Title order={5}>A receber no próximo acerto</Title></Group>
      {err ? <Text size="sm" c="red">{err}</Text> : com && <>
        <Text fw={800} size="xl" className="mono">{brl(com.totals.netCents)}</Text>
        <Text size="xs" c="dimmed">comissões {brl(com.totals.commissionCents)} · gorjetas {brl(com.totals.tipsCents)}{com.totals.ledgerCents ? ` · vales e ajustes ${brl(com.totals.ledgerCents)}` : ''}</Text>
      </>}
      <Button id="home-my-commissions" variant="subtle" size="xs" mt="xs" onClick={() => go('minhas-comissoes')}>Ver o extrato</Button>
    </Paper>
  </SimpleGrid>;
}
