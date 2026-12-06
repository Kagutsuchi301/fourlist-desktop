import { app, BrowserWindow, dialog, ipcMain, protocol, net } from 'electron';
import path from 'path';
import fs from 'fs/promises';
import { pathToFileURL } from 'url';

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac', '.opus', '.wma']);

function toAppMediaUrl(filePath: string): string {
  return `appmedia://local/${encodeURIComponent(filePath)}`;
}

function fromAppMediaUrl(requestUrl: string): string | null {
  try {
    const url = new URL(requestUrl);
    if (url.hostname !== 'local') return null;
    // pathname starts with /<encoded>
    const encoded = url.pathname.replace(/^\/+/, '');
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

async function scanAudioFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  async function walk(current: string) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (AUDIO_EXTS.has(ext)) results.push(full);
      }
    }
  }
  await walk(dir);
  return results;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0A0A0C',
    title: 'ChiiMusik',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    show: false,
  });

  win.once('ready-to-show', () => win.show());

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'appmedia', privileges: { secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
]);

app.whenReady().then(() => {
  protocol.handle('appmedia', (request) => {
    try {
      const filePath = fromAppMediaUrl(request.url);
      if (!filePath) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(filePath).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  ipcMain.handle('dialog:pick-audio-files', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'opus', 'wma'] }],
    });
    if (res.canceled) return [];
    return res.filePaths.map((p) => ({ path: p, url: toAppMediaUrl(p) }));
  });

  ipcMain.handle('dialog:pick-audio-folder', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (res.canceled || res.filePaths.length === 0) return null;
    const dir = res.filePaths[0];
    const files = await scanAudioFiles(dir);
    return {
      folder: dir,
      files: files.map((p) => ({ path: p, url: toAppMediaUrl(p) })),
    };
  });

  ipcMain.handle('dialog:pick-m3u', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Playlist', extensions: ['m3u', 'm3u8'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const content = await fs.readFile(filePath, 'utf-8');
    return { path: filePath, content, name: path.basename(filePath, path.extname(filePath)) };
  });

  ipcMain.handle('dialog:pick-lrc', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Lyrics', extensions: ['lrc', 'txt'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const content = await fs.readFile(filePath, 'utf-8');
    return { path: filePath, content };
  });

  ipcMain.handle('dialog:pick-image', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const filePath = res.filePaths[0];
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    return `data:image/${mime};base64,${data.toString('base64')}`;
  });

  ipcMain.handle('fs:read-text-file', async (_e, filePath: string) => {
    try {
      return await fs.readFile(filePath, 'utf-8');
    } catch {
      return null;
    }
  });

  ipcMain.handle('fs:read-sidecar-lrc', async (_e, audioPath: string) => {
    try {
      const lrcPath = audioPath.replace(/\.[^/.]+$/, '.lrc');
      const content = await fs.readFile(lrcPath, 'utf-8');
      return content;
    } catch {
      return null;
    }
  });

  ipcMain.handle('path:to-appmedia-url', async (_e, filePath: string) => {
    return toAppMediaUrl(filePath);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
