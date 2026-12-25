'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { removeLeftovers } = require('../src/server/files');
const { createHoplaServer } = require('../src/server/server');

const MB = 1024 * 1024;

// Każdy test dostaje własny folder i własny serwer na wolnym porcie.
function setup(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hopla-test-'));
  const saveDir = path.join(dir, 'odebrane');
  const server = createHoplaServer({ host: '127.0.0.1', saveDir, ...options });
  t.after(async () => {
    server.stop();
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  return {
    server,
    saveDir,
    makeFile(name, content) {
      const filePath = path.join(dir, name);
      fs.writeFileSync(filePath, content);
      return filePath;
    },
    received: () => (fs.existsSync(saveDir) ? fs.readdirSync(saveDir).sort() : []),
  };
}

function upload(session, name, body) {
  return fetch(`${session.url}/upload?name=${encodeURIComponent(name)}`, { method: 'POST', body });
}

async function waitFor(condition, what) {
  for (let i = 0; i < 250; i++) {
    if (condition()) return;
    await sleep(20);
  }
  assert.fail(`Nie doczekano się: ${what}`);
}

test('lista plików pokazuje nazwę i rozmiar, ale nie ścieżkę', async (t) => {
  const { server, makeFile } = setup(t);
  const session = await server.openSession([makeFile('a.txt', 'abc')]);
  const res = await fetch(`${session.url}/files`);
  const { files, expiresIn } = await res.json();
  assert.deepEqual(files, [{ id: '1', name: 'a.txt', size: 3 }]);
  assert.ok(expiresIn > 0 && expiresIn <= 10 * 60 * 1000);
});

test('pobiera plik z polskimi znakami w nazwie', async (t) => {
  const { server, makeFile } = setup(t);
  const name = "zażółć gęślą (1) 100% 'jaźń'.txt";
  const session = await server.openSession([makeFile(name, 'treść')]);
  const res = await fetch(`${session.url}/files/1`);
  assert.equal(res.status, 200);
  const header = res.headers.get('content-disposition');
  assert.match(header, /^attachment; /);
  assert.equal(decodeURIComponent(header.split("filename*=UTF-8''")[1]), name);
  assert.equal(await res.text(), 'treść');
});

test('duży plik dociera bez zmian', async (t) => {
  const { server, makeFile } = setup(t);
  const content = crypto.randomBytes(64 * MB);
  const session = await server.openSession([makeFile('film.mp4', content)]);
  const res = await fetch(`${session.url}/files/1`);
  assert.equal(res.headers.get('content-length'), String(content.length));
  assert.ok(content.equals(Buffer.from(await res.arrayBuffer())));
});

test('pusty plik i zapytanie HEAD działają', async (t) => {
  const { server, makeFile } = setup(t);
  const session = await server.openSession([makeFile('pusty.txt', ''), makeFile('a.txt', 'abc')]);
  assert.equal(await (await fetch(`${session.url}/files/1`)).text(), '');
  const head = await fetch(`${session.url}/files/2`, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '3');
});

test('zły token zwraca 404 i niczego nie zapisuje', async (t) => {
  const { server, makeFile, received } = setup(t);
  const session = await server.openSession([makeFile('a.txt', 'abc')]);
  const bad = { url: session.url.replace(session.token, 'x'.repeat(32)) };
  assert.equal((await fetch(`${bad.url}/files`)).status, 404);
  assert.equal((await fetch(`${bad.url}/files/1`)).status, 404);
  assert.equal((await upload(bad, 'a.txt', 'abc')).status, 404);
  assert.deepEqual(received(), []);
});

test('wygasły token zwraca 404', async (t) => {
  let now = Date.now();
  const { server, makeFile } = setup(t, { now: () => now });
  const old = await server.openSession([makeFile('a.txt', 'abc')]);
  now += 6 * 60 * 1000;
  const fresh = await server.openSession(); // druga sesja trzyma serwer włączony
  now += 5 * 60 * 1000;
  assert.equal((await fetch(`${old.url}/files/1`)).status, 404);
  assert.equal((await fetch(`${fresh.url}/files`)).status, 200);
});

test('nieznany plik, adres i metoda zwracają 404', async (t) => {
  const { server, makeFile } = setup(t);
  const session = await server.openSession([makeFile('a.txt', 'abc')]);
  for (const end of ['/files/2', '/files/..%2F..%2Fa.txt', '/upload', '/upload/1', '/inne']) {
    assert.equal((await fetch(session.url + end)).status, 404, end);
  }
  assert.equal((await fetch(`${session.url}/files/1`, { method: 'DELETE' })).status, 404);
});

test('plik usunięty z dysku po utworzeniu linku zwraca 404', async (t) => {
  const { server, makeFile } = setup(t);
  const filePath = makeFile('a.txt', 'abc');
  const session = await server.openSession([filePath]);
  fs.rmSync(filePath);
  const res = await fetch(`${session.url}/files/1`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'file_missing' });
});

test('serwer działa tylko podczas sesji i umie wystartować ponownie', async (t) => {
  const { server } = setup(t);
  assert.equal(server.isRunning(), false);
  const first = await server.openSession();
  assert.equal(server.isRunning(), true);
  server.closeSession(first.token);
  assert.equal(server.isRunning(), false);
  await assert.rejects(fetch(`${first.url}/files`));
  const second = await server.openSession();
  assert.equal((await fetch(`${second.url}/files`)).status, 200);
});

test('serwer sam się wyłącza, gdy czas minie', async (t) => {
  const { server } = setup(t, { ttlMs: 50 });
  await server.openSession();
  await waitFor(() => !server.isRunning(), 'wyłączenie serwera');
});

test('trwające pobieranie kończy się mimo zamknięcia sesji', async (t) => {
  const { server, makeFile } = setup(t);
  const content = crypto.randomBytes(64 * MB);
  const session = await server.openSession([makeFile('film.mp4', content)]);
  const req = http.get(`${session.url}/files/1`);
  const [res] = await once(req, 'response');
  server.closeSession(session.token);
  assert.equal(server.isRunning(), false);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  assert.ok(content.equals(Buffer.concat(chunks)));
});

test('zapisuje plik z telefonu i powiadamia aplikację', async (t) => {
  const events = [];
  const { server, saveDir, received } = setup(t, { onTransfer: (event) => events.push(event) });
  const session = await server.openSession();
  const content = crypto.randomBytes(16 * MB);
  const res = await upload(session, 'zdjęcie.jpg', content);
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { name: 'zdjęcie.jpg', size: content.length });
  assert.deepEqual(received(), ['zdjęcie.jpg']);
  assert.ok(content.equals(fs.readFileSync(path.join(saveDir, 'zdjęcie.jpg'))));
  const last = events.at(-1);
  assert.equal(last.state, 'done');
  assert.equal(last.direction, 'up');
  assert.equal(last.path, path.join(saveDir, 'zdjęcie.jpg'));
  assert.ok(events.some((event) => event.state === 'active' && event.bytes > 0), 'brak postępu');
});

