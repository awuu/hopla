'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Share } = require('../src/main/share');
const { listAddresses, pickAddress } = require('../src/server/network');

function setup(t, firewallExplained = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hopla-share-'));
  const file = path.join(dir, 'a.txt');
  fs.writeFileSync(file, 'abc');
  const share = new Share({
    settings: { saveDir: path.join(dir, 'odebrane'), firewallExplained },
    onChange: () => {},
  });
  t.after(async () => {
    share.stop();
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  return { share, dir, file };
}

// Te testy potrzebują prawdziwej karty sieciowej.
const online = { skip: pickAddress() ? false : 'brak sieci' };

test('pierwszy raz najpierw tłumaczy pytanie zapory, potem włącza serwer', online, async (t) => {
  const { share, file } = setup(t, false);
  await share.share([file]);
  assert.equal(share.state.askFirewall, true);
  assert.equal(share.state.session, null);
  await share.acceptFirewall();
  assert.equal(share.state.askFirewall, false);
  assert.equal(share.state.session.files[0].name, 'a.txt');
});

test('interfejs nie dostaje ścieżek z dysku', online, async (t) => {
  const { share, dir, file } = setup(t);
  await share.share([file]);
  const { url } = share.state.session;
  await fetch(`${url}/upload?name=b.txt`, { method: 'POST', body: 'abc' });
  const [upload] = share.state.transfers;
  assert.equal(upload.state, 'done');
  assert.ok(!JSON.stringify(share.state).includes(path.basename(dir)));
  assert.equal(share.receivedPath(upload.id), path.join(dir, 'odebrane', 'b.txt'));
});

test('sam folder daje podpowiedź, a folder obok pliku jest pomijany', online, async (t) => {
  const { share, dir, file } = setup(t);
  await share.share([dir]);
  assert.equal(share.state.notice, 'folder');
  assert.equal(share.state.session, null);
  await share.share([dir, file]);
  assert.equal(share.state.notice, 'someFolders');
  assert.equal(share.state.session.files.length, 1);
});

test('kolejne pliki trafiają do tego samego linku', online, async (t) => {
  const { share, file } = setup(t);
  await share.share([file]);
  const { url } = share.state.session;
  await share.share([file]);
  assert.equal(share.state.session.url, url);
  assert.equal(share.state.session.files.length, 2);
});

test('zmiana adresu daje nowy link z tymi samymi plikami', {
  skip: listAddresses().length > 1 ? false : 'potrzebne dwie karty sieciowe',
}, async (t) => {
  const { share, file } = setup(t);
  await share.share([file]);
  const { url } = share.state.session;
  await share.setHost('8.8.8.8');
  assert.equal(share.state.session.url, url, 'obcy adres jest ignorowany');
  const other = listAddresses().find((entry) => entry.address !== share.state.host);
  await share.setHost(other.address);
  assert.ok(share.state.session.url.includes(other.address));
  assert.equal(share.state.session.files.length, 1);
  await assert.rejects(fetch(url));
});

test('zakończenie wyłącza link', online, async (t) => {
  const { share, file } = setup(t);
  await share.share([file]);
  const { url } = share.state.session;
  share.end();
  assert.equal(share.state.session, null);
  await assert.rejects(fetch(url));
});
