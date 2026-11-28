'use strict';
// Janela Electron endurecida. Origem: PDV-Nexus-2.0 apps/desktop/main.cjs (MIT), adaptado.
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
let host, appUrl, quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

app.whenReady().then(async () => {
  const { createApp } = await import('../server/src/server.mjs');
  host = createApp({ dataPath: path.join(app.getPath('userData'), 'barbearia.db') });
  appUrl = await host.listen({ port: 0 });
  const win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 1024, minHeight: 640, show: false, title: 'Nexus Barber',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  });
  win.removeMenu();
  // Só o link do WhatsApp (wa.me) sai do sistema, e abre no navegador padrão.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/wa\.me\/\d{10,15}(\?text=[^#]*)?$/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(appUrl + '/')) e.preventDefault(); });
  win.webContents.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  win.once('ready-to-show', () => win.show());
  await win.loadURL(appUrl + '/ui/');
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', e => {
  if (!host || quitting) return;
  e.preventDefault(); quitting = true;
  void host.close().finally(() => app.quit());
});
