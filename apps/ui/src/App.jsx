import { useState, useEffect, useCallback } from 'react';
import { AppShell, Burger, Group, Text, Button, Loader, Center, Avatar, Alert, ActionIcon, Tooltip, ScrollArea, UnstyledButton } from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { Home as HomeIcon, Settings as SettingsIcon, Users as UsersIcon, DatabaseBackup, ScrollText, LogOut, Scissors, ClipboardList, Package, Contact, CalendarDays, ReceiptText, Banknote, Boxes, Percent, ChartColumn, Info, NotebookPen, Landmark } from 'lucide-react';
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
import { Comissoes, MinhasComissoes } from './screens/Comissoes.jsx';
import { Relatorios } from './screens/Relatorios.jsx';
import { Sobre, useUpdate } from './screens/Sobre.jsx';
import { Mobile } from './screens/Mobile.jsx';
import { Contas } from './screens/Contas.jsx';
import { Fiado } from './screens/Fiado.jsx';

// Só aparece no menu o que já funciona e o que o perfil pode usar. Agrupado pelo uso: o dia a dia em cima.
const NAV = [
  { id: 'home', label: 'Início', icon: HomeIcon, group: 'Dia a dia' },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays, perm: 'agenda:read', group: 'Dia a dia' },
  { id: 'comandas', label: 'Comandas', icon: ReceiptText, perm: 'comanda:write', group: 'Dia a dia' },
  { id: 'caixa', label: 'Caixa', icon: Banknote, perm: 'cash:operate', group: 'Dia a dia' },
  { id: 'fiado', label: 'Fiado', icon: NotebookPen, perm: 'credit:operate', group: 'Dia a dia' },
  { id: 'contas', label: 'Contas', icon: Landmark, perm: 'finance:manage', group: 'Gestão' },
  { id: 'estoque', label: 'Estoque', icon: Boxes, perm: 'stock:read', group: 'Gestão' },
  { id: 'comissoes', label: 'Comissões', icon: Percent, perm: 'commission:manage', group: 'Gestão' },
  { id: 'minhas-comissoes', label: 'Minhas comissões', icon: Percent, perm: 'commission:own', group: 'Dia a dia' },
  { id: 'relatorios', label: 'Relatórios', icon: ChartColumn, perm: 'reports:read', group: 'Gestão' },
  { id: 'clients', label: 'Clientes', icon: Contact, perm: 'clients:read', group: 'Cadastros' },
  { id: 'barbers', label: 'Barbeiros', icon: Scissors, perm: 'catalog:read', group: 'Cadastros' },
  { id: 'services', label: 'Serviços', icon: ClipboardList, perm: 'catalog:read', group: 'Cadastros' },
  { id: 'products', label: 'Produtos', icon: Package, perm: 'catalog:read', group: 'Cadastros' },
  { id: 'settings', label: 'Configurações', icon: SettingsIcon, perm: 'settings:read', group: 'Sistema' },
  { id: 'users', label: 'Usuários', icon: UsersIcon, perm: 'operators:manage', group: 'Sistema' },
  { id: 'backup', label: 'Backup', icon: DatabaseBackup, perm: 'backup:manage', group: 'Sistema' },
  { id: 'audit', label: 'Auditoria', icon: ScrollText, perm: 'audit:read', group: 'Sistema' },
  { id: 'sobre', label: 'Sobre e licença', icon: Info, group: 'Sistema' },
];
const pageFromHash = () => (location.hash || '#home').slice(1);
const [pageOf, subOf] = [h => h.split('/')[0], h => h.split('/')[1] ?? null];

