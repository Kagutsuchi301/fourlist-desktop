# ChiiMusik (Desktop)

ChiiMusik is a minimal, elegant desktop music player for **Windows** and **Linux**. This is the desktop version of the project (kept alongside the existing mobile Expo app in `../aria-music`).

## Features

- **Library playback**: Add audio files or scan a folder, search your library, and play tracks.
- **Now playing & synced lyrics**: Player with seek, shuffle, and repeat. Animated lyrics view synced to playback. Lyrics are loaded from a sidecar `.lrc` file (same name as the audio file) or can be picked manually per track and saved for later.
- **Playlists**: Create playlists, import `.m3u`/`.m3u8` files, open playlist details, play all or from a track, add songs from your library, remove tracks, and reorder tracks.
- **App language**: Switch between English and Indonesian.
- **Listening stats**: View most played tracks over the last 7 days, 30 days, or 1 year (stored locally).
- **Custom theme**: Choose a background photo and toggle blur on/off.
- **Session resume**: Last track, queue, position, shuffle, and repeat state are saved locally.

## Requirements

- Node.js 18+ and npm/pnpm

## Run in development

```bash
cd /home/kagutsuchi/Projects/aria-music-desktop
npm install
npm run dev
```

This starts the Vite dev server and launches Electron.

## Build (local)

```bash
npm run build
npm start
```

## Package for distribution

> Packaging may require platform-specific tooling. Cross-building Windows installers from Linux can require additional tools (e.g. Wine for some targets). For personal use, building on the target OS is the most reliable option.

### Linux

```bash
npm run dist:linux
```

Outputs artifacts (e.g. AppImage) to `release/`.

### Windows

```bash
npm run dist:win
```

On Linux, NSIS/portable targets may require extra dependencies (Wine). If a full installer build fails in your environment, you can still run the app in development mode or build on Windows:

```powershell
npm install
npm run dist:win
```

## Notes

- **Lyrics**: Place a `.lrc` file next to an audio file with the same name for automatic loading, or use "Pick lyrics file" in Now Playing to associate a lyrics file manually.
- **M3U import**: Playlist entries are resolved best-effort. Relative paths are resolved relative to the `.m3u` file location when possible; if audio files have moved, re-add them from your library.
- **Data storage**: Library list, playlists, settings, lyrics associations, listening stats, and playback state are stored locally in the app's browser storage (Electron profile).
- **Audio formats**: Playback support depends on Chromium/Electron codecs available on your system (commonly MP3, WAV, OGG, M4A/AAC, FLAC, etc.).
