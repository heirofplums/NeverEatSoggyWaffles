// One Library = one registered music folder. Owns its SQLite index, art cache,
// playlists file (all inside <root>/.musiclib/) and a chokidar watcher.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const chokidar = require('chokidar');
const { DB } = require('./sqlite');
const Playlists = require('./playlists');
const { toRel, toAbs, isAudio } = require('./paths');

let mmP = null;
const mm = () => (mmP ||= import('music-metadata'));
const iconv = require('iconv-lite');

/**
 * Repair mojibake in tags: many old MP3s carry UTF-8 or CP949(Korean) text
 * mis-declared as Latin-1, which shows up as garbage. If a string is dominated
 * by extended-Latin bytes, try re-decoding it as UTF-8 then CP949 and keep the
 * result when it yields real Hangul/CJK/kana text.
 */
const CJK_RE = new RegExp('[\\uac00-\\ud7a3\\u3040-\\u30ff\\u4e00-\\u9fff]');
const EXT_LATIN_RE = new RegExp('[\\u0080-\\u00ff]', 'g');
function fixText(s) {
  if (!s || typeof s !== 'string') return s;
  const ext = (s.match(EXT_LATIN_RE) || []).length;
  if (ext < 2) return s;
  if (CJK_RE.test(s)) return s; // already proper unicode
  const buf = Buffer.from(s, 'latin1');
  for (const enc of ['utf8', 'cp949']) {
    let dec;
    try { dec = enc === 'utf8' ? buf.toString('utf8') : iconv.decode(buf, 'cp949'); } catch { continue; }
    if (dec && !dec.includes('�') && CJK_RE.test(dec)) return dec;
  }
  return s;
}

/** Duplicate-detection keys: exact file copy, and same-song (title+artist+length). */
/** Tags sometimes carry full dates (20260705) in the year field - keep only the year. */
function normYear(y) {
  if (y == null) return null;
  const s = String(y).replace(/[^0-9]/g, '').slice(0, 4);
  const n = parseInt(s, 10);
  return n > 0 ? n : null;
}

/** File-explorer creation time (Windows birthtime), falling back to mtime. */
function fileBirth(st) {
  const b = st.birthtimeMs;
  return Math.floor(b && b > 86400000 ? b : st.mtimeMs);
}

function fileKey(relOrBase, size) {
  const base = relOrBase.split('/').pop().toLowerCase();
  return base + '|' + size;
}
function songKey(t) {
  if (t.title && t.artist && t.duration) {
    return (t.title + '|' + t.artist).toLowerCase() + '|' + Math.round(t.duration);
  }
  return null;
}

const EXT_BY_MIME = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'image/webp': 'webp', 'image/gif': 'gif'
};
const ART_EXTS = ['jpg', 'png', 'webp', 'gif'];

function debounce(fn, ms) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

class Library {
  constructor(id, root, emit) {
    this.id = id;
    this.root = path.resolve(root);
    this.emit = emit;
    this.db = null;
    this.watcher = null;
    this.scanning = false;
    this.playlists = new Playlists(this.root);
    this._changed = debounce(() => this.emit('lib:changed', { libId: this.id }), 800);
  }

  get dir() { return path.join(this.root, '.musiclib'); }
  get artDir() { return path.join(this.dir, 'art'); }
  get backupsDir() { return path.join(this.dir, 'backups'); }

  async open() {
    fs.mkdirSync(this.artDir, { recursive: true });
    this.db = await DB.open(path.join(this.dir, 'library.db'));
    this.db.run(`CREATE TABLE IF NOT EXISTS tracks(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      relpath TEXT UNIQUE NOT NULL,
      title TEXT, artist TEXT, album TEXT, albumartist TEXT,
      tracknum INTEGER, discnum INTEGER, genre TEXT, year INTEGER,
      duration REAL, size INTEGER, mtime INTEGER,
      artkey TEXT, added_at INTEGER)`);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_artkey ON tracks(artkey)');
    // migrations (ignore "duplicate column" on existing databases)
    try { this.db.run('ALTER TABLE tracks ADD COLUMN excluded INTEGER DEFAULT 0'); } catch {}
    try { this.db.run('ALTER TABLE tracks ADD COLUMN filetime INTEGER'); } catch {}
    // album grouping rules changed — regroup existing rows once at open
    try { this.rekeyAlbums(); } catch (e) { console.error('rekey failed', e.message); }
    this.db.save();
  }

