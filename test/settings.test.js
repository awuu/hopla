'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadSettings, saveSettings } = require('../src/main/settings');

const defaults = { position: 'center', saveDir: path.resolve('odebrane'), firewallExplained: false };

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hopla-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'nowy', 'settings.json');
}

test('ustawienia przeżywają zapis i odczyt', (t) => {
  const file = tempFile(t);
  const changed = { ...defaults, position: 'right', firewallExplained: true, lang: 'zh', background: false };
  saveSettings(file, changed);
  assert.deepEqual(loadSettings(file, defaults), changed);
});

test('brak pliku i zepsuty plik dają wartości domyślne', (t) => {
  const file = tempFile(t);
  assert.deepEqual(loadSettings(file, defaults), defaults);
  fs.mkdirSync(path.dirname(file));
  for (const content of ['', '{zepsute', 'null', '[]']) {
    fs.writeFileSync(file, content);
    assert.deepEqual(loadSettings(file, defaults), defaults, content);
  }
});

test('złe wartości są pomijane, a dobre zostają', (t) => {
  const file = tempFile(t);
  saveSettings(file, { position: 'góra', saveDir: '../obok', firewallExplained: true, lang: 'toString', background: 'tak', obce: 1 });
  assert.deepEqual(loadSettings(file, defaults), { ...defaults, firewallExplained: true });
});
