'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, screen, shell, Tray } = require('electron');
const { removeLeftovers } = require('../server/files');
const { POSITIONS, loadSettings, saveSettings } = require('./settings');
const { Share } = require('./share');
const strings = require('./strings');

const TOP_GAP = 6;
const WIDEST = 340; // szerokość otwartego panelu, z niej liczymy położenie
const START_SIZE = { width: 132, height: 38 };
const GLASS_INSET = 4;
const GLASS_DELAY = 90;

// Windows rozmywa tło okien od wersji 11 22H2. Na starszych pigułka jest prawie biała.
const HAS_BLUR = process.platform === 'win32' && Number(os.release().split('.')[2]) >= 22621;

let win = null;
let glass = null; // rozmyta tafla pod pigułką
let glassTimer = null;
let tray = null; // zmienna globalna, inaczej ikona zniknie przy sprzątaniu pamięci
let settings = null;
let share = null;
let text = null;
let lang = 'en';
let size = START_SIZE;
let quitting = false;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function changeSettings(changes) {
  Object.assign(settings, changes);
  try {
    saveSettings(settingsFile(), settings);
  } catch (error) {
    console.error('Nie zapisano ustawień:', error.message);
  }
}

// --- Okno ---

// Okno jest zawsze dokładnie tak duże jak to, co widać. Dzięki temu
// przezroczysty obszar nie zasłania programów pod spodem.
function placeWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const centers = {
    left: workArea.x + TOP_GAP + WIDEST / 2,
    center: workArea.x + workArea.width / 2,
    right: workArea.x + workArea.width - TOP_GAP - WIDEST / 2,
  };
  const bounds = {
    x: Math.round(centers[settings.position] - size.width / 2),
    y: workArea.y + TOP_GAP,
    width: size.width,
    height: Math.min(size.height, workArea.height - 2 * TOP_GAP),
  };
  const grows = bounds.height > win.getBounds().height;
  win.setBounds(bounds);
  if (!glass) return;
  // Gdy panel rośnie, tafla czeka, aż jego treść się narysuje. Inaczej przez
  // moment byłoby widać sam ciemny prostokąt.
  clearTimeout(glassTimer);
  if (grows) glassTimer = setTimeout(() => placeGlass(bounds), GLASS_DELAY);
  else placeGlass(bounds);
}

function placeGlass(bounds) {
  glass.setBounds({
    x: bounds.x + GLASS_INSET,
    y: bounds.y + GLASS_INSET,
    width: bounds.width - 2 * GLASS_INSET,
    height: bounds.height - 2 * GLASS_INSET,
  });
}

// Szkło to dwa okna. Rozmycie daje Windows, ale tylko w oknach o prawie
// kwadratowych rogach. Dlatego rozmyta tafla jest o 4 px mniejsza i leży pod
// właściwym oknem, które rysuje okrągły kształt i jasną krawędź.
function createGlass() {
  glass = new BrowserWindow({
    ...START_SIZE,
    show: false,
    frame: false,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    minWidth: 1,
    minHeight: 1,
    title: 'Hopla',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  glass.setAlwaysOnTop(true, 'screen-saver');
  glass.setAccentColor(false); // bez kolorowej ramki systemowej
  glass.loadURL('about:blank');
}

// Windows zdejmuje tafli "zawsze na wierzchu", gdy powstaje okno potomne albo
// gdy okna są chowane. Przełączenie ustawia tę cechę od nowa.
function showGlass() {
  if (!glass) return;
  glass.showInactive();
  glass.setAlwaysOnTop(false);
  glass.setAlwaysOnTop(true, 'screen-saver');
  win.setAlwaysOnTop(true, 'screen-saver');
  win.moveTop();
}

function createWindow() {
  if (HAS_BLUR) createGlass();
  win = new BrowserWindow({
    ...START_SIZE,
    parent: glass ?? undefined, // okno potomne zawsze leży nad rodzicem
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    thickFrame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'Hopla',
    icon: path.join(__dirname, '../assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.session.setPermissionRequestHandler((contents, permission, done) => done(false));
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault(); // Alt+F4 chowa pigułkę, program zostaje w zasobniku
    hideWindow();
  });
  win.once('ready-to-show', () => {
    placeWindow();
    win.showInactive(); // nie zabieramy fokusu programowi, w którym ktoś pisze
    showGlass();
  });
  win.loadFile(path.join(__dirname, '../pill/index.html'));
}

function hideWindow() {
  win.hide();
  glass?.hide();
}

function showWindow() {
  win.show();
  showGlass();
  win.focus();
}

function toggleWindow() {
  if (win.isVisible()) hideWindow();
  else showWindow();
}

// Postęp potrafi zmieniać się tysiące razy na sekundę, a oku wystarczy 20.
let pushTimer = null;
function pushState() {
  pushTimer ??= setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('state', { lang, blur: HAS_BLUR, ...share.state });
  }, 50);
}

// --- Akcje wspólne dla pigułki i zasobnika ---

async function chooseFiles() {
  const { filePaths } = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
  if (filePaths.length === 0) return;
  showWindow();
  await share.share(filePaths);
}

async function receive() {
  showWindow();
  await share.share([]);
}

async function openSaveDir() {
  await fs.promises.mkdir(settings.saveDir, { recursive: true });
  await shell.openPath(settings.saveDir);
}

async function changeSaveDir() {
  const { filePaths } = await dialog.showOpenDialog({
    defaultPath: settings.saveDir,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (filePaths[0]) changeSettings({ saveDir: filePaths[0] });
}

// --- Zasobnik ---

// Wersja portable rozpakowuje się do folderu tymczasowego,
// więc autostart musi wskazywać oryginalny plik.
const loginItem = () => ({ path: process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath });

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: text.toggle, click: toggleWindow },
    { type: 'separator' },
    { label: text.choose, click: () => run(chooseFiles()) },
    { label: text.receive, click: () => run(receive()) },
    { type: 'separator' },
    { label: text.openFolder, click: () => run(openSaveDir()) },
    { label: text.changeFolder, click: () => run(changeSaveDir()) },
    {
      label: text.position,
      submenu: POSITIONS.map((position) => ({
        label: text[position],
        type: 'radio',
        checked: settings.position === position,
        click: () => {
          changeSettings({ position });
          placeWindow();
        },
      })),
    },
    {
      label: text.autostart,
      type: 'checkbox',
      visible: app.isPackaged,
      checked: app.getLoginItemSettings(loginItem()).openAtLogin,
      click: (item) => app.setLoginItemSettings({ ...loginItem(), openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: text.quit, click: () => app.quit() },
  ]);
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, '../assets/icon.png'));
  tray = new Tray(icon.resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip('Hopla');
  tray.on('click', toggleWindow);
  tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
}