  close() {
    try { this.watcher?.close(); } catch {}
    try { this.db?.close(); } catch {}
  }

  albumKey(t) {
    // normalized compare: unicode form, collapsed whitespace, case-insensitive
    // (trailing spaces or double spaces in tags must not split an album)
    const norm = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
    const album = norm(t.album);
    // No album tag: group per artist as before.
    if (!album) {
      const a = norm(t.albumartist) || norm(t.artist) || 'unknown artist';
      return crypto.createHash('md5').update(a + '\nunknown album').digest('hex');
    }
    // Per-track artists (feat. …) must NOT split an album apart: prefer the
    // album-artist tag, and when it's missing fall back to the folder the
    // file lives in (one folder = one album) — never the per-track artist.
    // Disc subfolders (CD1 / Disc 2 …) count as the parent folder.
    let owner = norm(t.albumartist);
    if (!owner) {
      let dir = path.posix.dirname(String(t.relpath || '').replace(/\\/g, '/').toLowerCase());
      dir = dir.replace(/\/(cd|disc|disk)[ _-]?\d+$/, '');
      owner = 'dir:' + dir;
    }
    return crypto.createHash('md5').update(owner + '\n' + album).digest('hex');
  }

  /** Recompute every row's artkey (album grouping) — run once at open so
      libraries indexed under older grouping rules regroup immediately. */
  rekeyAlbums() {
    const rows = this.db.all('SELECT id, relpath, album, albumartist, artist, artkey FROM tracks');
    let changed = 0;
    for (const r of rows) {
      const nk = this.albumKey(r);
      if (nk !== r.artkey) {
        this.migrateArt(r.artkey, nk);
        this.db.run('UPDATE tracks SET artkey=? WHERE id=?', [nk, r.id]);
        changed++;
      }
    }
    if (changed) this.db.save();
    return changed;
  }

  // ---------- scanning ----------

