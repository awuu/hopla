'use strict';

// Ręczny test serwera bez Electrona:
//   node scripts/share.js "C:\ścieżka\do\pliku.jpg"
// Kod QR prowadzi prosto do pliku, bo strona na telefon powstanie w etapie 2.

const os = require('node:os');
const path = require('node:path');
const QRCode = require('qrcode');
const { createHoplaServer } = require('../src/server/server');
const { listAddresses, pickAddress } = require('../src/server/network');

async function main() {
  const [file, manualAddress] = process.argv.slice(2);
  if (!file) {
    throw new Error('Podaj plik: node scripts/share.js "C:\\plik.jpg" [adres IP komputera]');
  }
  const host = manualAddress ?? pickAddress();
  if (!host) throw new Error('Nie widzę sieci. Połącz komputer z Wi-Fi i spróbuj ponownie.');

  const server = createHoplaServer({
    host,
    saveDir: path.join(os.homedir(), 'Downloads', 'Hopla'),
    onUpload: (saved) => console.log(`Odebrano: ${saved.path}`),
  });
  const session = await server.openSession([path.resolve(file)]);
  const link = `${session.url}/files/${session.files[0].id}`;

  console.log(await QRCode.toString(link, { type: 'terminal', small: true }));
  console.log(`Plik:   ${session.files[0].name}`);
  console.log(`Adres:  ${link}`);
  console.log(`Ważny do ${new Date(session.expiresAt).toLocaleTimeString('pl-PL')}. Ctrl+C kończy.`);
  const others = listAddresses().filter((entry) => entry.address !== host);
  if (others.length) {
    console.log('\nTelefon się nie łączy? Inne adresy tego komputera (podaj jako drugi parametr):');
    for (const entry of others) console.log(`  ${entry.address}  ${entry.name}`);
  }
  process.on('SIGINT', () => server.stop());
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
