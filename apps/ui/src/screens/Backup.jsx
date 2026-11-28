import { useState } from 'react';
import { Paper, Title, Text, Table, Button, Group, Stack, Badge, Alert, ScrollArea, Code } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { DatabaseBackup } from 'lucide-react';
import { api, fmtBytes } from '../api.js';

const KIND = { daily: ['Diário', 'artisys'], manual: ['Manual', 'teal'], 'pre-migration': ['Antes de atualizar', 'gray'] };
const whenFromName = f => { const m = f.match(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '—'; };

export function Backup({ backup, reload }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (busy) return; setBusy(true);
    try { const r = await api('/api/backups', { method: 'POST' }); notifications.show({ color: 'teal', title: 'Backup feito', message: r.fileName }); await reload(); }
    catch (e) { notifications.show({ color: 'red', message: e.message }); } finally { setBusy(false); }
  }
  const items = backup?.items ?? [];
  return <Stack gap="lg">
    <Group justify="space-between" align="flex-end">
      <div><Title order={2}>Backup</Title><Text c="dimmed">Um backup diário é feito sozinho ao abrir o sistema. Cada cópia é conferida antes de ser guardada.</Text></div>
      <Button leftSection={<DatabaseBackup size={18} />} loading={busy} onClick={run}>Fazer backup agora</Button>
    </Group>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={520}>
        <Table.Thead><Table.Tr><Table.Th>Quando</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Arquivo</Table.Th><Table.Th ta="right">Tamanho</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{items.map(b => <Table.Tr key={b.fileName}>
          <Table.Td style={{ whiteSpace: 'nowrap' }}>{whenFromName(b.fileName)}</Table.Td>
          <Table.Td><Badge variant="light" color={KIND[b.kind][1]}>{KIND[b.kind][0]}</Badge></Table.Td>
          <Table.Td className="mono">{b.fileName}</Table.Td>
          <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{fmtBytes(b.bytes)}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {!items.length && <Text p="md" c="dimmed">Nenhum backup ainda. Clique em “Fazer backup agora”.</Text>}
    </ScrollArea></Paper>
    <Alert variant="light" color="gray" title="Como restaurar">
      Restaurar troca todos os dados atuais pelos do backup, por isso é feito com o sistema fechado. O banco atual é guardado antes da troca. Na próxima versão isso vira um botão; por enquanto, peça ao suporte ou rode <Code>node apps/server/src/restore.mjs --offline &lt;backup.db&gt; &lt;barbearia.db&gt;</Code>.
    </Alert>
  </Stack>;
}