// --- Kanały z pigułki ---

function run(promise) {
  promise.catch((error) => console.error('Hopla:', error.message));
}

// Każdy kanał sprawdza nadawcę i dane, zanim cokolwiek zrobi.
function on(channel, isValid, handler) {
  ipcMain.on(channel, (event, data) => {
    if (event.senderFrame !== win?.webContents.mainFrame || !isValid(data)) return;
    run(Promise.resolve(handler(data)));
  });
}

const nothing = (data) => data === undefined;
const shortText = (data) => typeof data === 'string' && data.length < 100;
const pathList = (data) =>
  Array.isArray(data) && data.length > 0 && data.length <= 1000 &&
  data.every((entry) => typeof entry === 'string' && path.isAbsolute(entry));
const windowSize = (data) =>
  Number.isInteger(data?.width) && data.width >= 60 && data.width <= WIDEST &&
  Number.isInteger(data?.height) && data.height >= 20 && data.height <= 2000;

function connectPill() {
  on('ready', nothing, pushState);
  on('share', pathList, (paths) => share.share(paths));
  on('choose', nothing, chooseFiles);
  on('receive', nothing, receive);
  on('accept-firewall', nothing, () => {
    changeSettings({ firewallExplained: true });
    return share.acceptFirewall();
  });
  on('end', nothing, () => share.end());
  on('dismiss-notice', nothing, () => share.dismissNotice());
  on('set-host', shortText, (address) => share.setHost(address));
  on('copy-link', nothing, () => {
    const { session } = share.state;
    if (session) clipboard.writeText(session.url);
  });
  on('show-received', shortText, (id) => {
    // Tylko pokazujemy plik w folderze. Otwarcie pliku z zewnątrz to decyzja człowieka.
    const filePath = share.receivedPath(id);
    if (filePath) shell.showItemInFolder(filePath);
  });
  on('resize', windowSize, (newSize) => {
    size = newSize;
    placeWindow();
  });
}

// Pliki upuszczone na ikonę Hopla.exe albo podane w wierszu poleceń.
function filesFromArgs(args) {
  return args.slice(1).filter((arg) =>
    path.isAbsolute(arg) && fs.existsSync(arg) && path.resolve(arg) !== path.resolve(app.getAppPath()));
}

// --- Start ---

// Druga kopia programu tylko przekazuje pliki pierwszej i znika.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (event, args) => {
    if (!win) return;
    showWindow();
    const paths = filesFromArgs(args);
    if (paths.length > 0) run(share.share(paths));
  });

  app.whenReady().then(() => {
    lang = app.getLocale().startsWith('pl') ? 'pl' : 'en';
    text = strings[lang];
    settings = loadSettings(settingsFile(), {
      position: 'center',
      saveDir: path.join(app.getPath('downloads'), 'Hopla'),
      firewallExplained: false,
    });
    share = new Share({ settings, onChange: pushState });
    connectPill();
    createWindow();
    createTray();
    screen.on('display-metrics-changed', placeWindow);
    screen.on('display-removed', placeWindow);
    run(removeLeftovers(settings.saveDir));
    const paths = filesFromArgs(process.argv);
    if (paths.length > 0) run(share.share(paths));
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  // Przerwane transfery mają chwilę, żeby usunąć po sobie pliki tymczasowe.
  let cleaned = false;
  app.on('will-quit', (event) => {
    if (cleaned || !share) return;
    event.preventDefault();
    share.stop();
    setTimeout(() => {
      cleaned = true;
      app.quit();
    }, 300);
  });

  // Zamknięcie okna nie kończy programu, bo mieszka on w zasobniku.
  app.on('window-all-closed', () => {});
}
