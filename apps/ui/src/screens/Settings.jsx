import { Settings as SettingsIcon } from 'lucide-react';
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
  </Stack>;
}
