import { useState, useEffect } from 'react';
import { Paper, Title, Text, Stack, Group, Badge, Button, Textarea, Alert, TextInput, CopyButton, Code, Progress, SimpleGrid } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { BadgeCheck, Copy, Check, RefreshCw, KeyRound, Download, Info } from 'lucide-react';
import { PageHeader } from '../kit/ui.jsx';
import { api, fmtDateTime } from '../api.js';

const MODE = { free: ['Edição livre', 'teal'], licensed: ['Licenciado', 'teal'], trial: ['Período de teste', 'artisys'], 'trial-over': ['Teste encerrado', 'red'], expired: ['Licença vencida', 'red'], inactive: ['Falta ativar', 'red'] };
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('pt-BR') : 'sem vencimento';

/** Estado da atualização automática, vindo do Electron. No navegador fica desligado. */
export function useUpdate() {
  const [u, setU] = useState(null);
  useEffect(() => {
    const d = window.nexusDesktop; if (!d?.onUpdate) return;
    d.updateState().then(setU); return d.onUpdate(s => setU(prev => ({ ...prev, ...s })));
  }, []);
  return u;
}

export function UpdateCard({ update }) {
  if (!window.nexusDesktop?.checkUpdate) return <Text size="sm" c="dimmed">As atualizações automáticas funcionam no aplicativo instalado.</Text>;
  const s = update?.status;
  return <Stack gap="xs">
    {s === 'disabled' && <Text size="sm" c="dimmed">{update.reason === 'dev' ? 'Desligada no modo de desenvolvimento.' : 'Esta edição recebe as versões novas pela ArtiSys.'}</Text>}
    {s === 'checking' && <Text size="sm">Procurando versão nova…</Text>}
    {s === 'current' && <Text size="sm">Você está na versão mais nova. Última conferência: {fmtDateTime(update.checkedAt)}.</Text>}
    {s === 'available' && <Text size="sm">A versão {update.version} está disponível.</Text>}
    {s === 'downloading' && <><Text size="sm">Baixando a versão {update.version}…</Text><Progress value={update.percent ?? 0} /></>}
    {s === 'ready' && <Alert color="teal" variant="light" title={`Versão ${update.version} pronta`}>Clique no botão para instalar. Antes de atualizar, o banco é copiado.</Alert>}
    {s === 'error' && <Text size="sm" c="orange.8">Não deu para conferir agora (sem internet?). O sistema tenta de novo sozinho.</Text>}
    <Group gap="xs">
      {s === 'ready' ? <Button id="up-install" leftSection={<Download size={16} />} onClick={() => window.nexusDesktop.installUpdate()}>Reiniciar e atualizar agora</Button>
        : s === 'available' ? <Button id="up-download" leftSection={<Download size={16} />} onClick={() => window.nexusDesktop.downloadUpdate()}>Baixar atualização</Button>
        : s !== 'disabled' && <Button variant="default" leftSection={<RefreshCw size={16} />} loading={s === 'checking'} onClick={() => window.nexusDesktop.checkUpdate()}>Procurar atualização</Button>}
    </Group>
  </Stack>;
}

