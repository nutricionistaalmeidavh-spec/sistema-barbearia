import { ScrollText } from 'lucide-react';
import { useState, useEffect } from 'react';
import { Paper, Title, Text, Table, Button, Stack, ScrollArea } from '@mantine/core';
import { PageHeader } from '../kit/ui.jsx';
import { api, fmtDateTime } from '../api.js';

const LABEL = { FIRST_ACCESS: 'Primeiro acesso', OPERATOR_CREATED: 'Usuário criado', OPERATOR_ENABLED: 'Usuário reativado', OPERATOR_DISABLED: 'Usuário desativado', SETTINGS_UPDATED: 'Configurações alteradas', BACKUP_CREATED: 'Backup manual' };
const FIELD = { display_name: 'nome', phone: 'telefone', slot_minutes: 'intervalo da grade', buffer_minutes: 'intervalo entre atendimentos', max_discount_pct: 'desconto máximo', backup_keep_daily: 'backups guardados' };
const detail = r => r.action === 'SETTINGS_UPDATED' ? Object.entries(r.payload).map(([k, v]) => `${FIELD[k] ?? k}: ${v ?? '—'}`).join(' · ')
  : r.payload.username ? `${r.payload.username}${r.payload.role ? ' (' + r.payload.role + ')' : ''}` : r.payload.fileName ?? '';

export function Audit() {
  const [rows, setRows] = useState([]), [next, setNext] = useState(null), [loading, setLoading] = useState(true);
  const load = async before => { setLoading(true); const r = await api('/api/audit?limit=50' + (before ? '&before=' + encodeURIComponent(before) : '')); setRows(p => before ? [...p, ...r.items] : r.items); setNext(r.next); setLoading(false); };
  useEffect(() => { load(); }, []);
  return <Stack gap="lg">
    <PageHeader icon={ScrollText} title="Auditoria" text="Quem fez o quê e quando. Não pode ser editada nem apagada." />
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={620}>
        <Table.Thead><Table.Tr><Table.Th>Quando</Table.Th><Table.Th>Quem</Table.Th><Table.Th>O quê</Table.Th><Table.Th>Detalhe</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{rows.map(r => <Table.Tr key={r.id}><Table.Td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(r.createdAt)}</Table.Td><Table.Td>{r.actor}</Table.Td><Table.Td fw={500}>{LABEL[r.action] ?? r.action}</Table.Td><Table.Td c="dimmed">{detail(r)}</Table.Td></Table.Tr>)}</Table.Tbody>
      </Table>
      {!loading && !rows.length && <Text p="md" c="dimmed">Nada registrado ainda.</Text>}
    </ScrollArea></Paper>
    {next && <Button variant="default" loading={loading} onClick={() => load(next)} style={{ alignSelf: 'center' }}>Carregar mais</Button>}
  </Stack>;
}