export default function App() {
  const [status, setStatus] = useState(null), [settings, setSettings] = useState(null), [backup, setBackup] = useState(null);
  const [page, setPage] = useState(pageFromHash()), [opened, { toggle, close }] = useDisclosure(), mobile = useMediaQuery('(max-width: 48em)');
  const refresh = useCallback(() => api('/api/auth/status').then(setStatus).catch(() => setStatus({ offline: true })), []);
  useEffect(() => { refresh(); const h = () => setPage(pageFromHash()); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, [refresh]);
  const can = p => status?.permissions?.includes(p);
  const loadBackup = useCallback(() => can('backup:manage') ? api('/api/backups').then(setBackup) : Promise.resolve(), [status]);
  const [license, setLicense] = useState(null), update = useUpdate();
  const loadLicense = useCallback(() => api('/api/license').then(setLicense).catch(() => {}), []);
  useEffect(() => { if (status?.user && !status.lan) { api('/api/settings').then(setSettings); loadBackup(); loadLicense(); } }, [status]);
  const go = id => { location.hash = id; close(); };
  const logout = async () => { await api('/api/auth/logout', { method: 'POST' }); location.hash = 'home'; refresh(); };

  if (!status) return <Center h="100vh"><Loader /></Center>;
  if (status.offline) return <Center h="100vh"><Text>O sistema não respondeu. Feche e abra o Nexus Barber de novo.</Text></Center>;
  // Celular do barbeiro pelo Wi-Fi da barbearia: tela própria, só consulta.
  if (status.lan) return status.user ? <Mobile status={status} onLogout={refresh} /> : <Login onDone={refresh} hint="Celular do barbeiro: entre com o seu usuário." />;
  if (status.needsSetup) return <Setup onDone={refresh} />;
  if (!status.user) return <Login onDone={refresh} />;

  const nav = NAV.filter(n => !n.perm || can(n.perm));
  const current = nav.some(n => n.id === pageOf(page)) ? pageOf(page) : 'home';
  const u = status.user;
  const groups = [...new Set(nav.map(n => n.group))];
  return <AppShell header={{ height: 56, collapsed: !mobile }} navbar={{ width: 248, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="xl">
    <AppShell.Header px="md" className="nb-topbar"><Group h="100%" gap="sm">
      <Burger opened={opened} onClick={toggle} size="sm" color="currentColor" aria-label="Abrir menu" /><Brand shop={settings?.displayName} />
    </Group></AppShell.Header>
    <AppShell.Navbar className="nb-side">
      <div className="nb-side-brand"><Brand shop={settings?.displayName} /></div>
      <ScrollArea className="nb-side-scroll" scrollbarSize={6}>
        {groups.map(g => <div key={g} className="nb-group">
          <div className="nb-group-label">{g}</div>
          {nav.filter(n => n.group === g).map(n => <UnstyledButton key={n.id} className="nb-nav" data-active={current === n.id || undefined} aria-current={current === n.id ? 'page' : undefined} onClick={() => go(n.id)}>
            <n.icon size={18} strokeWidth={current === n.id ? 2.3 : 1.9} /><span>{n.label}</span>
          </UnstyledButton>)}
        </div>)}
      </ScrollArea>
      <div className="nb-user">
        <Avatar size={34} radius="xl" className="nb-avatar" name={u.displayName} />
        <div style={{ minWidth: 0, flex: 1 }}><Text size="sm" fw={600} truncate>{u.displayName}</Text><Text size="xs" className="nb-muted" truncate>{status.roles[u.role]}</Text></div>
        <Tooltip label="Sair" withArrow><ActionIcon variant="subtle" className="nb-logout" onClick={logout} aria-label="Sair"><LogOut size={18} /></ActionIcon></Tooltip>
      </div>
    </AppShell.Navbar>
    <AppShell.Main style={{ maxWidth: current === 'agenda' ? 'none' : 1320 }}>
      <div key={current} className="page-enter">
      {license && !license.licensed && current !== 'sobre' && <Alert id="lic-banner" color="red" variant="light" mb="md" title="Sistema só para consulta">{license.message} <Button size="xs" variant="subtle" onClick={() => go('sobre')}>Ativar a licença</Button></Alert>}
      {license?.mode === 'trial' && license.daysLeft <= 5 && current !== 'sobre' && <Alert color="artisys" variant="light" mb="md">Faltam {license.daysLeft} dia(s) do período de teste. <Button size="xs" variant="subtle" onClick={() => go('sobre')}>Ativar a licença</Button></Alert>}
      {update?.status === 'ready' && current !== 'sobre' && <Alert id="up-banner" color="teal" variant="light" mb="md" title={`Versão ${update.version} pronta`}>Instala sozinha ao fechar o sistema. <Button size="xs" variant="subtle" onClick={() => window.nexusDesktop.installUpdate()}>Reiniciar e atualizar agora</Button></Alert>}
      {current === 'home' && <Home user={u} settings={settings} backup={backup} go={go} can={can} />}
      {current === 'agenda' && <Agenda settings={settings} isAdmin={u.role === 'admin'} canWrite={can('agenda:write')} canComanda={can('comanda:write')} myBarberId={u.barberId} go={go} />}
      {current === 'comandas' && <Comandas me={u} selectedId={subOf(page)} go={go} settings={settings} />}
      {current === 'caixa' && <Caixa canHistory={can('cash:history')} />}
      {current === 'fiado' && <Fiado go={go} clientId={subOf(page)} />}
      {current === 'contas' && <Contas go={go} />}
      {current === 'estoque' && <Estoque canEdit={can('stock:write')} />}
      {current === 'comissoes' && <Comissoes payoutId={subOf(page)} go={go} />}
      {current === 'minhas-comissoes' && <MinhasComissoes />}
      {current === 'relatorios' && <Relatorios />}
      {current === 'clients' && <Clients tab={subOf(page)} go={go} canExport={can('export:run')} />}
      {current === 'barbers' && <Barbers canEdit={can('catalog:write')} canTimeOff={can('timeoff:write')} shopCommissionBp={settings?.defaultCommissionBp} />}
      {current === 'services' && <Services canEdit={can('catalog:write')} shopCommissionBp={settings?.defaultCommissionBp} />}
      {current === 'products' && <Products canEdit={can('catalog:write')} />}
      {current === 'settings' && <Settings settings={settings} onSaved={setSettings} canEdit={can('settings:write')} />}
      {current === 'users' && <Users me={u} roles={status.roles} />}
      {current === 'backup' && <Backup backup={backup} reload={loadBackup} />}
      {current === 'audit' && <Audit />}
      {current === 'sobre' && <Sobre license={license} reloadLicense={loadLicense} canEdit={can('settings:write')} update={update} />}
      </div>
    </AppShell.Main>
  </AppShell>;
}
