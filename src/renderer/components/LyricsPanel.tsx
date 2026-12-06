import React, { useEffect, useMemo, useRef } from 'react';
import type { LrcLine } from '@shared/types';
import { getActiveLyricIndex } from '@/lib/lrc';
import { useI18n } from '@/i18n';

export function LyricsPanel({ lines, positionSeconds }: { lines: LrcLine[]; positionSeconds: number }) {
  const { t } = useI18n();
  const active = useMemo(() => getActiveLyricIndex(lines, positionSeconds), [lines, positionSeconds]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeRef.current && containerRef.current) {
      activeRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [active]);

  if (lines.length === 0) {
    return (
      <div className="empty-state" style={{ textAlign: 'left' }}>
        <h3>{t('player.noLyricsTitle')}</h3>
        <p>{t('player.noLyricsBody')}</p>
      </div>
    );
  }

  return (
    <div className="np-lyrics" ref={containerRef}>
      {lines.map((line, i) => (
        <div
          key={`${line.time}-${i}`}
          ref={i === active ? activeRef : undefined}
          className={`lyric-line ${i === active ? 'active' : ''}`}
        >
          {line.text || '♪'}
        </div>
      ))}
    </div>
  );
}
