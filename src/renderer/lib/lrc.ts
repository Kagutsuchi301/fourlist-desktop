import type { LrcLine } from '@shared/types';

export function parseLrc(content: string): LrcLine[] {
  const lines = content.split(/\r?\n/);
  const result: LrcLine[] = [];

  for (const raw of lines) {
    const text = raw.replace(/\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim();
    const tagRegex = /\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(raw)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fractionRaw = match[3] ?? '0';
      const fraction =
        fractionRaw.length === 3
          ? parseInt(fractionRaw, 10) / 1000
          : fractionRaw.length === 2
          ? parseInt(fractionRaw, 10) / 100
          : parseInt(fractionRaw, 10) / 10;
      const time = minutes * 60 + seconds + fraction;
      result.push({ time, text });
    }
    if (!raw.match(/\[\d{2}:/) && text) {
      // unsynced line ignored for sync animation
    }
  }

  return result.sort((a, b) => a.time - b.time);
}

export function getActiveLyricIndex(lines: LrcLine[], positionSeconds: number): number {
  if (lines.length === 0) return -1;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (positionSeconds >= lines[i].time) idx = i;
    else break;
  }
  return idx;
}
