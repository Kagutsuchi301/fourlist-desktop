import type { Playlist, AppLanguage, ThemeSettings, Track, RepeatMode } from '@shared/types';

const PLAYLISTS_KEY = 'chiimusik:playlists';
const LANGUAGE_KEY = 'chiimusik:language';
const THEME_KEY = 'chiimusik:theme';
const LYRICS_MAP_KEY = 'chiimusik:lyricsMap';
const PLAYER_STATE_KEY = 'chiimusik:playerState';
const LIBRARY_KEY = 'chiimusik:libraryTracks';

export async function loadPlaylists(): Promise<Playlist[]> {
  try {
    const raw = localStorage.getItem(PLAYLISTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function savePlaylists(playlists: Playlist[]): Promise<void> {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {}
}

export async function loadLanguage(): Promise<AppLanguage> {
  try {
    const v = localStorage.getItem(LANGUAGE_KEY);
    return v === 'id' || v === 'en' ? v : 'en';
  } catch {
    return 'en';
  }
}

export async function saveLanguage(lang: AppLanguage): Promise<void> {
  try {
    localStorage.setItem(LANGUAGE_KEY, lang);
  } catch {}
}

export const defaultThemeSettings: ThemeSettings = {
  backgroundPhotoUri: null,
  blurEnabled: false,
};

export async function loadThemeSettings(): Promise<ThemeSettings> {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (!raw) return defaultThemeSettings;
    const parsed = JSON.parse(raw);
    return {
      backgroundPhotoUri: typeof parsed.backgroundPhotoUri === 'string' ? parsed.backgroundPhotoUri : null,
      blurEnabled: Boolean(parsed.blurEnabled),
    };
  } catch {
    return defaultThemeSettings;
  }
}

export async function saveThemeSettings(settings: ThemeSettings): Promise<void> {
  try {
    localStorage.setItem(THEME_KEY, JSON.stringify(settings));
  } catch {}
}

export async function loadLyricsMap(): Promise<Record<string, string>> {
  try {
    const raw = localStorage.getItem(LYRICS_MAP_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveLyricsForTrack(trackKey: string, lrcContent: string): Promise<void> {
  try {
    const map = await loadLyricsMap();
    map[trackKey] = lrcContent;
    localStorage.setItem(LYRICS_MAP_KEY, JSON.stringify(map));
  } catch {}
}

export async function getLyricsForTrack(trackKey: string): Promise<string | null> {
  try {
    const map = await loadLyricsMap();
    return typeof map[trackKey] === 'string' ? map[trackKey] : null;
  } catch {
    return null;
  }
}

export type PersistedPlayerState = {
  currentTrack: Track | null;
  queue: Track[];
  positionSeconds: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
};

export async function loadPlayerState(): Promise<PersistedPlayerState | null> {
  try {
    const raw = localStorage.getItem(PLAYER_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      currentTrack: parsed.currentTrack ?? null,
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      positionSeconds: typeof parsed.positionSeconds === 'number' ? parsed.positionSeconds : 0,
      repeatMode: parsed.repeatMode === 'one' || parsed.repeatMode === 'all' ? parsed.repeatMode : 'off',
      shuffle: Boolean(parsed.shuffle),
    };
  } catch {
    return null;
  }
}

export async function savePlayerState(state: PersistedPlayerState): Promise<void> {
  try {
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(state));
  } catch {}
}

export async function loadLibraryTracks(): Promise<Track[]> {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveLibraryTracks(tracks: Track[]): Promise<void> {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(tracks));
  } catch {}
}
