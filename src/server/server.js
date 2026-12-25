'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { SessionStore } = require('./sessions');
const { saveStream } = require('./files');

const IDLE_TIMEOUT = 2 * 60 * 1000;

// Adresy:
//   GET  /s/<token>/files          lista plików (JSON)
//   GET  /s/<token>/files/<id>     pobranie pliku
//   POST /s/<token>/upload?name=…  wysłanie pliku, treść to same bajty pliku
const ROUTE = /^\/s\/([\w-]{32})\/(files|upload)(?:\/(\d+))?$/;

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

// Nagłówki HTTP nie przyjmują polskich liter. Wysyłamy więc dwie nazwy:
// prostą dla starych programów i pełną, zakodowaną w UTF-8.
function contentDisposition(name) {
  const simple = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const full = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename="${simple}"; filename*=UTF-8''${full}`;
}

// Telefon dostaje tylko te trzy pola, nigdy ścieżkę z dysku.
function publicFile({ id, name, size }) {
  return { id, name, size };
}

async function describeFile(filePath, index) {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error(`To nie jest plik: ${filePath}`);
  return { id: String(index + 1), name: path.basename(filePath), size: stat.size, path: filePath };
}

async function sendFile(req, res, file) {
  let handle;
  try {
    handle = await fs.promises.open(file.path, 'r');
  } catch {
    // Plik przeniesiono lub usunięto po utworzeniu linku.
    return sendJson(res, 404, { error: 'file_missing' });
  }
  try {
    const { size } = await handle.stat();
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': size,
      'Content-Disposition': contentDisposition(file.name),
    });
    if (req.method === 'HEAD' || size === 0) return res.end();
    // "end" pilnuje, żeby wysłać dokładnie tyle, ile obiecał Content-Length,
    // nawet jeśli plik w tym czasie urośnie.
    await pipeline(handle.createReadStream({ end: size - 1, autoClose: false }), res);
  } finally {
    await handle.close();
  }
}

// host     adres karty sieciowej, na której serwer słucha
// saveDir  folder na pliki z telefonu
// onUpload wywoływane po odebraniu pliku
function createHoplaServer({ host, port = 0, saveDir, ttlMs, now, onUpload = () => {} }) {
  let httpServer = null;
  let starting = null;

  // Ostatnia sesja się skończyła: nie przyjmujemy nowych połączeń.
  // close() pozwala dokończyć transfery, które już trwają.
  const sessions = new SessionStore({ ttlMs, now, onEmpty: () => {
    httpServer?.close();
    starting = null;
  } });

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Bez podtrzymywania połączeń serwer może się zamknąć od razu po transferze.
    res.setHeader('Connection', 'close');

    const url = new URL(req.url, 'http://hopla');
    const [, token, action, fileId] = ROUTE.exec(url.pathname) ?? [];
    const session = sessions.get(token);
    if (!session) return sendJson(res, 404, { error: 'not_found' });

    const isRead = req.method === 'GET' || req.method === 'HEAD';

    if (action === 'files' && isRead) {
      if (!fileId) return sendJson(res, 200, { files: [...session.files.values()].map(publicFile) });
      const file = session.files.get(fileId);
      return file ? sendFile(req, res, file) : sendJson(res, 404, { error: 'not_found' });
    }
    if (action === 'upload' && !fileId && req.method === 'POST') {
      const saved = await saveStream(req, saveDir, url.searchParams.get('name'));
      sendJson(res, 201, { name: saved.name, size: saved.size });
      return onUpload(saved);
    }
    return sendJson(res, 404, { error: 'not_found' });
  }

  async function start() {
    const server = http.createServer((req, res) => {
      handle(req, res).catch((error) => {
        // Rozłączony telefon to normalna sytuacja, a nie awaria serwera.
        if (res.headersSent || req.destroyed) return res.destroy();
        console.error('Błąd serwera:', error.message);
        sendJson(res, 500, { error: 'server_error' });
      });
    });
    // Node domyślnie ucina żądania po 5 minutach, a duży film idzie dłużej.
    // Zamiast tego zrywamy połączenie dopiero po 2 minutach ciszy.
    server.requestTimeout = 0;
    server.setTimeout(IDLE_TIMEOUT);
    server.listen(port, host);
    await once(server, 'listening');
    httpServer = server;
    return server;
  }

  return {
    // Tworzy link dla podanych plików. Pusta lista = tylko odbieranie z telefonu.
    async openSession(filePaths = []) {
      const files = await Promise.all(filePaths.map(describeFile));
      const session = sessions.create(files);
      try {
        starting ??= start();
        const server = await starting;
        return {
          token: session.token,
          expiresAt: session.expiresAt,
          files: files.map(publicFile),
          url: `http://${host}:${server.address().port}/s/${session.token}`,
        };
      } catch (error) {
        sessions.close(session.token);
        throw error;
      }
    },
    closeSession: (token) => sessions.close(token),
    isRunning: () => Boolean(httpServer?.listening),
    // Natychmiastowe wyłączenie, razem z trwającymi transferami.
    stop() {
      sessions.closeAll();
      httpServer?.closeAllConnections();
    },
  };
}

module.exports = { createHoplaServer };
