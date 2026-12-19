// Riya Chess desktop app: the site in its own window, served from the files in ./app.
// Pages load from the private address app://riya/, so games, puzzles, settings and
// ratings persist between launches. Everything works offline except online play.
const { app, BrowserWindow, dialog, protocol, net, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, 'app');
const ORIGIN = 'app://riya/';

// GNOME draws no title bar around Electron's Wayland windows, so on Linux the app
// restarts itself as an X11 window. The setting only works on the command line.
if (process.platform === 'linux' && !process.argv.some(arg => arg.startsWith('--ozone-platform'))) {
  app.relaunch({ execPath: process.env.APPIMAGE || process.execPath, args: [...process.argv.slice(1), '--ozone-platform=x11'] });
  app.exit(0);
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// Only one window: launching again brings it forward.
if (!app.requestSingleInstanceLock()) app.quit();

// Cross-origin isolation lets the multi-threaded engine use every core but one.
// The website gets the same headers from its service worker; here the app sends them itself.
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

async function serve(request) {
  let rel;
  try { rel = decodeURIComponent(new URL(request.url).pathname); } catch { return new Response('Bad request', { status: 400 }); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 });
  let response, status = 200;
  try { response = await net.fetch(pathToFileURL(file).toString()); }
  catch {
    // Unknown page: show the site's own "not found" page.
    status = 404;
    try { response = await net.fetch(pathToFileURL(path.join(ROOT, '404.html')).toString()); }
    catch { return new Response('Not found', { status: 404 }); }
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(ISOLATION)) headers.set(name, value);
  if (rel.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
  return new Response(response.body, { status, headers });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    title: 'Riya Chess',
    backgroundColor: '#f5f1f7',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(ORIGIN);

  // Links that leave the app (credits, source code, an invite to the website) open in the normal browser.
  const external = url => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN)) { event.preventDefault(); external(url); }
  });
  // A game in progress asks before the page is left. Electron shows no prompt for that and just
  // cancels, so closing the window or reloading did nothing; ask here instead.
  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Leave', 'Stay'],
      defaultId: 1,
      cancelId: 1,
      title: 'Leave this game?',
      message: 'Leave this game?',
      detail: "The game in progress will be lost: it isn't saved until it ends.",
    });
    if (choice === 0) event.preventDefault();
  });
  // Riya never needs the camera, microphone, location or notifications from the system.
  win.webContents.session.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
  return win;
}

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  protocol.handle('app', serve);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
