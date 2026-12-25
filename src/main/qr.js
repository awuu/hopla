'use strict';

const QRCode = require('qrcode');

const MARGIN = 2; // biały margines wokół kodu, liczony w modułach
const EYE = 7; // trzy duże kwadraty w rogach mają zawsze 7 x 7 modułów
const DARK = '#1c1c1e';

// Kod QR z okrągłymi punktami. Paczka qrcode liczy układ, a my tylko rysujemy go jako SVG.
// Poziom korekcji Q pozwala odczytać kod nawet przy 25% nieczytelnych punktów.
function qrImage(url) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'Q' });
  const last = modules.size - EYE;
  const isEye = (x, y) => (x < EYE && y < EYE) || (x >= last && y < EYE) || (x < EYE && y >= last);

  let dots = '';
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x) && !isEye(x, y)) dots += `M${x + 0.04} ${y + 0.5}a.46.46 0 1 1 .92 0a.46.46 0 1 1-.92 0`;
    }
  }
  const eyes = [[0, 0], [last, 0], [0, last]].map(([x, y]) =>
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${DARK}"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="1" fill="${DARK}"/>`).join('');

  const side = modules.size + 2 * MARGIN;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-MARGIN} ${-MARGIN} ${side} ${side}">` +
    `<path fill="#fff" d="M${-MARGIN} ${-MARGIN}h${side}v${side}h${-side}z"/>` +
    `<path fill="${DARK}" d="${dots}"/>${eyes}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

module.exports = { qrImage };
