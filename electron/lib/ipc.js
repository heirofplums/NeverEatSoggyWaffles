const { ipcMain, dialog, shell, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');
const { toAbs, toRel } = require('./paths');
const tags = require('./tags');

const MIN_PLAYER_WIDTH = 1160;
const MIN_PLAYER_HEIGHT = 600;

module.exports = function registerIpc({ settings, manager, getWin }) {
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => fn(...a));
  const applyUiScale = value => {
    const w = getWin();
    if (!w || w.isDestroyed()) return;
    const factor = Math.max(1, Math.min(1.5, (Number(value) || 100) / 100));
    const minWidth = Math.round(MIN_PLAYER_WIDTH * factor);
    const minHeight = Math.round(MIN_PLAYER_HEIGHT * factor);
    w.webContents.setZoomFactor(factor);
    w.setMinimumSize(minWidth, minHeight);
    if (!w.isMaximized()) {
      const [width, height] = w.getSize();
      if (width < minWidth || height < minHeight) {
        w.setSize(Math.max(width, minWidth), Math.max(height, minHeight));
      }
    }
  };
  const lib = id => {
    const l = manager.libs.get(id);
    if (!l) throw new Error('Library not connected');
    return l;
  };

  // ----- window controls (custom frameless title bar) -----
  h('win:minimize', () => { getWin()?.minimize(); });
  h('win:toggleMaximize', () => {
    const w = getWin();
    if (!w) return false;
    if (w.isMaximized()) w.unmaximize(); else w.maximize();
    return w.isMaximized();
  });
  h('win:close', () => { getWin()?.close(); });
  h('win:isMaximized', () => !!getWin()?.isMaximized());

  // ----- settings / theme -----
  h('settings:get', () => settings.get());
  h('settings:set', patch => {
    settings.set(patch);
    if (patch.theme) nativeTheme.themeSource = patch.theme;
    if (Object.prototype.hasOwnProperty.call(patch, 'uiScale')) {
      applyUiScale(settings.get().uiScale);
    }
    return settings.get();
  });

  // ----- libraries -----
  h('lib:list', () => manager.listLibraries());
  h('lib:add', p => manager.addLibrary(p));
  h('lib:remove', id => manager.removeLibrary(id));
  h('lib:rescan', id => { lib(id).scan(); });
  h('lib:pickAndAdd', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return manager.addLibrary(r.filePaths[0]);
  });

  // ----- tracks -----
  h('tracks:all', () => {
    const out = [];
    for (const l of manager.libs.values()) out.push(...l.allTracks());
    return out;
  });
  h('track:detail', ({ libId, id }) => {
    try { return tags.readFullTags(lib(libId), id); } catch { return lib(libId).getTrack(id); }
  });

  // ----- playlists (portable, per-library) -----
  h('pl:list', () => {
    const out = [];
    for (const [id, l] of manager.libs) {
      const data = l.playlists.load();
      for (const p of data.playlists) {
        // up to 4 distinct album art keys for the sidebar/header collage
        const arts = [];
        const seenArt = new Set();
        for (const rel of p.tracks) {
          if (arts.length >= 4) break;
          const row = l.db.get('SELECT artkey FROM tracks WHERE relpath=?', [rel]);
          if (row && row.artkey && !seenArt.has(row.artkey) && l.artPath(row.artkey)) {
            seenArt.add(row.artkey);
            arts.push(row.artkey);
          }
        }
        out.push({ id: p.id, name: p.name, count: p.tracks.length, libId: id, arts });
      }
    }
    return out;
  });
  h('pl:tracks', ({ libId, plId }) => {
    const l = lib(libId);
    const p = l.playlists.get(plId);
    if (!p) return [];
    return p.tracks.map((rel, i) => {
      const row = l.db.get('SELECT * FROM tracks WHERE relpath=?', [rel]);
      return row
        ? { ...row, libId, plIndex: i }
        : { id: 'missing-' + i, relpath: rel, title: rel.split('/').pop(), missing: 1, plIndex: i, libId };
    });
  });
  h('pl:create', ({ libId, name }) => ({ ...lib(libId).playlists.create(name), libId }));
  h('pl:rename', ({ libId, plId, name }) => lib(libId).playlists.rename(plId, name));
  h('pl:delete', ({ libId, plId }) => lib(libId).playlists.remove(plId));
  h('pl:addTracks', ({ libId, plId, relpaths }) => lib(libId).playlists.addTracks(plId, relpaths));
  h('pl:removeAt', ({ libId, plId, indices }) => lib(libId).playlists.removeAt(plId, indices));
  h('pl:reorder', ({ libId, plId, from, to }) => lib(libId).playlists.reorder(plId, from, to));

  // ----- tag editing (writes real file tags, locally) -----
  h('tags:writeTrack', ({ libId, id, fields }) =>
    tags.writeTrack(lib(libId), id, fields, settings.get().backupBeforeEdit));
  h('tags:writeAlbum', ({ libId, artkey, fields }) =>
    tags.writeAlbum(lib(libId), artkey, fields, settings.get().backupBeforeEdit));
  h('tags:writeBatch', ({ items, fields }) => {
    const byLib = {};
    for (const it of items) (byLib[it.libId] ||= []).push(it.id);
    const results = [];
    for (const [libId, ids] of Object.entries(byLib)) {
      results.push(tags.writeBatch(lib(libId), ids, fields, settings.get().backupBeforeEdit));
    }
    return {
      updated: results.reduce((s, r) => s + r.updated, 0),
      errors: results.flatMap(r => r.errors)
    };
  });

  // ----- deleting tracks (files go to the OS trash, never hard-deleted) -----
  // "Delete" only removes tracks from the library view - files stay on disk untouched.
  h('tracks:delete', items => {
    let deleted = 0;
    const byLib = new Map();
    for (const it of items) {
      if (!byLib.has(it.libId)) byLib.set(it.libId, []);
      byLib.get(it.libId).push(it.id);
    }
    for (const [libId, ids] of byLib) {
      deleted += lib(libId).excludeTracks(ids);
    }
    return { deleted };
  });
  h('tracks:listExcluded', () => {
    const out = [];
    for (const l of manager.libs.values()) out.push(...l.listExcluded());
    return out;
  });
  h('tracks:restoreSome', items => {
    const byLib = new Map();
    for (const it of items) {
      if (!byLib.has(it.libId)) byLib.set(it.libId, []);
      byLib.get(it.libId).push(it.id);
    }
    let restored = 0;
    for (const [libId, ids] of byLib) restored += lib(libId).restoreTracks(ids);
    return { restored };
  });
  h('tracks:restoreExcluded', () => {
    let restored = 0;
    for (const l of manager.libs.values()) restored += l.restoreExcluded();
    return { restored };
  });

  // ----- duplicates -----
  h('dupes:find', () => {
    let groups = 0, extras = 0;
    const sample = [];
    for (const l of manager.libs.values()) {
      for (const g of l.findDuplicates()) {
        groups++;
        extras += g.length - 1;
        if (sample.length < 30) {
          sample.push({ keep: g[0].relpath, extras: g.slice(1).map(t => t.relpath) });
        }
      }
    }
    return { groups, extras, sample };
  });
  h('dupes:removeAll', () => {
    let deleted = 0;
    for (const l of manager.libs.values()) {
      const extras = [];
      for (const g of l.findDuplicates()) {
        for (const t of g.slice(1)) extras.push(t.id);
      }
      if (extras.length) deleted += l.excludeTracks(extras);
    }
    return { deleted };
  });

  // ----- verify & relink -----
  h('verify:status', () => {
    const out = [];
    for (const entry of settings.get().libraries) {
      if (!fs.existsSync(entry.path) || !manager.libs.has(entry.id)) {
        out.push({ libId: entry.id, path: entry.path, name: entry.name, status: 'missing-root' });
        continue;
      }
      const v = manager.libs.get(entry.id).verify();
      out.push({
        libId: entry.id, path: entry.path, name: entry.name,
        status: v.missing.length ? 'missing-files' : 'ok',
        total: v.total,
        missingCount: v.missing.length,
        missing: v.missing.slice(0, 500)
      });
    }
    return out;
  });
  h('relink:reroot', async libId => {
    const r = await dialog.showOpenDialog(getWin(), {
      properties: ['openDirectory'],
      title: 'Locate the moved music folder'
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return manager.rerootLibrary(libId, r.filePaths[0]);
  });
  h('relink:automatch', libId => {
    const l = lib(libId);
    return l.automatch(l.verify().missing);
  });
  h('relink:apply', ({ libId, mappings }) => lib(libId).applyRelink(mappings));
  h('relink:pickFile', async ({ libId }) => {
    const l = lib(libId);
    const r = await dialog.showOpenDialog(getWin(), {
      properties: ['openFile'],
      defaultPath: l.root,
      title: 'Select the replacement file (inside the library folder)'
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const abs = path.resolve(r.filePaths[0]);
    if (!abs.toLowerCase().startsWith(l.root.toLowerCase())) {
      return { error: 'The file must be inside the library folder.' };
    }
    return { rel: toRel(l.root, abs) };
  });

  // ----- shell -----
  h('shell:showTrack', ({ libId, id }) => {
    const l = lib(libId);
    const row = l.getTrack(id);
    if (row) shell.showItemInFolder(toAbs(l.root, row.relpath));
  });
  h('shell:openBackups', libId => {
    const l = lib(libId);
    fs.mkdirSync(l.backupsDir, { recursive: true });
    shell.openPath(l.backupsDir);
  });
};
