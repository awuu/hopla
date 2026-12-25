'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, screen, shell, Tray } = require('electron');
const { removeLeftovers } = require('../server/files');
const { isAllowed, setAllowed } = require('./firewall');
const { LANGUAGES, POSITIONS, loadSettings, saveSettings } = require('./settings');
const { Share } = require('./share');
const strings = require('./strings');

// Większość skrótów z klawiszem Windows zajmuje system. Win+J jest wolny (poza komputerami Copilot+).
const SHORTCUT = 'Super+J';
const AUTHOR_URL = 'https://github.com/awuu';
const HIDE_AFTER_END = 1200;
const TOP_GAP = 6;
const WIDEST = 340; // szerokość otwartego panelu, z niej liczymy położenie
const START_SIZE = { width: 132, height: 38 };
const GLASS_INSET = 5;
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
let firewall = 'closed'; // closed, waiting, open albo failed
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
// kwadratowych rogach. Dlatego rozmyta tafla jest o 5 px mniejsza i leży pod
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

function createWindow(visible) {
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
    if (!visible) return; // Hopla czeka w tle na skrót albo kliknięcie w zasobniku
    win.showInactive(); // nie zabieramy fokusu programowi, w którym ktoś pisze
    showGlass();
  });
  win.loadFile(path.join(__dirname, '../pill/index.html'));
}

function hideWindow() {
  win.hide();
  glass?.hide();
  // Gdy ktoś nie chce pracy w tle, schowana Hopla się zamyka, chyba że trwa sesja.
  if (settings.background === false && !share.state.session) app.quit();
}

function showWindow() {
  win.show();
  showGlass();
  win.focus();
}

// Ręczne uruchomienie od razu otwiera menu, a skrót pokazuje samą pigułkę.
function openPanel() {
  showWindow();
  win.webContents.send('open');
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
    if (win && !win.isDestroyed()) win.webContents.send('state', {
      ...share.state,
      lang,
      // Po wyłączeniu efektów przezroczystości Windows maluje taflę na szaro.
      blur: HAS_BLUR && !nativeTheme.prefersReducedTransparency,
      firewall,
      saveDir: settings.saveDir,
      background: settings.background,
      ask: settings.lang === undefined ? 'ask-lang' : settings.background === undefined ? 'ask-mode' : null,
    });
  }, 50);
}

// --- Akcje wspólne dla pigułki i zasobnika ---

function setLang(value) {
  lang = value;
  text = strings[lang];
}

function changeLang(value) {
  changeSettings({ lang: value });
  setLang(value);
  pushState();
}

// Praca w tle ma sens tylko wtedy, gdy Hopla wstaje razem z Windows.
function changeBackground(value) {
  changeSettings({ background: value });
  if (app.isPackaged) app.setLoginItemSettings({ ...loginItem(), openAtLogin: value });
  pushState();
}

async function changeFirewall(allow) {
  if (firewall === 'waiting') return;
  firewall = 'waiting';
  pushState();
  if (await setAllowed(allow)) firewall = 'open';
  else firewall = allow ? 'failed' : 'closed';
  pushState();
}

// Wyjątek zostaje na stałe, więc przy starcie sprawdzamy, czy już jest.
async function checkFirewall() {
  const allowed = await isAllowed();
  if (allowed && firewall === 'closed') firewall = 'open';
  pushState();
}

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
  pushState();
}

// --- Zasobnik ---

// Wersja portable rozpakowuje się do folderu tymczasowego,
// więc autostart musi wskazywać oryginalny plik.
const loginItem = () => ({ path: process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath, args: ['--hidden'] });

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
      label: text.language,
      submenu: Object.entries(LANGUAGES).map(([code, label]) => ({
        label,
        type: 'radio',
        checked: lang === code,
        click: () => changeLang(code),
      })),
    },
    {
      label: text.background,
      type: 'checkbox',
      checked: settings.background === true,
      click: (item) => changeBackground(item.checked),
    },
    {
      label: text.firewall,
      type: 'checkbox',
      checked: firewall === 'open',
      enabled: firewall !== 'waiting',
      click: (item) => run(changeFirewall(item.checked)),
    },
    { type: 'separator' },
    { label: text.quit, click: () => app.quit() },
  ]);
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, '../assets/icon.png'));
  tray = new Tray(icon.resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip('Hopla (Win+J)');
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
  on('change-folder', nothing, changeSaveDir);
  // Adres jest stały i zapisany tutaj, więc strona nie może otworzyć niczego innego.
  on('open-author', nothing, () => shell.openExternal(AUTHOR_URL));
  on('accept-firewall', nothing, () => {
    changeSettings({ firewallExplained: true });
    return share.acceptFirewall();
  });
  on('end', nothing, () => {
    share.end();
    // Po skończonej pracy pigułka znika, chyba że w tej chwili powstał nowy link.
    setTimeout(() => {
      const { session, askFirewall } = share.state;
      if (!session && !askFirewall && !win.isDestroyed()) hideWindow();
    }, HIDE_AFTER_END);
  });
  on('hide', nothing, hideWindow);
  on('set-lang', (data) => typeof data === 'string' && Object.hasOwn(LANGUAGES, data), changeLang);
  on('set-background', (data) => typeof data === 'boolean', changeBackground);
  on('open-firewall', nothing, () => changeFirewall(true));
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
    const paths = filesFromArgs(args);
    if (paths.length === 0) return openPanel();
    showWindow();
    run(share.share(paths));
  });

  app.whenReady().then(() => {
    settings = loadSettings(settingsFile(), {
      position: 'center',
      saveDir: path.join(app.getPath('downloads'), 'Hopla'),
      firewallExplained: false,
    });
    const system = app.getLocale().slice(0, 2);
    setLang(settings.lang ?? (Object.hasOwn(LANGUAGES, system) ? system : 'en'));
    share = new Share({ settings, onChange: pushState });
    connectPill();
    const paths = filesFromArgs(process.argv);
    // Start razem z Windows jest cichy. Uruchomienie ręczne od razu coś pokazuje.
    const quiet = process.argv.includes('--hidden') && settings.background === true;
    createWindow(!quiet);
    if (!quiet && paths.length === 0) win.webContents.once('did-finish-load', () => win.webContents.send('open'));
    createTray();
    if (!globalShortcut.register(SHORTCUT, toggleWindow)) {
      console.error('Skrót jest zajęty przez inny program:', SHORTCUT);
    }
    screen.on('display-metrics-changed', placeWindow);
    screen.on('display-removed', placeWindow);
    nativeTheme.on('updated', pushState);
    run(removeLeftovers(settings.saveDir));
    run(checkFirewall());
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
