'use strict';
// Janela Electron endurecida. Origem: PDV-Nexus-2.0 apps/desktop/main.cjs (MIT), adaptado.
const { app, BrowserWindow, shell, ipcMain, dialog, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
let host, appUrl, quitting = false, update = { status: 'idle' };

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });

app.whenReady().then(async () => {
  const { createApp } = await import('../server/src/server.mjs');
  const { readEdition } = await import('../server/src/license.mjs');
  const edition = readEdition();
  // Recibo da licença cifrado pelo Windows (DPAPI).
  const vault = {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: text => safeStorage.encryptString(text),
    decrypt: bytes => safeStorage.decryptString(bytes),
  };
  host = createApp({ dataPath: path.join(app.getPath('userData'), 'barbearia.db'), edition, vault });
  appUrl = await host.listen({ port: 0 });
  const win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 1024, minHeight: 640, show: false, title: 'Nexus Barber',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, preload: path.join(__dirname, 'preload.cjs') },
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
  const fromApp = event => event.sender === win.webContents && !!event.senderFrame?.url.startsWith(appUrl + '/');
  // Restauração de backup: o servidor marca o pedido e a troca acontece ao reabrir.
  ipcMain.handle('nexus:relaunch', event => { if (!fromApp(event)) return false; app.relaunch(); app.quit(); return true; });
  setupUpdates(win, edition, fromApp);
  // Extrato de comissão e relatórios: a tela pede, o Electron gera o PDF e pergunta onde salvar.
  ipcMain.handle('nexus:save-pdf', async (event, fileName) => {
    if (!fromApp(event)) return null;
    const safe = String(fileName).replace(/[^\w.\-]+/g, '-').slice(0, 80).replace(/(\.pdf)?$/i, '.pdf');
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safe), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return null;
    await fs.writeFile(filePath, await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true }));
    shell.showItemInFolder(filePath);
    return filePath;
  });
  setupPrinting(win, fromApp);
  // Exportação (Excel/CSV): pergunta onde salvar, começando em Documentos, e mostra o arquivo na pasta.
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
    item.once('done', (_ev, state) => { if (state === 'completed') shell.showItemInFolder(item.getSavePath()); });
  });
  await win.loadURL(appUrl + '/ui/');
});
/**
 * Atualização automática (electron-updater). Edição livre: GitHub Releases deste repositório,
 * só versões publicadas (rascunho não chega). Edição comercial: GitHub Releases quando licenciada pela
 * Central, endereço próprio do manifesto ou nenhum.
 * Pergunta antes de baixar e só instala quando a pessoa clica em "Reiniciar e atualizar".
 * O banco é copiado antes de qualquer migração (db.mjs), então uma versão nova nunca perde dados.
 */
function setupUpdates(win, edition, fromApp) {
  const push = next => { update = next; if (!win.isDestroyed()) win.webContents.send('nexus:update', update); };
  ipcMain.handle('nexus:update-state', event => (fromApp(event) ? { ...update, version: app.getVersion() } : null));
  if (!app.isPackaged || edition.updates === false || (edition.edition === 'commercial' && edition.licensing !== 'central' && !edition.updateUrl)) {
    update = { status: 'disabled', reason: app.isPackaged ? 'edition' : 'dev' };
    return;
  }
  const { autoUpdater } = require('electron-updater');
  if (edition.updateUrl) autoUpdater.setFeedURL({ provider: 'generic', url: edition.updateUrl });
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  let refused = null;
  autoUpdater.on('checking-for-update', () => push({ status: 'checking' }));
  autoUpdater.on('update-not-available', () => push({ status: 'current', checkedAt: new Date().toISOString() }));
  const download = version => { push({ status: 'downloading', version, percent: 0 }); autoUpdater.downloadUpdate().catch(() => {}); };
  autoUpdater.on('update-available', async i => {
    push({ status: 'available', version: i.version });
    if (refused === i.version || win.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(win, { type: 'info', title: 'Atualização disponível', message: `A versão ${i.version} está disponível.`, detail: 'Quer baixar agora? Você continua usando o sistema enquanto isso.', buttons: ['Baixar', 'Agora não'], defaultId: 0, cancelId: 1, noLink: true });
    if (response === 0) download(i.version); else refused = i.version;
  });
  ipcMain.handle('nexus:update-download', event => { if (fromApp(event) && update.status === 'available') download(update.version); return true; });
  autoUpdater.on('download-progress', p => push({ ...update, status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', i => push({ status: 'ready', version: i.version, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.slice(0, 2000) : null }));
  autoUpdater.on('error', e => push({ status: 'error', message: String(e?.message ?? e).slice(0, 300) }));
  const check = () => (['downloading', 'ready'].includes(update.status) ? null : autoUpdater.checkForUpdates().catch(() => {}));
  ipcMain.handle('nexus:update-check', event => { if (fromApp(event)) void check(); return true; });
  ipcMain.handle('nexus:update-install', async event => {
    if (!fromApp(event) || update.status !== 'ready') return false;
    quitting = true;
    await host.close();
    autoUpdater.quitAndInstall(true, true);
    return true;
  });
  setTimeout(check, 30_000).unref?.();
  setInterval(check, 6 * 3600_000).unref?.();
}

/**
 * Impressora térmica (recibo não fiscal): a tela manda as linhas já formatadas (32 ou 48 colunas)
 * e o Electron imprime numa janela escondida, direto na impressora escolhida, sem a caixa de diálogo.
 * Funciona com qualquer térmica instalada no Windows com o driver do fabricante (Elgin, Bematech, Epson, Daruma...).
 */
function setupPrinting(win, fromApp) {
  ipcMain.handle('nexus:printers', async event => {
    if (!fromApp(event)) return [];
    return (await win.webContents.getPrintersAsync()).map(p => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  });
  ipcMain.handle('nexus:print-receipt', async (event, job) => {
    if (!fromApp(event)) return { ok: false, error: 'Origem não permitida' };
    const lines = Array.isArray(job?.lines) ? job.lines.slice(0, 400).map(l => String(l).slice(0, 64)) : [];
    const paperMm = job?.paperMm === 58 ? 58 : 80;
    if (!lines.length) return { ok: false, error: 'Nada para imprimir' };
    const esc = t => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    // Fonte em mm: 48 colunas em 72 mm úteis (80 mm) e 32 em 48 mm (58 mm) dão 1,5 mm por caractere.
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${paperMm}mm auto;margin:0}html,body{margin:0;padding:0}
      pre{margin:0;padding:2mm ${paperMm === 80 ? 4 : 5}mm 6mm;font:bold 2.5mm/1.35 "Consolas","Courier New",monospace;white-space:pre;color:#000}</style></head>
      <body><pre>${esc(lines.join('\n'))}</pre></body></html>`;
    const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
    try {
      await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const heightMicrons = Math.ceil((lines.length * 2.5 * 1.35 + 10) * 1000);
      return await new Promise(resolve => pw.webContents.print({
        silent: true, printBackground: false, deviceName: job?.printerName || undefined, margins: { marginType: 'none' },
        pageSize: { width: paperMm * 1000, height: Math.max(heightMicrons, 30000) },
      }, (ok, reason) => resolve(ok ? { ok: true } : { ok: false, error: reason || 'A impressora não respondeu' })));
    } finally { pw.destroy(); }
  });
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', e => {
  if (!host || quitting) return;
  e.preventDefault(); quitting = true;
  void host.close().finally(() => app.quit());
});
