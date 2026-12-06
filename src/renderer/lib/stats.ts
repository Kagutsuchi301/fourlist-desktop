import type { PlayEvent } from '@shared/types';

const EVENTS_KEY = 'chiimusik:playEvents';
const MAX_EVENTS = 5000;

export async function recordPlay(event: Omit<PlayEvent, 'playedAt'>): Promise<void> {
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    const events: PlayEvent[] = raw ? JSON.parse(raw) : [];
    events.push({ ...event, playedAt: Date.now() });
    const trimmed = events.slice(-MAX_EVENTS);
    localStorage.setItem(EVENTS_KEY, JSON.stringify(trimmed));
  } catch {}
}

export type TopTrack = {
  trackId: string;
  trackTitle: string;
  artist: string;
  uri: string;
  count: number;
};

export function getPeriodStart(period: '7d' | '30d' | '1y'): number {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (period === '7d') return now - 7 * day;
  if (period === '30d') return now - 30 * day;
  return now - 365 * day;
}

export async function getTopTracks(period: '7d' | '30d' | '1y', limit = 20): Promise<TopTrack[]> {
  try {
    const raw = localStorage.getItem(EVENTS_KEY);
    const events: PlayEvent[] = raw ? JSON.parse(raw) : [];
    const start = getPeriodStart(period);
    const counts = new Map<string, TopTrack>();
    for (const e of events) {
      if (e.playedAt < start) continue;
      const key = e.trackId || e.uri;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, {
          trackId: key,
          trackTitle: e.trackTitle || 'Unknown title',
          artist: e.artist || 'Unknown artist',
          uri: e.uri,
          count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, limit);
  } catch {
    return [];
  }
}
