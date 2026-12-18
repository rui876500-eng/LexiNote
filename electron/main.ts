import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { resolveActiveThemeColors } from '../src/shared/themePalette';
import {
  AIGenerateRequest,
  AISettingsSaveInput,
  GlossaryData,
  ImportMode,
  SyncSettingsSaveInput,
  UIPreferences,
} from '../src/shared/types';
import {
  generateTermWithAI,
  getPublicAISettings,
  saveAISettings,
  testAIConnection,
} from './aiService';
import { GlossaryFileStore } from './store';
import {
  getPublicSyncSettings,
  runDesktopGistSync,
  saveSyncSettings,
} from './syncService';

const isDev = process.argv.includes('--dev');

let mainWindow: BrowserWindow | null = null;
let store: GlossaryFileStore;

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function resolveWindowIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'dist', 'icon-192.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(): void {
  const savedBounds = store.loadWindowBounds();
  const iconPath = resolveWindowIcon();
  const initialBg = resolveActiveThemeColors(
    store.loadPreferences(),
    nativeTheme.shouldUseDarkColors
  ).canvas;

  mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1160,
    height: savedBounds?.height ?? 760,
    x: savedBounds?.x,
    y: savedBounds?.y,
    minWidth: 380,
    minHeight: 540,
    title: 'LexiNote',
    icon: iconPath,
    backgroundColor: initialBg,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  let resizeTimer: NodeJS.Timeout | null = null;
  const persistBounds = () => {
    if (!mainWindow || mainWindow.isMaximized() || mainWindow.isMinimized()) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!mainWindow) return;
      store.saveWindowBounds(mainWindow.getBounds());
    }, 300);
  };

  mainWindow.on('resize', persistBounds);
  mainWindow.on('move', persistBounds);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (isDev) {
    void mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    void mainWindow.loadFile(indexHtml);
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('glossary:load', () => {
    try {
      return { ok: true, data: store.loadGlossary() };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:save', (_event, data: GlossaryData) => {
    try {
      const status = store.saveGlossary(data);
      return { ok: true, data: status };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:status', () => {
    try {
      return { ok: true, data: store.getDataStatus() };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:chooseDataDir', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: '选择 LexiNote 词库存放文件夹',
        defaultPath: store.getDataDir(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: true, canceled: true };
      }
      const next = store.setDataDir(result.filePaths[0]);
      return { ok: true, data: next };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:openDataDir', async () => {
    try {
      const openErr = await shell.openPath(store.getDataDir());
      if (openErr) return { ok: false, error: openErr };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:exportJson', async (_event, data: GlossaryData) => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const result = await dialog.showSaveDialog({
        title: '导出 LexiNote JSON 备份',
        defaultPath: `lexinote-glossary-${dateStr}.json`,
        filters: [{ name: 'JSON 文件', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) {
        return { ok: true, canceled: true };
      }
      const savedPath = store.exportJsonToFile(data, result.filePath);
      return { ok: true, data: savedPath };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:importJson', async (_event, mode: ImportMode) => {
    try {
      const result = await dialog.showOpenDialog({
        title: '选择要导入的 LexiNote JSON 文件',
        properties: ['openFile'],
        filters: [{ name: 'JSON 文件', extensions: ['json'] }],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: true, canceled: true };
      }
      const imported = store.importFromFile(result.filePaths[0], mode);
      return { ok: true, data: imported };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:importJsonText', async (_event, rawJson: string, mode: ImportMode) => {
    try {
      const imported = store.importFromJsonString(rawJson, mode);
      return { ok: true, data: imported };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('glossary:exportMarkdown', async (_event, data: GlossaryData) => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const result = await dialog.showSaveDialog({
        title: '导出为 Markdown 阅读文档',
        defaultPath: `LexiNote-${dateStr}.md`,
        filters: [{ name: 'Markdown 文档', extensions: ['md'] }],
      });
      if (result.canceled || !result.filePath) {
        return { ok: true, canceled: true };
      }
      const savedPath = store.exportMarkdownToFile(data, result.filePath);
      return { ok: true, data: savedPath };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('prefs:load', () => {
    try {
      return { ok: true, data: store.loadPreferences() };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('prefs:save', (_event, prefs: UIPreferences) => {
    try {
      store.savePreferences(prefs);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('ai:getSettings', () => {
    try {
      return { ok: true, data: getPublicAISettings(store) };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('ai:saveSettings', (_event, input: AISettingsSaveInput) => {
    try {
      return { ok: true, data: saveAISettings(store, input) };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('ai:test', async () => {
    try {
      const msg = await testAIConnection(store);
      return { ok: true, data: msg };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('ai:generate', async (_event, req: AIGenerateRequest) => {
    try {
      const generated = await generateTermWithAI(store, req);
      return { ok: true, data: generated };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('sync:getSettings', () => {
    try {
      return { ok: true, data: getPublicSyncSettings(store) };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('sync:saveSettings', (_event, input: SyncSettingsSaveInput) => {
    try {
      return { ok: true, data: saveSyncSettings(store, input) };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });

  ipcMain.handle('sync:now', async (_event, localData: GlossaryData) => {
    try {
      const result = await runDesktopGistSync(store, localData);
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: getErrorMessage(err) };
    }
  });
}

app.setName('LexiNote');

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData');
  store = new GlossaryFileStore(userDataDir);
  // Gracefully migrate any v1 data if user previously launched under legacy name
  const legacyDir = path.join(app.getPath('appData'), '词匣');
  store.migrateLegacyGlossaryIfAvailable(legacyDir);

  registerIpcHandlers();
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
