import { useState, useEffect } from 'react';
import { Paper, Title, Text, Stack, Group, Badge, Alert, Button, SimpleGrid, List, ColorSwatch, Anchor } from '@mantine/core';
import { CalendarDays, Package, Banknote, Percent } from 'lucide-react';
import { api, fmtDateTime } from '../api.js';
import { brl } from '../kit/fields.jsx';
import { Kpi } from './Estoque.jsx';

const STATUS = { scheduled: ['agendado', 'gray'], confirmed: ['confirmado', 'blue'], arrived: ['chegou', 'teal'] };

export function Home({ user, settings, backup, go, can }) {
  const [d, setD] = useState(null);
  useEffect(() => { if (can('dashboard:read')) api('/api/dashboard').then(setD).catch(() => {}); }, []);
  const stale = backup && (!backup.lastBackupAt || Date.now() - new Date(backup.lastBackupAt) > 2 * 864e5);
  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return <Stack gap="lg">
    <div><Title order={2}>Olá, {user.displayName.split(' ')[0]}</Title><Text c="dimmed">{settings?.displayName} · {today}</Text></div>
    {can('backup:manage') && stale && <Alert color="orange" variant="light" title="Backup atrasado">
      {backup.lastBackupAt ? `O último backup foi em ${fmtDateTime(backup.lastBackupAt)}.` : 'Ainda não há nenhum backup.'} <Button size="xs" variant="subtle" onClick={() => go('backup')}>Fazer agora</Button>
    </Alert>}

    {!can('dashboard:read') && can('agenda:read') && <Paper withBorder p="md"><Group justify="space-between">
      <div><Title order={5}>Seus atendimentos</Title><Text size="sm" c="dimmed">Veja na agenda quem está marcado hoje.</Text></div>
      <Button leftSection={<CalendarDays size={16} />} onClick={() => go('agenda')}>Abrir a agenda</Button></Group></Paper>}
    {d && <>
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Kpi label="Faturamento de hoje" value={brl(d.sales.revenueCents)} hint={`${d.sales.comandas} comanda(s) · gorjetas ${brl(d.sales.tipsCents)}`} />
        <Kpi label="Ticket médio" value={brl(d.sales.averageTicketCents)} hint={d.sales.refunds ? `${d.sales.refunds} estorno(s)` : 'sem estornos'} />
        <Kpi label="Atendimentos" value={`${d.agenda.done} de ${d.agenda.total}`} hint={`${d.agenda.inService} em atendimento · ${d.agenda.waiting} por vir${d.agenda.noShow ? ` · ${d.agenda.noShow} falta(s)` : ''}`} />
        <Paper withBorder p="md"><Text size="sm" c="dimmed">Caixa</Text>
          {d.cash.open ? <><Text fw={800} size="xl">{brl(d.cash.cashCents)}</Text><Text size="xs" c="dimmed">em dinheiro na gaveta</Text></>
            : <><Text fw={800} size="xl" c="orange.8">Fechado</Text><Anchor size="xs" onClick={() => go('caixa')}>Abrir o caixa</Anchor></>}</Paper>
      </SimpleGrid>
      {d.month && <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Kpi label="Faturamento do mês" value={brl(d.month.revenueCents)} hint={`${d.month.comandas} comandas`} />
        <Kpi label="Ticket médio do mês" value={brl(d.month.averageTicketCents)} />
        <Kpi label="Comissões pendentes" value={brl(d.pendingCommissionCents)} hint={<Anchor size="xs" onClick={() => go('comissoes')}>Ver comissões</Anchor>} />
        <Kpi label="Produtos para repor" value={d.lowStock.length} color={d.lowStock.length ? 'orange.8' : undefined} hint={<Anchor size="xs" onClick={() => go('estoque')}>Ver estoque</Anchor>} />
      </SimpleGrid>}
      <SimpleGrid cols={{ base: 1, lg: 3 }}>
        <Paper withBorder p="md">
          <Group gap={6} mb="xs"><CalendarDays size={18} /><Title order={5}>Próximos atendimentos</Title></Group>
          {d.agenda.next.length ? <Stack gap={6}>{d.agenda.next.map(a => <Group key={a.id} justify="space-between" wrap="nowrap">
            <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}><Text fw={700} className="mono">{a.start}</Text><ColorSwatch color={a.color} size={10} style={{ flex: 'none' }} /><div style={{ minWidth: 0 }}><Text size="sm" fw={500} truncate>{a.client}</Text><Text size="xs" c="dimmed">{a.barber}</Text></div></Group>
            <Badge size="xs" variant="light" color={STATUS[a.status]?.[1]} style={{ flex: 'none' }}>{STATUS[a.status]?.[0]}</Badge></Group>)}</Stack>
            : <Text size="sm" c="dimmed">Nada mais na agenda de hoje.</Text>}
          <Button variant="subtle" size="xs" mt="xs" onClick={() => go('agenda')}>Abrir a agenda</Button>
        </Paper>
        <Paper withBorder p="md">
          <Group gap={6} mb="xs"><Percent size={18} /><Title order={5}>Hoje por barbeiro</Title></Group>
          {d.byBarber.length ? <Stack gap={8}>{d.byBarber.map(b => <Group key={b.barberId} justify="space-between" wrap="nowrap">
            <div><Text size="sm" fw={600}>{b.name}</Text><Text size="xs" c="dimmed">{b.services} serviço(s){b.products ? ` · ${b.products} produto(s)` : ''}</Text></div>
            <div style={{ textAlign: 'right' }}><Text size="sm" className="mono">{brl(b.revenueCents)}</Text>{b.commissionCents !== undefined && <Text size="xs" c="dimmed">comissão {brl(b.commissionCents)}</Text>}</div>
          </Group>)}</Stack>
            : <Text size="sm" c="dimmed">Nenhuma comanda fechada ainda.</Text>}
          {d.byMethod.length > 0 && <Group gap={6} mt="sm">{d.byMethod.map(m => <Badge key={m.method} variant="light" color="gray">{m.label} {brl(m.amountCents)}</Badge>)}</Group>}
        </Paper>
        <Paper withBorder p="md">
          <Group gap={6} mb="xs"><Package size={18} /><Title order={5}>Estoque para repor</Title></Group>
          {d.lowStock.length ? <Stack gap={4}>{d.lowStock.slice(0, 6).map(p => <Group key={p.id} justify="space-between"><Text size="sm">{p.name}</Text>
            <Badge size="sm" variant="light" color={p.status === 'empty' ? 'red' : 'orange'}>{p.balance} / mín. {p.minStock}</Badge></Group>)}</Stack>
            : <Text size="sm" c="dimmed">Tudo acima do mínimo.</Text>}
          {can('stock:read') && <Button variant="subtle" size="xs" mt="xs" leftSection={<Banknote size={14} />} onClick={() => go('estoque')}>Abrir o estoque</Button>}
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
