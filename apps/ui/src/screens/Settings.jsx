import { Settings as SettingsIcon, Smartphone, Wifi, Printer } from 'lucide-react';
import { Textarea, Modal, Badge } from '@mantine/core';
import { receiptLines } from '../../../../packages/domain/src/receipt.mjs';
import { hasPrinter, sendToPrinter, ReceiptPaper } from '../kit/print.jsx';
import { MoneyInput, toCents, fromCents } from '../kit/fields.jsx';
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
      const saved = await api('/api/settings', { method: 'PUT', body: { commandId: commandId(), revision: settings.revision, displayName: f.displayName, phone: f.phone, slotMinutes: Number(f.slotMinutes), bufferMinutes: f.bufferMinutes, maxDiscountPct: f.maxDiscountPct, backupKeepDaily: f.backupKeepDaily, defaultCommissionBp: Math.round((Number(f.defaultCommissionBp) || 0)), noShowWarn: Number(f.noShowWarn) || 0, blockNegativeStock: !!f.blockNegativeStock, approvalMode: f.approvalMode,
        printerName: f.printerName, paperMm: Number(f.paperMm), printOnClose: !!f.printOnClose, receiptHeader: f.receiptHeader, receiptFooter: f.receiptFooter,
        creditEnabled: !!f.creditEnabled, creditLimitCents: f.creditLimitCents ?? 0, creditDays: Number(f.creditDays) || 30, birthdayMessage: f.birthdayMessage } });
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
      <Title order={4} mt="sm">Fiado</Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Switch id="cfg-credit" mt="md" label="Aceitar fiado" description="Só para cliente cadastrado. Vira conta a receber." checked={!!f.creditEnabled} onChange={e => set('creditEnabled', e.currentTarget.checked)} disabled={!canEdit} />
        <MoneyInput id="cfg-credit-limit" label="Limite por cliente" description="0 = sem limite. Acima, só com a sua senha." value={fromCents(f.creditLimitCents)} onChange={v => set('creditLimitCents', toCents(v) ?? 0)} disabled={!canEdit || !f.creditEnabled} />
        <NumberInput id="cfg-credit-days" label="Prazo padrão para pagar" suffix=" dias" min={1} max={180} value={f.creditDays} onChange={v => set('creditDays', Number(v) || 30)} disabled={!canEdit || !f.creditEnabled} />
      </SimpleGrid>
      <Title order={4} mt="sm">Aniversário dos clientes</Title>
      <Textarea id="cfg-birthday" label="Mensagem pronta do WhatsApp" description="{nome} vira o primeiro nome do cliente e {barbearia} o nome da barbearia. Nada é enviado sozinho: o WhatsApp abre com o texto pronto." autosize minRows={2} maxLength={500} value={f.birthdayMessage} onChange={e => set('birthdayMessage', e.currentTarget.value)} disabled={!canEdit} />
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
    <PrinterPanel f={f} set={set} canEdit={canEdit} dirty={dirty} busy={busy} />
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

