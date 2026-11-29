import { Settings as SettingsIcon, Smartphone, Wifi } from 'lucide-react';
import QRCode from 'qrcode';
import { useState, useEffect } from 'react';
import { Paper, Title, Text, TextInput, NumberInput, Select, Button, Stack, Group, SimpleGrid, Alert, Switch } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { PageHeader } from '../kit/ui.jsx';
import { api, commandId } from '../api.js';

export function Settings({ settings, onSaved, canEdit }) {
  const [f, setF] = useState(settings);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => setF(settings), [settings]);
  if (!f) return null;
  const set = (k, v) => setF({ ...f, [k]: v });
  const dirty = JSON.stringify(f) !== JSON.stringify(settings);
  async function save(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      const saved = await api('/api/settings', { method: 'PUT', body: { commandId: commandId(), revision: settings.revision, displayName: f.displayName, phone: f.phone, slotMinutes: Number(f.slotMinutes), bufferMinutes: f.bufferMinutes, maxDiscountPct: f.maxDiscountPct, backupKeepDaily: f.backupKeepDaily, defaultCommissionBp: Math.round((Number(f.defaultCommissionBp) || 0)), noShowWarn: Number(f.noShowWarn) || 0, blockNegativeStock: !!f.blockNegativeStock, approvalMode: f.approvalMode } });
      onSaved(saved); notifications.show({ color: 'teal', message: 'Configurações salvas' });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <Stack gap="lg" component="form" onSubmit={save}>
    <PageHeader icon={SettingsIcon} title="Configurações" text="Valem para todo o sistema. Toda alteração fica registrada na auditoria." />
    <Paper p="lg" withBorder><Stack>
      <Title order={4}>Barbearia</Title>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput id="cfg-name" label="Nome" value={f.displayName} onChange={e => set('displayName', e.currentTarget.value)} disabled={!canEdit} required />
        <TextInput id="cfg-phone" label="Telefone / WhatsApp" placeholder="(31) 99999-0000" value={f.phone} onChange={e => set('phone', e.currentTarget.value)} disabled={!canEdit} />
      </SimpleGrid>
      <Title order={4} mt="sm">Agenda</Title>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Select id="cfg-slot" label="Intervalo da grade" data={['5', '10', '15', '20', '30'].map(v => ({ value: v, label: v + ' minutos' }))} value={String(f.slotMinutes)} onChange={v => set('slotMinutes', Number(v))} disabled={!canEdit} allowDeselect={false} />
        <NumberInput id="cfg-noshow" label="Avisar quando o cliente tiver faltado" description="Número de faltas (0 = não avisar)" suffix=" faltas" min={0} max={20} value={f.noShowWarn} onChange={v => set('noShowWarn', Number(v) || 0)} disabled={!canEdit} />
        <Switch id="cfg-negstock" mt="md" label="Bloquear venda de produto sem estoque" description="Desligado: vende e só avisa (o saldo fica negativo)." checked={!!f.blockNegativeStock} onChange={e => set('blockNegativeStock', e.currentTarget.checked)} disabled={!canEdit} />
        <NumberInput id="cfg-buffer" label="Intervalo entre atendimentos" description="Tempo de limpeza, em minutos" min={0} max={60} value={f.bufferMinutes} onChange={v => set('bufferMinutes', Number(v) || 0)} disabled={!canEdit} />
      </SimpleGrid>
      <Title order={4} mt="sm">Comissões</Title>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <NumberInput id="cfg-commission" label="Comissão padrão da barbearia" description="Vale quando o serviço e o barbeiro não têm uma própria" suffix="%" decimalSeparator="," decimalScale={2} min={0} max={100} value={f.defaultCommissionBp / 100} onChange={v => set('defaultCommissionBp', Math.round((Number(v) || 0) * 100))} disabled={!canEdit} />
      </SimpleGrid>
      <Title order={4} mt="sm">Segurança e backup</Title>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <NumberInput id="cfg-discount" label="Desconto máximo sem senha do administrador" suffix="%" min={0} max={100} value={f.maxDiscountPct} onChange={v => set('maxDiscountPct', Number(v) || 0)} disabled={!canEdit} />
        <Select id="cfg-approval" label="Desconto acima do limite e encaixe, sem você por perto" allowDeselect={false} value={f.approvalMode} onChange={v => set('approvalMode', v)} disabled={!canEdit}
          data={[{ value: 'reason', label: 'A recepção libera com um motivo (você vê no Início)' }, { value: 'pin', label: 'Sempre pedir a senha do administrador' }]} />
        <NumberInput id="cfg-keep" label="Backups diários guardados" description="Além de 1 por mês nos últimos 12 meses" min={3} max={365} value={f.backupKeepDaily} onChange={v => set('backupKeepDaily', Number(v) || 3)} disabled={!canEdit} />
      </SimpleGrid>
      {error && <Alert color="red" variant="light">{error}</Alert>}
      {canEdit && <Group justify="flex-end"><Button variant="default" disabled={!dirty || busy} onClick={() => setF(settings)}>Desfazer</Button><Button type="submit" loading={busy} disabled={!dirty}>Salvar</Button></Group>}
    </Stack></Paper>
    {canEdit && <CelularPanel settings={settings} onSaved={onSaved} />}
  </Stack>;
}

