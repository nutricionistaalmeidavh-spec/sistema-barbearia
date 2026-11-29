import { useState } from 'react';
import { Paper, Title, Text, Table, Button, Group, Stack, Badge, Alert, ScrollArea, Modal, PasswordInput, List } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { DatabaseBackup, History, RotateCcw } from 'lucide-react';
import { PageHeader } from '../kit/ui.jsx';
import { api, fmtBytes, fmtDateTime } from '../api.js';

const KIND = { daily: ['Diário', 'artisys'], manual: ['Manual', 'teal'], 'pre-migration': ['Antes de atualizar', 'gray'], 'pre-restore': ['Antes de restaurar', 'orange'] };
const desktop = () => !!window.nexusDesktop?.relaunch;

export function Backup({ backup, reload }) {
  const [busy, setBusy] = useState(false), [pick, setPick] = useState(null), [restarting, setRestarting] = useState(false);
  async function run() {
    if (busy) return; setBusy(true);
    try { const r = await api('/api/backups', { method: 'POST' }); notifications.show({ color: 'teal', title: 'Backup feito', message: r.fileName }); await reload(); }
    catch (e) { notifications.show({ color: 'red', message: e.message }); } finally { setBusy(false); }
  }
  async function restore() {
    setPick({ ...pick, busy: true, error: '' });
    try {
      await api('/api/backups/restore', { method: 'POST', body: { fileName: pick.b.fileName, password: pick.password } });
      setPick(null); await reload();
      if (desktop()) { setRestarting(true); setTimeout(() => window.nexusDesktop.relaunch(), 1200); }
    } catch (e) { setPick(p => ({ ...p, busy: false, error: e.message })); }
  }
  const cancel = async () => { await api('/api/backups/restore', { method: 'DELETE' }); await reload(); notifications.show({ message: 'Restauração cancelada. Nada mudou.' }); };
  const items = backup?.items ?? [], pending = backup?.pendingRestore, last = backup?.lastRestore;
  return <Stack gap="lg">
    <Group justify="space-between" align="flex-end">
      <PageHeader icon={DatabaseBackup} title="Backup" text="Um backup diário é feito sozinho ao abrir o sistema. Cada cópia é conferida antes de ser guardada." />
      <Button leftSection={<DatabaseBackup size={18} />} loading={busy} onClick={run}>Fazer backup agora</Button>
    </Group>

    {restarting && <Alert color="artisys" variant="filled" title="Reiniciando o Nexus Barber">Trocando os dados pelo backup escolhido. Volta em alguns segundos.</Alert>}
    {pending && !restarting && <Alert id="bk-pending" color="orange" variant="light" title="Restauração marcada">
      O backup de <b>{fmtDateTime(pending.createdAt ?? pending.requestedAt)}</b> ({pending.fileName}) entra no lugar dos dados atuais quando o sistema for reaberto.
      <Group mt="xs" gap="xs">{desktop() ? <Button size="xs" color="orange" onClick={() => { setRestarting(true); window.nexusDesktop.relaunch(); }}>Reiniciar agora</Button> : <Text size="sm" fw={600}>Feche e abra o Nexus Barber para concluir.</Text>}
        <Button size="xs" variant="subtle" color="gray" onClick={cancel}>Cancelar a restauração</Button></Group>
    </Alert>}
    {last && <Alert id="bk-last" color={last.ok ? 'teal' : 'red'} variant="light" title={last.ok ? 'Backup restaurado' : 'A restauração não foi feita'}>
      {last.ok ? <>Os dados agora são os do backup <b>{last.fileName}</b>, pedido por {last.requestedByName}. Os dados que estavam antes foram guardados como “Antes de restaurar” na lista abaixo: dá para voltar.</>
        : <>{last.error}. Os dados continuam os mesmos de antes.</>}
    </Alert>}

    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={720}>
        <Table.Thead><Table.Tr><Table.Th>Quando</Table.Th><Table.Th>Tipo</Table.Th><Table.Th>Arquivo</Table.Th><Table.Th ta="right">Tamanho</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{items.map(b => <Table.Tr key={b.fileName}>
          <Table.Td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(b.createdAt)}</Table.Td>
          <Table.Td><Badge variant="light" color={KIND[b.kind][1]}>{KIND[b.kind][0]}</Badge></Table.Td>
          <Table.Td className="mono" fz="sm">{b.fileName}</Table.Td>
          <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{fmtBytes(b.bytes)}</Table.Td>
          <Table.Td ta="right"><Button size="compact-sm" variant="subtle" color="gray" className="bk-restore" leftSection={<RotateCcw size={14} />} onClick={() => setPick({ b, password: '', error: '' })}>Restaurar</Button></Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {!items.length && <Text p="md" c="dimmed">Nenhum backup ainda. Clique em “Fazer backup agora”.</Text>}
    </ScrollArea></Paper>

    <Modal opened={!!pick} onClose={() => setPick(null)} title={<Group gap={8}><History size={18} /><Text fw={700}>Restaurar backup</Text></Group>} centered>
      {pick && <Stack>
        <Alert color="orange" variant="light">Todos os dados atuais (agenda, comandas, caixa, cadastros) serão trocados pelos do backup de <b>{fmtDateTime(pick.b.createdAt)}</b>. O que foi lançado depois disso some da tela.</Alert>
        <List size="sm" spacing={4}>
          <List.Item>Antes da troca, o sistema confere se o backup está inteiro.</List.Item>
          <List.Item>Os dados de agora ficam guardados como “Antes de restaurar”: dá para desfazer.</List.Item>
          <List.Item>O Nexus Barber reinicia para fazer a troca com o banco fechado.</List.Item>
        </List>
        <PasswordInput id="bk-pass" label="Sua senha de administrador" value={pick.password} onChange={e => setPick({ ...pick, password: e.currentTarget.value })} data-autofocus />
        {pick.error && <Alert color="red" variant="light">{pick.error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setPick(null)}>Voltar</Button>
          <Button id="bk-confirm" color="orange" loading={pick.busy} disabled={!pick.password} onClick={restore}>Restaurar e reiniciar</Button></Group>
      </Stack>}
    </Modal>
  </Stack>;
}
