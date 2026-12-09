const { app, BrowserWindow, shell, Menu, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let guideWindow = null;

function resolveUserGuidePath() {
  const candidates = [
    path.join(__dirname, '../dist/USER_GUIDE.pdf').replace('app.asar', 'app.asar.unpacked'),
    path.join(__dirname, '../dist/USER_GUIDE.pdf'),
    path.join(__dirname, '../public/USER_GUIDE.pdf'),
    path.join(__dirname, '../USER_GUIDE.pdf'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function openUserGuideWindow() {
  if (guideWindow && !guideWindow.isDestroyed()) {
    if (guideWindow.isMinimized()) {
      guideWindow.restore();
    }
    guideWindow.focus();
    return;
  }

  guideWindow = new BrowserWindow({
    width: 960,
    height: 800,
    minWidth: 680,
    minHeight: 520,
    title: 'PDF Redaction Tool — Ръководство за работа',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      plugins: true,
    },
  });

  guideWindow.setMenu(null);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    guideWindow.loadURL(`${devUrl}/USER_GUIDE.pdf`);
  } else {
    const pdfPath = resolveUserGuidePath();
    if (pdfPath) {
      guideWindow.loadFile(pdfPath);
    } else {
      guideWindow.close();
      dialog.showErrorBox(
        'Ръководство за работа',
        'Файлът с ръководството (USER_GUIDE.pdf) не беше намерен.'
      );
      return;
    }
  }

  guideWindow.on('closed', () => {
    guideWindow = null;
  });
}

function openUserGuideExternal() {
  const pdfPath = resolveUserGuidePath();
  if (pdfPath) {
    shell.openPath(pdfPath);
  } else {
    dialog.showErrorBox(
      'Ръководство за работа',
      'Файлът с ръководството (USER_GUIDE.pdf) не беше намерен.'
    );
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'Файл',
      submenu: [
        {
          label: 'Изход',
          role: 'quit',
          accelerator: 'Alt+F4',
        },
      ],
    },
    {
      label: 'Изглед',
      submenu: [
        { label: 'Презареди', role: 'reload' },
        { label: 'Цял екран', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Помощ',
      submenu: [
        {
          label: 'Ръководство за работа',
          accelerator: 'F1',
          click: () => openUserGuideWindow(),
        },
        {
          label: 'Отвори в системен PDF четец',
          click: () => openUserGuideExternal(),
        },
        { type: 'separator' },
        {
          label: 'За програмата',
          click: () => {
            dialog.showMessageBox(mainWindow || undefined, {
              type: 'info',
              title: 'За програмата',
              message: 'PDF Redaction Tool',
              detail: `Версия: ${app.getVersion()}\n\nПриложение за сигурно заличаване на подписи и лични данни и добавяне на текстови бележки, изображения и завъртане в PDF документи.`,
              buttons: ['OK'],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'PDF Redaction Tool',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Open external links (http/https) in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('open-user-guide', () => {
  openUserGuideWindow();
  return true;
});

app.whenReady().then(() => {
  buildAppMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
