import type { Track } from '@shared/types';

export function trackFromPath(filePath: string, url: string): Track {
  const filename = filePath.split(/[/\\]/).pop() || 'Unknown';
  const title = filename.replace(/\.[^/.]+$/, '') || 'Unknown title';
  return {
    id: `${filePath}`,
    uri: url,
    path: filePath,
    title,
    artist: 'Unknown artist',
    duration: 0,
  };
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
