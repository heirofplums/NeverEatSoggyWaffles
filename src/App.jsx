import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { api, keyOf, mediaUrl, artUrl } from './api.js';
import { setLang, tt } from './i18n.js';
import { schemeIdFor } from './schemes.js';
import { searchKey } from './search.js';
import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import SearchSort from './components/SearchSort.jsx';
import SortMenu from './components/SortMenu.jsx';
import SongsList from './components/SongsList.jsx';
import AlbumsGrid from './components/AlbumsGrid.jsx';
import AlbumDetail from './components/AlbumDetail.jsx';
import ArtistsView from './components/ArtistsView.jsx';
import PlaylistView from './components/PlaylistView.jsx';
import ContextMenu from './components/ContextMenu.jsx';
import TrackInfoModal from './components/TrackInfoModal.jsx';
import AlbumEditModal from './components/AlbumEditModal.jsx';
import BatchEditModal from './components/BatchEditModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import RelinkModal from './components/RelinkModal.jsx';
import ConfirmModal, { PromptModal } from './components/ConfirmModal.jsx';
import { EQ_FREQS } from './components/Equalizer.jsx';
import { QueuePanel, LyricsPane } from './components/QueuePanel.jsx';
import HomeView from './components/HomeView.jsx';

const DEFAULT_SECTIONS = { home: true, recent: true, artists: true, albums: true, songs: true, genres: false, playlists: true };
const DEFAULT_SETTINGS = { theme: 'system', language: 'en', uiScale: 100, backupBeforeEdit: true, soundRegulator: false, sidebar: DEFAULT_SECTIONS };
const bootSettings = window.__NESW_INITIAL_SETTINGS__ || {};
const normalizeSettings = (s = {}) => ({
  ...DEFAULT_SETTINGS,
  ...s,
  sidebar: { ...DEFAULT_SECTIONS, ...(s.sidebar || {}) }
});
const clampVolume = (value, fallback = 1) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
};
const loadStoredVolume = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : clampVolume(value, fallback);
  } catch {
    return fallback;
  }
};

const GAPLESS_LEAD_SECONDS = 0.02;
const sequentialNext = player => {
  if (!player.queue.length || player.index < 0 || player.shuffle || player.repeat === 'one') return null;
  let index = player.index + 1;
  if (index >= player.queue.length) {
    if (player.repeat !== 'all') return null;
    index = 0;
  }
  if (index === player.index) return null;
  const track = player.queue[index];
  return track ? { index, track } : null;
};
const sameAlbum = (a, b) => {
  if (!a || !b || a.libId !== b.libId) return false;
  if (a.artkey && b.artkey) return a.artkey === b.artkey;
  return !!a.album && a.album === b.album
    && (a.albumartist || a.artist || '') === (b.albumartist || b.artist || '');
};

// ---- sorting helpers: ignore leading special characters / glyphs ----
// Names are grouped by the SCRIPT of their first real character so different
// writing systems never interleave (e.g. Chinese-prefixed names no longer pop
// up between Korean artists). Hierarchy: alphabet → other languages (each
// script kept together) → numbers → symbol-only names last.
const NAME_RE = /[\p{L}\p{N}]/u;
const scriptRank = ch => {
  if (/[A-Za-z]/.test(ch)) return 0;                                   // Latin alphabet
  if (/\p{Script=Hangul}/u.test(ch)) return 1;                         // Korean
  if (/\p{Script=Han}/u.test(ch)) return 2;                            // Chinese characters
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)) return 3;  // Japanese kana
  if (/\p{L}/u.test(ch)) return 4;                                     // any other script
  return 5;                                                            // numbers
};
const nameKey = s => {
  s = String(s || '');
  const m = s.match(NAME_RE);
  if (!m) return { k: '', last: true, rank: 6 };
  // spaces, hyphens and all other punctuation don't count as part of the name:
  // "A Taste of Honey" sorts as "atasteofhoney", not at the top of the As
  const k = s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  return { k, last: false, rank: scriptRank(m[0]) };
};
export const cmpName = (a, b) => {
  const A = nameKey(a), B = nameKey(b);
  if (A.last !== B.last) return A.last ? 1 : -1; // all-symbol names sort last
  if (A.rank !== B.rank) return A.rank - B.rank; // group by writing system
  return A.k.localeCompare(B.k);
};
const byDefault = (a, b) =>
  cmpName(a.artist, b.artist) || cmpName(a.album, b.album) ||
  ((a.discnum || 0) - (b.discnum || 0)) || ((a.tracknum || 0) - (b.tracknum || 0));
const timeOf = t => t.mtime || t.filetime || t.added_at || 0; // 'Recently Added' actually follows last-edited time

// Album playback order: disc → track number → title. Album.tracks arrive in
// scan order, so every "play album" path must sort first or track 1 isn't
// what actually plays.
const albumOrder = ts => [...ts].sort((a, b) =>
  (a.discnum || 0) - (b.discnum || 0) ||
  (a.tracknum || 0) - (b.tracknum || 0) ||
  cmpName(a.title, b.title));

function sortTracks(list, s) {
  const arr = [...list];
  if (!s || s.field === 'default') {
    arr.sort((a, b) => (s ? s.dir : 1) * byDefault(a, b));
    return arr;
  }
  arr.sort((a, b) => {
    const f = s.field;
    let c;
    if (f === 'title' || f === 'artist' || f === 'album') c = cmpName(a[f], b[f]);
    else if (f === 'added') c = timeOf(a) - timeOf(b);
    else c = (a[f] || 0) - (b[f] || 0);
    return s.dir * (c || byDefault(a, b));
  });
  return arr;
}