test('nazwy ../ i CON nie wychodzą poza folder odbioru', async (t) => {
  const { server, saveDir, received } = setup(t);
  const session = await server.openSession();
  await upload(session, '../../evil.txt', 'x');
  await upload(session, 'CON', 'x');
  assert.deepEqual(received(), ['_CON', 'evil.txt']);
  assert.deepEqual(fs.readdirSync(path.dirname(saveDir)), ['odebrane']);
});

test('dwa pliki o tej samej nazwie: żaden nie jest nadpisany', async (t) => {
  const { server, saveDir, received } = setup(t);
  const session = await server.openSession();
  await upload(session, 'zdjecie.jpg', 'pierwszy');
  await upload(session, 'ZDJECIE.jpg', 'drugi');
  assert.equal(fs.readFileSync(path.join(saveDir, 'zdjecie.jpg'), 'utf8'), 'pierwszy');
  assert.equal(fs.readFileSync(path.join(saveDir, 'ZDJECIE (1).jpg'), 'utf8'), 'drugi');
  assert.equal(received().length, 2);
});

test('dziesięć plików o tej samej nazwie wysłanych naraz', async (t) => {
  const { server, saveDir, received } = setup(t);
  const session = await server.openSession();
  const bodies = Array.from({ length: 10 }, (_, i) => `plik nr ${i}`);
  await Promise.all(bodies.map((body) => upload(session, 'a.txt', body)));
  const saved = received().map((name) => fs.readFileSync(path.join(saveDir, name), 'utf8'));
  assert.deepEqual(saved.sort(), bodies);
});

