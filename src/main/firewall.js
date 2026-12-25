'use strict';

const { execFile } = require('node:child_process');

const RULE = 'Hopla (temporary)';

const quote = (value) => `'${value.replaceAll("'", "''")}'`;

// Tego nie robimy: wyłączanie całej zapory. Powstaje jeden wyjątek, tylko dla
// tego programu, tylko TCP i tylko dla urządzeń z tej samej sieci.
// Skrypt czeka z prawami administratora, aż Hopla się zamknie, i sprząta po sobie.
function firewallScript(exe, pid) {
  return [
    `$rule = ${quote(RULE)}`,
    'Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue',
    // "Anuluj" w oknie zapory tworzy regułę blokującą, a ta wygrywa z każdym wyjątkiem.
    `$blocks = @(Get-NetFirewallApplicationFilter -Program ${quote(exe)} -ErrorAction SilentlyContinue | ` +
      "Get-NetFirewallRule | Where-Object { $_.Action -eq 'Block' -and $_.Enabled -eq 'True' })",
    '$blocks | Disable-NetFirewallRule',
    `New-NetFirewallRule -DisplayName $rule -Direction Inbound -Action Allow -Program ${quote(exe)} ` +
      '-Protocol TCP -RemoteAddress LocalSubnet -Profile Any | Out-Null',
    `Wait-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue`,
    'Remove-NetFirewallRule -DisplayName $rule',
    '$blocks | Enable-NetFirewallRule',
  ].join('; ');
}

// Windows pyta o zgodę administratora. Odmowa kończy polecenie błędem.
// Zwraca true dopiero wtedy, gdy wyjątek naprawdę istnieje.
function openFirewall() {
  const launch = [
    "$ErrorActionPreference = 'Stop'",
    'Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList $env:HOPLA_ARGS',
    `foreach ($i in 1..30) { if (Get-NetFirewallRule -DisplayName ${quote(RULE)} -ErrorAction SilentlyContinue) { exit 0 }; Start-Sleep -Milliseconds 500 }`,
    'exit 1',
  ].join('; ');
  const env = { ...process.env, HOPLA_ARGS: `-NoProfile -Command "${firewallScript(process.execPath, process.pid)}"` };
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', launch], { env, windowsHide: true }, (error) => resolve(!error));
  });
}

module.exports = { firewallScript, openFirewall };
