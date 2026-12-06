export type Track = {
  id: string;
  uri: string; // appmedia:// url for playback
  path: string; // absolute file path
  title: string;
  artist: string;
  album?: string;
  duration: number; // seconds
  artworkUri?: string;
};

export type Playlist = {
  id: string;
  name: string;
  createdAt: number;
  trackUris: string[];
  tracks: Track[];
  source?: 'local' | 'm3u';
};

export type PlayEvent = {
  trackId: string;
  trackTitle: string;
  artist: string;
  playedAt: number; // epoch ms
  uri: string;
};

export type LrcLine = {
  time: number; // seconds
  text: string;
};

export type AppLanguage = 'en' | 'id';

export type ThemeSettings = {
  backgroundPhotoUri: string | null;
  blurEnabled: boolean;
};

export type RepeatMode = 'off' | 'one' | 'all';
