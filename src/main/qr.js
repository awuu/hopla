'use strict';

const QRCode = require('qrcode');

const MARGIN = 2; // biały margines wokół kodu, liczony w modułach
const EYE = 7; // trzy duże kwadraty w rogach mają zawsze 7 x 7 modułów
const DARK = '#1c1c1e';
const MODULE = 'h.36a.3.3 0 0 1 .3.3v.36a.3.3 0 0 1-.3.3h-.36a.3.3 0 0 1-.3-.3v-.36a.3.3 0 0 1 .3-.3z';

// Kod QR z zaokrąglonymi rogami. Paczka qrcode liczy układ, a my tylko rysujemy go jako SVG.
// Okrągłe kropki wyglądały lżej, ale część kodów się nie skanowała. Zaokrąglone kwadraty
// zostawiają mniej bieli i czytały się zawsze, także na lekko nieostrym obrazie.
function qrImage(url) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const last = modules.size - EYE;
  const isEye = (x, y) => (x < EYE && y < EYE) || (x >= last && y < EYE) || (x < EYE && y >= last);

  let dots = '';
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x) && !isEye(x, y)) dots += `M${x + 0.32} ${y + 0.02}${MODULE}`;
    }
  }
  const eyes = [[0, 0], [last, 0], [0, last]].map(([x, y]) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.5" fill="none" stroke="${DARK}"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".75" fill="${DARK}"/>`).join('');

  const side = modules.size + 2 * MARGIN;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-MARGIN} ${-MARGIN} ${side} ${side}">` +
    `<path fill="#fff" d="M${-MARGIN} ${-MARGIN}h${side}v${side}h${-side}z"/>` +
    `<path fill="${DARK}" d="${dots}"/>${eyes}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

module.exports = { qrImage };
