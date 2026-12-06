import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Track, RepeatMode } from '@shared/types';
import { recordPlay } from '@/lib/stats';
import { loadPlayerState, savePlayerState } from '@/lib/storage';

type PlayerContextValue = {
  currentTrack: Track | null;
  queue: Track[];
  isPlaying: boolean;
  positionSeconds: number;
  durationSeconds: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  playTrack: (track: Track, queue?: Track[], options?: { autoPlay?: boolean; startPositionSeconds?: number }) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  setRepeatMode: (mode: RepeatMode) => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  updateCurrentTrackDuration: (duration: number) => void;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function makeShuffledQueue(queue: Track[], current: Track | null): Track[] {
  if (!current || queue.length <= 1) return shuffleArray(queue);
  const rest = queue.filter((t) => !(t.id === current.id && t.uri === current.uri));
  return [current, ...shuffleArray(rest)];
}

function sameTrack(a: Track | null, b: Track | null) {
  return !!a && !!b && a.id === b.id && a.uri === b.uri;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [baseQueue, setBaseQueue] = useState<Track[]>([]);
  const [playbackQueue, setPlaybackQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSeconds, setPositionSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [shuffle, setShuffle] = useState(false);

  const baseQueueRef = useRef<Track[]>([]);
  const playbackQueueRef = useRef<Track[]>([]);
  const currentRef = useRef<Track | null>(null);
  const recordedRef = useRef<string | null>(null);
  const repeatRef = useRef<RepeatMode>('off');
  const shuffleRef = useRef(false);
  const positionRef = useRef(0);
  const restoringRef = useRef(false);

  useEffect(() => { baseQueueRef.current = baseQueue; }, [baseQueue]);
  useEffect(() => { playbackQueueRef.current = playbackQueue; }, [playbackQueue]);
  useEffect(() => { currentRef.current = currentTrack; }, [currentTrack]);
  useEffect(() => { repeatRef.current = repeatMode; }, [repeatMode]);
  useEffect(() => { shuffleRef.current = shuffle; }, [shuffle]);
  useEffect(() => { positionRef.current = positionSeconds; }, [positionSeconds]);

  const persistState = useCallback(async () => {
    if (restoringRef.current) return;
    await savePlayerState({
      currentTrack: currentRef.current,
      queue: baseQueueRef.current,
      positionSeconds: positionRef.current,
      repeatMode: repeatRef.current,
      shuffle: shuffleRef.current,
    });
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const onTime = () => {
      const pos = audio.currentTime || 0;
      setPositionSeconds(pos);
      positionRef.current = pos;
      const track = currentRef.current;
      const dur = audio.duration && Number.isFinite(audio.duration) ? audio.duration : (track?.duration || 0);
      if (dur > 0 && track) {
        const threshold = Math.min(30, dur * 0.5);
        if (pos >= threshold && recordedRef.current !== track.id + ':' + track.uri) {
          recordedRef.current = track.id + ':' + track.uri;
          void recordPlay({ trackId: track.id, trackTitle: track.title, artist: track.artist, uri: track.uri });
        }
      }
    };
    const onLoaded = () => {
      const dur = audio.duration && Number.isFinite(audio.duration) ? audio.duration : 0;
      if (dur > 0) setDurationSeconds(dur);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      const q = playbackQueueRef.current;
      const cur = currentRef.current;
      if (!cur || q.length === 0) {
        setIsPlaying(false);
        void persistState();
        return;
      }
      if (repeatRef.current === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
        return;
      }
      const idx = q.findIndex((t) => sameTrack(t, cur));
      const nextIdx = idx >= 0 ? idx + 1 : -1;
      if (nextIdx >= 0 && nextIdx < q.length) {
        void loadAndPlayInternal(q[nextIdx], baseQueueRef.current, { autoPlay: true, preservePlaybackQueue: true });
      } else if (repeatRef.current === 'all' && q.length > 0) {
        void loadAndPlayInternal(q[0], baseQueueRef.current, { autoPlay: true, preservePlaybackQueue: true });
      } else {
        setIsPlaying(false);
        void persistState();
      }
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.src = '';
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  const loadAndPlayInternal = async (
    track: Track,
    newBaseQueue: Track[],
    options?: { autoPlay?: boolean; startPositionSeconds?: number; preservePlaybackQueue?: boolean }
  ) => {
    const autoPlay = options?.autoPlay ?? true;
    const startPos = options?.startPositionSeconds ?? 0;
    const audio = audioRef.current;
    if (!audio) return;
    try {
      recordedRef.current = null;
      const nextBase = newBaseQueue.length ? newBaseQueue : [track];
      setBaseQueue(nextBase);
      baseQueueRef.current = nextBase;

      let nextPlayback = nextBase;
      if (options?.preservePlaybackQueue && playbackQueueRef.current.length) {
        nextPlayback = playbackQueueRef.current;
      } else if (shuffleRef.current) {
        nextPlayback = makeShuffledQueue(nextBase, track);
      }
      setPlaybackQueue(nextPlayback);
      playbackQueueRef.current = nextPlayback;

      setCurrentTrack(track);
      currentRef.current = track;
      setPositionSeconds(startPos);
      positionRef.current = startPos;
      setDurationSeconds(track.duration || 0);

      audio.src = track.uri;
      audio.currentTime = startPos;
      if (autoPlay) {
        await audio.play();
      } else {
        audio.pause();
        setIsPlaying(false);
      }
      await persistState();
    } catch {
      setIsPlaying(false);
    }
  };

  const playTrack = useCallback(async (track: Track, newQueue?: Track[], options?: { autoPlay?: boolean; startPositionSeconds?: number }) => {
    await loadAndPlayInternal(track, newQueue ?? [track], options);
  }, [persistState]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      restoringRef.current = true;
      const saved = await loadPlayerState();
      if (cancelled) { restoringRef.current = false; return; }
      if (saved && saved.currentTrack && saved.queue.length > 0) {
        setRepeatMode(saved.repeatMode);
        setShuffle(saved.shuffle);
        repeatRef.current = saved.repeatMode;
        shuffleRef.current = saved.shuffle;
        await loadAndPlayInternal(saved.currentTrack, saved.queue, {
          autoPlay: false,
          startPositionSeconds: Math.max(0, saved.positionSeconds || 0),
        });
      }
      restoringRef.current = false;
      if (!cancelled) void persistState();
    })();
    return () => { cancelled = true; restoringRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // persist periodically/when important
  useEffect(() => {
    const id = window.setInterval(() => { void persistState(); }, 5000);
    const onBeforeUnload = () => { void persistState(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => { window.clearInterval(id); window.removeEventListener('beforeunload', onBeforeUnload); };
  }, [persistState]);

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentRef.current) return;
    if (audio.paused) {
      await audio.play().catch(() => {});
    } else {
      audio.pause();
      await persistState();
    }
  }, [persistState]);

  const seekTo = useCallback(async (seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, seconds);
    positionRef.current = audio.currentTime;
    setPositionSeconds(audio.currentTime);
    await persistState();
  }, [persistState]);

  const playNext = useCallback(async () => {
    const q = playbackQueueRef.current;
    const cur = currentRef.current;
    if (!cur || q.length === 0) return;
    const idx = q.findIndex((t) => sameTrack(t, cur));
    const nextIdx = idx >= 0 ? idx + 1 : 0;
    if (nextIdx < q.length) {
      await loadAndPlayInternal(q[nextIdx], baseQueueRef.current, { autoPlay: true, preservePlaybackQueue: true });
    } else if (repeatRef.current === 'all' && q.length > 0) {
      await loadAndPlayInternal(q[0], baseQueueRef.current, { autoPlay: true, preservePlaybackQueue: true });
    }
  }, [persistState]);

  const playPrevious = useCallback(async () => {
    const q = playbackQueueRef.current;
    const cur = currentRef.current;
    if (!cur || q.length === 0) return;
    if (positionRef.current > 3) {
      await seekTo(0);
      return;
    }
    const idx = q.findIndex((t) => sameTrack(t, cur));
    const prevIdx = idx > 0 ? idx - 1 : q.length - 1;
    if (prevIdx >= 0) {
      await loadAndPlayInternal(q[prevIdx], baseQueueRef.current, { autoPlay: true, preservePlaybackQueue: true });
    }
  }, [seekTo, persistState]);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      shuffleRef.current = next;
      const cur = currentRef.current;
      const base = baseQueueRef.current;
      const nextPlayback = next ? makeShuffledQueue(base, cur) : [...base];
      setPlaybackQueue(nextPlayback);
      playbackQueueRef.current = nextPlayback;
      void persistState();
      return next;
    });
  }, [persistState]);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      repeatRef.current = next;
      void persistState();
      return next;
    });
  }, [persistState]);

  const updateCurrentTrackDuration = useCallback((duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setDurationSeconds(duration);
    setCurrentTrack((prev) => {
      if (!prev) return prev;
      if (Math.abs((prev.duration || 0) - duration) < 0.5) return prev;
      const updated = { ...prev, duration };
      currentRef.current = updated;
      return updated;
    });
  }, []);

  const value = useMemo(
    () => ({
      currentTrack, queue: baseQueue, isPlaying, positionSeconds, durationSeconds, repeatMode, shuffle,
      playTrack, togglePlayPause, seekTo, playNext, playPrevious, setRepeatMode, toggleShuffle, cycleRepeatMode, updateCurrentTrackDuration,
    }),
    [currentTrack, baseQueue, isPlaying, positionSeconds, durationSeconds, repeatMode, shuffle, playTrack, togglePlayPause, seekTo, playNext, playPrevious, toggleShuffle, cycleRepeatMode, updateCurrentTrackDuration]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}
