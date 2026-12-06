import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Playlist, Track, LrcLine } from '@shared/types';
import { useSettings } from '@/contexts/SettingsContext';
import { usePlayer } from '@/contexts/PlayerContext';
import { useI18n } from '@/i18n';
import { loadLibraryTracks, saveLibraryTracks, loadPlaylists, savePlaylists, getLyricsForTrack, saveLyricsForTrack } from '@/lib/storage';
import { trackFromPath, formatTime } from '@/lib/tracks';
import { parseM3U } from '@/lib/playlist';
import { parseLrc } from '@/lib/lrc';
import { getTopTracks, type TopTrack } from '@/lib/stats';
import { LyricsPanel } from '@/components/LyricsPanel';

type View = 'library' | 'playlists' | 'stats' | 'settings';

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const { t } = useI18n();
  const { language, setLanguage, theme, updateTheme } = useSettings();
  const player = usePlayer();
  const [view, setView] = useState<View>('library');
  const [library, setLibrary] = useState<Track[]>([]);
  const [libQuery, setLibQuery] = useState('');
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showAddSongs, setShowAddSongs] = useState(false);
  const [addSongsQuery, setAddSongsQuery] = useState('');
  const [addSongsSelected, setAddSongsSelected] = useState<Record<string, Track>>({});
  const [statsPeriod, setStatsPeriod] = useState<'7d' | '30d' | '1y'>('7d');
  const [topTracks, setTopTracks] = useState<TopTrack[]>([]);
  const [showNowPlaying, setShowNowPlaying] = useState(false);
  const [lyrics, setLyrics] = useState<LrcLine[]>([]);

  useEffect(() => {
    (async () => {
      const [lib, pls] = await Promise.all([loadLibraryTracks(), loadPlaylists()]);
      setLibrary(lib);
      setPlaylists(pls);
    })();
  }, []);

  useEffect(() => { void saveLibraryTracks(library); }, [library]);
  useEffect(() => { void savePlaylists(playlists); }, [playlists]);

  useEffect(() => {
    if (view !== 'stats') return;
    let cancelled = false;
    (async () => {
      const data = await getTopTracks(statsPeriod, 20);
      if (!cancelled) setTopTracks(data);
    })();
    return () => { cancelled = true; };
  }, [view, statsPeriod, language]);

  // Load lyrics for current track
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const track = player.currentTrack;
      if (!track) { if (!cancelled) setLyrics([]); return; }
      try {
        const key = track.id || track.path || track.uri;
        const saved = await getLyricsForTrack(key);
        if (saved) { if (!cancelled) setLyrics(parseLrc(saved)); return; }
        if (track.path) {
          const sidecar = await window.chiimusik.readSidecarLrc(track.path);
          if (sidecar) { if (!cancelled) setLyrics(parseLrc(sidecar)); return; }
        }
      } catch {}
      if (!cancelled) setLyrics([]);
    })();
    return () => { cancelled = true; };
  }, [player.currentTrack?.id, player.currentTrack?.path, player.currentTrack?.uri]);

  // Update duration in library/current when audio metadata known (best-effort via player state not directly giving hook except we can infer; easier: listen in NowPlaying? not needed. player has durationSeconds)
  useEffect(() => {
    const t0 = player.currentTrack;
    if (!t0) return;
    const d = player.durationSeconds;
    if (d > 0 && Math.abs((t0.duration || 0) - d) > 0.5) {
      player.updateCurrentTrackDuration(d);
      setLibrary((prev) => prev.map((tr) => (tr.id === t0.id && tr.path === t0.path ? { ...tr, duration: d } : tr)));
      setPlaylists((prev) => prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((tr) => (tr.id === t0.id || tr.path === t0.path ? { ...tr, duration: d } : tr)),
      })));
    }
  }, [player.currentTrack?.id, player.durationSeconds]);

  const filteredLibrary = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    if (!q) return library;
    return library.filter((tr) => tr.title.toLowerCase().includes(q) || tr.artist.toLowerCase().includes(q));
  }, [library, libQuery]);

  const selectedPlaylist = useMemo(() => playlists.find((p) => p.id === selectedPlaylistId) || null, [playlists, selectedPlaylistId]);

  const addFiles = async () => {
    const files = await window.chiimusik.pickAudioFiles();
    if (!files.length) return;
    setLibrary((prev) => {
      const existing = new Set(prev.map((t) => t.path));
      const next = [...prev];
      for (const f of files) {
        if (!existing.has(f.path)) {
          existing.add(f.path);
          next.push(trackFromPath(f.path, f.url));
        }
      }
      return next;
    });
  };

  const addFolder = async () => {
    const res = await window.chiimusik.pickAudioFolder();
    if (!res) return;
    setLibrary((prev) => {
      const existing = new Set(prev.map((t) => t.path));
      const next = [...prev];
      for (const f of res.files) {
        if (!existing.has(f.path)) {
          existing.add(f.path);
          next.push(trackFromPath(f.path, f.url));
        }
      }
      return next;
    });
  };

  const playFromLibrary = (track: Track) => {
    void player.playTrack(track, filteredLibrary.length ? filteredLibrary : library);
  };

  const createPlaylist = () => {
    const name = newPlaylistName.trim();
    if (!name) return;
    const pl: Playlist = { id: makeId(), name, createdAt: Date.now(), trackUris: [], tracks: [], source: 'local' };
    setPlaylists((prev) => [pl, ...prev]);
    setNewPlaylistName('');
    setShowCreatePlaylist(false);
    setSelectedPlaylistId(pl.id);
  };

  const importM3U = async () => {
    const picked = await window.chiimusik.pickM3U();
    if (!picked) return;
    const pl = parseM3U(picked.content, picked.name || 'Imported playlist');
    // resolve local paths to appmedia urls where possible
    const baseDir = picked.path.replace(/[/\\][^/\\]*$/, '');
    const resolvedTracks: Track[] = [];
    for (const tr of pl.tracks) {
      let p = tr.path || tr.uri;
      // if relative path, try resolve against m3u dir (basic)
      if (p && !p.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(p) && !p.startsWith('file://') && !p.includes('://')) {
        const sep = picked.path.includes('\\') ? '\\' : '/';
        p = baseDir + sep + p;
      }
      if (p && (p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p))) {
        try {
          const url = await window.chiimusik.toAppMediaUrl(p);
          resolvedTracks.push({ ...tr, path: p, uri: url, id: p });
        } catch {
          resolvedTracks.push({ ...tr, path: p, id: tr.id || p });
        }
      } else {
        resolvedTracks.push(tr);
      }
    }
    const finalPl: Playlist = { ...pl, tracks: resolvedTracks, trackUris: resolvedTracks.map((x) => x.uri) };
    setPlaylists((prev) => [finalPl, ...prev]);
  };

  const deletePlaylist = (id: string) => {
    if (!window.confirm(t('playlists.deleteConfirm'))) return;
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (selectedPlaylistId === id) setSelectedPlaylistId(null);
  };

  const updatePlaylist = (updated: Playlist) => {
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const removeTrackFromPlaylist = (pl: Playlist, index: number) => {
    const tracks = [...pl.tracks];
    tracks.splice(index, 1);
    updatePlaylist({ ...pl, tracks, trackUris: tracks.map((t) => t.uri) });
  };

  const moveTrackInPlaylist = (pl: Playlist, index: number, dir: -1 | 1) => {
    const to = index + dir;
    if (to < 0 || to >= pl.tracks.length) return;
    const tracks = [...pl.tracks];
    const [item] = tracks.splice(index, 1);
    tracks.splice(to, 0, item);
    updatePlaylist({ ...pl, tracks, trackUris: tracks.map((t) => t.uri) });
  };

  const openAddSongs = () => {
    setAddSongsQuery('');
    setAddSongsSelected({});
    setShowAddSongs(true);
  };

  const toggleAddSong = (track: Track) => {
    setAddSongsSelected((prev) => {
      const key = track.id + '|' + track.path;
      const next = { ...prev };
      if (next[key]) delete next[key]; else next[key] = track;
      return next;
    });
  };

  const commitAddSongs = () => {
    if (!selectedPlaylist) { setShowAddSongs(false); return; }
    const toAdd = Object.values(addSongsSelected);
    if (toAdd.length === 0) { setShowAddSongs(false); return; }
    const existing = new Set(selectedPlaylist.tracks.map((t) => t.id + '|' + t.path));
    const merged = [...selectedPlaylist.tracks];
    for (const tr of toAdd) {
      const key = tr.id + '|' + tr.path;
      if (!existing.has(key)) { existing.add(key); merged.push(tr); }
    }
    updatePlaylist({ ...selectedPlaylist, tracks: merged, trackUris: merged.map((t) => t.uri) });
    setShowAddSongs(false);
  };

  const addSongsFiltered = useMemo(() => {
    const q = addSongsQuery.trim().toLowerCase();
    if (!q) return library;
    return library.filter((tr) => tr.title.toLowerCase().includes(q) || tr.artist.toLowerCase().includes(q));
  }, [library, addSongsQuery]);

  const pickLyricsManual = async () => {
    const track = player.currentTrack;
    if (!track) return;
    const picked = await window.chiimusik.pickLrc();
    if (!picked) return;
    const parsed = parseLrc(picked.content);
    setLyrics(parsed);
    const key = track.id || track.path || track.uri;
    await saveLyricsForTrack(key, picked.content);
  };

  const chooseBackgroundPhoto = async () => {
    const dataUrl = await window.chiimusik.pickImage();
    if (dataUrl) updateTheme({ backgroundPhotoUri: dataUrl });
  };

  const removeBackgroundPhoto = () => {
    updateTheme({ backgroundPhotoUri: null });
  };

  const bgClass = `app-bg ${theme.backgroundPhotoUri ? (theme.blurEnabled ? 'blur' : '') : 'no-photo'}`;
  const bgStyle = theme.backgroundPhotoUri ? { backgroundImage: `url(${theme.backgroundPhotoUri})` } : undefined;

  return (
    <div className="app-shell">
      <div className={bgClass} style={bgStyle} />
      <div className="app-body">
        <aside className="sidebar">
          <div className="brand">{t('app.name')}</div>
          {(['library', 'playlists', 'stats', 'settings'] as View[]).map((v) => (
            <button key={v} className={`nav-btn ${view === v ? 'active' : ''}`} onClick={() => { setView(v); if (v !== 'playlists') setSelectedPlaylistId(null); }}>
              {t(`nav.${v}`)}
            </button>
          ))}
        </aside>
        <main className="main-content">
          {view === 'library' && (
            <section>
              <div className="view-header">
                <div>
                  <h1 className="view-title">{t('library.title')}</h1>
                  <div className="muted">{t('library.trackCount', { count: library.length })}</div>
                </div>
                <div className="row">
                  <button className="btn" onClick={addFiles}>{t('library.addFiles')}</button>
                  <button className="btn primary" onClick={addFolder}>{t('library.addFolder')}</button>
                </div>
              </div>
              <div style={{ marginBottom: 12, maxWidth: 420 }}>
                <input className="input" value={libQuery} onChange={(e) => setLibQuery(e.target.value)} placeholder={t('library.searchPlaceholder')} />
              </div>
              {library.length === 0 ? (
                <div className="card empty-state"><h3>{t('library.emptyTitle')}</h3><p>{t('library.emptyBody')}</p></div>
              ) : filteredLibrary.length === 0 ? (
                <div className="card empty-state"><p>{t('playlistDetail.noSongs')}</p></div>
              ) : (
                <div className="card list">
                  {filteredLibrary.map((track) => (
                    <div key={track.id} className="list-item clickable" onClick={() => playFromLibrary(track)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') playFromLibrary(track); }}>
                      <div className="track-meta">
                        <div className="track-title">{track.title || t('library.unknownTitle')}</div>
                        <div className="track-artist">{track.artist || t('library.unknownArtist')}</div>
                      </div>
                      <div className="muted" style={{ fontSize: 13 }}>{track.duration ? formatTime(track.duration) : ''}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {view === 'playlists' && !selectedPlaylist && (
            <section>
              <div className="view-header">
                <h1 className="view-title">{t('playlists.title')}</h1>
                <div className="row">
                  <button className="btn" onClick={importM3U}>{t('playlists.import')}</button>
                  <button className="btn primary" onClick={() => setShowCreatePlaylist(true)}>{t('playlists.create')}</button>
                </div>
              </div>
              {playlists.length === 0 ? (
                <div className="card empty-state"><h3>{t('playlists.emptyTitle')}</h3><p>{t('playlists.emptyBody')}</p></div>
              ) : (
                <div className="card list">
                  {playlists.map((pl) => (
                    <div key={pl.id} className="list-item">
                      <div className="track-meta clickable" role="button" tabIndex={0} onClick={() => setSelectedPlaylistId(pl.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSelectedPlaylistId(pl.id); }}>
                        <div className="track-title">{pl.name}</div>
                        <div className="track-artist">{t('playlists.tracksCount', { count: pl.tracks.length })}</div>
                      </div>
                      <button className="btn small" onClick={() => deletePlaylist(pl.id)}>{t('playlists.delete')}</button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {view === 'playlists' && selectedPlaylist && (
            <section>
              <div className="view-header">
                <div className="row">
                  <button className="btn" onClick={() => setSelectedPlaylistId(null)}>←</button>
                  <div>
                    <h1 className="view-title" style={{ marginBottom: 2 }}>{selectedPlaylist.name}</h1>
                    <div className="muted">{t('playlists.tracksCount', { count: selectedPlaylist.tracks.length })}</div>
                  </div>
                </div>
                <div className="row">
                  <button className="btn" onClick={() => { if (selectedPlaylist.tracks.length) void player.playTrack(selectedPlaylist.tracks[0], selectedPlaylist.tracks); }} disabled={selectedPlaylist.tracks.length === 0}>{t('playlistDetail.playAll')}</button>
                  <button className="btn primary" onClick={openAddSongs}>{t('playlistDetail.addSongs')}</button>
                </div>
              </div>
              {selectedPlaylist.tracks.length === 0 ? (
                <div className="card empty-state"><p>{t('playlistDetail.empty')}</p></div>
              ) : (
                <div className="card list">
                  {selectedPlaylist.tracks.map((track, idx) => (
                    <div key={`${track.id}-${idx}`} className="list-item">
                      <div className="track-meta clickable" role="button" tabIndex={0} onClick={() => void player.playTrack(track, selectedPlaylist.tracks)} onKeyDown={(e) => { if (e.key === 'Enter') void player.playTrack(track, selectedPlaylist.tracks); }}>
                        <div className="track-title">{track.title}</div>
                        <div className="track-artist">{track.artist}</div>
                      </div>
                      <div className="row">
                        <button className="btn small icon" title={t('playlistDetail.moveUp')} onClick={() => moveTrackInPlaylist(selectedPlaylist, idx, -1)} disabled={idx === 0}>↑</button>
                        <button className="btn small icon" title={t('playlistDetail.moveDown')} onClick={() => moveTrackInPlaylist(selectedPlaylist, idx, 1)} disabled={idx === selectedPlaylist.tracks.length - 1}>↓</button>
                        <button className="btn small" onClick={() => removeTrackFromPlaylist(selectedPlaylist, idx)}>{t('playlistDetail.remove')}</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {view === 'stats' && (
            <section>
              <div className="view-header">
                <h1 className="view-title">{t('stats.title')}</h1>
              </div>
              <div className="row" style={{ marginBottom: 14 }}>
                {(['7d', '30d', '1y'] as const).map((p) => (
                  <button key={p} className={`chip ${statsPeriod === p ? 'active' : ''}`} onClick={() => setStatsPeriod(p)}>
                    {t(`stats.period${p}` as any)}
                  </button>
                ))}
              </div>
              {topTracks.length === 0 ? (
                <div className="card empty-state"><h3>{t('stats.emptyTitle')}</h3><p>{t('stats.emptyBody')}</p></div>
              ) : (
                <div className="card list">
                  {topTracks.map((tr, i) => (
                    <div key={tr.trackId + i} className="list-item">
                      <div style={{ width: 28, color: 'var(--text-secondary)', fontSize: 13 }}>{i + 1}</div>
                      <div className="track-meta">
                        <div className="track-title">{tr.trackTitle}</div>
                        <div className="track-artist">{tr.artist}</div>
                      </div>
                      <div className="muted" style={{ fontSize: 13 }}>{t('stats.plays', { count: tr.count })}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {view === 'settings' && (
            <section>
              <div className="view-header"><h1 className="view-title">{t('settings.title')}</h1></div>
              <div className="card" style={{ padding: 16, maxWidth: 720 }}>
                <div className="section" style={{ marginTop: 0 }}>
                  <div className="section-title">{t('settings.language')}</div>
                  <div className="row">
                    <button className={`chip ${language === 'en' ? 'active' : ''}`} onClick={() => setLanguage('en')}>{t('settings.languageEn')}</button>
                    <button className={`chip ${language === 'id' ? 'active' : ''}`} onClick={() => setLanguage('id')}>{t('settings.languageId')}</button>
                  </div>
                </div>
                <div className="section">
                  <div className="section-title">{t('settings.theme')}</div>
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <button className="btn" onClick={chooseBackgroundPhoto}>{t('settings.choosePhoto')}</button>
                    <button className="btn" onClick={removeBackgroundPhoto} disabled={!theme.backgroundPhotoUri}>{t('settings.removePhoto')}</button>
                    <button className={`btn ${theme.blurEnabled ? 'primary' : ''}`} onClick={() => updateTheme({ blurEnabled: !theme.blurEnabled })} disabled={!theme.backgroundPhotoUri}>
                      {t('settings.blur')}: {theme.blurEnabled ? t('settings.blurOn') : t('settings.blurOff')}
                    </button>
                  </div>
                  {theme.backgroundPhotoUri ? <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>{t('settings.themePhoto')}: set</div> : null}
                </div>
                <div className="section">
                  <div className="section-title">{t('settings.about')}</div>
                  <p style={{ margin: 0 }} className="muted">{t('settings.aboutBody')}</p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {showNowPlaying && player.currentTrack && (
        <div className="now-playing-overlay">
          <div className="np-header">
            <div className="muted">{t('player.nowPlaying')}</div>
            <div className="row">
              <button className="btn" onClick={pickLyricsManual}>{t('player.pickLyrics')}</button>
              <button className="btn" onClick={() => setShowNowPlaying(false)}>Close</button>
            </div>
          </div>
          <div className="np-body">
            <div className="np-left">
              <h2 className="np-title">{player.currentTrack.title}</h2>
              <p className="np-artist">{player.currentTrack.artist}</p>
              <div className="player-seek" style={{ maxWidth: 520 }}>
                <span className="time">{formatTime(player.positionSeconds)}</span>
                <input type="range" min={0} max={Math.max(1, player.durationSeconds || 1)} value={Math.min(player.positionSeconds, player.durationSeconds || 1)} step={0.5} onChange={(e) => void player.seekTo(Number(e.target.value))} aria-label="Seek" />
                <span className="time">{formatTime(player.durationSeconds)}</span>
              </div>
              <div className="player-controls">
                <button className={`btn icon ${player.shuffle ? 'primary' : ''}`} onClick={player.toggleShuffle} title={t('player.shuffle')} aria-label={t('player.shuffle')}>⇄</button>
                <button className="btn icon" onClick={() => void player.playPrevious()} aria-label={t('player.previous')}>⏮</button>
                <button className="btn primary icon" onClick={() => void player.togglePlayPause()} aria-label={player.isPlaying ? t('player.pause') : t('player.play')}>{player.isPlaying ? '⏸' : '▶'}</button>
                <button className="btn icon" onClick={() => void player.playNext()} aria-label={t('player.next')}>⏭</button>
                <button className={`btn icon ${player.repeatMode !== 'off' ? 'primary' : ''}`} onClick={player.cycleRepeatMode} title={player.repeatMode === 'off' ? t('player.repeatOff') : player.repeatMode === 'all' ? t('player.repeatAll') : t('player.repeatOne')} aria-label={t('player.repeat')}>{player.repeatMode === 'one' ? '⟳1' : '⟳'}</button>
              </div>
            </div>
            <div style={{ minHeight: 0, overflow: 'hidden' }}>
              <LyricsPanel lines={lyrics} positionSeconds={player.positionSeconds} />
            </div>
          </div>
        </div>
      )}

      <div className="player-bar">
        <div className="player-info" onClick={() => player.currentTrack && setShowNowPlaying((v) => !v)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' && player.currentTrack) setShowNowPlaying((v) => !v); }}>
          {player.currentTrack ? (
            <>
              <div className="track-title">{player.currentTrack.title}</div>
              <div className="track-artist">{player.currentTrack.artist}</div>
            </>
          ) : (
            <div className="muted">{t('player.emptyQueue')}</div>
          )}
        </div>
        <div className="player-controls">
          <button className={`btn icon ${player.shuffle ? 'primary' : ''}`} onClick={player.toggleShuffle} title={t('player.shuffle')} aria-label={t('player.shuffle')} disabled={!player.currentTrack}>⇄</button>
          <button className="btn icon" onClick={() => void player.playPrevious()} aria-label={t('player.previous')} disabled={!player.currentTrack}>⏮</button>
          <button className="btn primary icon" onClick={() => void player.togglePlayPause()} aria-label={player.isPlaying ? t('player.pause') : t('player.play')} disabled={!player.currentTrack}>{player.isPlaying ? '⏸' : '▶'}</button>
          <button className="btn icon" onClick={() => void player.playNext()} aria-label={t('player.next')} disabled={!player.currentTrack}>⏭</button>
          <button className={`btn icon ${player.repeatMode !== 'off' ? 'primary' : ''}`} onClick={player.cycleRepeatMode} title={player.repeatMode === 'off' ? t('player.repeatOff') : player.repeatMode === 'all' ? t('player.repeatAll') : t('player.repeatOne')} aria-label={t('player.repeat')} disabled={!player.currentTrack}>{player.repeatMode === 'one' ? '⟳1' : '⟳'}</button>
        </div>
        <div className="player-seek">
          <span className="time">{formatTime(player.positionSeconds)}</span>
          <input type="range" min={0} max={Math.max(1, player.durationSeconds || 1)} value={Math.min(player.positionSeconds, player.durationSeconds || 1)} step={0.5} onChange={(e) => void player.seekTo(Number(e.target.value))} aria-label="Seek" disabled={!player.currentTrack} />
          <span className="time">{formatTime(player.durationSeconds)}</span>
        </div>
      </div>

      {showCreatePlaylist && (
        <div className="modal-backdrop" onClick={() => setShowCreatePlaylist(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('playlists.createPromptTitle')}>
            <div className="modal-header"><strong>{t('playlists.createPromptTitle')}</strong></div>
            <div className="modal-body">
              <input className="input" value={newPlaylistName} onChange={(e) => setNewPlaylistName(e.target.value)} placeholder={t('playlists.createPromptPlaceholder')} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') createPlaylist(); }} />
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setShowCreatePlaylist(false)}>{t('playlists.cancel')}</button>
              <button className="btn primary" onClick={createPlaylist}>{t('playlists.createAction')}</button>
            </div>
          </div>
        </div>
      )}

      {showAddSongs && selectedPlaylist && (
        <div className="modal-backdrop" onClick={() => setShowAddSongs(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('playlistDetail.selectSongs')}>
            <div className="modal-header">
              <strong>{t('playlistDetail.selectSongs')}</strong>
              <button className="btn small" onClick={() => setShowAddSongs(false)}>{t('playlistDetail.close')}</button>
            </div>
            <div className="modal-body">
              <input className="input" value={addSongsQuery} onChange={(e) => setAddSongsQuery(e.target.value)} placeholder={t('playlistDetail.searchSongs')} style={{ marginBottom: 10 }} />
              <div className="muted" style={{ marginBottom: 8, fontSize: 13 }}>{t('playlistDetail.selectedCount', { count: Object.keys(addSongsSelected).length })}</div>
              {library.length === 0 ? (
                <div className="empty-state"><p>{t('playlistDetail.noSongs')}</p></div>
              ) : (
                <div className="list card">
                  {addSongsFiltered.map((track) => {
                    const key = track.id + '|' + track.path;
                    const sel = !!addSongsSelected[key];
                    return (
                      <div key={key} className="list-item clickable" onClick={() => toggleAddSong(track)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') toggleAddSong(track); }}>
                        <input type="checkbox" checked={sel} readOnly tabIndex={-1} aria-label={track.title} />
                        <div className="track-meta">
                          <div className="track-title">{track.title}</div>
                          <div className="track-artist">{track.artist}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setShowAddSongs(false)}>{t('playlists.cancel')}</button>
              <button className="btn primary" onClick={commitAddSongs}>{t('playlistDetail.addSelected')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
