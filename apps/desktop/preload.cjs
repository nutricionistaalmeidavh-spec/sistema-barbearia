'use strict';
// Ponte mínima e explícita entre a tela e o Electron. Só expõe o que a tela precisa.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nexusDesktop', {
  savePdf: fileName => ipcRenderer.invoke('nexus:save-pdf', String(fileName ?? 'documento.pdf')),
});
