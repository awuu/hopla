'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Jedyne drzwi między pigułką a resztą programu. Strona nie dostaje Node'a
// ani ogólnego ipcRenderer, tylko te konkretne funkcje.
contextBridge.exposeInMainWorld('hopla', {
  onState: (callback) => ipcRenderer.on('state', (event, state) => callback(state)),
  ready: () => ipcRenderer.send('ready'),
  // Ścieżkę odczytujemy z prawdziwego upuszczonego pliku. Strona nie może jej wymyślić.
  shareDropped: (files) =>
    ipcRenderer.send('share', files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)),
  choose: () => ipcRenderer.send('choose'),
  receive: () => ipcRenderer.send('receive'),
  acceptFirewall: () => ipcRenderer.send('accept-firewall'),
  end: () => ipcRenderer.send('end'),
  dismissNotice: () => ipcRenderer.send('dismiss-notice'),
  setHost: (address) => ipcRenderer.send('set-host', address),
  copyLink: () => ipcRenderer.send('copy-link'),
  showReceived: (id) => ipcRenderer.send('show-received', id),
  resize: (width, height) => ipcRenderer.send('resize', { width, height }),
});
