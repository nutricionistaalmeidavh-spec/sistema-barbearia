import { useState } from 'react';
import { Paper, Title, Text, TextInput, PasswordInput, Button, Stack, Alert } from '@mantine/core';
import { ArrowRight, User, Lock } from 'lucide-react';
import { api } from '../api.js';
import { Brand } from '../Brand.jsx';

export function Setup({ onDone }) {
  const [f, setF] = useState({ shopName: '', displayName: '', username: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = k => e => setF({ ...f, [k]: e.currentTarget.value });
  const tooShort = f.password.length > 0 && f.password.length < 12;
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    if (f.password.length < 12 || f.password !== f.confirm) return setError('Confira a senha: mínimo de 12 caracteres e as duas iguais.');
    setBusy(true); setError('');
    try { onDone(await api('/api/auth/setup', { method: 'POST', body: { shopName: f.shopName, displayName: f.displayName, username: f.username, password: f.password } })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="auth-bg"><Paper className="auth-card" p="xl" shadow="md" component="form" onSubmit={submit}>
    <Stack gap="md">
      <Brand />
      <div><Title order={2}>Primeiro acesso</Title><Text c="dimmed" size="sm">Crie a conta do administrador.</Text></div>
      <TextInput id="setup-shop" label="Nome da barbearia" placeholder="Barbearia Navalha de Ouro" value={f.shopName} onChange={set('shopName')} required />
      <TextInput id="setup-name" label="Seu nome" placeholder="Carlos Mendes" value={f.displayName} onChange={set('displayName')} required />
      <TextInput id="setup-user" label="Usuário" description="3 a 40 letras, números, ponto ou traço" value={f.username} onChange={set('username')} required autoComplete="username" />
      <PasswordInput id="setup-pass" label="Senha" description="Mínimo de 12 caracteres" value={f.password} onChange={set('password')} error={tooShort && 'Faltam ' + (12 - f.password.length) + ' caracteres'} required autoComplete="new-password" />
      <PasswordInput id="setup-confirm" label="Repita a senha" value={f.confirm} onChange={set('confirm')} error={mismatch && 'As senhas não são iguais'} required autoComplete="new-password" />
      {error && <Alert color="red" variant="light">{error}</Alert>}
      <Button type="submit" size="md" loading={busy}>Criar conta e entrar</Button>
    </Stack>
  </Paper></div>;
}

export function Login({ onDone, hint }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { onDone(await api('/api/auth/login', { method: 'POST', body: f })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="auth-bg"><Paper className="auth-card" p="xl" shadow="md" component="form" onSubmit={submit}>
    <Stack gap="md">
      <Brand />
      <Title order={2} mt="xs">Entrar</Title>
      {hint && <Text size="sm" c="dimmed" mt={-8}>{hint}</Text>}
      <TextInput id="login-user" label="Usuário" leftSection={<User size={16} />} value={f.username} onChange={e => setF({ ...f, username: e.currentTarget.value })} required autoFocus autoComplete="username" />
      <PasswordInput id="login-pass" label="Senha" leftSection={<Lock size={16} />} value={f.password} onChange={e => setF({ ...f, password: e.currentTarget.value })} required autoComplete="current-password" />
      {error && <Alert color="red" variant="light">{error}</Alert>}
      <Button type="submit" size="md" loading={busy} rightSection={<ArrowRight size={18} />}>Entrar</Button>
    </Stack>
  </Paper></div>;
}
