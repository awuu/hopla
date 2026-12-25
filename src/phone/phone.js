'use strict';

const TEXT = {
  pl: {
    files: 'Pliki z komputera',
    empty: 'Nic tu jeszcze nie ma. Upuść plik na pigułkę Hopla, a pojawi się tutaj.',
    download: 'Pobierz',
    started: 'Zaczęte',
    tipApple: 'Pobrane pliki znajdziesz w aplikacji Pliki, w folderze Pobrane.',
    tipOther: 'Pobrane pliki znajdziesz w powiadomieniach i w folderze Pobrane.',
    sendTitle: 'Z telefonu na komputer',
    send: 'Wyślij na komputer',
    awake: 'Nie wygaszaj ekranu, dopóki pliki się wysyłają.',
    waiting: 'Czeka w kolejce',
    sent: 'Jest na komputerze',
    failed: 'Nie wysłano. Sprawdź Wi-Fi i wolne miejsce na komputerze.',
    canceled: 'Anulowano',
    cancel: 'Anuluj',
    again: 'Ponów',
    left: (time) => `Link działa ${time}`,
    offline: 'Brak połączenia z komputerem. Sprawdź, czy telefon jest w tym samym Wi-Fi.',
    endedTitle: 'Ten link już nie działa',
    endedText: 'Wygasł albo został zamknięty na komputerze. Upuść plik na pigułkę jeszcze raz i zeskanuj nowy kod.',
    retry: 'Sprawdź ponownie',
  },
  en: {
    files: 'Files from your computer',
    empty: 'Nothing here yet. Drop a file on the Hopla pill and it shows up here.',
    download: 'Download',
    started: 'Started',
    tipApple: 'Find downloads in the Files app, in the Downloads folder.',
    tipOther: 'Find downloads in your notifications and in the Downloads folder.',
    sendTitle: 'From phone to computer',
    send: 'Send to computer',
    awake: 'Keep the screen on until the files are sent.',
    waiting: 'Waiting',
    sent: 'On your computer',
    failed: 'Not sent. Check Wi-Fi and free space on the computer.',
    canceled: 'Canceled',
    cancel: 'Cancel',
    again: 'Retry',
    left: (time) => `Link works for ${time}`,
    offline: 'No connection to the computer. Check that the phone is on the same Wi-Fi.',
    endedTitle: 'This link no longer works',
    endedText: 'It expired or was closed on the computer. Drop the file on the pill again and scan the new code.',
    retry: 'Check again',
  },
  zh: {
    files: '电脑上的文件',
    empty: '这里还没有文件。把文件拖到 Hopla 胶囊上，就会显示在这里。',
    download: '下载',
    started: '已开始',
    tipApple: '下载的文件在“文件”App 的“下载”文件夹中。',
    tipOther: '下载的文件在通知和“下载”文件夹中。',
    sendTitle: '从手机到电脑',
    send: '发送到电脑',
    awake: '文件发送完成前，请保持屏幕常亮。',
    waiting: '等待中',
    sent: '已在电脑上',
    failed: '发送失败。请检查 Wi-Fi 和电脑的可用空间。',
    canceled: '已取消',
    cancel: '取消',
    again: '重试',
    left: (time) => `链接剩余 ${time}`,
    offline: '无法连接电脑。请确认手机连接的是同一个 Wi-Fi。',
    endedTitle: '此链接已失效',
    endedText: '链接已过期或已在电脑上关闭。请重新把文件拖到胶囊上，然后扫描新的二维码。',
    retry: '重新检查',
  },
  ru: {
    files: 'Файлы с компьютера',
    empty: 'Здесь пока ничего нет. Перетащите файл на капсулу Hopla, и он появится здесь.',
    download: 'Скачать',
    started: 'Началось',
    tipApple: 'Скачанные файлы лежат в приложении «Файлы», в папке «Загрузки».',
    tipOther: 'Скачанные файлы ищите в уведомлениях и в папке «Загрузки».',
    sendTitle: 'С телефона на компьютер',
    send: 'Отправить на компьютер',
    awake: 'Не выключайте экран, пока файлы отправляются.',
    waiting: 'В очереди',
    sent: 'На компьютере',
    failed: 'Не отправлено. Проверьте Wi-Fi и свободное место на компьютере.',
    canceled: 'Отменено',
    cancel: 'Отмена',
    again: 'Повторить',
    left: (time) => `Ссылка: ${time}`,
    offline: 'Нет связи с компьютером. Проверьте, что телефон в той же сети Wi-Fi.',
    endedTitle: 'Ссылка больше не работает',
    endedText: 'Её срок истёк или её закрыли на компьютере. Перетащите файл на капсулу ещё раз и отсканируйте новый код.',
    retry: 'Проверить снова',
  },
};

const phoneLang = navigator.language.slice(0, 2).toLowerCase();
const lang = Object.hasOwn(TEXT, phoneLang) ? phoneLang : 'en';
const text = TEXT[lang];
const $ = (id) => document.getElementById(id);
const base = location.pathname;
const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);

document.documentElement.lang = lang;
$('files-title').textContent = text.files;
$('empty').textContent = text.empty;
$('tip').textContent = isApple ? text.tipApple : text.tipOther;
$('send-title').textContent = text.sendTitle;
$('send').textContent = text.send;
$('awake').textContent = text.awake;
$('offline').textContent = text.offline;
$('ended-title').textContent = text.endedTitle;
$('ended-text').textContent = text.endedText;
$('retry').textContent = text.retry;

function element(tag, className, content = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content; // nigdy innerHTML: nazwa pliku to obcy tekst
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

const KINDS = [
  ['photo', /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|svg)$/i],
  ['video', /\.(mp4|mov|mkv|avi|webm|m4v)$/i],
  ['audio', /\.(mp3|m4a|wav|flac|ogg|aac)$/i],
  ['zip', /\.(zip|rar|7z|gz)$/i],
];

