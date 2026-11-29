import { useState, useEffect, useRef } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, Textarea, Switch, Alert, ScrollArea, ActionIcon, Tooltip, FileButton, SegmentedControl } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { UserPlus, Search, MessageCircle, Upload, FileSpreadsheet, Contact, Cake } from 'lucide-react';
import { DateField } from '../kit/datetime.jsx';
import { api, commandId } from '../api.js';
import { PageHeader, ActiveBadge } from '../kit/fields.jsx';
import { ExportButton } from '../kit/export.jsx';
import { Aniversariantes } from './Aniversariantes.jsx';

const EMPTY = { name: '', phone: '', email: '', birthdate: '', notes: '', active: true };
const PAGE = 30;

/** Planilhas do Excel em português costumam vir em Windows-1252; tenta UTF-8 primeiro. */
async function readText(file) {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

export function Clients({ tab, go, canExport }) {
  const view = tab === 'aniversariantes' ? 'birthdays' : 'list';
  const [q, setQ] = useState(''), [debounced] = useDebouncedValue(q, 200), [show, setShow] = useState('active');
  const [data, setData] = useState({ items: [], total: 0 }), [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState(null), [f, setF] = useState(EMPTY), [dupWarn, setDupWarn] = useState('');
  const [imp, setImp] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const searchRef = useRef(null), seq = useRef(0);

  async function load(offset = 0) {
    const mine = ++seq.current; setLoading(true);
    try {
      const r = await api(`/api/clients?q=${encodeURIComponent(debounced)}&limit=${PAGE}&offset=${offset}${show === 'all' ? '&inactive=1' : ''}`);
      if (mine !== seq.current) return; // ignora respostas de buscas antigas
      setData(d => offset ? { items: [...d.items, ...r.items], total: r.total } : r);
    } catch (e) { setError(e.message); } finally { if (mine === seq.current) setLoading(false); }
  }
  useEffect(() => { load(0); }, [debounced, show]);
  useEffect(() => { searchRef.current?.focus(); }, []);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  function open(row) {
    setError(''); setDupWarn(''); setEdit(row ?? 'new');
    // Se a busca foi por número, já começa com ele no celular.
    const typedPhone = /^[\d\s()+-]{8,}$/.test(q) ? q : '';
    setF(row ? { name: row.name, phone: row.phone, email: row.email, birthdate: row.birthdate, notes: row.notes, active: row.active } : { ...EMPTY, name: typedPhone ? '' : q, phone: typedPhone });
  }
  async function save(e, allowDuplicatePhone = false) {
    e?.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const body = { commandId: commandId(), ...f, allowDuplicatePhone };
    try {
      const saved = edit === 'new' ? await api('/api/clients', { method: 'POST', body }) : await api(`/api/clients/${edit.id}`, { method: 'PATCH', body: { ...body, revision: edit.revision } });
      notifications.show({ color: 'teal', message: `${saved.name} salvo` }); setEdit(null); load(0);
    } catch (err) {
      if (err.code === 'PHONE_TAKEN') setDupWarn(err.message); else setError(err.message);
    } finally { setBusy(false); }
  }

  async function pickFile(file) {
    if (!file) return;
    setError(''); setBusy(true);
    try {
      const csv = await readText(file);
      const preview = await api('/api/clients/import', { method: 'POST', body: { commandId: commandId(), csv, dryRun: true } });
      setImp({ fileName: file.name, csv, preview });
    } catch (err) { notifications.show({ color: 'red', message: err.message }); } finally { setBusy(false); }
  }
  async function runImport() {
    if (busy) return; setBusy(true);
    try {
      const r = await api('/api/clients/import', { method: 'POST', body: { commandId: commandId(), csv: imp.csv, dryRun: false } });
      notifications.show({ color: 'teal', message: `${r.summary.ok} clientes importados` }); setImp(null); load(0);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  const STATUS = { ok: ['teal', 'entra'], duplicate: ['orange', 'já existe'], error: ['red', 'erro'] };

  return <Stack gap="lg">
    <PageHeader icon={Contact} title="Clientes" text="Para cadastrar basta nome e celular. A busca aceita nome sem acento ou parte do número.">
      {canExport && <ExportButton id="cli-export" dataset="clientes" />}
      <FileButton onChange={pickFile} accept=".csv,text/csv">{p => <Button {...p} id="cli-import" variant="default" leftSection={<Upload size={18} />} loading={busy && !edit}>Importar planilha</Button>}</FileButton>
      <Button id="cli-new" leftSection={<UserPlus size={18} />} onClick={() => open(null)}>Novo cliente</Button>
    </PageHeader>
    <SegmentedControl id="cli-tab" w="fit-content" value={view} onChange={v => go(v === 'birthdays' ? 'clients/aniversariantes' : 'clients')}
      data={[{ value: 'list', label: 'Todos os clientes' }, { value: 'birthdays', label: <Group gap={6} wrap="nowrap"><Cake size={15} />Aniversariantes</Group> }]} />
    {view === 'birthdays' ? <Aniversariantes go={go} /> : <>
    <Group>
      <TextInput id="cli-search" ref={searchRef} style={{ flex: 1 }} size="md" leftSection={<Search size={18} />} placeholder="Buscar por nome ou celular" value={q} onChange={e => setQ(e.currentTarget.value)}
        onKeyDown={e => { if (e.key === 'Enter' && data.items.length === 0 && q.trim()) open(null); }} />
      <SegmentedControl value={show} onChange={setShow} data={[{ value: 'active', label: 'Ativos' }, { value: 'all', label: 'Todos' }]} />
    </Group>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="md" miw={640} highlightOnHover>
        <Table.Thead><Table.Tr><Table.Th>Nome</Table.Th><Table.Th>Celular</Table.Th><Table.Th>E-mail</Table.Th><Table.Th>Aniversário</Table.Th><Table.Th w={50} /></Table.Tr></Table.Thead>
        <Table.Tbody>{data.items.map(c => <Table.Tr key={c.id} onClick={() => open(c)} style={{ cursor: 'pointer', opacity: c.active ? 1 : .55 }}>
          <Table.Td fw={500}>{c.name}<ActiveBadge active={c.active} />{c.notes && <Text size="xs" c="dimmed" lineClamp={1}>{c.notes}</Text>}</Table.Td>
          <Table.Td className="mono">{c.phone || '—'}</Table.Td>
          <Table.Td>{c.email || '—'}</Table.Td>
          <Table.Td>{c.birthdate ? c.birthdate.slice(8, 10) + '/' + c.birthdate.slice(5, 7) : '—'}</Table.Td>
          <Table.Td onClick={e => e.stopPropagation()}>{c.whatsapp && <Tooltip label="Abrir conversa no WhatsApp"><ActionIcon component="a" href={c.whatsapp} target="_blank" rel="noreferrer" variant="subtle" color="teal" aria-label={`WhatsApp de ${c.name}`}><MessageCircle size={18} /></ActionIcon></Tooltip>}</Table.Td>
        </Table.Tr>)}</Table.Tbody>
      </Table>
      {!loading && data.items.length === 0 && <Stack align="center" p="xl" gap="xs">
        <Text c="dimmed">{q ? `Ninguém encontrado para "${q}".` : 'Nenhum cliente ainda.'}</Text>
        <Button variant="light" onClick={() => open(null)}>{q ? 'Cadastrar agora (Enter)' : 'Cadastrar o primeiro'}</Button>
      </Stack>}
    </ScrollArea></Paper>
    <Group justify="space-between">
      <Text size="sm" c="dimmed">{data.total} cliente(s){q && ' encontrados'}</Text>
      {data.items.length < data.total && <Button variant="subtle" onClick={() => load(data.items.length)} loading={loading}>Carregar mais</Button>}
    </Group>
    </>}

    <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Novo cliente' : 'Editar cliente'} centered size="lg">
      <Stack component="form" onSubmit={save}>
        <Group grow align="flex-start">
          <TextInput id="cli-name" label="Nome" placeholder="João da Silva" value={f.name} onChange={e => set('name', e.currentTarget.value)} required data-autofocus />
          <TextInput id="cli-phone" label="Celular" placeholder="(31) 98888-0000" value={f.phone} onChange={e => { set('phone', e.currentTarget.value); setDupWarn(''); }} />
        </Group>
        <Group grow align="flex-start">
          <TextInput id="cli-email" label="E-mail" type="email" placeholder="opcional" value={f.email} onChange={e => set('email', e.currentTarget.value)} />
          <DateField id="cli-birth" label="Nascimento" defaultLevel="decade" clearable value={f.birthdate} onChange={v => set('birthdate', v)} />
        </Group>
        <Textarea id="cli-notes" label="Observações" placeholder="Corte que gosta, alergias, preferências…" autosize minRows={2} maxLength={1000} value={f.notes} onChange={e => set('notes', e.currentTarget.value)} />
        {edit !== 'new' && <Switch label="Ativo" checked={f.active} onChange={e => set('active', e.currentTarget.checked)} />}
        {dupWarn && <Alert color="orange" variant="light" title="Celular repetido">{dupWarn}
          <Group mt="xs"><Button size="xs" color="orange" onClick={() => save(null, true)} loading={busy}>É outra pessoa, salvar mesmo assim</Button></Group></Alert>}
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setEdit(null)}>Cancelar</Button><Button id="cli-save" type="submit" loading={busy} disabled={!!dupWarn}>Salvar</Button></Group>
      </Stack>
    </Modal>

    <Modal opened={!!imp} onClose={() => setImp(null)} title="Importar clientes" centered size="xl">
      {imp && <Stack>
        <Group gap="xs"><FileSpreadsheet size={18} /><Text fw={500}>{imp.fileName}</Text></Group>
        <Group gap="sm">
          <Badge color="teal" size="lg" variant="light">{imp.preview.summary.ok} entram</Badge>
          <Badge color="orange" size="lg" variant="light">{imp.preview.summary.duplicate} já existem</Badge>
          <Badge color="red" size="lg" variant="light">{imp.preview.summary.error} com erro</Badge>
        </Group>
        <Text size="sm" c="dimmed">Esta é só a prévia: nada foi gravado ainda. Linhas repetidas ou com erro ficam de fora.</Text>
        <ScrollArea h={320}><Table verticalSpacing={4} stickyHeader>
          <Table.Thead><Table.Tr><Table.Th>Linha</Table.Th><Table.Th>Nome</Table.Th><Table.Th>Celular</Table.Th><Table.Th>Situação</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{imp.preview.rows.map(r => <Table.Tr key={r.line}>
            <Table.Td c="dimmed">{r.line}</Table.Td><Table.Td>{r.name || '—'}</Table.Td><Table.Td className="mono">{r.phone || '—'}</Table.Td>
            <Table.Td><Badge size="sm" variant="light" color={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge>{r.message && <Text span size="xs" c="dimmed" ml={6}>{r.message}</Text>}</Table.Td>
          </Table.Tr>)}</Table.Tbody>
        </Table></ScrollArea>
        {error && <Alert color="red" variant="light">{error}</Alert>}
        <Group justify="flex-end"><Button variant="default" onClick={() => setImp(null)}>Cancelar</Button>
          <Button id="cli-import-run" onClick={runImport} loading={busy} disabled={imp.preview.summary.ok === 0}>Importar {imp.preview.summary.ok} clientes</Button></Group>
      </Stack>}
    </Modal>
  </Stack>;
}
