'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listAddresses, pickAddress } = require('../src/server/network');

function card(address, { netmask = '255.255.255.0', mac = 'a4:00:00:00:00:01', internal = false } = {}) {
  return [{ family: 'IPv4', address, netmask, mac, internal }];
}

const typicalPc = {
  'vEthernet (WSL (Hyper-V firewall))': card('172.31.240.1'),
  'Ethernet 10': card('10.212.0.5', { netmask: '255.255.255.255' }),
  'Ethernet 3': card('192.168.56.1', { mac: '0a:00:27:00:00:03' }),
  Tailscale: card('100.100.0.1'),
  Ethernet: card('169.254.10.10'),
  'Wi-Fi': card('192.168.0.123'),
  Loopback: card('127.0.0.1', { internal: true }),
};

test('wybiera Wi-Fi mimo VPN, WSL, VirtualBoxa i Tailscale', () => {
  assert.equal(pickAddress(typicalPc), '192.168.0.123');
});

test('wirtualne karty zostają na liście do ręcznego wyboru', () => {
  const list = listAddresses(typicalPc);
  assert.equal(list.length, 5);
  assert.deepEqual(list.filter((entry) => !entry.virtual).map((entry) => entry.name), ['Wi-Fi']);
});

test('działa komputer podłączony kablem', () => {
  assert.equal(pickAddress({ Ethernet: card('10.0.0.7') }), '10.0.0.7');
});

test('bez prawdziwej sieci nie zwraca adresu', () => {
  assert.equal(pickAddress({ Tailscale: card('100.100.0.1') }), undefined);
});