test('przerwany transfer nie zostawia śladu', async (t) => {
  const states = [];
  const { server, received } = setup(t, { onTransfer: (event) => states.push(event.state) });
  const session = await server.openSession();
  const req = http.request(`${session.url}/upload?name=film.mp4`, {
    method: 'POST',
    headers: { 'Content-Length': 10 * MB },
  });
  req.on('error', () => {}); // zerwanie połączenia jest tu celowe
  req.write(Buffer.alloc(MB));
  await waitFor(() => received().some((name) => name.endsWith('.part')), 'plik tymczasowy');
  req.destroy();
  await waitFor(() => received().length === 0, 'usunięcie pliku tymczasowego');
  // Zdarzenie przychodzi chwilę po usunięciu pliku.
  await waitFor(() => states.at(-1) === 'failed', 'zdarzenie o przerwaniu');
  assert.ok(!states.includes('done'));
  assert.equal((await fetch(`${session.url}/files`)).status, 200);
});

test('strona dla telefonu działa, a zły token dostaje ją ze statusem 404', async (t) => {
  let phones = 0;
  const { server } = setup(t, { onPhone: () => phones++ });
  const session = await server.openSession();
  const res = await fetch(session.url);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(phones, 1);
  const bad = await fetch(session.url.replace(session.token, 'x'.repeat(32)));
  assert.equal(bad.status, 404);
  assert.match(bad.headers.get('content-type'), /html/);
  assert.equal(phones, 1);
});

test('oddaje tylko pliki strony, nic więcej z dysku', async (t) => {
  const { server } = setup(t);
  const { origin } = new URL((await server.openSession()).url);
  for (const name of ['phone.css', 'phone.js', 'icon.png']) {
    assert.equal((await fetch(`${origin}/assets/${name}`)).status, 200, name);
  }
  for (const name of ['server.js', '..%2Fserver%2Fserver.js', '%2e%2e/package.json', 'constructor']) {
    assert.equal((await fetch(`${origin}/assets/${name}`)).status, 404, name);
  }
});

test('pliki można dołożyć do działającego linku', async (t) => {
  const { server, makeFile } = setup(t);
  const session = await server.openSession([makeFile('a.txt', 'a')]);
  await server.addFiles(session.token, [makeFile('b.txt', 'bb')]);
  const { files } = await (await fetch(`${session.url}/files`)).json();
  assert.deepEqual(files.map((file) => file.name), ['a.txt', 'b.txt']);
  assert.equal(await (await fetch(`${session.url}/files/2`)).text(), 'bb');
  server.closeSession(session.token);
  assert.equal(await server.addFiles(session.token, [makeFile('c.txt', 'c')]), null);
});

test('sprzątanie usuwa tylko własne pliki tymczasowe', async (t) => {
  const { saveDir, received } = setup(t);
  fs.mkdirSync(saveDir);
  for (const name of ['.hopla-0123456789abcdef.part', '.hopla-moje.part', 'film.part']) {
    fs.writeFileSync(path.join(saveDir, name), 'x');
  }
  await removeLeftovers(saveDir);
  assert.deepEqual(received(), ['.hopla-moje.part', 'film.part']);
  await removeLeftovers(path.join(saveDir, 'nie-ma-takiego'));
});
