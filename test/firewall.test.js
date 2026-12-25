'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RULE, allowScript, checkScript, denyScript } = require('../src/main/firewall');

const exe = "C:\\Program Files\\Ada's\\Hopla.exe";
const allow = allowScript(exe);

test('wyjątek dotyczy tylko Hopli i tylko sieci lokalnej', () => {
  assert.match(allow, /New-NetFirewallRule .*-Program 'C:\\Program Files\\Ada''s\\Hopla\.exe' -Protocol TCP -RemoteAddress LocalSubnet/);
  assert.doesNotMatch(allow, /Set-NetFirewallProfile|Enabled False/);
});

test('ponowne odblokowanie zastępuje wyjątek, zamiast dodawać drugi', () => {
  assert.ok(allow.indexOf('Remove-NetFirewallRule') < allow.indexOf('New-NetFirewallRule'));
  assert.equal(allow.match(/New-NetFirewallRule/g).length, 1);
});

test('usuwanie rusza tylko wyjątki Hopli', () => {
  assert.equal(denyScript(), `Remove-NetFirewallRule -DisplayName '${RULE}', 'Hopla (temporary)' -ErrorAction SilentlyContinue`);
});

test('sprawdzanie porównuje ścieżkę programu', () => {
  assert.match(checkScript(exe), /ApplicationName -eq 'C:\\Program Files\\Ada''s\\Hopla\.exe'/);
});

test('skrypty nie zawierają cudzysłowu, który przerwałby polecenie', () => {
  for (const script of [allow, denyScript()]) assert.ok(!script.includes('"'));
});
