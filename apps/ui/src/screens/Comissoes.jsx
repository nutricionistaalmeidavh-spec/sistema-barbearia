import { useState, useEffect } from 'react';
import { Paper, Text, Table, Badge, Button, Group, Stack, Modal, TextInput, Alert, ScrollArea, Drawer, Title, Divider, ColorSwatch } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { HandCoins, FileText, Lock, ArrowLeft, Download, Trash2, Percent } from 'lucide-react';
import { api, commandId, fmtDateTime, savePdf } from '../api.js';
import { MoneyInput, PageHeader, brl, pct, toCents } from '../kit/fields.jsx';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const br = day => day ? day.split('-').reverse().join('/') : '—';
const LEDGER = { advance: 'Vale', adjustment: 'Ajuste' };

export function Comissoes({ payoutId, go }) {
  if (payoutId) return <PayoutDoc id={payoutId} go={go} />;
  return <Pending go={go} />;
}

function Pending({ go }) {
  const [to, setTo] = useState(today()), [rows, setRows] = useState(null), [payouts, setPayouts] = useState([]);
  const [adv, setAdv] = useState(null), [st, setSt] = useState(null), [busy, setBusy] = useState(false);
  const load = () => { api(`/api/commissions?to=${to}`).then(setRows); api('/api/payouts').then(setPayouts); };
  useEffect(() => { load(); }, [to]);
  const openSt = b => api(`/api/commissions/${b.barberId}?to=${to}`).then(s => setSt({ ...s, error: '' }));

  async function saveAdv() {
    try { await api('/api/advances', { method: 'POST', body: { commandId: commandId(), barberId: adv.barberId, amountCents: toCents(adv.amount), reason: adv.reason } }); setAdv(null); load(); notifications.show({ color: 'teal', message: 'Vale registrado' }); }
    catch (e) { setAdv({ ...adv, error: e.message }); }
  }
  async function removeAdv(id) {
    await api(`/api/advances/${id}?commandId=${commandId()}`, { method: 'DELETE' }); load(); openSt({ barberId: st.barber.id });
  }
  async function close() {
    setBusy(true);
    try {
      const p = await api('/api/payouts', { method: 'POST', body: { commandId: commandId(), barberId: st.barber.id, to, expectedNetCents: st.totals.netCents } });
      notifications.show({ color: 'teal', message: `Fechamento nº ${p.number} de ${p.barber.name} registrado` }); go(`comissoes/${p.id}`);
    } catch (e) { setSt({ ...st, error: e.message }); } finally { setBusy(false); }
  }

  if (!rows) return null;
  const total = rows.reduce((t, r) => t + r.netCents, 0);
  return <Stack gap="lg">
    <PageHeader icon={Percent} title="Comissões" text="Calculadas sozinhas quando a comanda fecha. Feche o período de cada barbeiro para pagar: comissões + gorjetas − vales.">
      <DatePickerInput id="cm-to" label="Até o dia" value={to} maxDate={today()} onChange={v => v && setTo(v)} valueFormat="DD/MM/YYYY" w={150} />
    </PageHeader>
    <Paper withBorder><ScrollArea>
      <Table verticalSpacing="sm" horizontalSpacing="sm" miw={860}>
        <Table.Thead><Table.Tr><Table.Th>Barbeiro</Table.Th><Table.Th ta="right">Atendimentos</Table.Th><Table.Th ta="right">Vendas</Table.Th><Table.Th ta="right">Comissão</Table.Th><Table.Th ta="right">Gorjetas</Table.Th><Table.Th ta="right">Vales e ajustes</Table.Th><Table.Th ta="right">A pagar</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{rows.map(r => <Table.Tr key={r.barberId}>
          <Table.Td><Group gap={8} wrap="nowrap"><ColorSwatch color={r.color} size={14} style={{ flex: 'none' }} /><div><Text fw={600} style={{ whiteSpace: 'nowrap' }}>{r.name}</Text><Text size="xs" c="dimmed">{r.from ? `desde ${br(r.from)}` : 'nada pendente'}</Text></div></Group></Table.Td>
          <Table.Td ta="right">{r.services}{r.products ? <Text span c="dimmed" size="sm"> + {r.products} prod.</Text> : ''}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(r.salesCents)}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(r.commissionCents)}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(r.tipsCents)}</Table.Td>
          <Table.Td ta="right" className="mono" c={r.ledgerCents < 0 ? 'red.7' : undefined}>{r.ledgerCents ? (r.ledgerCents < 0 ? '−' : '+') + brl(Math.abs(r.ledgerCents)) : '—'}</Table.Td>
          <Table.Td ta="right" className="mono" fw={800}>{brl(r.netCents)}</Table.Td>
          <Table.Td ta="right"><Group gap={6} justify="flex-end" wrap="nowrap">
            <Button size="compact-sm" variant="default" leftSection={<HandCoins size={14} />} className="cm-adv" onClick={() => setAdv({ barberId: r.barberId, name: r.name, amount: '', reason: '' })}>Vale</Button>
            <Button size="compact-sm" variant="light" leftSection={<FileText size={14} />} className="cm-st" disabled={!r.hasPending} onClick={() => openSt(r)}>Extrato</Button>
          </Group></Table.Td>
        </Table.Tr>)}</Table.Tbody>
        <Table.Tfoot><Table.Tr><Table.Th colSpan={6}>Total a pagar até {br(to)}</Table.Th><Table.Th ta="right" className="mono">{brl(total)}</Table.Th><Table.Th /></Table.Tr></Table.Tfoot>
      </Table>
    </ScrollArea></Paper>

    {payouts.length > 0 && <Paper withBorder p="md">
      <Title order={5} mb="xs">Fechamentos anteriores</Title>
      <Table verticalSpacing={6} highlightOnHover><Table.Thead><Table.Tr><Table.Th>Nº</Table.Th><Table.Th>Barbeiro</Table.Th><Table.Th>Período</Table.Th><Table.Th>Fechado em</Table.Th><Table.Th ta="right">Pago</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{payouts.map(p => <Table.Tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => go(`comissoes/${p.id}`)}>
          <Table.Td>{p.number}</Table.Td><Table.Td>{p.barberName}</Table.Td><Table.Td>{br(p.from)} a {br(p.to)}</Table.Td><Table.Td>{fmtDateTime(p.closedAt)}</Table.Td><Table.Td ta="right" className="mono">{brl(p.netCents)}</Table.Td>
        </Table.Tr>)}</Table.Tbody></Table>
    </Paper>}

    <Modal opened={!!adv} onClose={() => setAdv(null)} title={adv && `Vale para ${adv.name}`} centered>
      {adv && <Stack>
        <MoneyInput id="adv-amount" label="Valor" value={adv.amount} onChange={v => setAdv({ ...adv, amount: v })} data-autofocus />
        <TextInput id="adv-reason" label="Motivo" placeholder="Adiantamento, almoço…" value={adv.reason} onChange={e => setAdv({ ...adv, reason: e.currentTarget.value })} required />
        <Text size="xs" c="dimmed">O vale é descontado no próximo fechamento. Saia do caixa com uma sangria, se for em dinheiro.</Text>
        {adv.error && <Alert color="red" variant="light">{adv.error}</Alert>}
        <Button id="adv-save" onClick={saveAdv} disabled={!adv.amount || !adv.reason.trim()}>Registrar vale</Button>
      </Stack>}
    </Modal>

    <Drawer opened={!!st} onClose={() => setSt(null)} position="right" size="xl" title={st && <Text fw={700}>Extrato de {st.barber.name} · {br(st.from)} a {br(st.to)}</Text>}>
      {st && <Stack>
        <Statement s={st} onRemoveAdvance={removeAdv} />
        {st.error && <Alert color="red" variant="light">{st.error}</Alert>}
        <Alert variant="light" color="gray">Depois de fechado, o período não muda. Estorno de comanda já paga entra como ajuste no próximo.</Alert>
        <Button id="cm-close" color="dark" size="md" leftSection={<Lock size={18} />} loading={busy} onClick={close}>Fechar período e gerar o extrato ({brl(st.totals.netCents)})</Button>
      </Stack>}
    </Drawer>
  </Stack>;
}