export default function App() {
  const [settings, setSettings] = useState(() => normalizeSettings(bootSettings));
  const [libraries, setLibraries] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [view, setView] = useState(() => {
    const pages = ['home', 'recent', 'artists', 'albums', 'songs'];
    const last = localStorage.getItem('hy-view');
    return { type: pages.includes(last) ? last : 'songs' };
  });
  // remember the last top-level page (not the specific artist/album/playlist)
  useEffect(() => {
    if (['home', 'recent', 'artists', 'albums', 'songs'].includes(view.type)) {
      localStorage.setItem('hy-view', view.type);
    }
  }, [view.type]);
  const [search, setSearch] = useState('');
  const [ctxMenu, setCtxMenu] = useState(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [scan, setScan] = useState({});
  const [artVersion, setArtVersion] = useState(1);
  const [sidebarVisible, setSidebarVisible] = useState(() => localStorage.getItem('hy-sidebar') !== '0');
  const [recentMode, setRecentMode] = useState(() => localStorage.getItem('hy-recent-mode') || 'song');
  const [sorts, setSorts] = useState(() => {
    try { return JSON.parse(localStorage.getItem('hy-sorts') || '{}'); } catch { return {}; }
  });
  const [rightPanel, setRightPanel] = useState(null);     // 'queue' | 'lyrics' | null
  const [panelKind, setPanelKind] = useState('queue');     // keeps content while sliding out
  const togglePanel = kind => {
    if (rightPanel === kind) setRightPanel(null);
    else { setPanelKind(kind); setRightPanel(kind); }
  };
  const [history, setHistory] = useState(() => {
    try {
      const h = JSON.parse(localStorage.getItem('hy-history') || '[]');
      // one-time cleanup of histories saved before dedup existed: the list is
      // newest-first, so keep the first (= most recent) log of each song
      const seen = new Set();
      return h.filter(x => {
        const k = x.libId + ':' + x.id;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    } catch { return []; }
  });
  const persistHistory = h => { try { localStorage.setItem('hy-history', JSON.stringify(h)); } catch {} };
  const [eq, setEqState] = useState(() => {
    const base = { preset: 'flat', gains: Array(10).fill(0), profiles: {} };
    try { return { ...base, ...JSON.parse(localStorage.getItem('hy-eq') || '{}') }; } catch { return base; }
  });
  const setEq = patch => setEqState(prev => {
    const n = { ...prev, ...patch };
    try { localStorage.setItem('hy-eq', JSON.stringify(n)); } catch {}
    return n;
  });

  setLang(settings.language); // module-level; children re-render below with the right language

  const sortFor = key => sorts[key] || { field: 'default', dir: 1 };
  const setSortFor = (key, s) => setSorts(prev => {
    const n = { ...prev, [key]: s };
    try { localStorage.setItem('hy-sorts', JSON.stringify(n)); } catch {}
    return n;
  });

  const toggleSidebar = () => setSidebarVisible(v => {
    localStorage.setItem('hy-sidebar', v ? '0' : '1');
    return !v;
  });
  const setRecent = m => { setRecentMode(m); localStorage.setItem('hy-recent-mode', m); };

  // ---- navigation history (Alt+Left / mouse back button) ----
  const histRef = useRef([]);
  const navigate = useCallback(v => {
    setView(cur => {
      histRef.current.push(cur);
      if (histRef.current.length > 60) histRef.current.shift();
      return v;
    });
  }, []);
  const goBack = useCallback(() => {
    const prev = histRef.current.pop();
    if (prev) setView(prev);
  }, []);

  const refresh = useCallback(async () => {
    const [libs, trs, pls] = await Promise.all([
      api.listLibraries(), api.allTracks(), api.playlists()
    ]);
    setLibraries(libs);
    setTracks(trs);
    setPlaylists(pls);
    setArtVersion(v => v + 1);
  }, []);

  useEffect(() => {
    (async () => {
      const s = await api.getSettings();
      setSettings(normalizeSettings(s));
      await refresh();
      const statuses = await api.verifyStatus();
      if (statuses.some(x => x.status !== 'ok')) {
        setModal({ kind: 'relink', statuses });
      }
    })();
    const offs = [
      api.on('scan:progress', p => setScan(s => ({ ...s, [p.libId]: p }))),
      api.on('lib:changed', () => refresh())
    ];
    return () => offs.forEach(f => f());
  }, [refresh]);

  const showToast = msg => {
    setToast(msg);
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => setToast(null), 2600);
  };

  // ---- player ----
  const initialVolume = useRef(loadStoredVolume('hy-volume', 1)).current;
  const audioRef = useRef(null);
  const audioDecksRef = useRef([null, null]);
  const activeDeckRef = useRef(0);
  const deckKeysRef = useRef([null, null]);
  const pendingGaplessRef = useRef(null);
  const gaplessCommittedKeyRef = useRef(null);
  const gaplessTimerRef = useRef(null);
  const scheduleGaplessRef = useRef(() => {});
  const prevVol = useRef(loadStoredVolume('hy-volume-before-mute', initialVolume || 1));
  const [player, setPlayer] = useState({
    queue: [], index: -1, playing: false, time: 0, dur: 0,
    volume: initialVolume, shuffle: false, repeat: 'off', queueSource: null
  });
  const playerRef = useRef(player);
  playerRef.current = player;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const bindAudioDeck = useCallback((slot, node) => {
    audioDecksRef.current[slot] = node;
    if (node) node.volume = initialVolume;
    if (activeDeckRef.current === slot) audioRef.current = node;
  }, [initialVolume]);
  const setAudioDeck0 = useCallback(node => bindAudioDeck(0, node), [bindAudioDeck]);
  const setAudioDeck1 = useCallback(node => bindAudioDeck(1, node), [bindAudioDeck]);

  useEffect(() => {
    audioDecksRef.current.forEach(a => { if (a) a.volume = initialVolume; });
  }, [initialVolume]);
  const current = player.queue[player.index] || null;
  const currentKey = current ? keyOf(current) : null;
  // always-fresh view of the play/pause intent, read by the src-load effect
  // below so switching tracks while paused doesn't auto-start playback
  const playingRef = useRef(player.playing);
  playingRef.current = player.playing;

  const cancelGaplessHandoff = useCallback(() => {
    if (gaplessTimerRef.current) clearTimeout(gaplessTimerRef.current);
    gaplessTimerRef.current = null;
    const pending = pendingGaplessRef.current;
    pendingGaplessRef.current = null;
    if (!pending || pending.toSlot === activeDeckRef.current) return;
    const standby = audioDecksRef.current[pending.toSlot];
    if (!standby) return;
    standby.pause();
    try { standby.currentTime = 0; } catch {}
  }, []);

  const clearAudioDeck = useCallback(slot => {
    const a = audioDecksRef.current[slot];
    deckKeysRef.current[slot] = null;
    if (!a) return;
    a.pause();
    a.loop = false;
    a.muted = false;
    a.removeAttribute('src');
    a.load();
  }, []);

  const prepareAudioDeck = useCallback((slot, track) => {
    const a = audioDecksRef.current[slot];
    if (!a || !track) return false;
    const trackKey = keyOf(track);
    if (deckKeysRef.current[slot] !== trackKey) {
      a.pause();
      a.loop = false;
      a.muted = false;
      try { a.currentTime = 0; } catch {}
      try {
        a.src = mediaUrl(track);
        deckKeysRef.current[slot] = trackKey;
        a.load();
      } catch {
        deckKeysRef.current[slot] = null;
        return false;
      }
    }
    a.volume = playerRef.current.volume;
    a.playbackRate = Number(settingsRef.current.playSpeed) || 1;
    return true;
  }, []);

  useEffect(() => {
    const decks = audioDecksRef.current;
    if (!current) {
      cancelGaplessHandoff();
      gaplessCommittedKeyRef.current = null;
      activeDeckRef.current = 0;
      audioRef.current = decks[0];
      clearAudioDeck(0);
      clearAudioDeck(1);
      return;
    }

    const committed = gaplessCommittedKeyRef.current === currentKey;
    if (!committed) cancelGaplessHandoff();

    const previousSlot = activeDeckRef.current;
    let targetSlot = deckKeysRef.current.findIndex(k => k === currentKey);
    if (targetSlot < 0) {
      targetSlot = deckKeysRef.current[previousSlot] == null ? previousSlot : 1 - previousSlot;
      if (!prepareAudioDeck(targetSlot, current)) return;
    }

    const target = decks[targetSlot];
    if (!target) return;
    const preservePosition = committed && targetSlot === previousSlot;
    gaplessCommittedKeyRef.current = null;

    activeDeckRef.current = targetSlot;
    audioRef.current = target;
    if (targetSlot !== previousSlot) decks[previousSlot]?.pause();
    target.loop = playerRef.current.repeat === 'one';
    target.muted = false;
    target.volume = playerRef.current.volume;
    target.playbackRate = Number(settingsRef.current.playSpeed) || 1;
    if (!preservePosition) {
      try { target.currentTime = 0; } catch {}
    }

    // Only start if playback is intended. Next/back while paused merely loads
    // the selected track, matching the existing player behavior.
    if (playingRef.current) target.play().catch(() => {});
    else target.pause();
  }, [currentKey, cancelGaplessHandoff, clearAudioDeck, prepareAudioDeck]); // eslint-disable-line

  useEffect(() => {
    if (!current) return;
    cancelGaplessHandoff();
    const next = sequentialNext(player);
    const standbySlot = 1 - activeDeckRef.current;
    if (!next) {
      clearAudioDeck(standbySlot);
      return;
    }
    prepareAudioDeck(standbySlot, next.track);
    scheduleGaplessRef.current();
  }, [currentKey, player.queue, player.index, player.shuffle, player.repeat,
    cancelGaplessHandoff, clearAudioDeck, prepareAudioDeck]); // eslint-disable-line

  useEffect(() => {
    if (!current) return;
    setHistory(h => {
      const last = h[0];
      if (last && last.libId === current.libId && last.id === current.id) return h;
      const entry = {
        libId: current.libId, id: current.id, relpath: current.relpath,
        title: current.title, artist: current.artist, artkey: current.artkey,
        duration: current.duration, at: Date.now()
      };
      // each song appears in history exactly once: replaying it deletes the
      // old log and moves the fresh one to the top (most recently played)
      const rest = h.filter(x => !(x.libId === current.libId && x.id === current.id));
      const n = [entry, ...rest].slice(0, 300);
      persistHistory(n);
      return n;
    });
  }, [currentKey]); // eslint-disable-line

  const upNext = useMemo(() => {
    if (!player.queue.length || player.index < 0) return [];
    const after = player.queue.slice(player.index + 1).map((t, i) => ({ t, qi: player.index + 1 + i }));
    if (player.repeat === 'one') {
      const c = player.queue[player.index];
      return c ? [{ t: c, qi: player.index, wrap: true }] : [];
    }
    if (player.repeat === 'all') {
      const before = player.queue.slice(0, player.index + 1).map((t, i) => ({ t, qi: i, wrap: true }));
      return [...after, ...before];
    }
    return after;
  }, [player]);

  const jumpTo = qi => setPlayer(p => (qi >= 0 && qi < p.queue.length ? { ...p, index: qi, playing: true } : p));
  const removeFromQueue = qi => setPlayer(p => {
    if (qi <= p.index || qi >= p.queue.length) return p;
    const queue = [...p.queue];
    queue.splice(qi, 1);
    return { ...p, queue };
  });

  const playTracks = (list, idx, queueSource = null) => {
    const playable = list.filter(t => !t.missing);
    const target = list[idx];
    const i = playable.indexOf(target);
    if (i < 0) return;
    cancelGaplessHandoff();
    // pressing Play on the track that's already current must restart it from 0 —
    // the queue/index don't change, so the currentKey effect won't refire
    const a = audioRef.current;
    if (a && currentKey === keyOf(playable[i])) { a.currentTime = 0; a.play().catch(() => {}); }
    setPlayer(p => ({ ...p, queue: playable, index: i, playing: true, queueSource }));
  };
  const toggle = () => {
    const a = audioRef.current;
    if (!current || !a) return;
    if (a.paused) { a.play().catch(() => {}); } else { a.pause(); }
  };
  const step = useCallback((dir, forcePlay = false) => {
    cancelGaplessHandoff();
    setPlayer(p => {
      if (!p.queue.length) return p;
      const a = audioRef.current;
      // next/back keep the current play/pause state; only a natural track end
      // (onEnded) passes forcePlay to keep playback rolling into the next song
      const wantPlay = forcePlay || p.playing;
      let i;
      if (p.shuffle && p.queue.length > 1 && dir > 0) {
        do { i = Math.floor(Math.random() * p.queue.length); } while (i === p.index);
      } else {
        i = p.index + dir;
      }
      if (i < 0) i = 0;
      if (i >= p.queue.length) {
        if (p.repeat === 'all') i = 0;
        else {
          // end of the queue: REALLY stop the audio — the flag alone left the
          // song playing while the UI showed it stopped (its onPause event is
          // what keeps player.playing / media-key state in sync)
          if (a) { a.pause(); a.currentTime = 0; }
          return { ...p, playing: false, time: 0 };
        }
      }
      if (i === p.index) {
        // same track re-selected (single-song queue with repeat all, or Prev
        // on track 1): the src doesn't change, so restart it by hand
        if (a) { a.currentTime = 0; if (wantPlay) a.play().catch(() => {}); else a.pause(); }
        return { ...p, playing: wantPlay };
      }
      const c = p.queue[i];
      return { ...p, index: i, playing: wantPlay, time: 0, dur: (c && c.duration) || 0 };
    });
  }, [cancelGaplessHandoff]);
  // "Prev" is press-aware: the first press restarts the current track from the
  // top; pressing again (while it's back near the start) jumps to the previous
  // track. Repeat mode does NOT change this — 'repeat one' only loops a track
  // when it FINISHES on its own (see onEnded); an explicit Prev still moves.
  const PREV_RESTART_SEC = 3;
  const handlePrev = useCallback(() => {
    cancelGaplessHandoff();
    const a = audioRef.current;
    setPlayer(p => {
      if (!p.queue.length || p.index < 0) return p;
      // Prev never starts playback on its own — a paused track stays paused,
      // just rewound or switched.
      const wantPlay = p.playing;
      const restart = () => {
        if (a) { a.currentTime = 0; if (wantPlay) a.play().catch(() => {}); else a.pause(); }
        return { ...p, playing: wantPlay };
      };
      // We're into the track — first press just rewinds to the beginning.
      if (a && a.currentTime > PREV_RESTART_SEC) return restart();
      // Already at/near the start — go to the previous track.
      let i = p.index - 1;
      if (i < 0) {
        // Wrap to the end only when repeating the whole queue; otherwise there
        // is nothing before track 1, so just restart it.
        if (p.repeat === 'all') i = p.queue.length - 1;
        else return restart();
      }
      if (i === p.index) return restart(); // single-track queue
      const c = p.queue[i];
      return { ...p, index: i, playing: wantPlay, time: 0, dur: (c && c.duration) || 0 };
    });
  }, [cancelGaplessHandoff]);
  const onEnded = () => {
    const a = audioRef.current;
    if (playerRef.current.repeat === 'one' && a) { a.currentTime = 0; a.play().catch(() => {}); return; }
    step(1, true); // song finished on its own — roll straight into the next
  };
  // Hardware media keys forwarded from the main process (Fn+F5 etc.).
  // A ref keeps the handler fresh without re-subscribing the IPC listener.
  const mediaKeyRef = useRef(() => {});
  mediaKeyRef.current = k => {
    const a = audioRef.current;
    if (k === 'playpause') toggle();
    else if (k === 'next') step(1);
    else if (k === 'prev') handlePrev();
    else if (k === 'stop') {
      // stop = full stop: clear the current track & queue entirely (now-pill
      // shows "Not Playing", Windows media session goes away)
      if (a) { a.pause(); a.currentTime = 0; }
      setPlayer(p => ({ ...p, queue: [], index: -1, playing: false, time: 0, dur: 0, queueSource: null }));
    }
  };
  useEffect(() => api.on('media:key', k => mediaKeyRef.current(k)), []);

  const seek = t => {
    cancelGaplessHandoff();
    if (audioRef.current) audioRef.current.currentTime = t;
  };
  const setVolume = v => {
    const next = clampVolume(v);
    if (next > 0) {
      prevVol.current = next;
      try { localStorage.setItem('hy-volume-before-mute', String(next)); } catch {}
    }
    try { localStorage.setItem('hy-volume', String(next)); } catch {}
    audioDecksRef.current.forEach(a => { if (a) a.volume = next; });
    setPlayer(p => ({ ...p, volume: next }));
  };
  const muteToggle = () => {
    if (player.volume > 0) { prevVol.current = player.volume; setVolume(0); }
    else setVolume(prevVol.current || 1);
  };

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const set = (action, handler) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    };
    const moveBy = seconds => {
      cancelGaplessHandoff();
      const a = audioRef.current;
      if (!a) return;
      const dur = isFinite(a.duration) ? a.duration : 0;
      a.currentTime = Math.max(0, dur ? Math.min(dur, a.currentTime + seconds) : a.currentTime + seconds);
    };

    set('play', () => audioRef.current?.play().catch(() => {}));
    set('pause', () => audioRef.current?.pause());
    set('previoustrack', () => handlePrev());
    set('nexttrack', () => step(1));
    set('seekbackward', (e = {}) => moveBy(-(e.seekOffset || 10)));
    set('seekforward', (e = {}) => moveBy(e.seekOffset || 10));
    set('seekto', (e = {}) => {
      cancelGaplessHandoff();
      const a = audioRef.current;
      if (a && Number.isFinite(e.seekTime)) a.currentTime = e.seekTime;
    });

    return () => {
      ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward', 'seekto']
        .forEach(action => set(action, null));
    };
  }, [step, handlePrev, cancelGaplessHandoff]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    let cancelled = false;
    let objectUrl = null;

    const setMetadata = (artworkSrc, artworkType) => {
      if (cancelled) return;
      const artwork = artworkSrc ? [96, 128, 192, 256, 384, 512, 1024].map(size => ({
        src: artworkSrc,
        sizes: `${size}x${size}`,
        type: artworkType || 'image/jpeg'
      })) : [];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current?.title || tt('알 수 없는 제목', 'Unknown Title'),
        artist: current?.artist || current?.albumartist || tt('알 수 없는 아티스트', 'Unknown Artist'),
        album: current?.album || '',
        artwork
      });
    };

    if (!current) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    const directArt = artUrl(current, artVersion);
    setMetadata(directArt, 'image/jpeg');

    if (directArt) {
      fetch(directArt)
        .then(r => (r.ok ? r.blob() : null))
        .then(blob => {
          if (!blob || cancelled) return;
          objectUrl = URL.createObjectURL(blob);
          setMetadata(objectUrl, blob.type || 'image/jpeg');
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentKey, artVersion]); // eslint-disable-line

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = current
      ? (player.playing ? 'playing' : 'paused')
      : 'none';
  }, [currentKey, player.playing]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState || !current) return;
    const duration = Number.isFinite(player.dur) && player.dur > 0 ? player.dur : Number(current.duration) || 0;
    if (!duration) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: Number(settings.playSpeed) || 1,
        position: Math.max(0, Math.min(duration, player.time || 0))
      });
    } catch {}
  }, [currentKey, player.time, player.dur, current, settings.playSpeed]);

  const eqGraph = useRef(null);
  const setAudioParam = (param, value, ctx) => {
    param.cancelScheduledValues(ctx.currentTime);
    param.setTargetAtTime(value, ctx.currentTime, 0.018);
  };
  const applySoundRegulator = (g, enabled) => {
    const { ctx, compressor, regulatorGain } = g;
    if (!compressor || !regulatorGain) return;
    if (enabled) {
      setAudioParam(compressor.threshold, -34, ctx);
      setAudioParam(compressor.knee, 28, ctx);
      setAudioParam(compressor.ratio, 10, ctx);
      setAudioParam(compressor.attack, 0.006, ctx);
      setAudioParam(compressor.release, 0.28, ctx);
      setAudioParam(regulatorGain.gain, 1.55, ctx);
    } else {
      setAudioParam(compressor.threshold, 0, ctx);
      setAudioParam(compressor.knee, 0, ctx);
      setAudioParam(compressor.ratio, 1, ctx);
      setAudioParam(compressor.attack, 0.003, ctx);
      setAudioParam(compressor.release, 0.25, ctx);
      setAudioParam(regulatorGain.gain, 1, ctx);
    }
  };
  const ensureEqGraph = () => {
    const decks = audioDecksRef.current;
    if (eqGraph.current || decks.some(a => !a)) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const input = ctx.createGain();
      const sources = decks.map(a => {
        const source = ctx.createMediaElementSource(a);
        source.connect(input);
        return source;
      });
      let prev = input;
      const filters = EQ_FREQS.map(f => {
        const b = ctx.createBiquadFilter();
        b.type = 'peaking';
        b.frequency.value = f;
        b.Q.value = 1.1;
        b.gain.value = 0;
        prev.connect(b);
        prev = b;
        return b;
      });
      const compressor = ctx.createDynamicsCompressor();
      const regulatorGain = ctx.createGain();
      prev.connect(compressor);
      compressor.connect(regulatorGain);
      regulatorGain.connect(ctx.destination);
      eqGraph.current = { ctx, sources, input, filters, compressor, regulatorGain };
      filters.forEach((b, i) => { b.gain.value = eq.gains[i] || 0; });
      applySoundRegulator(eqGraph.current, !!settings.soundRegulator);
      const id = settings.audioDevice && settings.audioDevice !== 'auto' ? settings.audioDevice : '';
      if (ctx.setSinkId) { try { ctx.setSinkId(id).catch(() => {}); } catch {} }
    } catch (err) { console.error('EQ init failed', err); }
  };

  const gaplessCandidate = () => {
    const p = playerRef.current;
    const fromSlot = activeDeckRef.current;
    const active = audioDecksRef.current[fromSlot];
    const next = sequentialNext(p);
    const currentTrack = p.queue[p.index];
    if (!active || !next || !sameAlbum(currentTrack, next.track)) return null;

    const toSlot = 1 - fromSlot;
    const standby = audioDecksRef.current[toSlot];
    const key = keyOf(next.track);
    if (!standby || deckKeysRef.current[toSlot] !== key || standby.readyState < 3) return null;
    if (active.paused || active.ended || active.seeking || active.muted) return null;
    const duration = active.duration;
    if (!Number.isFinite(duration) || duration <= 0) return null;
    return { p, active, standby, fromSlot, toSlot, next, key, duration };
  };

  const beginGaplessHandoff = () => {
    if (pendingGaplessRef.current) return;
    const candidate = gaplessCandidate();
    if (!candidate) return;
    const { p, active, standby, fromSlot, toSlot, next, key, duration } = candidate;
    const rate = Math.max(0.01, active.playbackRate || 1);
    const remaining = (duration - active.currentTime) / rate;
    if (remaining > GAPLESS_LEAD_SECONDS + 0.012) {
      scheduleGaplessRef.current();
      return;
    }
    if (remaining <= 0) return;

    const handoff = { fromSlot, toSlot, fromIndex: p.index, nextIndex: next.index, key };
    pendingGaplessRef.current = handoff;
    standby.loop = false;
    standby.muted = false;
    standby.volume = active.volume;
    standby.playbackRate = active.playbackRate;
    try { standby.currentTime = 0; } catch {}
    ensureEqGraph();
    if (eqGraph.current) eqGraph.current.ctx.resume().catch(() => {});
    const started = standby.play();
    if (started?.catch) {
      started.catch(() => {
        if (pendingGaplessRef.current === handoff) cancelGaplessHandoff();
      });
    }
  };

  const scheduleGaplessHandoff = () => {
    if (gaplessTimerRef.current) clearTimeout(gaplessTimerRef.current);
    gaplessTimerRef.current = null;
    if (pendingGaplessRef.current) return;
    const candidate = gaplessCandidate();
    if (!candidate) return;
    const rate = Math.max(0.01, candidate.active.playbackRate || 1);
    const remaining = (candidate.duration - candidate.active.currentTime) / rate;
    if (remaining <= 0) return;
    const delay = Math.max(0, (remaining - GAPLESS_LEAD_SECONDS) * 1000);
    gaplessTimerRef.current = setTimeout(() => {
      gaplessTimerRef.current = null;
      beginGaplessHandoff();
    }, delay);
  };
  scheduleGaplessRef.current = scheduleGaplessHandoff;

  useEffect(() => () => cancelGaplessHandoff(), [cancelGaplessHandoff]);

  const handleDeckPlay = slot => {
    if (slot !== activeDeckRef.current) return;
    ensureEqGraph();
    if (eqGraph.current) eqGraph.current.ctx.resume().catch(() => {});
    setPlayer(p => ({ ...p, playing: true }));
    scheduleGaplessHandoff();
  };
  const handleDeckPause = (slot, e) => {
    if (slot !== activeDeckRef.current || e.currentTarget.ended) return;
    cancelGaplessHandoff();
    setPlayer(p => ({ ...p, playing: false }));
  };
  const handleDeckTimeUpdate = (slot, e) => {
    if (slot !== activeDeckRef.current) return;
    const audio = e.currentTarget;
    const time = audio.currentTime;
    const duration = audio.duration;
    setPlayer(p => {
      const c = p.queue[p.index];
      const d = Number.isFinite(duration)
        ? duration
        : ((c && c.duration) || 0);
      return { ...p, time, dur: d };
    });
    scheduleGaplessHandoff();
  };
  const handleDeckMetadata = (slot, e) => {
    if (slot !== activeDeckRef.current) {
      scheduleGaplessHandoff();
      return;
    }
    const d = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0;
    setPlayer(p => ({ ...p, dur: d || p.dur }));
    scheduleGaplessHandoff();
  };
  const handleDeckEnded = slot => {
    if (slot !== activeDeckRef.current) return;
    const pending = pendingGaplessRef.current;
    if (pending && pending.fromSlot === slot) {
      const p = playerRef.current;
      const next = sequentialNext(p);
      const target = audioDecksRef.current[pending.toSlot];
      const valid = next
        && next.index === pending.nextIndex
        && keyOf(next.track) === pending.key
        && deckKeysRef.current[pending.toSlot] === pending.key
        && target;
      if (valid) {
        pendingGaplessRef.current = null;
        activeDeckRef.current = pending.toSlot;
        audioRef.current = target;
        gaplessCommittedKeyRef.current = pending.key;
        target.muted = false;
        if (target.paused) target.play().catch(() => {});
        const d = Number.isFinite(target.duration) ? target.duration : (next.track.duration || 0);
        setPlayer(state => ({
          ...state,
          index: pending.nextIndex,
          playing: true,
          time: target.currentTime,
          dur: d
        }));
        return;
      }
      cancelGaplessHandoff();
    }
    onEnded();
  };
  const handleDeckError = slot => {
    if (slot !== activeDeckRef.current) {
      if (pendingGaplessRef.current?.toSlot === slot) cancelGaplessHandoff();
      deckKeysRef.current[slot] = null;
      return;
    }
    const p = playerRef.current;
    const failed = p.queue[p.index];
    if (failed) showToast(tt('재생할 수 없습니다: ', 'Cannot play: ') + (failed.title || ''));
  };

  useEffect(() => {
    const g = eqGraph.current;
    if (g) g.filters.forEach((b, i) => { b.gain.value = eq.gains[i] || 0; });
  }, [eq]);
  useEffect(() => {
    const g = eqGraph.current;
    if (g) applySoundRegulator(g, !!settings.soundRegulator);
  }, [settings.soundRegulator]);
  // language change = full player reload: stop and clear whatever is playing
  const langInit = useRef(true);
  useEffect(() => {
    if (langInit.current) { langInit.current = false; return; }
    cancelGaplessHandoff();
    clearAudioDeck(0);
    clearAudioDeck(1);
    setPlayer(p => ({ ...p, queue: [], index: -1, playing: false, time: 0, dur: 0, queueSource: null }));
    setRightPanel(null);
    setCtxMenu(null);
  }, [settings.language]); // eslint-disable-line

  // Theme colour. Single colour = accent as today. A two-tone (duo) scheme is a
  // pair of SOLID colours acting like a light/dark pair: accent2 is the surface
  // (top bar) and drives the base light/dark mode; accent is the highlight/logo.
  // Top-bar text auto-inverts for contrast, and picking a duo overrides the
  // normal dark-mode toggle. Clicking the swatch again swaps the two.
  useEffect(() => {
    const valid = c => /^#[0-9a-fA-F]{6}$/.test(c || '');
    const rawAccent = valid(settings.accent) ? settings.accent : '#fa233b';
    const rawAccent2 = valid(settings.accent2) ? settings.accent2 : rawAccent;
    const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const soft = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
    const lum = h => { const [r, g, b] = rgb(h); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
    const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
    const hexByte = v => clamp(v).toString(16).padStart(2, '0');
    const mixHex = (a, b, amount) => {
      const ar = rgb(a), br = rgb(b);
      return `#${hexByte(ar[0] + (br[0] - ar[0]) * amount)}${hexByte(ar[1] + (br[1] - ar[1]) * amount)}${hexByte(ar[2] + (br[2] - ar[2]) * amount)}`;
    };
    const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r}, ${g}, ${b}, ${a})`; };
    // WCAG 2.1 relative luminance + contrast ratio (gamma-corrected, unlike lum())
    const chan = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const relLum = h => { const [r, g, b] = rgb(h); return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b); };
    const contrast = (x, y) => { const p = relLum(x), q = relLum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
    // nudge fg toward `toward` until it reads at `ratio` (WCAG AA text = 4.5:1) on bg
    const ensureContrast = (fg, bg, toward, ratio = 4.5) => {
      for (let i = 0; i <= 40; i++) {
        const c = mixHex(fg, toward, i / 40);
        if (contrast(c, bg) >= ratio) return c;
      }
      return toward;
    };
    const duoIndicatorTone = (id, surface, duoDark) => {
      const lightSurface = lum(surface) > 0.6;
      const monoTone = () => ({
        darkModeFg: '#ffffff',
        lightModeFg: '#1d1d1f',
        darkModeBg: 'rgba(255, 255, 255, 0.18)',
        lightModeBg: 'rgba(0, 0, 0, 0.10)',
        topbarFg: lightSurface ? '#1d1d1f' : '#ffffff',
        topbarBg: lightSurface ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.18)'
      });
      if (id === 'mono') return monoTone();
      if (id === 'cream-black') {
        // cream letters stay in the cream family, but base cream is reserved
        // for dark mode; light mode uses a darker cream (same hue) that passes
        // WCAG AA (#796634 = 5.6:1 on white).
        return {
          darkModeFg: '#e7dcc0',
          lightModeFg: '#796634',
          darkModeBg: 'rgba(198, 184, 143, 0.34)',
          lightModeBg: 'rgba(198, 184, 143, 0.32)',
          topbarFg: lightSurface ? '#1d1d1f' : '#ffffff',
          topbarBg: lightSurface ? 'rgba(115, 102, 72, 0.26)' : 'rgba(255, 255, 255, 0.18)'
        };
      }
      // Neon's logic, generalized: tones always derive from the DARKER duo
      // colour — lightened for dark mode, deepened for light mode. (Deriving
      // from the surface broke grapefruit: darkening its light-orange surface
      // produced mud instead of staying in the scheme's colour family.)
      let darkModeFg = ensureContrast(mixHex(duoDark, '#ffffff', 0.46), '#28282b', '#ffffff');
      let lightModeFg = ensureContrast(mixHex(duoDark, '#000000', 0.12), '#f6f6f8', '#000000');
      const topbarFg = ensureContrast(lightSurface ? lightModeFg : darkModeFg, surface, lightSurface ? '#000000' : '#ffffff');
      // grapefruit on its light (yellow) banner: keep the dark-red press
      // highlight, just a touch lighter.
      const gfLight = id === 'grapefruit' && lightSurface;
      return {
        darkModeFg,
        lightModeFg,
        darkModeBg: rgba(darkModeFg, lightSurface ? 0.32 : 0.28),
        lightModeBg: rgba(lightModeFg, lightSurface ? 0.18 : 0.16),
        topbarFg: id === 'grapefruit' ? onC(surface) : topbarFg,   // grapefruit: pressed icon never recolors
        topbarBg: gfLight ? 'rgba(255, 255, 255, 0.3)'        // the box: white overlay -> lighter yellow
          : rgba(lightSurface ? mixHex(surface, '#000000', 0.55) : topbarFg, lightSurface ? 0.34 : 0.24)
      };
    };
    const tuneSchemeTone = (id, a, b) => {
      const same = a.toLowerCase() === b.toLowerCase();
      const single = {
        cherry: '#f34a44',   // coral-leaning cherry — softer on the eyes
        lemon: '#f2b705',
        lime: '#34c759'
      };
      if (same && single[id]) return [single[id], single[id]];
      if (id === 'grapefruit') {
        const base = '#ff5e62';
        const surface = '#ffb347';
        return lum(a) <= lum(b) ? [base, surface] : [surface, base];
      }
      if (id === 'ocean') {
        const light = '#74e7ff';
        const dark = '#0036a6';
        return lum(a) >= lum(b) ? [light, dark] : [dark, light];
      }
      return [a, b];
    };
    const schemeId = schemeIdFor(rawAccent, rawAccent2);
    const [accent, accent2] = tuneSchemeTone(schemeId, rawAccent, rawAccent2);
    const el = document.documentElement;
    const S = el.style;
    const on = c => (lum(c) > 0.6 ? '#141414' : '#ffffff');            // legible text on colour c
    // like on(), but decided by the real WCAG contrast ratio (fixes edge colours
    // like grapefruit's #ff5e62, where white only reaches 3:1)
    const onC = c => (contrast('#141414', c) >= contrast('#ffffff', c) ? '#141414' : '#ffffff');
    S.setProperty('--accent', accent);
    S.setProperty('--accent-soft', soft(accent, 0.16));
    S.setProperty('--accent2', accent2);

    const duo = accent2.toLowerCase() !== accent.toLowerCase();
    if (duo) {
      // contrast law: light = the lighter colour (highlights/controls),
      // dark = the darker colour (labels on light buttons).
      const light = lum(accent) >= lum(accent2) ? accent : accent2;
      const dark = light === accent ? accent2 : accent;
      S.setProperty('--duo-light', light);
      S.setProperty('--duo-dark', dark);
      const tone = duoIndicatorTone(schemeId, accent2, dark);
      S.setProperty('--duo-active-light', tone.darkModeFg);
      S.setProperty('--duo-active-dark', tone.lightModeFg);
      S.setProperty('--duo-indicator-bg-light', tone.darkModeBg);
      S.setProperty('--duo-indicator-bg-dark', tone.lightModeBg);
      S.setProperty('--topbar-active-icon', tone.topbarFg);
      S.setProperty('--topbar-active-bg', tone.topbarBg);
      S.setProperty('--topbar-fg', onC(accent2));  // contrast on the surface colour
      S.setProperty('--on-accent', accent2);       // accent-bg text = the paired colour
      // primary-button labels: the paired dark colour when it truly contrasts
      // with the light one (e.g. cream/black), else black/white by contrast
      S.setProperty('--on-duo-light', contrast(dark, light) >= 4.5 ? dark : onC(light));
      // sliders follow the LOGO colour (the accent — flips with orientation):
      // green logo = green sliders, purple logo = purple sliders. The hue is
      // never swapped for visibility; at most it's nudged along its own hue
      // to a minimal 2.5:1 UI floor. Grapefruit skips even that: its red and
      // orange stay pure in both modes.
      // mono & cream-black ignore orientation: dark tone on light mode,
      // light tone (white / base cream) on dark mode
      const pickSlider = bg => (
        schemeId === 'mono' ? (bg === '#ffffff' ? '#1d1d1f' : '#f5f5f7')
        : schemeId === 'cream-black' ? (bg === '#ffffff' ? '#161616' : '#e7dcc0')
        : schemeId === 'grapefruit' ? accent
        : ensureContrast(accent, bg, onC(bg), 2.5));
      S.setProperty('--duo-slider-light', pickSlider('#ffffff'));
      S.setProperty('--duo-slider-dark', pickSlider('#2a2a2d'));
      // brand wordmark on the top bar: always the OPPOSITE duo colour (accent) —
      // red bar → orange logo, orange bar → red logo, etc. Logos are exempt
      // from WCAG contrast rules (1.4.3), so the pairing stays pure.
      S.removeProperty('--sel');                   // duo: CSS picks the mode-correct tint
      el.setAttribute('data-duo', '1');
      el.removeAttribute('data-topflip');          // flip is a single-colour feature
    } else {
      S.removeProperty('--duo-light');
      S.removeProperty('--duo-dark');
      S.removeProperty('--duo-active-light');
      S.removeProperty('--duo-active-dark');
      S.removeProperty('--duo-indicator-bg-light');
      S.removeProperty('--duo-indicator-bg-dark');
      S.removeProperty('--topbar-active-icon');
      S.removeProperty('--topbar-active-bg');
      S.removeProperty('--on-duo-light');
      S.removeProperty('--duo-slider-light');
      S.removeProperty('--duo-slider-dark');
      S.setProperty('--sel', soft(accent, 0.18));
      // re-pressing the active single swatch toggles the top-bar style:
      // light mode = flip icon/logo black↔white; dark mode = colour the bar
      // (data-topflip in theme.css) with the flipped foreground.
      const flip = !!settings.accentFlip;
      const base = on(accent);
      // The NESW artwork is #dedcd4. A small lift toward white softens every
      // single-colour banner that would otherwise use stark pure white.
      const bannerBase = base === '#ffffff' ? '#e6e4de' : base;
      S.setProperty('--topbar-fg', flip ? (base === '#ffffff' ? '#141414' : '#ffffff') : bannerBase);
      S.setProperty('--on-accent', on(accent));    // legible text on an accent button
      el.removeAttribute('data-duo');
      if (flip) el.setAttribute('data-topflip', '1'); else el.removeAttribute('data-topflip');
    }
    // Light/dark is always the normal toggle now — a duo scheme only swaps the
    // colours, so people can change colours without changing the mode.
    el.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

    // tag the active scheme so each theme can have its own scoped CSS overrides
    if (schemeId) el.setAttribute('data-scheme', schemeId); else el.removeAttribute('data-scheme');
  }, [settings.accent, settings.accent2, settings.accentFlip]);

  // base playback speed
  useEffect(() => {
    const rate = Number(settings.playSpeed) || 1;
    audioDecksRef.current.forEach(a => { if (a) a.playbackRate = rate; });
    scheduleGaplessRef.current();
  }, [settings.playSpeed, currentKey]);

  useEffect(() => {
    audioDecksRef.current.forEach((a, slot) => {
      if (a) a.loop = slot === activeDeckRef.current && player.repeat === 'one';
    });
  }, [player.repeat, currentKey]);

  // route output to the selected device ('auto' follows the Windows default)
  useEffect(() => {
    const id = settings.audioDevice && settings.audioDevice !== 'auto' ? settings.audioDevice : '';
    audioDecksRef.current.forEach(a => {
      if (a && a.setSinkId) a.setSinkId(id).catch(() => {});
    });
    const g = eqGraph.current;
    if (g && g.ctx.setSinkId) { try { g.ctx.setSinkId(id).catch(() => {}); } catch {} }
  }, [settings.audioDevice, currentKey]);
  const toggleShuffle = () => setPlayer(p => ({ ...p, shuffle: !p.shuffle }));
  const cycleRepeat = () => setPlayer(p => ({
    ...p, repeat: p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off'
  }));

  useEffect(() => {
    const onKey = e => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        e.preventDefault();
        toggle();
      }
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); }
    };
    const onMouse = e => { if (e.button === 3) { e.preventDefault(); goBack(); } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  });

  // ---- derived data ----
  const q = searchKey(search);
  const filteredBase = useMemo(() => {
    if (!q) return tracks;
    return tracks.filter(t =>
      searchKey(t.title).includes(q) ||
      searchKey(t.artist).includes(q) ||
      searchKey(t.album).includes(q));
  }, [tracks, q]);

  const songsList = useMemo(() => sortTracks(filteredBase, sortFor('songs')), [filteredBase, sorts]);
  const genreList = useMemo(() =>
    view.type === 'genre'
      ? sortTracks(filteredBase.filter(t => t.genre === view.genre), sortFor('genre'))
      : [],
    [filteredBase, sorts, view]);

  const albums = useMemo(() => {
    const map = new Map();
    for (const t of filteredBase) {
      if (!map.has(t.artkey)) {
        map.set(t.artkey, {
          artkey: t.artkey, libId: t.libId,
          album: t.album || tt('알 수 없는 앨범', 'Unknown Album'),
          artist: t.albumartist || t.artist || tt('알 수 없는 아티스트', 'Unknown Artist'),
          year: t.year, genre: t.genre, tracks: [], time: 0
        });
      }
      const a = map.get(t.artkey);
      a.tracks.push(t);
      const ft = timeOf(t);
      a.time = a.time === 0 ? ft : Math.min(a.time, ft); // initial (earliest) added time
    }
    const s = sortFor('albums');
    const arr = [...map.values()];
    arr.sort((a, b) => {
      let c;
      if (s.field === 'year') c = (a.year || 0) - (b.year || 0);
      else if (s.field === 'album') c = cmpName(a.album, b.album);
      else c = cmpName(a.artist, b.artist) || cmpName(a.album, b.album);
      return s.dir * (c || cmpName(a.album, b.album));
    });
    return arr;
  }, [filteredBase, sorts]);

  const genres = useMemo(() => {
    const m = new Map();
    for (const t of tracks) if (t.genre) m.set(t.genre, (m.get(t.genre) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
  }, [tracks]);

  // Recently Added follows the file explorer's creation timeline (birthtime)
  const recentTracks = useMemo(
    () => [...filteredBase].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, 500),
    [filteredBase]);
  const recentAlbums = useMemo(
    () => [...albums].sort((a, b) => b.time - a.time),
    [albums]);

  // ---- actions ----
  const addFolder = async path => {
    try {
      const r = path ? await api.addLibrary(path) : await api.pickAndAddLibrary();
      if (r) showToast(r.existed
        ? tt('이미 추가된 폴더입니다 — 다시 스캔합니다', 'Folder already added — rescanning')
        : tt('폴더 추가됨 — 스캔 중…', 'Folder added — scanning…'));
      await refresh();
    } catch (e) {
      showToast(tt('폴더를 추가할 수 없습니다: ', 'Could not add folder: ') + (e.message || e).replace(/^.*Error:\s*/, ''));
    }
  };

  const addTracksToPlaylist = async (pl, list) => {
    const match = list.filter(t => t.libId === pl.libId);
    if (!match.length) {
      showToast(tt('플레이리스트에는 같은 라이브러리 폴더의 곡만 추가할 수 있습니다', 'Playlists can only contain tracks from their own library folder'));
      return;
    }
    await api.addToPlaylist(pl.libId, pl.id, match.map(t => t.relpath));
    if (match.length < list.length) {
      showToast(tt(`${match.length}곡 추가됨 (다른 폴더의 ${list.length - match.length}곡 제외)`, `Added ${match.length} (skipped ${list.length - match.length} from other folders)`));
    } else {
      showToast(tt(`“${pl.name}”에 ${match.length}곡을 추가했습니다`, `Added ${match.length} to “${pl.name}”`));
    }
    setPlaylists(await api.playlists());
  };

  const requestNewPlaylistWith = list => {
    if (!list.length) return;
    setModal({ kind: 'newPlaylist', tracks: list });
  };
  const doCreatePlaylistWith = async name => {
    const list = modal.tracks;
    setModal(null);
    const libId = list[0].libId;
    const match = list.filter(t => t.libId === libId);
    const p = await api.createPlaylist(libId, name);
    await api.addToPlaylist(libId, p.id, match.map(t => t.relpath));
    setPlaylists(await api.playlists());
    showToast(tt(`“${name}”에 ${match.length}곡을 추가했습니다`, `Added ${match.length} to “${name}”`));
  };

  const createPlaylist = async () => {
    if (!libraries.length) { showToast(tt('먼저 음악 폴더를 추가하세요', 'Add a music folder first')); return; }
    const libId = libraries.filter(l => l.connected)[0]?.id;
    if (!libId) { showToast(tt('연결된 라이브러리가 없습니다', 'No connected library')); return; }
    const p = await api.createPlaylist(libId, tt('새 플레이리스트', 'New Playlist'));
    setPlaylists(await api.playlists());
    navigate({ type: 'playlist', libId, plId: p.id, rename: true });
  };

  const sidebarSave = useRef(Promise.resolve());
  const toggleSection = key => {
    const current = settingsRef.current.sidebar || DEFAULT_SECTIONS;
    const sidebar = { ...current, [key]: !current[key] };
    settingsRef.current = { ...settingsRef.current, sidebar };
    setSettings(previous => ({ ...previous, sidebar }));
    sidebarSave.current = sidebarSave.current.catch(() => {}).then(() => api.setSettings({ sidebar }));
    sidebarSave.current.catch(() => showToast(tt('설정 저장 실패', 'Could not save settings')));
  };

  /** Remove from library (files stay on disk untouched). */
  const requestDeleteFiles = list => {
    if (!list.length) return;
    setModal({ kind: 'confirmDelete', tracks: list });
  };
  const doDeleteFiles = async list => {
    setModal(null);
    const r = await api.deleteTracks(list.map(t => ({ libId: t.libId, id: t.id })));
    showToast(tt(`${r.deleted}곡을 보관함에서 제거했습니다 (파일은 유지됨)`, `Removed ${r.deleted} from library (files kept on disk)`));
    await refresh();
  };

  const openTrackContext = (e, list, opts = {}) => {
    const single = list.length === 1 ? list[0] : null;
    const items = [];
    items.push({ label: tt('재생', 'Play'), onClick: () => playTracks(list, 0, opts.queueSource || null) });
    if (single) {
      items.push({ label: tt('정보 보기', 'Get Info'), onClick: () => setModal({ kind: 'trackInfo', track: single }) });
    } else {
      items.push({ label: tt(`${list.length}곡 편집…`, `Edit ${list.length} Tracks…`), onClick: () => setModal({ kind: 'batchEdit', tracks: list }) });
    }
    items.push({
      label: tt('플레이리스트에 추가', 'Add to Playlist'),
      sub: playlistSub(list)
    });
    if (single) {
      items.push({ label: tt('앨범으로 이동', 'Go to Album'), onClick: () => navigate({ type: 'album', artkey: single.artkey }) });
      items.push({ label: tt('아티스트로 이동', 'Go to Artist'), onClick: () => navigate({ type: 'artists', artist: single.artist || single.albumartist }) });
    }
    if (single && !single.missing) {
      items.push({ label: tt('폴더에서 보기', 'Show in Folder'), onClick: () => api.showInFolder(single.libId, single.id) });
    }
    items.push({ sep: true });
    if (opts.onRemove) {
      items.push({ label: tt('플레이리스트에서 제거', 'Remove from Playlist'), onClick: opts.onRemove });
    }
    items.push({
      label: list.length > 1
        ? tt(`${list.length}곡 보관함에서 제거`, `Remove ${list.length} from Library`)
        : tt('보관함에서 제거', 'Remove from Library'),
      danger: true,
      onClick: () => requestDeleteFiles(list.filter(t => !t.missing))
    });
    setCtxMenu({ x: e.clientX, y: e.clientY, items });
  };

  const ffRaf = useRef(0);
  const onFF = active => {
    cancelAnimationFrame(ffRaf.current);
    if (active) cancelGaplessHandoff();
    const a = audioRef.current;
    const sp = Number(settings.ffSpeed) || 2;
    if (a) {
      a.muted = !!active;   // fast-forward is silent now
      a.playbackRate = active ? sp : (Number(settings.playSpeed) || 1);
    }
    if (!active || !a) {
      if (!active) scheduleGaplessRef.current();
      return;
    }
    let last = performance.now();
    const step = now => {
      const a = audioRef.current;
      if (!a) return;
      const dur = isFinite(a.duration) ? a.duration : 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (a.paused && dur) a.currentTime = Math.min(dur, a.currentTime + sp * dt);
      const time = dur ? Math.min(a.currentTime, dur) : a.currentTime;
      setPlayer(p => ({ ...p, time, dur: dur || p.dur }));
      if (dur && time >= dur) return;
      ffRaf.current = requestAnimationFrame(step);
    };
    ffRaf.current = requestAnimationFrame(step);
  };
  // continuous per-frame scrub so rewinding sounds/feels like tape, not skipping
  const rwRaf = useRef(0);
  const onRW = active => {
    cancelAnimationFrame(rwRaf.current);
    if (active) cancelGaplessHandoff();
    if (audioRef.current) audioRef.current.muted = !!active;   // rewind is silent now
    if (!active) {
      scheduleGaplessRef.current();
      return;
    }
    const sp = Number(settings.ffSpeed) || 2;
    let last = performance.now();
    const step = now => {
      const a = audioRef.current;
      if (!a) return;
      const dur = isFinite(a.duration) ? a.duration : 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      a.currentTime = Math.max(0, a.currentTime - (sp + (a.paused ? 0 : 1)) * dt);
      setPlayer(p => ({ ...p, time: a.currentTime, dur: dur || p.dur }));
      if (a.currentTime <= 0) return;
      rwRaf.current = requestAnimationFrame(step);
    };
    rwRaf.current = requestAnimationFrame(step);
  };
  // dragging the seek bar scrubs silently
  const onScrub = active => {
    const a = audioRef.current;
    if (a) a.muted = !!active;
    if (active) cancelGaplessHandoff();
    else scheduleGaplessRef.current();
  };

  const playlistSub = list => {
    const pls = playlists.filter(p => list.some(t => t.libId === p.libId));
    return [
      ...pls.map(p => ({ label: p.name, onClick: () => addTracksToPlaylist(p, list) })),
      ...(pls.length ? [{ sep: true }] : []),
      { label: tt('＋ 새 플레이리스트…', '＋ New Playlist…'), onClick: () => requestNewPlaylistWith(list) }
    ];
  };

  const openPlaylistMenu = e => {
    const items = playlists.length
      ? playlists.map(p => ({
          label: `${p.name} (${p.count})`,
          onClick: () => navigate({ type: 'playlist', libId: p.libId, plId: p.id })
        }))
      : [{ label: tt('플레이리스트 없음', 'No playlists'), disabled: true }];
    setCtxMenu({ x: e.clientX + 12, y: e.clientY - 6, items });
  };

  const openAlbumContext = (e, album, source) => {
    const items = [
      { label: tt('재생', 'Play'), onClick: () => playTracks(albumOrder(album.tracks), 0) },
      { label: tt('앨범 편집', 'Edit Album'), onClick: () => setModal({ kind: 'albumEdit', album }) },
      { label: tt('아티스트로 이동', 'Go to Artist'), onClick: () => navigate({ type: 'artists', artist: album.artist }) },
      { label: tt('플레이리스트에 추가', 'Add to Playlist'), sub: playlistSub(albumOrder(album.tracks)) },
      { sep: true },
      {
        label: tt('보관함에서 제거', 'Remove from Library'),
        danger: true,
        onClick: () => requestDeleteFiles(album.tracks.filter(t => !t.missing))
      }
    ];
    setCtxMenu({ x: e.clientX, y: e.clientY, items, source });
  };

  // ---- folder drag & drop ----
  useEffect(() => {
    if (!rightPanel) return;
    const onDown = e => {
      if (e.target.closest('.side-panel') || e.target.closest('.top-right')) return;
      setRightPanel(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [rightPanel]);

  useEffect(() => {
    const over = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); };
    const drop = async e => {
      if (!e.dataTransfer?.files?.length) return;
      if (e.target.closest && e.target.closest('.art-drop')) return;
      e.preventDefault();
      for (const f of e.dataTransfer.files) {
        try { await addFolder(api.pathFor(f)); } catch {}
      }
    };
    document.addEventListener('dragover', over);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', drop);
    };
  }, [libraries]); // eslint-disable-line

  // ---- view rendering ----
  const listProps = {
    onPlay: playTracks,
    onContext: openTrackContext,
    artVersion,
    playingKey: currentKey,
    playingTrack: current,
    playingSource: player.queueSource,
    onDelete: requestDeleteFiles
  };

  const trackSortFields = [
    { v: 'default', label: tt('기본', 'Default') },
    { v: 'title', label: tt('제목', 'Title') },
    { v: 'artist', label: tt('아티스트', 'Artist') },
    { v: 'album', label: tt('앨범', 'Album') },
    { v: 'year', label: tt('연도', 'Year') },
    { v: 'added', label: tt('추가된 날짜', 'Date Added') },
    { v: 'duration', label: tt('재생 시간', 'Duration') }
  ];
  const albumSortFields = [
    { v: 'artist', label: tt('아티스트', 'Artist') },
    { v: 'album', label: tt('앨범명', 'Album Name') },
    { v: 'year', label: tt('연도', 'Year') }
  ];
  const artistSortFields = [
    { v: 'name', label: tt('이름', 'Name') },
    { v: 'count', label: tt('곡 수', 'Song Count') }
  ];

  let content = null;
  if (!libraries.length) {
    content = (
      <div className="empty">
        <h2>{tt('연결된 음악 폴더가 없습니다', 'No music folder connected')}</h2>
        <div>{tt('폴더를 창으로 드래그하거나, 아래 버튼으로 선택하세요', 'Drag a folder onto the window, or choose one below')}</div>
        <button className="btn primary" onClick={() => addFolder()}>{tt('폴더 선택…', 'Choose Folder…')}</button>
      </div>
    );
  } else if (view.type === 'songs') {
    content = <Titled title={tt('노래', 'Songs')} count={songsList.length}
      extra={<SortMenu sort={sortFor('songs')} onChange={s => setSortFor('songs', s)} fields={trackSortFields} />}>
      <SongsList tracks={songsList} {...listProps} /></Titled>;
  } else if (view.type === 'home') {
    content = <Titled title={tt('홈', 'Home')} count={''}>
      <HomeView albums={albums} artVersion={artVersion}
        onOpen={a => playTracks(albumOrder(a.tracks), 0)}
        onMenu={openAlbumContext} /></Titled>;
  } else if (view.type === 'recent') {
    content = <Titled title={tt('최근 추가된 항목', 'Recently Added')}
      count={recentMode === 'song' ? recentTracks.length : recentAlbums.length}
      extra={
        <div className="seg seg-slide" style={{ '--segx': recentMode === 'album' ? '100%' : '0%' }}>
          <button className={recentMode === 'song' ? 'on' : ''} onClick={() => setRecent('song')}>{tt('곡', 'Songs')}</button>
          <button className={recentMode === 'album' ? 'on' : ''} onClick={() => setRecent('album')}>{tt('앨범', 'Albums')}</button>
        </div>
      }>
      {recentMode === 'song'
        ? <SongsList tracks={recentTracks} {...listProps} />
        : <AlbumsGrid albums={recentAlbums} artVersion={artVersion} sidebarVisible={sidebarVisible} wiggle={0.5}
            scrollKey="recent-albums"
            onOpen={a => navigate({ type: 'album', artkey: a.artkey })}
            onPlayAlbum={a => playTracks(albumOrder(a.tracks), 0)}
            onMenu={openAlbumContext} />}
    </Titled>;
  } else if (view.type === 'genre') {
    content = <Titled title={view.genre} count={genreList.length}
      extra={<SortMenu sort={sortFor('genre')} onChange={s => setSortFor('genre', s)} fields={trackSortFields} />}>
      <SongsList tracks={genreList} {...listProps} /></Titled>;
  } else if (view.type === 'albums') {
    content = <Titled title={tt('앨범', 'Albums')} count={albums.length}
      extra={<SortMenu sort={sortFor('albums')} onChange={s => setSortFor('albums', s)} fields={albumSortFields} />}>
      <AlbumsGrid albums={albums} artVersion={artVersion} sidebarVisible={sidebarVisible} wiggle={0.5}
        scrollKey="albums"
        onOpen={a => navigate({ type: 'album', artkey: a.artkey })}
        onPlayAlbum={a => playTracks(albumOrder(a.tracks), 0)}
        onMenu={openAlbumContext} /></Titled>;
  } else if (view.type === 'album') {
    const album = albums.find(a => a.artkey === view.artkey);
    content = album ? (
      <AlbumDetail album={album} {...listProps}
        onBack={goBack}
        onEdit={() => setModal({ kind: 'albumEdit', album })}
        onMenu={e => openAlbumContext(e, album, 'albumDetail')}
        menuOpen={ctxMenu?.source === 'albumDetail'}
        onArtist={name => navigate({ type: 'artists', artist: name })} />
    ) : <div className="empty"><h2>{tt('앨범을 찾을 수 없습니다', 'Album not found')}</h2></div>;
  } else if (view.type === 'artists') {
    content = <ArtistsView tracks={filteredBase} artVersion={artVersion} sidebarVisible={sidebarVisible}
      sort={sortFor('artists')} sortFields={artistSortFields}
      onSortChange={s => setSortFor('artists', s)}
      cmpName={cmpName}
      initialArtist={view.artist}
      onOpenAlbum={artkey => navigate({ type: 'album', artkey })}
      onPlayAlbum={a => playTracks(albumOrder(a.tracks), 0)}
      onAlbumMenu={openAlbumContext}
      onPlay={playTracks} />;
  } else if (view.type === 'playlist') {
    const pl = playlists.find(p => p.libId === view.libId && p.id === view.plId);
    content = pl ? (
      <PlaylistView playlist={pl} {...listProps}
        onDropPlaylist={(target, list) => {
          const destination = playlists.find(p => String(p.libId) === target.playlistLib && String(p.id) === target.playlistId);
          if (destination) addTracksToPlaylist(destination, list);
        }}
        openContext={openTrackContext}
        openOptions={(pos, items) => setCtxMenu({ x: pos.clientX, y: pos.clientY, items })}
        startRenaming={!!view.rename}
        onChanged={async () => setPlaylists(await api.playlists())}
        onDeleted={async () => { setPlaylists(await api.playlists()); setView({ type: 'songs' }); }}
        onDeleteFiles={requestDeleteFiles}
        showToast={showToast} />
    ) : <div className="empty"><h2>{tt('플레이리스트를 찾을 수 없습니다', 'Playlist not found')}</h2></div>;
  }

  const uniqSorted = arr => [...new Set(arr.filter(Boolean))].sort((a, b) => cmpName(a, b)).slice(0, 800);
  const dlGenres = useMemo(() => uniqSorted(tracks.map(t => t.genre)), [tracks]);
  const dlArtists = useMemo(() => uniqSorted(tracks.map(t => t.artist)), [tracks]);
  const dlAlbumArtists = useMemo(() => uniqSorted(tracks.map(t => t.albumartist || t.artist)), [tracks]);
  const dlAlbums = useMemo(() => uniqSorted(tracks.map(t => t.album)), [tracks]);

  const scanActive = Object.values(scan).find(s => s.active);
  const searchEl = <SearchSort search={search} setSearch={setSearch} />;

  return (
    <React.Fragment>
    <div key={settings.language} className={'app' + (sidebarVisible ? '' : ' no-side')}>
      <Sidebar
          view={view} setView={navigate}
          playlists={playlists} genres={genres}
          sections={settings.sidebar || DEFAULT_SECTIONS}
          onToggleSection={toggleSection}
          onCreatePlaylist={createPlaylist}
          onAddFolder={() => addFolder()}
          onOpenSettings={() => setModal({ kind: 'settings' })}
          onDropTracks={addTracksToPlaylist}
          scan={scanActive}
          searchSort={searchEl}
          settingsOpen={modal?.kind === 'settings'}
          mini={!sidebarVisible}
          onPlaylistMenu={openPlaylistMenu}
        />
      <TopBar
        current={current} player={{ ...player, artVersion }}
        onToggle={toggle} onNext={() => step(1)} onPrev={handlePrev}
        onSeek={seek} onVolume={setVolume} onMute={muteToggle}
        onShuffle={toggleShuffle} onRepeat={cycleRepeat}
        sidebarVisible={sidebarVisible} onToggleSidebar={toggleSidebar}
        searchSort={searchEl}
        combineVolEq={!!settings.combineVolEq}
        eq={eq}
        onEqChange={(gains, preset) => setEq({ gains, preset })}
        onEqSaveProfile={n => setEq({ profiles: { ...(eq.profiles || {}), [n]: [...eq.gains] }, preset: 'profile:' + n })}
        onEqDeleteProfile={n => {
          const profiles = { ...(eq.profiles || {}) };
          delete profiles[n];
          setEq({ profiles, ...(eq.preset === 'profile:' + n ? { preset: 'custom' } : {}) });
        }}
        onFF={onFF} onRW={onRW} onScrub={onScrub}
        rightPanel={rightPanel}
        onTogglePanel={togglePanel}
        onPopupOpen={() => setRightPanel(null)}
        onArtClick={() => current && navigate({ type: 'album', artkey: current.artkey })}
      />
      <div className="main">{content}</div>

      <div className={'side-panel' + (rightPanel ? ' open' : '')}>
        {panelKind === 'queue' ? (
          <QueuePanel
            upNext={upNext} index={player.index} currentKey={currentKey}
            artVersion={artVersion}
            onJump={jumpTo} onQueueRemove={removeFromQueue}
            history={history}
            onHistoryPlay={t => playTracks([t], 0)}
            onHistoryRemove={i => setHistory(h => { const n = h.filter((_, j) => j !== i); persistHistory(n); return n; })}
            onHistoryClear={() => { setHistory([]); persistHistory([]); }}
            openMenu={(e, items) => setCtxMenu({ x: e.clientX, y: e.clientY, items })}
          />
        ) : (
          <LyricsPane current={current} />
        )}
      </div>

      <ContextMenu menu={ctxMenu} close={() => setCtxMenu(null)} />
      {toast && <div className="toast">{toast}</div>}

      {modal?.kind === 'trackInfo' && (
        <TrackInfoModal track={modal.track} close={() => setModal(null)}
          onSaved={() => { refresh(); showToast(tt('태그를 파일에 저장했습니다', 'Tags written to file')); }} />)}
      {modal?.kind === 'albumEdit' && (
        <AlbumEditModal album={modal.album} artVersion={artVersion} close={() => setModal(null)}
          onSaved={(n, newKey) => {
            refresh(); showToast(tt(`${n}개 파일의 태그를 수정했습니다`, `Updated tags in ${n} files`));
            // renaming the album/artist changes its artkey — follow it so an
            // open album view doesn't dead-end at "Album not found"
            if (newKey && view.type === 'album' && view.artkey === modal.album.artkey && newKey !== view.artkey) {
              setView({ type: 'album', artkey: newKey });
            }
            setModal(null);
          }} />)}
      {modal?.kind === 'batchEdit' && (
        <BatchEditModal tracks={modal.tracks} close={() => setModal(null)}
          onSaved={n => { refresh(); showToast(tt(`${n}개 파일의 태그를 수정했습니다`, `Updated tags in ${n} files`)); setModal(null); }} />)}
      {modal?.kind === 'settings' && (
        <SettingsModal settings={settings} setSettings={setSettings}
          libraries={libraries} scan={scan}
          onAddFolder={() => addFolder()}
          onRemoveLibrary={async id => { await api.removeLibrary(id); refresh(); }}
          onRescan={id => { api.rescan(id); showToast(tt('다시 스캔 중…', 'Rescanning…')); }}
          showToast={showToast} refresh={refresh}
          close={() => setModal(null)} />)}
      {modal?.kind === 'relink' && (
        <RelinkModal statuses={modal.statuses} close={() => { setModal(null); refresh(); }}
          showToast={showToast} refresh={refresh} />)}
      <datalist id="dl-genre">{dlGenres.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="dl-artist">{dlArtists.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="dl-albumartist">{dlAlbumArtists.map(v => <option key={v} value={v} />)}</datalist>
      <datalist id="dl-album">{dlAlbums.map(v => <option key={v} value={v} />)}</datalist>

      {modal?.kind === 'newPlaylist' && (
        <PromptModal
          title={tt('새 플레이리스트', 'New Playlist')}
          placeholder={tt('플레이리스트 이름', 'Playlist name')}
          confirmLabel={tt('만들고 추가', 'Create & Add')}
          onConfirm={doCreatePlaylistWith}
          close={() => setModal(null)} />)}
      {modal?.kind === 'confirmDelete' && (
        <ConfirmModal danger
          title={tt('보관함에서 제거', 'Remove from Library')}
          message={tt(
            `선택한 ${modal.tracks.length}곡을 보관함에서 제거합니다. 플레이어에 더 이상 표시되지 않지만, 실제 파일은 컴퓨터에 그대로 남습니다. (설정에서 복원 가능)`,
            `Remove ${modal.tracks.length} selected track(s) from the library. They will no longer appear in the player, but the actual files stay on your computer. (Restorable in Settings)`)}
          confirmLabel={tt('보관함에서 제거', 'Remove from Library')}
          onConfirm={() => doDeleteFiles(modal.tracks)}
          close={() => setModal(null)} />)}
    </div>
    <audio
      ref={setAudioDeck0}
      preload="auto"
      crossOrigin="anonymous"
      onPlay={() => handleDeckPlay(0)}
      onPause={e => handleDeckPause(0, e)}
      onTimeUpdate={e => handleDeckTimeUpdate(0, e)}
      onLoadedMetadata={e => handleDeckMetadata(0, e)}
      onDurationChange={e => handleDeckMetadata(0, e)}
      onCanPlay={() => scheduleGaplessRef.current()}
      onSeeked={() => scheduleGaplessRef.current()}
      onEnded={() => handleDeckEnded(0)}
      onError={() => handleDeckError(0)}
    />
    <audio
      ref={setAudioDeck1}
      preload="auto"
      crossOrigin="anonymous"
      onPlay={() => handleDeckPlay(1)}
      onPause={e => handleDeckPause(1, e)}
      onTimeUpdate={e => handleDeckTimeUpdate(1, e)}
      onLoadedMetadata={e => handleDeckMetadata(1, e)}
      onDurationChange={e => handleDeckMetadata(1, e)}
      onCanPlay={() => scheduleGaplessRef.current()}
      onSeeked={() => scheduleGaplessRef.current()}
      onEnded={() => handleDeckEnded(1)}
      onError={() => handleDeckError(1)}
    />
    </React.Fragment>
  );
}

function Titled({ title, count, extra, children }) {
  return (
    <>
      <div className="view-head">
        <h1>{title}</h1>
        <span style={{ color: 'var(--sub)' }}>{count}</span>
        {extra}
      </div>
      <div className="view-body">{children}</div>
    </>
  );
}
