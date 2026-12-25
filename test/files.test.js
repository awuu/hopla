'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeName } = require('../src/server/files');

const cases = [
  ['zdjęcie z wakacji.jpg', 'zdjęcie z wakacji.jpg'],
  ['../../Windows/evil.txt', 'evil.txt'],
  ['..\\..\\evil.txt', 'evil.txt'],
  ['C:\\Windows\\evil.txt', 'evil.txt'],
  ['..', 'plik'],
  ['', 'plik'],
  [null, 'plik'],
  ['folder/', 'plik'],
  ['CON', '_CON'],
  ['nul.txt', '_nul.txt'],
  ['con .txt', '_con .txt'],
  ['COM1.tar.gz', '_COM1.tar.gz'],
  ['Konrad.txt', 'Konrad.txt'],
  ['a<b>c:d"e|f?g*h.txt', 'a_b_c_d_e_f_g_h.txt'],
  ['tajne.txt:ukryty', 'tajne.txt_ukryty'],
  ['linia\r\nX: 1.txt', 'linia__X_ 1.txt'],
  ['kropki...  ', 'kropki'],
  ['faktura\u202efdp.exe', 'fakturafdp.exe'],
  ['zdje\u0328cie.jpg', 'zdjęcie.jpg'],
];

for (const [input, expected] of cases) {
  test(`nazwa ${JSON.stringify(input)} daje ${JSON.stringify(expected)}`, () => {
    assert.equal(sanitizeName(input), expected);
  });
}

test('długa nazwa jest skracana, ale zachowuje rozszerzenie', () => {
  const name = sanitizeName('😀'.repeat(300) + '.jpg');
  assert.ok(name.length <= 120);
  assert.ok(name.endsWith('.jpg'));
  assert.ok(name.isWellFormed());
});
