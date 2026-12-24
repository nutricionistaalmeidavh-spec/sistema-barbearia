'use strict';
// Ponte mínima e explícita entre a tela e o Electron. Só expõe o que a tela precisa.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nexusDesktop', {
  savePdf: fileName => ipcRenderer.invoke('nexus:save-pdf', String(fileName ?? 'documento.pdf')),
  printers: () => ipcRenderer.invoke('nexus:printers'),
  printReceipt: job => ipcRenderer.invoke('nexus:print-receipt', { lines: job?.lines, paperMm: job?.paperMm, printerName: job?.printerName }),
  relaunch: () => ipcRenderer.invoke('nexus:relaunch'),
  updateState: () => ipcRenderer.invoke('nexus:update-state'),
  checkUpdate: () => ipcRenderer.invoke('nexus:update-check'),
  downloadUpdate: () => ipcRenderer.invoke('nexus:update-download'),
  installUpdate: () => ipcRenderer.invoke('nexus:update-install'),
  onUpdate: callback => {
    const listener = (_e, state) => callback(state);
    ipcRenderer.on('nexus:update', listener);
    return () => ipcRenderer.removeListener('nexus:update', listener);
  },
});
