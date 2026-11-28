import { useState, useEffect, useCallback } from 'react';
import { AppShell, Burger, Group, NavLink, Text, Button, Loader, Center, Avatar, Menu } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Home as HomeIcon, Settings as SettingsIcon, Users as UsersIcon, DatabaseBackup, ScrollText, LogOut, Scissors, ClipboardList, Package, Contact, CalendarDays, ReceiptText, Banknote, Boxes, Percent, ChartColumn } from 'lucide-react';
import { api } from './api.js';
import { Brand } from './Brand.jsx';
import { Setup, Login } from './screens/Auth.jsx';
import { Home } from './screens/Home.jsx';
import { Settings } from './screens/Settings.jsx';
import { Users } from './screens/Users.jsx';
import { Backup } from './screens/Backup.jsx';
import { Audit } from './screens/Audit.jsx';
import { Clients } from './screens/Clients.jsx';
import { Barbers } from './screens/Barbers.jsx';
import { Services } from './screens/Services.jsx';
import { Products } from './screens/Products.jsx';
import { Agenda } from './screens/Agenda.jsx';
import { Comandas } from './screens/Comandas.jsx';
import { Caixa } from './screens/Caixa.jsx';
import { Estoque } from './screens/Estoque.jsx';
import { Comissoes } from './screens/Comissoes.jsx';
import { Relatorios } from './screens/Relatorios.jsx';

// Só aparece no menu o que já funciona e o que o perfil pode usar.
const NAV = [
  { id: 'home', label: 'Início', icon: HomeIcon },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays, perm: 'agenda:read' },
  { id: 'comandas', label: 'Comandas', icon: ReceiptText, perm: 'comanda:write' },
  { id: 'caixa', label: 'Caixa', icon: Banknote, perm: 'cash:operate' },
  { id: 'estoque', label: 'Estoque', icon: Boxes, perm: 'stock:read' },
  { id: 'comissoes', label: 'Comissões', icon: Percent, perm: 'commission:manage' },
  { id: 'relatorios', label: 'Relatórios', icon: ChartColumn, perm: 'reports:read' },
  { id: 'clients', label: 'Clientes', icon: Contact, perm: 'clients:read' },
  { id: 'barbers', label: 'Barbeiros', icon: Scissors, perm: 'catalog:read' },
  { id: 'services', label: 'Serviços', icon: ClipboardList, perm: 'catalog:read' },
  { id: 'products', label: 'Produtos', icon: Package, perm: 'catalog:read' },
  { id: 'settings', label: 'Configurações', icon: SettingsIcon, perm: 'settings:read' },
  { id: 'users', label: 'Usuários', icon: UsersIcon, perm: 'operators:manage' },
  { id: 'backup', label: 'Backup', icon: DatabaseBackup, perm: 'backup:manage' },
  { id: 'audit', label: 'Auditoria', icon: ScrollText, perm: 'audit:read' },
];
const pageFromHash = () => (location.hash || '#home').slice(1);
const [pageOf, subOf] = [h => h.split('/')[0], h => h.split('/')[1] ?? null];

export default function App() {
  const [status, setStatus] = useState(null), [settings, setSettings] = useState(null), [backup, setBackup] = useState(null);
  const [page, setPage] = useState(pageFromHash()), [opened, { toggle, close }] = useDisclosure();
  const refresh = useCallback(() => api('/api/auth/status').then(setStatus).catch(() => setStatus({ offline: true })), []);
  useEffect(() => { refresh(); const h = () => setPage(pageFromHash()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, [refresh]);
  const can = p => status?.permissions?.includes(p);
  const loadBackup = useCallback(() => can('backup:manage') ? api('/api/backups').then(setBackup) : Promise.resolve(), [status]);
  useEffect(() => { if (status?.user) { api('/api/settings').then(setSettings); loadBackup(); } }, [status]);
  const go = id => { location.hash = id; close(); };
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }); location.hash = 'home'; refresh(); };

  if (!status) return <Center h="100vh"><Loader /></Center>;
  if (status.offline) return <Center h="100vh"><Text>O sistema não respondeu. Feche e abra o Nexus Barber de novo.</Text></Center>;
  if (status.needsSetup) return <Setup onDone={refresh} />;
  if (!status.user) return <Login onDone={refresh} />;

  const nav = NAV.filter(n => !n.perm || can(n.perm));
  const current = nav.some(n => n.id === pageOf(page)) ? pageOf(page) : 'home';
  const u = status.user;
  return <AppShell header={{ height: 60 }} navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="lg">
    <AppShell.Header px="md"><Group h="100%" justify="space-between">
      <Group gap="sm"><Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Abrir menu" /><Brand shop={settings?.displayName} /></Group>
      <Menu position="bottom-end" withArrow>
        <Menu.Target><Button variant="subtle" color="dark" leftSection={<Avatar size="sm" color="artisys" name={u.displayName} />}>{u.displayName}</Button></Menu.Target>
        <Menu.Dropdown><Menu.Label>{status.roles[u.role]}</Menu.Label><Menu.Item leftSection={<LogOut size={16} />} onClick={logout}>Sair</Menu.Item></Menu.Dropdown>
      </Menu>
    </Group></AppShell.Header>
    <AppShell.Navbar p="sm">
      {nav.map(n => <NavLink key={n.id} label={n.label} leftSection={<n.icon size={18} />} active={current === n.id} className={current === n.id ? 'nav-active' : ''} onClick={() => go(n.id)} style={{ borderRadius: 8 }} />)}
      <Text size="xs" c="dimmed" mt="auto" p="xs">Não fiscal · dados locais</Text>
    </AppShell.Navbar>
    <AppShell.Main style={{ maxWidth: current === 'agenda' ? 'none' : 1240 }}>
      {current === 'home' && <Home user={u} settings={settings} backup={backup} go={go} can={can} />}
      {current === 'agenda' && <Agenda settings={settings} isAdmin={u.role === 'admin'} canWrite={can('agenda:write')} canComanda={can('comanda:write')} go={go} />}
      {current === 'comandas' && <Comandas me={u} selectedId={subOf(page)} go={go} />}
      {current === 'caixa' && <Caixa canHistory={can('cash:history')} />}
      {current === 'estoque' && <Estoque canEdit={can('stock:write')} />}
      {current === 'comissoes' && <Comissoes payoutId={subOf(page)} go={go} />}
      {current === 'relatorios' && <Relatorios />}
      {current === 'clients' && <Clients />}
      {current === 'barbers' && <Barbers canEdit={can('catalog:write')} canTimeOff={can('timeoff:write')} shopCommissionBp={settings?.defaultCommissionBp} />}
      {current === 'services' && <Services canEdit={can('catalog:write')} shopCommissionBp={settings?.defaultCommissionBp} />}
      {current === 'products' && <Products canEdit={can('catalog:write')} />}
      {current === 'settings' && <Settings settings={settings} onSaved={setSettings} canEdit={can('settings:write')} />}
      {current === 'users' && <Users me={u} roles={status.roles} />}
      {current === 'backup' && <Backup backup={backup} reload={loadBackup} />}
      {current === 'audit' && <Audit />}
    </AppShell.Main>
  </AppShell>;
}
