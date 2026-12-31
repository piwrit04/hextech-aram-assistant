// 海克斯档案 · 桌面程序入口（Electron）
// 页面来自 renderer/，由 scripts/sync-design.mjs 从 design-hex-archive 复制并展开。
'use strict';

const { app, BrowserWindow, ipcMain, shell, screen, Menu } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_TITLE = '海克斯档案';
const RENDERER_DIR = path.join(__dirname, 'renderer');
const START_PAGE = path.join(RENDERER_DIR, 'data-network.html');
const RENDERER_URL_PREFIX = pathToFileURL(RENDERER_DIR + path.sep).href;

// 与设计稿顶栏颜色一致：浅色 --color-chrome #FFFFFF / --color-text #17181B，深色 #16181B / #F1F2F4
const TITLEBAR = {
  light: { color: '#FFFFFF', symbolColor: '#17181B' },
  dark: { color: '#16181B', symbolColor: '#F1F2F4' },
};
const TITLEBAR_HEIGHT = 40;

let mainWindow = null;

function isAppPage(url) {
  return typeof url === 'string' && url.startsWith(RENDERER_URL_PREFIX);
}

function openExternalIfWeb(url) {
  if (/^https?:\/\//i.test(url)) {
    shell.openExternal(url).catch((err) => console.error('打开浏览器失败', err));
  }
}

function initialSize() {
  // 设计稿按 1280×800 绘制；屏幕工作区更小时按屏幕缩小，之后可自由调整大小。
  const area = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.max(900, Math.min(1280, area.width - 40)),
    height: Math.max(600, Math.min(800, area.height - 40)),
  };
}

function createWindow() {
  const size = initialSize();
  const win = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: 860,
    minHeight: 560,
    title: APP_TITLE,
    backgroundColor: TITLEBAR.light.color,
    autoHideMenuBar: true,
    show: false,
    // 设计稿顶栏右侧留了 150px 给系统窗口按钮，所以隐藏系统标题栏，把窗口按钮叠在顶栏右侧。
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...TITLEBAR.light, height: TITLEBAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow = win;

  win.setMenuBarVisibility(false);
  win.on('page-title-updated', (event) => {
    event.preventDefault();
    win.setTitle(APP_TITLE);
  });

  // 页面里的链接如果指向外部网页，一律交给系统浏览器，不在程序窗口里打开。
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalIfWeb(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url)) {
      event.preventDefault();
      openExternalIfWeb(url);
    }
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });

  win.loadFile(START_PAGE);
  return win;
}

ipcMain.on('hex-archive:theme', (event, theme) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const colors = theme === 'dark' ? TITLEBAR.dark : TITLEBAR.light;
  try { win.setTitleBarOverlay({ ...colors, height: TITLEBAR_HEIGHT }); } catch (_) { /* 非 Windows 平台可能不支持 */ }
  win.setBackgroundColor(colors.color);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
