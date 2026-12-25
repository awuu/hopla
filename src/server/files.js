'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const FALLBACK_NAME = 'plik';
const MAX_NAME_LENGTH = 120;

// Znaki sterujące i znaki zakazane w nazwach plików Windows.
const FORBIDDEN = /[\u0000-\u001f\u007f<>:"|?*]/g;

// Niewidoczne znaki zmieniające kierunek tekstu. Potrafią sprawić,
// że "fakturaexe.pdf" na ekranie jest naprawdę plikiem .exe.
const TEXT_DIRECTION = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

// Nazwy urządzeń Windows. Zakazane także z rozszerzeniem, np. "CON.txt".
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;

function trimName(name) {
  // Windows po cichu usuwa kropki i spacje z końca nazwy.
  return name.trimStart().replace(/[. ]+$/, '');
}

// Zamienia dowolny tekst z telefonu na bezpieczną nazwę pliku, bez ścieżki.
function sanitizeName(input) {
  let name = String(input ?? '')
    .toWellFormed()
    .normalize('NFC') // iPhone potrafi wysłać "ó" jako dwa znaki: "o" i kreskę
    .split(/[\\/]/)
    .pop()
    .replace(TEXT_DIRECTION, '')
    .replace(FORBIDDEN, '_');
  name = trimName(name);

  if (name.length > MAX_NAME_LENGTH) {
    let { name: base, ext } = path.parse(name);
    if (ext.length > 20) [base, ext] = [name, ''];
    // toWellFormed naprawia emoji przecięte w połowie.
    base = base.slice(0, MAX_NAME_LENGTH - ext.length).toWellFormed();
    name = trimName(base + ext);
  }

  if (name === '') return FALLBACK_NAME;
  if (RESERVED.test(name.split('.')[0].trimEnd())) return `_${name}`;
  return name;
}

// Zajmuje pierwszą wolną nazwę: "a.jpg", potem "a (1).jpg", "a (2).jpg"...
// Flaga "wx" znaczy: utwórz plik albo zgłoś błąd, jeśli już istnieje.
// Sprawdzenie i utworzenie to jeden krok, więc dwa transfery naraz
// nie dostaną tej samej nazwy.
async function reserveName(dir, name) {
  const { name: base, ext } = path.parse(name);
  for (let i = 0; ; i++) {
    const target = path.join(dir, i === 0 ? name : `${base} (${i})${ext}`);
    try {
      const handle = await fs.promises.open(target, 'wx');
      await handle.close();
      return target;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

// Przepuszcza dane bez zmian i mówi, ile bajtów już przeszło.
function meter(onBytes) {
  let total = 0;
  return new Transform({
    transform(chunk, encoding, done) {
      total += chunk.length;
      onBytes(total);
      done(null, chunk);
    },
  });
}

// Zapisuje strumień do pliku tymczasowego i dopiero po udanym końcu
// nadaje mu właściwą nazwę. Przerwany transfer niczego nie zostawia.
async function saveStream(stream, dir, requestedName, onBytes = () => {}) {
  await fs.promises.mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.hopla-${crypto.randomBytes(8).toString('hex')}.part`);
  let target;
  try {
    await pipeline(stream, meter(onBytes), fs.createWriteStream(temp, { flags: 'wx' }));
    const { size } = await fs.promises.stat(temp);
    target = await reserveName(dir, sanitizeName(requestedName));
    // Podmieniamy pusty plik, który przed chwilą sami utworzyliśmy.
    await fs.promises.rename(temp, target);
    return { name: path.basename(target), path: target, size };
  } catch (error) {
    await fs.promises.rm(temp, { force: true });
    if (target) await fs.promises.rm(target, { force: true });
    throw error;
  }
}

// Usuwa resztki po transferach przerwanych nagłym wyłączeniem komputera.
// Rusza tylko pliki o nazwie, którą nadaje sama Hopla.
async function removeLeftovers(dir) {
  const names = await fs.promises.readdir(dir).catch(() => []);
  const leftovers = names.filter((name) => /^\.hopla-[0-9a-f]{16}\.part$/.test(name));
  await Promise.all(leftovers.map((name) => fs.promises.rm(path.join(dir, name), { force: true })));
}

module.exports = { meter, removeLeftovers, sanitizeName, saveStream };