/** Celular dos barbeiros pelo Wi-Fi: o dono liga aqui e o barbeiro abre o endereço (ou lê o QR) no celular. */
function CelularPanel({ settings, onSaved }) {
  const [lan, setLan] = useState(null), [qr, setQr] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = () => api('/api/lan').then(setLan).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { (lan?.urls ?? []).forEach(u => QRCode.toDataURL(u, { margin: 1, width: 168, color: { dark: '#0a1f42' } }).then(d => setQr(q => ({ ...q, [u]: d })))); }, [lan]);
  async function toggle(on) {
    setBusy(true); setError('');
    try { onSaved(await api('/api/settings', { method: 'PUT', body: { commandId: commandId(), revision: settings.revision, lanAccess: on } })); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <Paper p="lg" withBorder id="cfg-lan"><Stack>
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <div><Title order={4}><Smartphone size={18} style={{ verticalAlign: -3 }} /> Celular dos barbeiros</Title>
        <Text size="sm" c="dimmed">Cada barbeiro vê a agenda dele e as comissões no próprio celular, conectado ao Wi-Fi da barbearia. Só consulta: pelo celular ninguém marca, recebe ou muda nada, e a recepção e o dono continuam só neste computador.</Text></div>
      <Switch id="cfg-lan-on" size="lg" checked={!!lan?.enabled} onChange={e => toggle(e.currentTarget.checked)} disabled={busy || !lan} aria-label="Ligar o acesso pelo celular" />
    </Group>
    {error && <Alert color="red" variant="light">{error}</Alert>}
    {lan?.enabled && lan.error && <Alert color="red" variant="light">{lan.error} Feche o outro programa que usa essa porta e ligue de novo.</Alert>}
    {lan?.running && (lan.urls.length ? <>
      <Text size="sm"><Wifi size={14} style={{ verticalAlign: -2 }} /> No celular, conectado ao mesmo Wi-Fi, abra o endereço abaixo (ou aponte a câmera para o QR) e entre com o usuário do barbeiro:</Text>
      <Group gap="xl">{lan.urls.map(u => <Group key={u} gap="md" wrap="nowrap">
        {qr[u] && <img src={qr[u]} width={120} height={120} alt={`QR code de ${u}`} style={{ borderRadius: 8, border: '1px solid var(--nb-border)' }} />}
        <Text id="cfg-lan-url" fw={800} size="xl" className="mono">{u.replace(/\/$/, '')}</Text></Group>)}</Group>
      <Text size="xs" c="dimmed">Se o Windows perguntar sobre o firewall, permita o Nexus Barber em "Redes privadas". Só aparelhos da rede local conseguem abrir; da internet, não.</Text>
    </> : <Alert color="orange" variant="light">Ligado, mas este computador não está conectado a nenhuma rede Wi-Fi ou cabo. Conecte-o à rede da barbearia.</Alert>)}
    {lan && !lan.enabled && <Text size="xs" c="dimmed">Desligado. Antes de ligar, crie em Usuários um usuário com o perfil Barbeiro para cada um e escolha o usuário no cadastro do barbeiro.</Text>}
  </Stack></Paper>;
}