function Statement({ s, onRemoveAdvance }) {
  const svc = s.items.filter(i => i.kind === 'service'), prd = s.items.filter(i => i.kind === 'product');
  return <Stack gap="md">
    {[['Serviços', svc], ['Produtos vendidos', prd]].filter(([, l]) => l.length).map(([title, list]) => <div key={title}>
      <Text fw={700} mb={4}>{title}</Text>
      <Table verticalSpacing={4} fz="sm"><Table.Thead><Table.Tr><Table.Th>Data</Table.Th><Table.Th>Comanda</Table.Th><Table.Th>Item</Table.Th><Table.Th ta="right">Valor</Table.Th><Table.Th>Regra</Table.Th><Table.Th ta="right">Comissão</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{list.map((i, n) => <Table.Tr key={n}><Table.Td>{fmtDateTime(i.closedAt)}</Table.Td><Table.Td>nº {i.comandaNumber} · {i.clientName}</Table.Td><Table.Td>{i.qty > 1 ? `${i.qty}× ` : ''}{i.name}</Table.Td>
          <Table.Td ta="right" className="mono">{brl(i.netCents)}</Table.Td><Table.Td c="dimmed">{i.commissionKind === 'fixed' ? 'valor fixo' : pct(i.bp)} · {i.source}</Table.Td><Table.Td ta="right" className="mono" fw={600}>{brl(i.commissionCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
    </div>)}
    {s.tips.length > 0 && <div><Text fw={700} mb={4}>Gorjetas</Text>
      <Table verticalSpacing={4} fz="sm"><Table.Tbody>{s.tips.map((t, n) => <Table.Tr key={n}><Table.Td>{fmtDateTime(t.closedAt)}</Table.Td><Table.Td>Comanda nº {t.comandaNumber} · {t.clientName}</Table.Td><Table.Td ta="right" className="mono" fw={600}>{brl(t.tipCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table></div>}
    {s.ledger.length > 0 && <div><Text fw={700} mb={4}>Vales e ajustes</Text>
      <Table verticalSpacing={4} fz="sm"><Table.Tbody>{s.ledger.map((l, n) => <Table.Tr key={n}><Table.Td>{fmtDateTime(l.createdAt)}</Table.Td><Table.Td><Badge size="sm" variant="light" color={l.kind === 'advance' ? 'orange' : 'red'}>{LEDGER[l.kind]}</Badge> {l.reason}</Table.Td>
        <Table.Td ta="right" className="mono" fw={600} c="red.7">−{brl(Math.abs(l.amountCents))}</Table.Td>
        {onRemoveAdvance && <Table.Td w={30}>{l.kind === 'advance' && l.id && <Trash2 size={14} color="#c92a2a" style={{ cursor: 'pointer' }} onClick={() => onRemoveAdvance(l.id)} aria-label="Apagar vale" />}</Table.Td>}</Table.Tr>)}</Table.Tbody></Table></div>}
    <Paper withBorder p="md" bg="#f8fafc">
      <Row label="Comissões" v={s.totals.commissionCents} /><Row label="Gorjetas" v={s.totals.tipsCents} />{s.totals.ledgerCents !== 0 && <Row label="Vales e ajustes" v={s.totals.ledgerCents} />}
      <Divider my="xs" /><Group justify="space-between"><Text fw={800} size="lg">{s.totals.netCents < 0 ? 'Fica devendo' : 'A pagar'}</Text><Text fw={800} size="lg" className="mono">{brl(Math.abs(s.totals.netCents))}</Text></Group>
    </Paper>
  </Stack>;
}
const Row = ({ label, v }) => <Group justify="space-between"><Text>{label}</Text><Text className="mono" c={v < 0 ? 'red.7' : undefined}>{v < 0 ? '−' : ''}{brl(Math.abs(v))}</Text></Group>;

function PayoutDoc({ id, go }) {
  const [p, setP] = useState(null);
  useEffect(() => { api(`/api/payouts/${id}`).then(setP); }, [id]);
  if (!p) return null;
  return <Stack gap="md" maw={900}>
    <Group justify="space-between" className="no-print">
      <Button variant="subtle" leftSection={<ArrowLeft size={16} />} onClick={() => go('comissoes')}>Comissões</Button>
      <Button id="po-pdf" leftSection={<Download size={16} />} onClick={() => savePdf(`comissao-${p.number}-${p.barber.name.replace(/\W+/g, '-').toLowerCase()}.pdf`)}>Salvar PDF</Button>
    </Group>
    <Paper withBorder p="xl" className="print-sheet">
      <Group justify="space-between" align="flex-start">
        <div><Text c="dimmed" size="sm">{p.shop}</Text><Title order={3}>Fechamento de comissão nº {p.number}</Title><Text size="lg" fw={600}>{p.barber.name}</Text></div>
        <div style={{ textAlign: 'right' }}><Text size="sm">Período: <b>{br(p.from)} a {br(p.to)}</b></Text><Text size="sm" c="dimmed">Fechado em {fmtDateTime(p.closedAt)} por {p.closedBy}</Text></div>
      </Group>
      <Divider my="md" />
      <Statement s={p} />
      {p.note && <Text mt="sm" size="sm">Observação: {p.note}</Text>}
      <Group grow mt={56} gap={48}>
        <div><Divider color="dark" /><Text size="sm" ta="center" mt={4}>{p.barber.name}</Text></div>
        <div><Divider color="dark" /><Text size="sm" ta="center" mt={4}>{p.shop}</Text></div>
      </Group>
      <Text size="xs" c="dimmed" ta="center" mt="lg">Documento não fiscal gerado pelo Nexus Barber.</Text>
    </Paper>
  </Stack>;
}

/** Barbeiro: o que ele tem a receber no próximo acerto e os últimos acertos pagos. */
export function MinhasComissoes() {
  const [s, setS] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('/api/me/commissions').then(setS).catch(e => setErr(e.message)); }, []);
  return <Stack>
    <PageHeader title="Minhas comissões" text="O que você já ganhou desde o último acerto: comissões dos serviços e produtos, gorjetas e vales. Quem fecha o acerto é o dono." />
    {err && <Alert color="orange" variant="light">{err}</Alert>}
    {s && <Paper withBorder p="md">
      <Text size="sm" c="dimmed" mb="sm">{s.from ? `Desde ${br(s.from)} até hoje` : 'Nada pendente desde o último acerto.'}</Text>
      <Statement s={s} />
    </Paper>}
    {s?.payouts?.length > 0 && <Paper withBorder p="md">
      <Title order={5} mb="xs">Últimos acertos pagos</Title>
      <Table verticalSpacing={4} fz="sm"><Table.Tbody>{s.payouts.map(p => <Table.Tr key={p.id}><Table.Td>Acerto nº {p.number}</Table.Td><Table.Td>{br(p.from)} a {br(p.to)}</Table.Td>
        <Table.Td ta="right" className="mono" fw={600}>{brl(p.netCents)}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
    </Paper>}
  </Stack>;
}
