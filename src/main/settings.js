'use strict';

const fs = require('node:fs');
const path = require('node:path');

const POSITIONS = ['left', 'center', 'right'];
const LANGUAGES = { pl: 'Polski', en: 'English', zh: '中文', ru: 'Русский' };

// Każde pole ma sprawdzenie. Uszkodzony lub ręcznie zmieniony plik
// nie może wywrócić aplikacji: złe wartości wracają do domyślnych.
const VALID = {
  position: (value) => POSITIONS.includes(value),
  saveDir: (value) => typeof value === 'string' && path.isAbsolute(value),
  firewallExplained: (value) => typeof value === 'boolean',
  // Brak tych dwóch znaczy, że trzeba o nie zapytać.
  lang: (value) => typeof value === 'string' && Object.hasOwn(LANGUAGES, value),
  background: (value) => typeof value === 'boolean',
};

function loadSettings(file, defaults) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {};
  } catch {
    // Pierwsze uruchomienie albo zepsuty plik: zostają wartości domyślne.
  }
  const settings = { ...defaults };
  for (const [key, isValid] of Object.entries(VALID)) {
    if (isValid(saved[key])) settings[key] = saved[key];
  }
  return settings;
}

function saveSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
}

module.exports = { LANGUAGES, POSITIONS, loadSettings, saveSettings };