export function Sobre({ license, reloadLicense, canEdit, update }) {
  const [email, setEmail] = useState(''), [code, setCode] = useState('');
  const [token, setToken] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!license) return null;
  const central = license.activation === 'central';
  const [label, color] = MODE[license.mode];
  async function activate() {
    setBusy(true); setError('');
    try { await api('/api/license', { method: 'POST', body: central ? { email, code } : { token } }); setToken(''); setCode(''); await reloadLicense(); notifications.show({ color: 'teal', message: 'Licença ativada. Obrigado!' }); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <Stack gap="lg">
    <PageHeader icon={Info} title="Sobre e licença" text="Versão do sistema, licença desta instalação e atualizações." />
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Paper withBorder p="lg"><Stack gap="xs">
        <Group justify="space-between"><Title order={4}>Nexus Barber {license.version}</Title><Badge size="lg" variant="light" color={color}>{label}</Badge></Group>
        {license.mode === 'free' && <Text size="sm">Edição livre, sem limite de uso. Código aberto (MIT).</Text>}
        {license.mode === 'licensed' && <Text size="sm">Licenciado para <b>{license.customer}</b> · {license.expiresAt ? `válida até ${fmtDate(license.expiresAt)}` : 'licença vitalícia'}.</Text>}
        {license.mode === 'trial' && <Text size="sm">Faltam <b>{license.daysLeft} dia(s)</b> de teste (até {fmtDate(license.trialEndsAt)}). Tudo funciona normalmente até lá.</Text>}
        {license.message && <Alert color="red" variant="light">{license.message} Enquanto isso, dá para consultar tudo e fazer backup.</Alert>}
        {license.support && <Text size="sm" c="dimmed">Suporte {license.vendor}: {license.support}</Text>}
        <Title order={5} mt="sm">Atualizações</Title>
        <UpdateCard update={update} />
      </Stack></Paper>
      {central && license.mode !== 'licensed' && <Paper withBorder p="lg"><Stack gap="sm">
        <Group gap={8}><KeyRound size={18} /><Title order={4}>Ativar a licença</Title></Group>
        <Text size="sm">Use o e-mail da compra e o código que a {license.vendor} enviou para ele. Só esta etapa precisa de internet.</Text>
        {canEdit ? <form onSubmit={e => { e.preventDefault(); activate(); }}><Stack gap="sm">
          <TextInput id="lic-email" type="email" label="E-mail da compra" value={email} onChange={e => setEmail(e.currentTarget.value)} />
          <TextInput id="lic-otp" label="Código de 6 números" inputMode="numeric" maxLength={7} value={code} onChange={e => setCode(e.currentTarget.value)} />
          {error && <Alert color="red" variant="light">{error}</Alert>}
          <Group justify="flex-end"><Button type="submit" id="lic-activate" leftSection={<BadgeCheck size={16} />} loading={busy} disabled={!email.trim() || !code.trim()}>Ativar</Button></Group>
          <Text size="xs" c="dimmed">O código vale por 48 horas. Se passou do prazo, responda ao e-mail da {license.vendor} e enviamos outro.</Text>
        </Stack></form> : <Text size="sm" c="dimmed">Só o administrador ativa a licença.</Text>}
      </Stack></Paper>}
      {license.edition === 'commercial' && !central && <Paper withBorder p="lg"><Stack gap="sm">
        <Group gap={8}><KeyRound size={18} /><Title order={4}>Licença</Title></Group>
        <Text size="sm">Envie este código para a {license.vendor} e cole aqui a chave que você receber:</Text>
        <Group gap="xs"><Code id="lic-code" fz="lg" fw={700} px="sm" py={6}>{license.installationCode}</Code>
          <CopyButton value={license.installationCode}>{({ copied, copy }) => <Button size="xs" variant="subtle" leftSection={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy}>{copied ? 'Copiado' : 'Copiar'}</Button>}</CopyButton></Group>
        {canEdit ? <>
          <Textarea id="lic-token" label="Chave de licença" placeholder="eyJsaWNlbnNlSWQiOi…" autosize minRows={3} maxRows={6} value={token} onChange={e => setToken(e.currentTarget.value)} styles={{ input: { fontFamily: 'ui-monospace, monospace', fontSize: 12 } }} />
          {error && <Alert color="red" variant="light">{error}</Alert>}
          <Group justify="flex-end"><Button id="lic-activate" leftSection={<BadgeCheck size={16} />} loading={busy} disabled={!token.trim()} onClick={activate}>{license.mode === 'licensed' ? 'Trocar a chave' : 'Ativar'}</Button></Group>
        </> : <Text size="sm" c="dimmed">Só o administrador ativa a licença.</Text>}
      </Stack></Paper>}
    </SimpleGrid>
  </Stack>;
}
