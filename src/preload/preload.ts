import { contextBridge, ipcRenderer } from 'electron';

export type PickedAudioFile = { path: string; url: string };
export type PickedFolderResult = { folder: string; files: PickedAudioFile[] } | null;
export type PickedM3UResult = { path: string; content: string; name: string } | null;
export type PickedLrcResult = { path: string; content: string } | null;

const api = {
  pickAudioFiles: (): Promise<PickedAudioFile[]> => ipcRenderer.invoke('dialog:pick-audio-files'),
  pickAudioFolder: (): Promise<PickedFolderResult> => ipcRenderer.invoke('dialog:pick-audio-folder'),
  pickM3U: (): Promise<PickedM3UResult> => ipcRenderer.invoke('dialog:pick-m3u'),
  pickLrc: (): Promise<PickedLrcResult> => ipcRenderer.invoke('dialog:pick-lrc'),
  pickImage: (): Promise<string | null> => ipcRenderer.invoke('dialog:pick-image'),
  readTextFile: (filePath: string): Promise<string | null> => ipcRenderer.invoke('fs:read-text-file', filePath),
  readSidecarLrc: (audioPath: string): Promise<string | null> => ipcRenderer.invoke('fs:read-sidecar-lrc', audioPath),
  toAppMediaUrl: (filePath: string): Promise<string> => ipcRenderer.invoke('path:to-appmedia-url', filePath),
};

contextBridge.exposeInMainWorld('chiimusik', api);

export type ChiimusikAPI = typeof api;
