'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { LANGUAGES } = require('../src/main/settings');

// Teksty stron leżą w plikach dla przeglądarki, więc wyciągamy z nich samą stałą TEXT.
function pageTexts(file) {
  const code = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  return vm.runInNewContext(`${code.slice(0, code.indexOf('\n};\n') + 4)}; TEXT`);
}

const shape = (value) =>
  Object.entries(value).map(([key, entry]) => (entry && typeof entry === 'object' ? [key, shape(entry)] : [key, typeof entry]));

for (const [name, texts] of [
  ['pigułka', pageTexts('pill/strings.js')],
  ['telefon', pageTexts('phone/phone.js')],
  ['zasobnik', require('../src/main/strings')],
]) {
  test(`${name}: każdy język ma komplet tekstów`, () => {
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(LANGUAGES).sort());
    const expected = JSON.stringify(shape(texts.pl).sort());
    for (const lang of Object.keys(LANGUAGES)) assert.equal(JSON.stringify(shape(texts[lang]).sort()), expected, lang);
  });
}