// Ikona zależy tylko od rozszerzenia. Nieznany plik dostaje ikonę dokumentu.
function kindIcon(name) {
  const tile = element('span', 'kind');
  tile.append(icon(KINDS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'doc'));
  return tile;
}

function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return `${bytes.toLocaleString(lang, { maximumFractionDigits: i > 1 ? 1 : 0 })} ${units[i]}`;
}

// Długa nazwa skraca się w środku, żeby rozszerzenie było zawsze widoczne.
function nameElement(name) {
  const node = element('span', 'name');
  const cut = Math.max(0, name.length - 8);
  node.title = name;
  node.append(element('span', 'name-start', name.slice(0, cut)), element('span', 'name-end', name.slice(cut)));
  return node;
}

// --- Pliki z komputera ---

const shown = new Set();
let expiresAt = 0;
let failures = 0;

function showFile(file) {
  const card = element('li', 'card');
  const info = element('span', 'info', formatSize(file.size));
  const link = element('a', 'button', text.download);
  link.href = `${base}/files/${file.id}`;
  link.setAttribute('download', file.name);
  link.setAttribute('aria-label', `${text.download}: ${file.name}`);
  link.addEventListener('click', () => {
    info.textContent = `${formatSize(file.size)} · ${text.started}`;
    $('tip').hidden = false;
  });
  const label = element('span', 'label');
  label.append(nameElement(file.name), info);
  card.append(kindIcon(file.name), label, link);
  $('files').append(card);
}

function showEnded() {
  $('live').hidden = true;
  $('ended').hidden = false;
  $('time').textContent = '';
}

async function refresh() {
  let res;
  try {
    res = await fetch(`${base}/files`, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
  } catch {
    failures++;
    // Po zamknięciu linku serwer znika, więc telefon widzi tylko brak odpowiedzi.
    if (uploading) return;
    if (expiresAt && Date.now() >= expiresAt) return showEnded();
    $('offline').hidden = false;
    if (failures >= 3) showEnded();
    return;
  }
  failures = 0;
  $('offline').hidden = true;
  if (res.status === 404) return uploading ? undefined : showEnded();

  const { files, expiresIn } = await res.json();
  expiresAt = Date.now() + expiresIn;
  for (const file of files) {
    if (shown.has(file.id)) continue;
    shown.add(file.id);
    showFile(file);
  }
  $('empty').hidden = files.length > 0;
  $('ended').hidden = true;
  $('live').hidden = false;
}

async function poll() {
  await refresh().catch(() => {});
  setTimeout(poll, failures ? 1000 : 3000);
}

setInterval(() => {
  if (!expiresAt || $('live').hidden) return;
  const seconds = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  $('time').textContent = text.left(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
}, 1000);

$('retry').addEventListener('click', refresh);

// --- Z telefonu na komputer ---

const queue = [];
let uploading = false;

function addUpload(file) {
  const card = element('li', 'card');
  const info = element('span', 'info');
  info.setAttribute('role', 'status');
  const button = element('button', 'button quiet');
  button.type = 'button';
  const check = element('span', 'check');
  check.append(icon('check'));
  check.hidden = true;
  const label = element('span', 'label');
  label.append(nameElement(file.name), info);
  card.append(kindIcon(file.name), label, button, check);
  $('uploads').append(card);

  const item = {
    file,
    request: null,
    // Podczas wysyłania przycisk to pierścień postępu, a dotknięcie go anuluje.
    set(status, action) {
      info.textContent = status;
      button.hidden = !action;
      check.hidden = Boolean(action);
      button.classList.toggle('ring', action === text.cancel);
      button.textContent = action === text.cancel ? '' : action;
      button.setAttribute('aria-label', `${action}: ${file.name}`);
    },
    progress(part) {
      button.style.setProperty('--part', part);
    },
  };
  button.addEventListener('click', () => {
    if (item.request) return item.request.abort();
    const place = queue.indexOf(item);
    if (place >= 0) {
      queue.splice(place, 1);
      item.set(text.canceled, text.again);
      return;
    }
    enqueue(item);
  });
  enqueue(item);
}

function enqueue(item) {
  item.set(text.waiting, text.cancel);
  item.progress(0);
  queue.push(item);
  sendNext();
}

// fetch nie pokazuje postępu wysyłania, dlatego XMLHttpRequest.
function send(item) {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    item.request = request;
    const total = item.file.size;
    request.upload.onprogress = (event) => {
      item.set(`${formatSize(event.loaded)} / ${formatSize(total)}`, text.cancel);
      item.progress(total ? event.loaded / total : 1);
    };
    request.onloadend = () => {
      item.request = null;
      resolve();
    };
    request.onload = () => {
      const ok = request.status === 201;
      item.set(ok ? `${formatSize(total)} · ${text.sent}` : text.failed, ok ? null : text.again);
    };
    request.onerror = () => {
      item.set(text.failed, text.again);
    };
    request.onabort = () => {
      item.set(text.canceled, text.again);
    };
    request.open('POST', `${base}/upload?name=${encodeURIComponent(item.file.name)}`);
    request.send(item.file);
  });
}

// Pliki idą po kolei: mniejsze obciążenie Wi-Fi i czytelny postęp.
async function sendNext() {
  if (uploading) return;
  uploading = true;
  $('awake').hidden = false;
  while (queue.length) await send(queue.shift());
  $('awake').hidden = true;
  uploading = false;
}

$('picker').addEventListener('change', () => {
  for (const file of $('picker').files) addUpload(file);
  $('picker').value = ''; // pozwala wybrać ten sam plik drugi raz
});

poll();
