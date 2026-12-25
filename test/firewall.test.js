'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { firewallScript } = require('../src/main/firewall');

const script = firewallScript("C:\\Program Files\\Ada's\\Hopla.exe", 1234);

test('wyjątek dotyczy tylko Hopli i tylko sieci lokalnej', () => {
  assert.match(script, /New-NetFirewallRule .*-Program 'C:\\Program Files\\Ada''s\\Hopla\.exe' -Protocol TCP -RemoteAddress LocalSubnet/);
  assert.doesNotMatch(script, /Set-NetFirewallProfile|Enabled False/);
});

test('wyjątek znika po zamknięciu programu', () => {
  assert.ok(script.indexOf('Wait-Process -Id 1234') < script.lastIndexOf('Remove-NetFirewallRule'));
});

test('skrypt nie zawiera cudzysłowu, który przerwałby polecenie', () => {
  assert.ok(!script.includes('"'));
});
