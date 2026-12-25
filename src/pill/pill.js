'use strict';

const HOP_TIME = 620;
const HELP_AFTER = 30_000;

const $ = (id) => document.getElementById(id);
const shell = $('shell');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let state = null;
let text = TEXT.en;
let open = false;
let dragging = false;
let hopping = false;
let codeShown = true;
let flash = null; // krótki komunikat na zwiniętej pigułce
let lastToken = null;
let lastNotice = null;
let helpTimer = null;
const announced = new Set();

function element(tag, className, content = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content; // nigdy innerHTML: nazwa pliku to obcy tekst
  return node;
}

function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toLocaleString(state.lang, { maximumFractionDigits: i > 1 ? 1 : 0 })} ${units[i]}`;
}

function timeLeft() {
  const seconds = Math.max(0, Math.round((state.session.expiresAt - Date.now()) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const part = (transfer) => (transfer.size ? Math.min(1, transfer.bytes / transfer.size) : 0);

// --- Rysowanie ---

function setLanguage(lang) {
  text = TEXT[lang];
  document.documentElement.lang = lang;
  $('pill').title = text.open;
  $('zone-text').textContent = text.zone;
  $('menu-text').textContent = text.menu;
  $('choose').textContent = text.choose;
  $('receive').textContent = text.receive;
  $('firewall-title').textContent = text.firewallTitle;
  $('firewall-text').textContent = text.firewallText;
  $('firewall-tip').textContent = text.firewallTip;
  $('firewall-ok').textContent = text.firewallOk;
  $('firewall-cancel').textContent = text.cancel;
  $('qr').alt = text.scanAlt;
  $('received-title').textContent = text.received;
  $('add').textContent = text.add;
  $('end').textContent = text.end;
  $('help-title').textContent = text.help;
  $('help-list').replaceChildren(...text.tips.map((tip) => element('li', '', tip)));
  $('host-label').textContent = text.host;
  $('copy').textContent = text.copy;
}

// Wiersze zostają między odświeżeniami, żeby nie gubić fokusu i przewinięcia.
function drawRows(list, rows) {
  const old = new Map([...list.children].map((node) => [node.dataset.id, node]));
  const nodes = rows.map(({ id, name, info, bar, action }) => {
    const node = old.get(id) ?? createRow(id, name);
    node.querySelector('.info').textContent = info;
    node.querySelector('.bar').hidden = bar === null;
    node.querySelector('.bar span').style.transform = `scaleX(${bar ?? 0})`;
    const button = node.querySelector('.link');
    button.hidden = !action;
    button.onclick = action ?? null;
    button.textContent = text.show;
    button.setAttribute('aria-label', text.showLabel(name));
    return node;
  });
  const same = nodes.length === list.children.length && nodes.every((node, i) => node === list.children[i]);
  if (!same) list.replaceChildren(...nodes);
}

function createRow(id, name) {
  const node = element('li', 'row');
  node.dataset.id = id;
  const label = element('span', 'name');
  const cut = Math.max(0, name.length - 8);
  label.title = name;
  label.append(element('span', 'name-start', name.slice(0, cut)), element('span', 'name-end', name.slice(cut)));
  const side = element('span', 'info');
  const button = element('button', 'link');
  button.type = 'button';
  const bar = element('span', 'bar');
  bar.append(element('span', ''));
  const right = element('span', '');
  right.append(side, ' ', button);
  node.append(label, right, bar);
  return node;
}

function describe(transfer) {
  if (transfer.state === 'active') return `${Math.floor(part(transfer) * 100)}%`;
  return transfer.state === 'failed' ? text.failed : null;
}

function drawSession() {
  const { session, transfers, phoneSeen } = state;
  const showCode = !phoneSeen || codeShown;
  if ($('qr').src !== session.qr) $('qr').src = session.qr;
  $('code').hidden = !showCode;
  $('session-title').textContent = phoneSeen ? text.connected : text.scan;
  $('toggle-code').hidden = !phoneSeen;
  $('toggle-code').textContent = codeShown ? text.hideCode : text.showCode;

  drawRows($('files'), session.files.map((file) => {
    const latest = transfers.find((t) => t.current && t.direction === 'down' && t.fileId === file.id);
    const status = latest && (describe(latest) ?? text.done);
    return {
      id: `${session.token}-${file.id}`,
      name: file.name,
      info: status ? `${formatSize(file.size)} · ${status}` : formatSize(file.size),
      bar: latest?.state === 'active' ? part(latest) : null,
    };
  }));

  const uploads = transfers.filter((t) => t.direction === 'up');
  $('received-title').hidden = uploads.length === 0;
  drawRows($('received'), uploads.map((t) => ({
    // Po zapisie nazwa mogła się zmienić na "zdjecie (1).jpg".
    id: `${t.id}-${t.name}`,
    name: t.name,
    info: describe(t) ?? formatSize(t.size),
    bar: t.state === 'active' ? part(t) : null,
    action: t.state === 'done' ? () => window.hopla.showReceived(t.id) : null,
  })));

  $('help').hidden = phoneSeen;
  const options = state.addresses.map(({ name, address, virtual }) => {
    const option = element('option', '', `${address} · ${name}${virtual ? ` (${text.virtual})` : ''}`);
    option.value = address;
    return option;
  });
  // Nie przerysowujemy listy, którą ktoś właśnie ma rozwiniętą.
  if (document.activeElement !== $('host')) {
    $('host').replaceChildren(...options);
    $('host').value = state.host;
  }
}

function drawPill() {
  const active = state.transfers.filter((t) => t.state === 'active');
  const total = active.reduce((sum, t) => sum + t.size, 0);
  const sent = active.reduce((sum, t) => sum + t.bytes, 0);
  const progress = total ? Math.min(1, sent / total) : 0;
  $('pill-bar').hidden = open || active.length === 0;
  $('pill-bar').firstElementChild.style.transform = `scaleX(${progress})`;

  if (flash && !open) $('pill-text').textContent = flash;
  else if (active.length) $('pill-text').textContent = `${Math.floor(progress * 100)}%`;
  else if (state.session && !open) $('pill-text').textContent = timeLeft();
  else $('pill-text').textContent = 'Hopla';

  if (state.session) {
    $('session-text').textContent = (state.phoneSeen ? text.leftShort : text.left)(timeLeft());
  }
}

function draw() {
  if (!state) return;
  const zone = dragging || hopping;
  shell.dataset.view = zone ? 'zone' : open ? 'panel' : 'pill';
  shell.toggleAttribute('data-hop', hopping);
  $('pill').setAttribute('aria-expanded', String(open));

  $('notice').hidden = !state.notice;
  $('notice').textContent = state.notice ? text.notices[state.notice] : '';
  $('firewall').hidden = !state.askFirewall;
  $('session').hidden = state.askFirewall || !state.session;
  $('menu').hidden = state.askFirewall || Boolean(state.session);
  if (state.session) drawSession();
  drawPill();
  fitWindow();
}

// --- Zmiany stanu z procesu głównego ---

function setOpen(value) {
  if (open && !value && state.notice) window.hopla.dismissNotice();
  open = value;
  draw();
}

window.hopla.onState((next) => {
  document.body.classList.toggle('no-blur', !next.blur);
  if (state?.lang !== next.lang) setLanguage(next.lang);
  const before = state;
  state = next;

  const token = next.session?.token ?? null;
  if (token !== lastToken) {
    lastToken = token;
    codeShown = true;
    clearTimeout(helpTimer);
    $('help').open = false;
    if (token) {
      open = true;
      // Skoro telefon długo się nie odzywa, podpowiedzi otwierają się same.
      helpTimer = setTimeout(() => {
        if (!state.phoneSeen) $('help').open = true;
      }, HELP_AFTER);
    } else if (!next.notice) {
      open = false;
    }
  }
  if (next.phoneSeen && !before?.phoneSeen) codeShown = false;
  if (next.askFirewall) open = true;
  if (next.notice !== lastNotice) {
    lastNotice = next.notice;
    if (next.notice && next.notice !== 'expired') open = true;
  }

  for (const t of next.transfers) {
    if (t.direction !== 'up' || t.state !== 'done' || announced.has(t.id)) continue;
    announced.add(t.id);
    flash = text.gotFile;
    setTimeout(() => {
      flash = null;
      draw();
    }, 5000);
  }
  draw();
});

setInterval(() => {
  if (state?.session) drawPill();
}, 1000);

// --- Przeciąganie ---

let leaveTimer = null;
const hasFiles = (event) => event.dataTransfer?.types.includes('Files');

// Bez tego upuszczenie przepada, gdy widok zmieni się pod kursorem.
document.addEventListener('dragenter', (event) => event.preventDefault());

document.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (!hasFiles(event) || hopping) return;
  event.dataTransfer.dropEffect = 'copy';
  // "dragleave" odpala się też między elementami i przy zmianie rozmiaru okna.
  // Pewniejszy znak wyjścia: "dragover" przestał przychodzić.
  clearTimeout(leaveTimer);
  leaveTimer = setTimeout(stopDragging, 250);
  if (!dragging) {
    dragging = true;
    draw();
  }
});

function stopDragging() {
  clearTimeout(leaveTimer);
  dragging = false;
  draw();
}

document.addEventListener('drop', (event) => {
  event.preventDefault();
  if (!hasFiles(event) || hopping) return stopDragging();
  // Link powstaje w tle już podczas skoku, więc animacja niczego nie opóźnia.
  window.hopla.shareDropped([...event.dataTransfer.files]);
  if (!calm.matches) {
    hopping = true;
    setTimeout(() => {
      hopping = false;
      draw();
    }, HOP_TIME);
  }
  open = true;
  stopDragging();
});

// --- Przyciski ---

$('pill').addEventListener('click', () => setOpen(!open));
$('choose').addEventListener('click', () => window.hopla.choose());
$('add').addEventListener('click', () => window.hopla.choose());
$('receive').addEventListener('click', () => window.hopla.receive());
$('firewall-ok').addEventListener('click', () => window.hopla.acceptFirewall());
$('firewall-cancel').addEventListener('click', () => {
  window.hopla.end();
  setOpen(false);
});
$('end').addEventListener('click', () => window.hopla.end());
$('toggle-code').addEventListener('click', () => {
  codeShown = !codeShown;
  draw();
});
$('host').addEventListener('change', () => {
  window.hopla.setHost($('host').value);
  $('host').blur();
});
$('copy').addEventListener('click', () => {
  window.hopla.copyLink();
  $('copy').textContent = text.copied;
  setTimeout(() => { $('copy').textContent = text.copy; }, 2000);
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !open) return;
  setOpen(false);
  $('pill').focus();
});

// Okno ma mieć dokładnie rozmiar tego, co widać. Do wysokości doliczamy część
// schowaną za przewijaniem, a proces główny przytnie całość do ekranu.
let lastSize = '';
function fitWindow() {
  const panel = $('panel');
  const width = shell.offsetWidth;
  const height = Math.ceil(shell.offsetHeight + panel.scrollHeight - panel.clientHeight);
  if (lastSize === `${width}x${height}`) return;
  lastSize = `${width}x${height}`;
  window.hopla.resize(width, height);
}
new ResizeObserver(fitWindow).observe(shell);
$('help').addEventListener('toggle', fitWindow);

window.hopla.ready();
