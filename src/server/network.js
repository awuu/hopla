'use strict';

const os = require('node:os');

const VIRTUAL_NAME =
  /vethernet|wsl|hyper-v|virtualbox|vmware|docker|vpn|tailscale|zerotier|wireguard|nordlynx|\btap\b|\btun\b/i;

// Początek adresu MAC zdradza producenta karty. VirtualBox i Hyper-V
// potrafią nazywać się w Windows zwyczajnie, np. "Ethernet 3".
const VIRTUAL_MAC = /^(00:15:5d|0a:00:27|08:00:27|00:50:56|00:0c:29)/i;

const PRIVATE_ADDRESS = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

function isVirtual(name, info) {
  return (
    VIRTUAL_NAME.test(name) ||
    VIRTUAL_MAC.test(info.mac) ||
    // Maska /32 to sieć z jednym komputerem: typowy VPN, telefonu tam nie ma.
    info.netmask === '255.255.255.255'
  );
}

function score(entry) {
  if (entry.virtual) return 0;
  if (!PRIVATE_ADDRESS.test(entry.address)) return 1;
  return /wi-?fi|wlan|wireless/i.test(entry.name) ? 3 : 2;
}

// Wszystkie adresy, od najlepszego. Wirtualne zostają na końcu listy,
// żeby użytkownik mógł je wybrać ręcznie.
function listAddresses(interfaces = os.networkInterfaces()) {
  return Object.entries(interfaces)
    .flatMap(([name, infos]) =>
      infos
        .filter((info) => info.family === 'IPv4' && !info.internal)
        // 169.254.x.x znaczy: karta nie dostała adresu, czyli nie ma sieci.
        .filter((info) => !info.address.startsWith('169.254.'))
        .map((info) => ({ name, address: info.address, virtual: isVirtual(name, info) })),
    )
    .sort((a, b) => score(b) - score(a));
}

// Najlepszy adres dla telefonu albo undefined, gdy nie ma prawdziwej sieci.
function pickAddress(interfaces) {
  return listAddresses(interfaces).find((entry) => !entry.virtual)?.address;
}

module.exports = { listAddresses, pickAddress };
