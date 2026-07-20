const { app, BrowserWindow, Menu, protocol, net, nativeTheme, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');
const { pathToFileURL } = require('url');

const AUDIO_MIME = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg', '.aiff': 'audio/aiff', '.aif': 'audio/aiff',
  '.wma': 'audio/x-ms-wma'
};
const Settings = require('./lib/settings');
const Manager = require('./lib/manager');
const registerIpc = require('./lib/ipc');
const { toAbs } = require('./lib/paths');

// Keeps the full top-bar transition, player controls, and caption buttons intact.
const MIN_PLAYER_WIDTH = 1160;
const MIN_PLAYER_HEIGHT = 600;

// Custom local protocols: hymedia:// streams audio files, hyart:// serves the
// cached album art from each library's .musiclib/art folder. No network involved.
protocol.registerSchemesAsPrivileged([
  { scheme: 'hymedia', privileges: { standard: true, stream: true, supportFetchAPI: true, bypassCSP: true, corsEnabled: true } },
  { scheme: 'hyart', privileges: { standard: true, stream: true, supportFetchAPI: true, bypassCSP: true, corsEnabled: true } }
]);

// No application menu at all — this also stops Alt from popping up a menu bar.
Menu.setApplicationMenu(null);

let win = null;
let manager = null;
let settings = null;

function uiScaleFactor() {
  const value = Number(settings?.get?.().uiScale) || 100;
  return Math.max(1, Math.min(1.5, value / 100));
}

function rendererBootSettings() {
  const s = settings?.get?.() || {};
  const keys = [
    'theme', 'language', 'accent', 'accent2', 'accentFlip', 'audioDevice', 'combineVolEq', 'soundRegulator',
    'ffSpeed', 'playSpeed', 'uiScale', 'backupBeforeEdit', 'sidebar'
  ];
  return Object.fromEntries(keys.filter(k => s[k] !== undefined).map(k => [k, s[k]]));
}

function createWindow() {
  const zoomFactor = uiScaleFactor();
  const minWidth = Math.round(MIN_PLAYER_WIDTH * zoomFactor);
  const minHeight = Math.round(MIN_PLAYER_HEIGHT * zoomFactor);
  win = new BrowserWindow({
    width: Math.max(1280, minWidth),
    height: Math.max(820, minHeight),
    minWidth,
    minHeight,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e20' : '#ffffff',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    // Frameless title bar: the app draws its own window controls in the top bar,
    // while the OS keeps native resize borders, snapping and drop shadow.
    titleBarStyle: 'hidden',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      zoomFactor
    }
  });
  // keep the renderer's maximize/restore icon in sync with the real window state
  win.on('maximize', () => win.webContents.send('win:maximized', true));
  win.on('unmaximize', () => win.webContents.send('win:maximized', false));
  win.webContents.on('did-finish-load', () => {
    if (!win.isDestroyed()) win.webContents.setZoomFactor(uiScaleFactor());
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
    query: { neswSettings: JSON.stringify(rendererBootSettings()) }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(async () => {
    settings = new Settings();
    nativeTheme.themeSource = settings.get().theme || 'system';

    const emit = (ch, payload) => {
      if (win && !win.isDestroyed()) win.webContents.send(ch, payload);
    };
    manager = new Manager(settings, emit);

    protocol.handle('hymedia', async req => {
      try {
        const cors = {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
          'Accept-Ranges': 'bytes'
        };
        if (req.method === 'OPTIONS') {
          return new Response(null, {
            status: 204,
            headers: {
              ...cors,
              'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
              'Access-Control-Allow-Headers': 'Range, Content-Type',
              'Access-Control-Max-Age': '86400'
            }
          });
        }
        const u = new URL(req.url);
        const lib = manager.libs.get(u.hostname);
        if (!lib) return new Response('not found', { status: 404 });
        const rel = decodeURIComponent(u.pathname.replace(/^\//, ''));
        const abs = path.resolve(toAbs(lib.root, rel));
        if (!abs.toLowerCase().startsWith(lib.root.toLowerCase())) {
          return new Response('forbidden', { status: 403 });
        }
        const st = fs.statSync(abs);
        const total = st.size;
        const mime = AUDIO_MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
        const range = req.headers.get('Range') || req.headers.get('range');

        // serve real 206 partial responses ourselves so the media element is
        // always seekable (the file passthrough returned 200s, breaking seek)
        if (range) {
          const m = /bytes=(\d*)-(\d*)/.exec(range);
          let s0 = m && m[1] ? parseInt(m[1], 10) : 0;
          let s1 = m && m[2] ? parseInt(m[2], 10) : total - 1;
          if (!Number.isFinite(s0) || s0 < 0) s0 = 0;
          if (!Number.isFinite(s1) || s1 >= total) s1 = total - 1;
          if (s0 > s1 || s0 >= total) {
            return new Response(null, {
              status: 416,
              headers: { ...cors, 'Content-Range': `bytes */${total}` }
            });
          }
          return new Response(Readable.toWeb(fs.createReadStream(abs, { start: s0, end: s1 })), {
            status: 206,
            headers: {
              ...cors,
              'Content-Type': mime,
              'Content-Range': `bytes ${s0}-${s1}/${total}`,
              'Content-Length': String(s1 - s0 + 1)
            }
          });
        }
        return new Response(Readable.toWeb(fs.createReadStream(abs)), {
          status: 200,
          headers: { ...cors, 'Content-Type': mime, 'Content-Length': String(total) }
        });
      } catch {
        return new Response('error', { status: 500 });
      }
    });

    protocol.handle('hyart', req => {
      try {
        const u = new URL(req.url);
        const lib = manager.libs.get(u.hostname);
        if (!lib) return new Response('', { status: 404 });
        const key = u.pathname.replace(/^\//, '').replace(/[^a-f0-9]/g, '');
        const f = lib.artPath(key);
        if (f && fs.existsSync(f)) return net.fetch(pathToFileURL(f).toString());
        return new Response('', { status: 404 });
      } catch {
        return new Response('', { status: 500 });
      }
    });

    // Live OS theme sync — renderer also listens via matchMedia, this keeps
    // window background colors in step when the OS switches mode.
    nativeTheme.on('updated', () => {
      emit('theme:updated', { dark: nativeTheme.shouldUseDarkColors });
    });

    registerIpc({ settings, manager, getWin: () => win });
    await manager.openAll();
    createWindow();

    // Hardware media keys (Fn+F5 play/pause etc.). Chromium's built-in
    // handling can't be relied on here: the renderer routes the <audio>
    // element through a WebAudio EQ graph, so the element itself looks
    // silent and the app never wins the OS media-key session. Registering
    // the keys in the main process always works; the renderer keeps the
    // MediaSession metadata for the Windows overlay.
    const sendMediaKey = k => () => emit('media:key', k);
    globalShortcut.register('MediaPlayPause', sendMediaKey('playpause'));
    globalShortcut.register('MediaNextTrack', sendMediaKey('next'));
    globalShortcut.register('MediaPreviousTrack', sendMediaKey('prev'));
    globalShortcut.register('MediaStop', sendMediaKey('stop'));

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (manager) for (const lib of manager.libs.values()) lib.close();
  });
}