  collectFiles() {
    const files = [];
    const walk = dir => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name.startsWith('.')) continue; // skips .musiclib and hidden files
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (isAudio(p)) files.push(p);
      }
    };
    walk(this.root);
    return files;
  }

  async scan() {
    if (this.scanning) return;
    this.scanning = true;
    try {
      const files = this.collectFiles();
      const total = files.length;
      let done = 0;
      this.emit('scan:progress', { libId: this.id, done, total, active: true });
      const existing = new Map(
        this.db.all('SELECT id, relpath, mtime, size FROM tracks').map(r => [r.relpath, r])
      );
      // duplicate guard: identical files (same name + size) already indexed are skipped
      const dupKeys = new Set(
        this.db.all('SELECT relpath, size FROM tracks').map(r => fileKey(r.relpath, r.size))
      );
      const seen = new Set();
      for (const abs of files) {
        const rel = toRel(this.root, abs);
        try {
          const st = fs.statSync(abs);
          const ex = existing.get(rel);
          if (!ex) {
            const dk = fileKey(rel, st.size);
            if (dupKeys.has(dk)) continue; // same file already in library — skip duplicate
            dupKeys.add(dk);
          }
          seen.add(rel);
          if (!ex || ex.mtime !== Math.floor(st.mtimeMs) || ex.size !== st.size) {
            await this.indexFile(abs, st, ex ? ex.id : null);
          }
        } catch (err) {
          console.error('index failed:', abs, err.message);
        }
        done++;
        if (done % 20 === 0 || done === total) {
          this.emit('scan:progress', { libId: this.id, done, total, active: done < total });
        }
      }
      for (const [rel, ex] of existing) {
        if (!seen.has(rel)) this.db.run('DELETE FROM tracks WHERE id=?', [ex.id]);
      }
      // backfill file-explorer creation times for rows indexed before this column existed
      for (const r of this.db.all('SELECT id, relpath FROM tracks WHERE filetime IS NULL')) {
        try {
          const st = fs.statSync(toAbs(this.root, r.relpath));
          this.db.run('UPDATE tracks SET filetime=? WHERE id=?', [fileBirth(st), r.id]);
        } catch {}
      }
      this.db.save();
      this.emit('scan:progress', { libId: this.id, done: total, total, active: false });
      this.emit('lib:changed', { libId: this.id });
    } finally {
      this.scanning = false;
    }
  }

  async indexFile(abs, st, existingId) {
    const { parseFile } = await mm();
    let meta = null;
    try { meta = await parseFile(abs, { duration: true }); } catch {}
    const c = (meta && meta.common) || {};
    const rel = toRel(this.root, abs);
    const t = {
      relpath: rel,
      title: fixText(c.title) || path.basename(abs).replace(/\.[^.]+$/, ''),
      artist: fixText(c.artist || (c.artists && c.artists[0])) || null,
      album: fixText(c.album) || null,
      albumartist: fixText(c.albumartist) || null,
      tracknum: (c.track && c.track.no) || null,
      discnum: (c.disk && c.disk.no) || null,
      genre: fixText(c.genre && c.genre[0]) || null,
      year: normYear(c.year),
      duration: (meta && meta.format && meta.format.duration) || null,
      size: st.size,
      mtime: Math.floor(st.mtimeMs),
      filetime: fileBirth(st)
    };
    t.artkey = this.albumKey(t);
    const pic = (c.picture && c.picture[0]) || null;
    if (pic) this.cacheArt(t.artkey, pic);

    const vals = [t.relpath, t.title, t.artist, t.album, t.albumartist, t.tracknum,
      t.discnum, t.genre, t.year, t.duration, t.size, t.mtime, t.filetime, t.artkey];
    if (existingId) {
      this.db.run(`UPDATE tracks SET relpath=?, title=?, artist=?, album=?, albumartist=?,
        tracknum=?, discnum=?, genre=?, year=?, duration=?, size=?, mtime=?, filetime=?, artkey=?
        WHERE id=?`, [...vals, existingId]);
    } else {
      this.db.run(`INSERT OR REPLACE INTO tracks
        (relpath, title, artist, album, albumartist, tracknum, discnum, genre, year,
         duration, size, mtime, filetime, artkey, added_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [...vals, Date.now()]);
    }
  }

  // ---------- album art cache (thumbnails served via hyart:// protocol) ----------

  artPath(key) {
    for (const ext of ART_EXTS) {
      const f = path.join(this.artDir, key + '.' + ext);
      if (fs.existsSync(f)) return f;
    }
    return null;
  }

  cacheArt(key, pic) {
    if (this.artPath(key)) return; // already cached
    const ext = EXT_BY_MIME[(pic.format || '').toLowerCase()] || 'jpg';
    try {
      fs.mkdirSync(this.artDir, { recursive: true });
      fs.writeFileSync(path.join(this.artDir, key + '.' + ext), Buffer.from(pic.data));
    } catch {}
  }

  replaceArtCache(key, buffer, mime) {
    for (const ext of ART_EXTS) {
      const f = path.join(this.artDir, key + '.' + ext);
      if (fs.existsSync(f)) { try { fs.unlinkSync(f); } catch {} }
    }
    const ext = EXT_BY_MIME[(mime || '').toLowerCase()] || 'jpg';
    fs.mkdirSync(this.artDir, { recursive: true });
    fs.writeFileSync(path.join(this.artDir, key + '.' + ext), buffer);
  }

  migrateArt(oldKey, newKey) {
    if (oldKey === newKey) return;
    const src = this.artPath(oldKey);
    if (src && !this.artPath(newKey)) {
      try { fs.copyFileSync(src, path.join(this.artDir, newKey + path.extname(src))); } catch {}
    }
  }

  // ---------- db helpers ----------

  allTracks() {
    return this.db.all('SELECT * FROM tracks WHERE COALESCE(excluded,0)=0')
      .map(r => ({ ...r, libId: this.id }));
  }

  /** "Delete" from the library = exclude from the player. The file is NOT touched. */
  excludeTracks(ids) {
    let n = 0;
    for (const id of ids) {
      const row = this.db.get('SELECT relpath FROM tracks WHERE id=?', [id]);
      if (!row) continue;
      this.db.run('UPDATE tracks SET excluded=1 WHERE id=?', [id]);
      this.playlists.removeRel(row.relpath);
      n++;
    }
    this.db.save();
    this.emit('lib:changed', { libId: this.id });
    return n;
  }

  listExcluded() {
    return this.db.all('SELECT * FROM tracks WHERE COALESCE(excluded,0)=1')
      .map(r => ({ ...r, libId: this.id }));
  }

  restoreTracks(ids) {
    let n = 0;
    for (const id of ids) {
      this.db.run('UPDATE tracks SET excluded=0 WHERE id=?', [id]);
      n++;
    }
    this.db.save();
    this.emit('lib:changed', { libId: this.id });
    return n;
  }

  restoreExcluded() {
    const c = this.db.get('SELECT COUNT(*) AS n FROM tracks WHERE COALESCE(excluded,0)=1');
    this.db.run('UPDATE tracks SET excluded=0 WHERE COALESCE(excluded,0)=1');
    this.db.save();
    this.emit('lib:changed', { libId: this.id });
    return (c && c.n) || 0;
  }

  getTrack(id) {
    const r = this.db.get('SELECT * FROM tracks WHERE id=?', [id]);
    return r ? { ...r, libId: this.id } : null;
  }

  /** Remove a track from the index and from all playlists (file deletion handled by caller). */
  removeTrack(id) {
    const row = this.db.get('SELECT relpath FROM tracks WHERE id=?', [id]);
    if (!row) return null;
    this.db.run('DELETE FROM tracks WHERE id=?', [id]);
    this.playlists.removeRel(row.relpath);
    return row.relpath;
  }

  /** Update index row after a tag edit; recompute artkey if album identity changed. */
  updateRow(id, fields) {
    const allowed = ['title', 'artist', 'album', 'albumartist', 'genre', 'year', 'tracknum', 'discnum'];
    const sets = [], vals = [];
    for (const k of allowed) {
      if (k in fields) {
        sets.push(k + '=?');
        vals.push(fields[k] === '' || fields[k] == null ? null : fields[k]);
      }
    }
    if (sets.length) {
      vals.push(id);
      this.db.run(`UPDATE tracks SET ${sets.join(',')} WHERE id=?`, vals);
    }
    const row = this.db.get('SELECT * FROM tracks WHERE id=?', [id]);
    if (!row) return;
    const nk = this.albumKey(row);
    if (nk !== row.artkey) {
      this.migrateArt(row.artkey, nk);
      this.db.run('UPDATE tracks SET artkey=? WHERE id=?', [nk, id]);
    }
    try {
      const st = fs.statSync(toAbs(this.root, row.relpath));
      this.db.run('UPDATE tracks SET mtime=?, size=? WHERE id=?',
        [Math.floor(st.mtimeMs), st.size, id]);
    } catch {}
  }

  // ---------- watching (local filesystem only) ----------

  watch() {
    if (this.watcher) return;
    this.watcher = chokidar.watch(this.root, {
      ignored: p => p.includes('.musiclib') || path.basename(p).startsWith('.'),
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 1200, pollInterval: 200 }
    });
    const upsert = async p => {
      if (!isAudio(p)) return;
      try {
        const st = fs.statSync(p);
        const rel = toRel(this.root, p);
        const ex = this.db.get('SELECT id, mtime, size FROM tracks WHERE relpath=?', [rel]);
        // Already in sync (same mtime + size)? Skip — the same guard scan()
        // uses. Crucially this covers our OWN tag edits: updateRow stats the
        // file right after writing, so without this check the watcher would
        // re-read the file a moment later and clobber the fresh row — edits
        // visibly "reverted" a couple of seconds after saving.
        if (ex && ex.mtime === Math.floor(st.mtimeMs) && ex.size === st.size) return;
        if (!ex) {
          // duplicate guard for files added while the app is running
          const dk = fileKey(rel, st.size);
          const sameSize = this.db.all('SELECT relpath, size FROM tracks WHERE size=?', [st.size]);
          if (sameSize.some(r => fileKey(r.relpath, r.size) === dk)) return;
        }
        await this.indexFile(p, st, ex ? ex.id : null);
        this._changed();
      } catch {}
    };
    this.watcher.on('add', upsert);
    this.watcher.on('change', upsert);
    this.watcher.on('unlink', p => {
      if (!isAudio(p)) return;
      this.db.run('DELETE FROM tracks WHERE relpath=?', [toRel(this.root, p)]);
      this._changed();
    });
  }

  // ---------- duplicates ----------

  /**
   * Find duplicate tracks: identical files (name+size) or the same song
   * (title+artist+duration). Returns groups; the first entry of each group
   * is the one to keep (oldest added / shortest path).
   */
  findDuplicates() {
    const rows = this.allTracks();
    const groups = new Map();
    for (const t of rows) {
      const key = songKey(t) || fileKey(t.relpath, t.size);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    const dupGroups = [];
    for (const g of groups.values()) {
      if (g.length > 1) {
        g.sort((a, b) => (a.added_at || 0) - (b.added_at || 0) || a.relpath.length - b.relpath.length);
        dupGroups.push(g);
      }
    }
    return dupGroups;
  }

  // ---------- verify & relink (all local matching, no network) ----------

  verify() {
    const rows = this.db.all('SELECT id, relpath, size FROM tracks WHERE COALESCE(excluded,0)=0');
    const missing = rows.filter(r => !fs.existsSync(toAbs(this.root, r.relpath)));
    return { libId: this.id, total: rows.length, missing };
  }

  /** Try to auto-match missing tracks to files elsewhere in the tree (filename + size). */
  automatch(missing) {
    const index = new Map(); // lowercased basename -> [{rel, size}]
    for (const abs of this.collectFiles()) {
      const rel = toRel(this.root, abs);
      const base = path.basename(abs).toLowerCase();
      let st = null;
      try { st = fs.statSync(abs); } catch { continue; }
      if (!index.has(base)) index.set(base, []);
      index.get(base).push({ rel, size: st.size });
    }
    const known = new Set(
      this.db.all('SELECT relpath FROM tracks').map(r => r.relpath)
        .filter(rel => fs.existsSync(toAbs(this.root, rel)))
    );
    const auto = [], unmatched = [];
    for (const m of missing) {
      const base = m.relpath.split('/').pop().toLowerCase();
      let cands = (index.get(base) || []).filter(c => !known.has(c.rel));
      if (cands.length > 1 && m.size) {
        const bySize = cands.filter(c => c.size === m.size);
        if (bySize.length >= 1) cands = bySize;
      }
      if (cands.length === 1) {
        auto.push({ id: m.id, oldRel: m.relpath, newRel: cands[0].rel });
      } else {
        unmatched.push({
          id: m.id, oldRel: m.relpath,
          candidates: cands.slice(0, 10).map(c => c.rel)
        });
      }
    }
    return { auto, unmatched };
  }

  /** Batch-rewrite relinked paths in the DB and in playlists.json. */
  applyRelink(mappings) {
    let applied = 0;
    for (const { id, newRel } of mappings) {
      const abs = toAbs(this.root, newRel);
      let st = null;
      try { st = fs.statSync(abs); } catch { continue; }
      const old = this.db.get('SELECT relpath FROM tracks WHERE id=?', [id]);
      if (!old) continue;
      this.db.run('UPDATE tracks SET relpath=?, mtime=?, size=? WHERE id=?',
        [newRel, Math.floor(st.mtimeMs), st.size, id]);
      this.playlists.replaceRel(old.relpath, newRel);
      applied++;
    }
    this.db.save();
    this.emit('lib:changed', { libId: this.id });
    return applied;
  }
}

module.exports = Library;
