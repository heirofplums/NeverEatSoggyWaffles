// Thin typed wrapper over the IPC bridge exposed by preload.js.
import { getLang } from './i18n.js';

const inv = (ch, ...args) => window.hy.invoke(ch, ...args);

// Native window controls + host platform (frameless title bar).
export const winCtl = window.hy?.win || {};
export const platform = window.hy?.platform || 'win32';

export const api = {
  on: (ch, cb) => window.hy.on(ch, cb),
  pathFor: f => window.hy.pathFor(f),

  getSettings: () => inv('settings:get'),
  setSettings: patch => inv('settings:set', patch),

  listLibraries: () => inv('lib:list'),
  addLibrary: p => inv('lib:add', p),
  pickAndAddLibrary: () => inv('lib:pickAndAdd'),
  removeLibrary: id => inv('lib:remove', id),
  rescan: id => inv('lib:rescan', id),

  allTracks: () => inv('tracks:all'),
  trackDetail: (libId, id) => inv('track:detail', { libId, id }),

  playlists: () => inv('pl:list'),
  playlistTracks: (libId, plId) => inv('pl:tracks', { libId, plId }),
  createPlaylist: (libId, name) => inv('pl:create', { libId, name }),
  renamePlaylist: (libId, plId, name) => inv('pl:rename', { libId, plId, name }),
  deletePlaylist: (libId, plId) => inv('pl:delete', { libId, plId }),
  addToPlaylist: (libId, plId, relpaths) => inv('pl:addTracks', { libId, plId, relpaths }),
  removeFromPlaylist: (libId, plId, indices) => inv('pl:removeAt', { libId, plId, indices }),
  reorderPlaylist: (libId, plId, from, to) => inv('pl:reorder', { libId, plId, from, to }),

  writeTrack: (libId, id, fields) => inv('tags:writeTrack', { libId, id, fields }),
  writeAlbum: (libId, artkey, fields) => inv('tags:writeAlbum', { libId, artkey, fields }),
  writeBatch: (items, fields) => inv('tags:writeBatch', { items, fields }),

  verifyStatus: () => inv('verify:status'),
  relinkReroot: libId => inv('relink:reroot', libId),
  relinkAutomatch: libId => inv('relink:automatch', libId),
  relinkApply: (libId, mappings) => inv('relink:apply', { libId, mappings }),
  relinkPickFile: libId => inv('relink:pickFile', { libId }),

  deleteTracks: items => inv('tracks:delete', items),
  restoreExcluded: () => inv('tracks:restoreExcluded'),
  listExcluded: () => inv('tracks:listExcluded'),
  restoreSome: items => inv('tracks:restoreSome', items),
  findDupes: () => inv('dupes:find'),
  removeDupes: () => inv('dupes:removeAll'),

  showInFolder: (libId, id) => inv('shell:showTrack', { libId, id }),
  openBackups: libId => inv('shell:openBackups', libId)
};

export const keyOf = t => t.libId + ':' + t.id;
export const mediaUrl = t => `hymedia://${t.libId}/${encodeURIComponent(t.relpath)}`;
export const artUrl = (t, v = 0) =>
  t && t.artkey ? `hyart://${t.libId}/${t.artkey}?v=${v}` : null;

export function fmtTime(sec) {
  if (sec == null || !isFinite(sec)) return '—';
  sec = Math.round(sec);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** "28시간, 48분" style total-duration text for playlist/album headers. */
export function fmtTotal(sec) {
  if (!sec || isNaN(sec)) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  const lang = getLang();
  if (lang === 'ko') return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
  if (lang === 'de') return h > 0 ? `${h} Std. ${m} Min.` : `${m} Min.`;
  if (lang === 'es') return h > 0 ? `${h} h ${m} min` : `${m} min`;
  if (lang === 'ja') return h > 0 ? `${h}時間${m}分` : `${m}分`;
  if (lang === 'zh') return h > 0 ? `${h}小时${m}分钟` : `${m}分钟`;
  return h > 0 ? `${h} hr ${m} min` : `${m} min`;
}

/** Some tags store a full date (20260705) in the year field - show only the year. */
export const displayYear = y => {
  if (!y) return '';
  return String(y).replace(/[^0-9]/g, '').slice(0, 4);
};

export const artKeyUrl = (libId, artkey, v = 0) =>
  artkey ? `hyart://${libId}/${artkey}?v=${v}` : null;
