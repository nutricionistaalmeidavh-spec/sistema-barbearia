import { Paper, Title, Text, Stack, Group, Badge, Alert, Button, SimpleGrid, ThemeIcon, List } from '@mantine/core';
import { CalendarDays, ReceiptText, Users, Wallet, Percent, Package, ShieldCheck } from 'lucide-react';
import { fmtDateTime } from '../api.js';

const ROADMAP = [
  { icon: ShieldCheck, name: 'Fundação', text: 'Primeiro acesso, perfis, auditoria, configurações e backup', done: true },
  { icon: Users, name: 'Cadastros', text: 'Barbeiros, jornadas, serviços, produtos e clientes', done: true },
  { icon: CalendarDays, name: 'Agenda', text: 'Um quadro por barbeiro, arrastar para remarcar, fila de espera', done: true },
  { icon: ReceiptText, name: 'Comanda e caixa', text: 'Fechar conta, pagamento dividido, abertura e fechamento de caixa', done: true },
  { icon: Percent, name: 'Comissões', text: 'Cálculo automático, vales e fechamento do período' },
  { icon: Package, name: 'Estoque e relatórios', text: 'Baixa na venda, alerta de mínimo, painel do dia' },
];

export function Home({ user, settings, backup, go, can }) {
  const stale = backup && (!backup.lastBackupAt || Date.now() - new Date(backup.lastBackupAt) > 2 * 864e5);
  return <Stack gap="lg">
    <div><Title order={2}>Olá, {user.displayName.split(' ')[0]}</Title><Text c="dimmed">{settings?.displayName} · dados guardados só neste computador</Text></div>
    {can('backup:manage') && stale && <Alert color="orange" variant="light" title="Backup atrasado">
      {backup.lastBackupAt ? `O último backup foi em ${fmtDateTime(backup.lastBackupAt)}.` : 'Ainda não há nenhum backup.'} <Button size="xs" variant="subtle" onClick={() => go('backup')}>Fazer agora</Button>
    </Alert>}
    <Paper p="lg" withBorder>
      <Group justify="space-between" mb="sm"><Title order={4}>O que já funciona e o que vem a seguir</Title><Badge variant="light">Versão 0.4</Badge></Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
        {ROADMAP.map(r => <Group key={r.name} align="flex-start" wrap="nowrap" gap="sm">
          <ThemeIcon variant={r.done ? 'filled' : 'light'} color={r.done ? 'artisys' : 'gray'} size={38} radius="md"><r.icon size={20} /></ThemeIcon>
          <div><Group gap={6}><Text fw={600}>{r.name}</Text>{r.done ? <Badge size="xs" color="teal">pronto</Badge> : <Badge size="xs" color="gray" variant="light">próximo</Badge>}</Group><Text size="sm" c="dimmed">{r.text}</Text></div>
        </Group>)}
      </SimpleGrid>
    </Paper>
    {can('operators:manage') && <Paper p="lg" withBorder>
      <Title order={4} mb="xs">Primeiros passos</Title>
      <List spacing="xs" size="sm">
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('settings')}>Conferir as configurações</Button> (intervalo da agenda, desconto máximo)</List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('services')}>Cadastrar os serviços e combos</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('barbers')}>Cadastrar os barbeiros e as jornadas</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('clients')}>Importar a planilha de clientes</Button> (CSV do Excel)</List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('users')}>Criar o usuário da recepção</Button></List.Item>
        <List.Item><Button variant="subtle" size="compact-sm" onClick={() => go('backup')}>Fazer o primeiro backup manual</Button></List.Item>
      </List>
    </Paper>}
  </Stack>;
}
