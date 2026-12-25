'use strict';

const { execFile } = require('node:child_process');

const RULE = 'Hopla (local network)';
const OLD_RULE = 'Hopla (temporary)'; // tak nazywał się wyjątek w wersji 1.0.0

const quote = (value) => `'${value.replaceAll("'", "''")}'`;

// Tego nie robimy: wyłączanie całej zapory. Powstaje jeden stały wyjątek, tylko dla
// tego programu, tylko TCP i tylko dla urządzeń z tej samej sieci.
// Zostaje po zamknięciu Hopli, żeby Windows pytał o zgodę raz, a nie za każdym razem.
function allowScript(exe) {
  return [
    denyScript(),
    // "Anuluj" w oknie zapory tworzy regułę blokującą, a ta wygrywa z każdym wyjątkiem.
    `Get-NetFirewallApplicationFilter -Program ${quote(exe)} -ErrorAction SilentlyContinue | ` +
      "Get-NetFirewallRule | Where-Object { $_.Action -eq 'Block' } | Disable-NetFirewallRule",
    `New-NetFirewallRule -DisplayName ${quote(RULE)} -Direction Inbound -Action Allow -Program ${quote(exe)} ` +
      '-Protocol TCP -RemoteAddress LocalSubnet -Profile Any',
  ].join('; ');
}

function denyScript() {
  return `Remove-NetFirewallRule -DisplayName ${quote(RULE)}, ${quote(OLD_RULE)} -ErrorAction SilentlyContinue`;
}

// Kod wyjścia 0 oznacza, że włączony wyjątek istnieje i wskazuje właśnie ten plik .exe.
// Get-NetFirewallRule potrzebuje na to około 10 sekund, a ten obiekt Windows około jednej.
function checkScript(exe) {
  return [
    "$ErrorActionPreference = 'Stop'",
    `try { $rule = (New-Object -ComObject HNetCfg.FwPolicy2).Rules.Item(${quote(RULE)}) } catch { exit 1 }`,
    `if ($rule.Enabled -and $rule.Action -eq 1 -and $rule.ApplicationName -eq ${quote(exe)}) { exit 0 }`,
    'exit 1',
  ].join('; ');
}

function powershell(command, env = process.env) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', command], { env, windowsHide: true }, (error) => resolve(!error));
  });
}

// Odczyt reguł nie wymaga praw administratora.
const isAllowed = () => powershell(checkScript(process.execPath));

// Zmiana wymaga zgody administratora. Nie ufamy samemu kliknięciu "Tak":
// na końcu sprawdzamy, czy wyjątek naprawdę istnieje.
async function setAllowed(allow) {
  const script = allow ? allowScript(process.execPath) : denyScript();
  const env = { ...process.env, HOPLA_ARGS: `-NoProfile -Command "${script}"` };
  await powershell('Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList $env:HOPLA_ARGS', env);
  return isAllowed();
}

module.exports = { RULE, allowScript, checkScript, denyScript, isAllowed, setAllowed };
