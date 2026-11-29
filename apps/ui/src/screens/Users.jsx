import { useState, useEffect } from 'react';
import { Paper, Title, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, PasswordInput, Select, Switch, Alert, ScrollArea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { UserPlus, Users as UsersIcon } from 'lucide-react';
import { PageHeader } from '../kit/ui.jsx';
import { api, commandId } from '../api.js';

const ROLE_HELP = { admin: 'Tudo, inclusive configurações e backup', reception: 'Agenda, clientes, comandas e caixa', barber: 'Própria agenda e comissões (V2)' };

export function Users({ me, roles }) {
  const [rows, setRows] = useState(null), [open, setOpen] = useState(false);
  const [f, setF] = useState({ displayName: '', username: '', password: '', role: 'reception' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = () => api('/api/operators').then(setRows).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  async function create(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { await api('/api/operators', { method: 'POST', body: { commandId: commandId(), ...f } }); setOpen(false); setF({ displayName: '', username: '', password: '', role: 'reception' }); notifications.show({ color: 'teal', message: 'Usuário criado' }); load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function toggle(row) {
    try { await api(`/api/operators/${row.id}`, { method: 'PATCH', body: { commandId: commandId(), enabled: !row.enabled } }); load(); }
    catch (err) { notifications.show({ color: 'red', message: err.message }); }
  }
  return <Stack gap="lg">
    <Group justify="space-between" align="flex-end">
      <PageHeader icon={UsersIcon} title="Usuários" text="Quem pode entrar no sistema e o que cada um pode fazer." />
      <Button leftSection={<UserPlus size={18} />} onClick={() => { setError(''); setOpen(true); }}>Novo usuário</Button>
    </Group>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={560}>
        <Table.Thead><Table.Tr><Table.Th>Nome</Table.Th><Table.Th>Usuário</Table.Th><Table.Th>Perfil</Table.Th><Table.Th>Ativo</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{(rows ?? []).map(r => <Table.Tr key={r.id}>
          <Table.Td fw={500}>{r.displayName}{r.id === me.id && <Badge ml="xs" size="xs" variant="light">você</Badge>}</Table.Td>
          <Table.Td className="mono">{r.username}</Table.Td>
          <Table.Td><Badge variant="light" color={r.role === 'admin' ? 'artisys' : r.role === 'reception' ? 'teal' : 'barber'}>{roles[r.role]}</Badge></Table.Td>
          <Table.Td><Switch checked={r.enabled} onChange={() => toggle(r)} disabled={r.id === me.id} aria-label={`Ativar ${r.displayName}`} /></Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {rows === null && <Text p="md" c="dimmed">Carregando…</Text>}
    </ScrollArea></Paper>
    <Modal opened={open} onClose={() => setOpen(false)} title="Novo usuário" centered>
      <Stack component="form" onSubmit={create}>
        <TextInput id="u-name" label="Nome" placeholder="Ana Souza" value={f.displayName} onChange={e => setF({ ...f, displayName: e.currentTarget.value })} required data-autofocus />
        <TextInput id="u-user" label="Usuário" placeholder="ana" value={f.username} onChange={e => setF({ ...f, username: e.currentTarget.value })} required />
        <PasswordInput id="u-pass" label="Senha inicial" description="Mínimo de 12 caracteres" value={f.password} onChange={e => setF({ ...f, password: e.currentTarget.value })} required />
        <Select id="u-role" label="Perfil" description={ROLE_HELP[f.role]} data={Object.entries(roles).map(([value, label]) => ({ value, label }))} value={f.role} onChange={v => setF({ ...f, role: v })} allowDeselect={false} />
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setOpen(false)}>Cancelar</Button><Button type="submit" loading={busy}>Criar</Button></Group>
      </Stack>
    </Modal>
  </Stack>;
}
