'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { SessionStore } = require('./sessions');
const { meter, sanitizeName, saveStream } = require('./files');

const IDLE_TIMEOUT = 2 * 60 * 1000;

// Adresy:
//   GET  /s/<token>                strona dla telefonu
//   GET  /assets/<nazwa>           wygląd i skrypt strony, bez żadnych danych
//   GET  /s/<token>/files          lista plików (JSON)
//   GET  /s/<token>/files/<id>     pobranie pliku
//   POST /s/<token>/upload?name=…  wysłanie pliku, treść to same bajty pliku
const ROUTE = /^\/s\/([\w-]{32})(?:\/(files|upload)(?:\/(\d+))?)?$/;

// Tylko te pliki wolno wysłać. Nazwa z adresu nigdy nie staje się ścieżką.
const PAGE = { path: '../phone/index.html', type: 'text/html; charset=utf-8' };
const ASSETS = {
  '/assets/phone.css': { path: '../phone/phone.css', type: 'text/css; charset=utf-8' },
  '/assets/phone.js': { path: '../phone/phone.js', type: 'text/javascript; charset=utf-8' },
  '/assets/icon.png': { path: '../assets/icon.png', type: 'image/png' },
};
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
  "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function sendAsset(res, status, asset) {
  const content = await fs.promises.readFile(path.join(__dirname, asset.path));
  res.writeHead(status, { 'Content-Type': asset.type, 'Content-Security-Policy': PAGE_CSP });
  res.end(content);
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

// Nagłówki HTTP nie przyjmują polskich liter, więc taką nazwę wysyłamy
// w polu "filename*", zakodowaną w UTF-8. Rozumieją je wszystkie dzisiejsze przeglądarki.
function contentDisposition(name) {
  if (/^[\w .()-]+$/.test(name)) return `attachment; filename="${name}"`;
  const encoded = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename*=UTF-8''${encoded}`;
}

// Telefon dostaje tylko te trzy pola, nigdy ścieżkę z dysku.
function publicFile({ id, name, size }) {
  return { id, name, size };
}

async function describeFile(filePath, id) {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) throw new Error(`To nie jest plik: ${filePath}`);
  return { id, name: path.basename(filePath), size: stat.size, path: filePath };
}

async function sendFile(req, res, file, track) {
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
    const report = track({ direction: 'down', fileId: file.id, name: file.name, size });
    // "end" pilnuje, żeby wysłać dokładnie tyle, ile obiecał Content-Length,
    // nawet jeśli plik w tym czasie urośnie.
    try {
      const source = handle.createReadStream({ end: size - 1, autoClose: false });
      await pipeline(source, meter((bytes) => report({ bytes })), res);
      report({ state: 'done' });
    } catch (error) {
      report({ state: 'failed' });
      throw error;
    }
  } finally {
    await handle.close();
  }
}

// host     adres karty sieciowej, na której serwer słucha
// saveDir  folder na pliki z telefonu
// onPhone    telefon otworzył stronę
// onTransfer postęp i wynik każdego transferu, w obie strony
// onEnd      ostatni link przestał działać
function createHoplaServer({
  host, port = 0, saveDir, ttlMs, now,
  onPhone = () => {}, onTransfer = () => {}, onEnd = () => {},
}) {
  let httpServer = null;
  let starting = null;
  let nextFileId = 1;
  let nextTransferId = 1;

  function track(details) {
    const transfer = { id: nextTransferId++, bytes: 0, state: 'active', ...details };
    const report = (changes) => {
      Object.assign(transfer, changes);
      onTransfer({ ...transfer });
    };
    report({});
    return report;
  }

  const describeAll = (filePaths) =>
    Promise.all(filePaths.map((filePath) => describeFile(filePath, String(nextFileId++))));

  // Ostatnia sesja się skończyła: nie przyjmujemy nowych połączeń.
  // close() pozwala dokończyć transfery, które już trwają.
  const sessions = new SessionStore({ ttlMs, now, onEmpty: () => {
    httpServer?.close();
    starting = null;
    onEnd();
  } });

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Bez podtrzymywania połączeń serwer może się zamknąć od razu po transferze.
    res.setHeader('Connection', 'close');

    const url = new URL(req.url, 'http://hopla');
    const isRead = req.method === 'GET' || req.method === 'HEAD';
    if (isRead && Object.hasOwn(ASSETS, url.pathname)) return sendAsset(res, 200, ASSETS[url.pathname]);

    const [, token, action, fileId] = ROUTE.exec(url.pathname) ?? [];
    const session = sessions.get(token);
    if (!session) {
      // Zamiast surowego błędu człowiek dostaje stronę "link wygasł".
      if (token && !action) return sendAsset(res, 404, PAGE);
      return sendJson(res, 404, { error: 'not_found' });
    }

    if (!action && isRead) {
      onPhone();
      return sendAsset(res, 200, PAGE);
    }
    if (action === 'files' && isRead) {
      if (!fileId) {
        return sendJson(res, 200, {
          files: [...session.files.values()].map(publicFile),
          // Czas, który został, a nie godzina: zegar telefonu może się różnić.
          expiresIn: session.expiresAt - (now ?? Date.now)(),
        });
      }
      const file = session.files.get(fileId);
      return file ? sendFile(req, res, file, track) : sendJson(res, 404, { error: 'not_found' });
    }
    if (action === 'upload' && !fileId && req.method === 'POST') {
      const name = url.searchParams.get('name');
      const report = track({
        direction: 'up',
        name: sanitizeName(name),
        size: Number(req.headers['content-length']) || 0,
      });
      try {
        const saved = await saveStream(req, saveDir, name, (bytes) => report({ bytes }));
        report({ ...saved, state: 'done' });
        return sendJson(res, 201, { name: saved.name, size: saved.size });
      } catch (error) {
        report({ state: 'failed' });
        throw error;
      }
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
      const files = await describeAll(filePaths);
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
    // Zwraca opis dodanych plików albo null, gdy link już nie działa.
    async addFiles(token, filePaths) {
      const files = await describeAll(filePaths);
      return sessions.addFiles(token, files) ? files.map(publicFile) : null;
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
