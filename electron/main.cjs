const { app, BrowserWindow, shell, session, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

// Identificador para notificaciones y barra de tareas en Windows
app.setAppUserModelId('com.comandaya.pos');

const isDev =
  process.argv.includes('--dev') ||
  Boolean(process.env.ELECTRON_DEV_URL) ||
  process.env.NODE_ENV === 'development';

const DEV_URL = process.env.ELECTRON_DEV_URL || 'http://localhost:3000';

// Hosts y puertos locales utilizados por QZ Tray (WebSocket seguro y no seguro)
const QZ_TRAY_HOSTS = new Set(['localhost', '127.0.0.1', 'localhost.qz.io']);
const QZ_TRAY_PORTS = new Set([
  '8181',
  '8182',
  '8282',
  '8283',
  '8383',
  '8384',
  '8484',
  '8485',
]);

// Dominios permitidos para popups de autenticación de Firebase / Google
const AUTH_POPUP_HOST_PATTERNS = [
  /^accounts\.google\.com$/i,
  /^apis\.google\.com$/i,
  /\.firebaseapp\.com$/i,
  /\.web\.app$/i,
  /\.google\.com$/i,
];

let mainWindow = null;

function isQzTrayUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!QZ_TRAY_HOSTS.has(parsed.hostname)) return false;
    if (parsed.hostname === 'localhost.qz.io') return true;
    return Boolean(parsed.port && QZ_TRAY_PORTS.has(parsed.port));
  } catch {
    return false;
  }
}

function isAuthPopupUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname.startsWith('/__/auth/')) return true;
    return AUTH_POPUP_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname));
  } catch {
    return false;
  }
}

function isInternalAppUrl(rawUrl) {
  if (!rawUrl) return false;
  if (rawUrl.startsWith('file://')) return true;
  if (isDev && rawUrl.startsWith(DEV_URL)) return true;
  if (rawUrl === 'about:blank') return true;
  return isAuthPopupUrl(rawUrl);
}

function openExternalSafely(rawUrl) {
  if (!rawUrl) return;
  try {
    const parsed = new URL(rawUrl);
    const allowedProtocols = new Set(['http:', 'https:', 'whatsapp:', 'mailto:', 'tel:']);
    if (allowedProtocols.has(parsed.protocol)) {
      void shell.openExternal(rawUrl);
    }
  } catch {
    // Ignorar URLs malformadas
  }
}

function resolveWindowIcon() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'pwa-512x512.png'),
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    path.join(__dirname, '..', 'dist', 'pwa-192x192.png'),
    path.join(__dirname, '..', 'public', 'pwa-192x192.png'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

// Permite el certificado autofirmado local de QZ Tray sin desactivar la seguridad TLS global
app.on('certificate-error', (event, _webContents, url, _error, _certificate, callback) => {
  if (isQzTrayUrl(url)) {
    event.preventDefault();
    callback(true);
    return;
  }
  callback(false);
});

function configureSessionSecurity() {
  const defaultSession = session.defaultSession;
  if (!defaultSession) return;

  // Permite conexiones WebSocket TLS locales hacia QZ Tray (localhost / 127.0.0.1 / localhost.qz.io)
  // manteniendo la verificación estricta para cualquier dominio remoto (Firebase, Stripe, etc.)
  defaultSession.setCertificateVerifyProc((request, callback) => {
    if (QZ_TRAY_HOSTS.has(request.hostname)) {
      callback(0);
      return;
    }
    callback(-3);
  });

  // Permite que la ventana de impresión y notificaciones funcionen sin bloqueos
  defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = new Set([
      'notifications',
      'clipboard-sanitized-write',
      'clipboard-read',
      'media',
      'usb',
      'serial',
    ]);
    callback(allowed.has(permission));
  });
}

function createMainWindow() {
  const iconPath = resolveWindowIcon();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'ComandaYa POS',
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    show: false,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Enlaces de WhatsApp (wa.me), Stripe, teléfono y otros externos se abren en el navegador / app del sistema;
  // los popups de inicio de sesión de Google/Firebase se permiten dentro de Electron.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          parent: mainWindow || undefined,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
          },
        },
      };
    }

    openExternalSafely(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isInternalAppUrl(url)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  // Atajos útiles para POS (Ctrl+R para recargar y F12 / Ctrl+Shift+I solo en desarrollo)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if ((input.control || input.meta) && input.key.toLowerCase() === 'r') {
      event.preventDefault();
      mainWindow?.reload();
    } else if (
      isDev &&
      (input.key === 'F12' ||
        ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i'))
    ) {
      event.preventDefault();
      mainWindow?.webContents.toggleDevTools();
    }
  });

  if (isDev) {
    mainWindow.loadURL(DEV_URL).catch((err) => {
      dialog.showErrorBox(
        'Error al conectar con el servidor de desarrollo',
        `No se pudo abrir ${DEV_URL}.\n\nAsegúrate de ejecutar "npm run dev" antes de abrir Electron.\n\nDetalle: ${err.message}`
      );
    });
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
    if (!fs.existsSync(distIndex)) {
      dialog.showErrorBox(
        'Falta compilar la aplicación web',
        'No se encontró dist/index.html.\n\nEjecuta primero "npm run build:electron" antes de iniciar ComandaYa POS.'
      );
      app.quit();
      return;
    }
    mainWindow.loadFile(distIndex).catch((err) => {
      dialog.showErrorBox('Error al cargar ComandaYa POS', err.message);
    });
  }
}

// Evita abrir ventanas duplicadas si el cajero hace doble clic al acceso directo varias veces
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    configureSessionSecurity();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
