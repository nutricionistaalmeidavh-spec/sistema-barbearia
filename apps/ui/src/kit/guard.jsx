/**
 * Confirmações da agenda: horário ocupado (sugestões ou encaixe com senha do administrador)
 * e fora da jornada ("agendar mesmo assim?"). Quem decide é o servidor; a tela só pergunta.
 */
import { useState } from 'react';
import { Modal, Stack, Text, Group, Button, Alert, TextInput, PasswordInput, Chip } from '@mantine/core';
import { AlertTriangle, Clock, KeyRound } from 'lucide-react';

export function useGuard({ isAdmin }) {
  const [g, setG] = useState(null), [cred, setCred] = useState({ username: '', password: '' }), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');

  async function attempt(send, extra, resolve, reject, onPick, inModal) {
    try { resolve(await send(extra)); setG(null); }
    catch (e) {
      if (e.code === 'SLOT_TAKEN' || e.code === 'OUTSIDE_HOURS') { setErr(''); setG({ error: e, send, extra, resolve, reject, onPick }); }
      else if (inModal) setErr(e.message);
      else { setG(null); reject(e); }
    }
  }
  /** send(extra) faz a chamada; extra traz as confirmações dadas pelo usuário. */
  const run = (send, { onPick } = {}) => new Promise((resolve, reject) => attempt(send, {}, resolve, reject, onPick, false));
  const close = () => { g?.resolve(null); setG(null); setCred({ username: '', password: '' }); setReason(''); };
  const retry = async more => { setBusy(true); try { await attempt(g.send, { ...g.extra, ...more }, g.resolve, g.reject, g.onPick, true); } finally { setBusy(false); } };

  const taken = g?.error.code === 'SLOT_TAKEN', byReason = !isAdmin && !!g?.error.details?.byReason;
  const modal = <Modal opened={!!g} onClose={close} centered zIndex={400} title={taken ? 'Horário ocupado' : 'Fora do horário'}>
    {g && <Stack>
      <Alert color={taken ? 'red' : 'orange'} variant="light" icon={taken ? <AlertTriangle size={18} /> : <Clock size={18} />}>{g.error.message}</Alert>
      {taken && g.onPick && g.error.details?.suggestions?.length > 0 && <div>
        <Text size="sm" fw={500} mb={6}>Próximos horários livres deste barbeiro</Text>
        <Group gap="xs">{g.error.details.suggestions.map(s => <Chip key={s} checked={false} onClick={() => { const pick = g.onPick; close(); pick(s); }}>{s}</Chip>)}</Group>
      </div>}
      {taken && <Stack gap="xs">
        <Text size="sm" fw={500}><KeyRound size={14} style={{ verticalAlign: -2 }} /> Encaixe (dois clientes no mesmo horário)</Text>
        {byReason && <TextInput id="guard-reason" label="Motivo do encaixe (o dono vê depois)" placeholder="Ex.: o barbeiro aceitou atender os dois" value={reason} onChange={e => setReason(e.currentTarget.value)} />}
        {byReason && <Text size="xs" c="dimmed">Ou peça a senha do administrador:</Text>}
        {isAdmin ? <Text size="sm" c="dimmed">Você é administrador: o encaixe fica registrado na auditoria.</Text> : <Group grow>
          <TextInput id="guard-user" placeholder="Usuário do administrador" value={cred.username} onChange={e => setCred({ ...cred, username: e.currentTarget.value })} />
          <PasswordInput id="guard-pass" placeholder="Senha" value={cred.password} onChange={e => setCred({ ...cred, password: e.currentTarget.value })} />
        </Group>}
      </Stack>}
      {err && <Alert color="red" variant="light">{err}</Alert>}
      <Group justify="flex-end">
        <Button variant="default" onClick={close}>Voltar</Button>
        {taken ? <Button id="guard-overbook" color="orange" loading={busy} disabled={!isAdmin && (!cred.username || !cred.password) && !reason.trim()}
          onClick={() => retry({ overbook: true, ...(isAdmin ? {} : cred.username && cred.password ? { adminAuth: cred } : { approvalReason: reason.trim() }) })}>Fazer encaixe</Button>
          : <Button id="guard-outside" color="orange" loading={busy} onClick={() => retry({ outsideHoursOk: true })}>Agendar mesmo assim</Button>}
      </Group>
    </Stack>}
  </Modal>;
  return { run, modal };
}