/** Impressora térmica: escolhe a impressora do Windows, o papel e o texto do recibo. Salva junto com o resto. */
function PrinterPanel({ f, set, canEdit, dirty, busy }) {
  const [printers, setPrinters] = useState(null), [preview, setPreview] = useState(null), [msg, setMsg] = useState(null);
  useEffect(() => { if (window.nexusDesktop?.printers) window.nexusDesktop.printers().then(setPrinters).catch(() => setPrinters([])); }, []);
  const sample = () => receiptLines({ number: 123, status: 'closed', clientName: 'Cliente de teste', closedAt: new Date().toISOString(), openedAt: new Date().toISOString(),
    items: [{ kind: 'service', name: 'Corte degradê', qty: 1, unitCents: 4500, grossCents: 4500, barberName: 'Rafael' }, { kind: 'product', name: 'Pomada modeladora', qty: 1, unitCents: 3900, grossCents: 3900 }],
    subtotalCents: 8400, discountCents: 0, totalCents: 8400, tipCents: 0, dueCents: 8400, payments: [{ method: 'pix', label: 'Pix', amountCents: 8400 }] },
    { name: f.displayName, phone: f.phone, header: f.receiptHeader, footer: f.receiptFooter }, { paperMm: Number(f.paperMm) });
  async function test() {
    setMsg(null);
    const r = { lines: sample(), paperMm: Number(f.paperMm), printerName: f.printerName };
    try { if (await sendToPrinter(r)) setMsg({ ok: true, text: 'Página de teste enviada. Se não saiu, confira o nome da impressora e se ela está ligada.' }); else setPreview(r); }
    catch (e) { setMsg({ ok: false, text: e.message }); }
  }
  return <Paper p="lg" withBorder id="cfg-printer"><Stack>
    <Group justify="space-between" align="flex-start" wrap="nowrap">
      <div><Title order={4}><Printer size={18} style={{ verticalAlign: -3 }} /> Impressora térmica (recibo)</Title>
        <Text size="sm" c="dimmed">Recibo não fiscal e conferência da comanda, em impressora de 58 ou 80 mm instalada no Windows (Elgin, Bematech, Epson, Daruma, Tanca...).</Text></div>
      <Button id="cfg-print-test" variant="default" leftSection={<Printer size={16} />} onClick={test}>Imprimir teste</Button>
    </Group>
    <SimpleGrid cols={{ base: 1, sm: 2 }}>
      {printers ? <Select id="cfg-printer-name" label="Impressora" placeholder="Padrão do Windows" clearable value={f.printerName || null} onChange={v => set('printerName', v ?? '')} disabled={!canEdit}
        data={printers.map(p => ({ value: p.name, label: p.displayName + (p.isDefault ? ' (padrão)' : '') }))} nothingFoundMessage="Nenhuma impressora instalada" />
        : <TextInput id="cfg-printer-name" label="Impressora" description="Nome como aparece no Windows. Vazio = impressora padrão." placeholder="Padrão do Windows" value={f.printerName} onChange={e => set('printerName', e.currentTarget.value)} disabled={!canEdit} />}
      <Select id="cfg-paper" label="Largura do papel" allowDeselect={false} value={String(f.paperMm)} onChange={v => set('paperMm', Number(v))} disabled={!canEdit}
        data={[{ value: '80', label: '80 mm (48 colunas)' }, { value: '58', label: '58 mm (32 colunas)' }]} />
      <TextInput id="cfg-receipt-header" label="Linha do cabeçalho" placeholder="Rua das Flores, 120 - Centro" maxLength={120} value={f.receiptHeader} onChange={e => set('receiptHeader', e.currentTarget.value)} disabled={!canEdit} />
      <TextInput id="cfg-receipt-footer" label="Mensagem no fim do recibo" maxLength={120} value={f.receiptFooter} onChange={e => set('receiptFooter', e.currentTarget.value)} disabled={!canEdit} />
      <Switch id="cfg-print-close" label="Imprimir o recibo sozinho ao fechar a comanda" checked={!!f.printOnClose} onChange={e => set('printOnClose', e.currentTarget.checked)} disabled={!canEdit} />
    </SimpleGrid>
    {msg && <Alert color={msg.ok ? 'teal' : 'red'} variant="light">{msg.text}</Alert>}
    {!hasPrinter() && <Text size="xs" c="dimmed">A lista de impressoras e a impressão direta funcionam no sistema instalado. Aqui o teste mostra a prévia.</Text>}
    {canEdit && <Group justify="flex-end"><Button id="cfg-printer-save" type="submit" loading={busy} disabled={!dirty}>Salvar</Button></Group>}
    <Modal opened={!!preview} onClose={() => setPreview(null)} centered size="auto" title={<Group gap="xs">Página de teste<Badge variant="light">{preview?.paperMm} mm</Badge></Group>}>
      {preview && <Stack align="center" className="receipt-modal"><ReceiptPaper r={preview} /><Button variant="default" onClick={() => setPreview(null)}>Fechar</Button></Stack>}
    </Modal>
  </Stack></Paper>;
}
