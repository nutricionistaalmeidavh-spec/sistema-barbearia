import { useState, useEffect } from 'react';
import { Paper, Group, Text, Badge, Stack, Table, SegmentedControl, Select, ScrollArea, Button, Avatar } from '@mantine/core';
import { Cake, MessageCircle, PartyPopper } from 'lucide-react';
import { api, fmtDateTime } from '../api.js';
import { Empty } from '../kit/ui.jsx';

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const ddmm = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const whenLabel = b => b.isToday ? 'Hoje' : b.inDays === 1 ? 'Amanhã' : b.inDays != null ? `em ${b.inDays} dias` : null;

/** Aniversariantes: hoje, próximos 7 dias ou o mês. O WhatsApp abre com a mensagem pronta; nada é enviado sozinho. */
export function Aniversariantes({ go }) {
  const [scope, setScope] = useState('week'), [month, setMonth] = useState(String(new Date().getMonth() + 1)), [r, setR] = useState(null);
  useEffect(() => { api(scope === 'month' ? `/api/clients/birthdays?month=${month}` : `/api/clients/birthdays?days=${scope === 'today' ? 0 : 7}`).then(setR); }, [scope, month]);
  if (!r) return null;
  return <Stack gap="md">
    <Group justify="space-between">
      <Group>
        <SegmentedControl id="bd-scope" value={scope} onChange={setScope} data={[{ value: 'today', label: 'Hoje' }, { value: 'week', label: 'Próximos 7 dias' }, { value: 'month', label: 'Mês' }]} />
        {scope === 'month' && <Select id="bd-month" w={150} data={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} value={month} onChange={setMonth} allowDeselect={false} />}
      </Group>
      <Text size="sm" c="dimmed">{r.items.length} aniversariante(s)</Text>
    </Group>
    <Paper withBorder>{r.items.length ? <ScrollArea><Table verticalSpacing="sm" miw={600}>
      <Table.Thead><Table.Tr><Table.Th>Dia</Table.Th><Table.Th>Cliente</Table.Th><Table.Th>Celular</Table.Th><Table.Th>Faz</Table.Th><Table.Th>Última visita</Table.Th><Table.Th w={170} /></Table.Tr></Table.Thead>
      <Table.Tbody>{r.items.map(b => <Table.Tr key={b.id} className="bd-row" bg={b.isToday ? 'var(--nb-accent-soft)' : undefined}>
        <Table.Td><Group gap={6} wrap="nowrap"><Text fw={700} className="mono">{ddmm(b.date)}</Text>{whenLabel(b) && <Badge size="sm" variant={b.isToday ? 'filled' : 'light'} color={b.isToday ? 'pink' : 'gray'}>{whenLabel(b)}</Badge>}</Group></Table.Td>
        <Table.Td><Group gap={8} wrap="nowrap"><Avatar size={28} radius="xl" name={b.name} color="initials" /><Text size="sm" fw={600}>{b.name}</Text></Group></Table.Td>
        <Table.Td className="mono">{b.phone || '—'}</Table.Td>
        <Table.Td>{b.age} anos</Table.Td>
        <Table.Td><Text size="sm" c="dimmed">{b.lastVisitAt ? fmtDateTime(b.lastVisitAt).split(' ')[0] : 'nunca veio'}</Text></Table.Td>
        <Table.Td>{b.whatsapp ? <Button component="a" href={b.whatsapp} target="_blank" rel="noreferrer" size="xs" variant="light" color="teal" className="bd-wa" leftSection={<MessageCircle size={14} />}>Dar parabéns</Button>
          : <Text size="xs" c="dimmed">sem celular</Text>}</Table.Td>
      </Table.Tr>)}</Table.Tbody></Table></ScrollArea>
      : <Empty icon={Cake} text={scope === 'today' ? 'Ninguém faz aniversário hoje.' : 'Nenhum aniversariante no período. Cadastre a data de nascimento dos clientes.'} />}</Paper>
    <Group gap={6}><PartyPopper size={14} color="#64748b" /><Text size="xs" c="dimmed">Mensagem: “{r.message}” · muda em <Button variant="subtle" size="compact-xs" onClick={() => go('settings')}>Configurações</Button></Text></Group>
  </Stack>;
}
