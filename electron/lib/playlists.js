// Portable playlist store: .musiclib/playlists.json inside the library folder.
// Track references are library-relative forward-slash paths, so the file keeps
// working when the whole music folder is moved to another PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class Playlists {
  constructor(root) {
    this.file = path.join(root, '.musiclib', 'playlists.json');
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(d.playlists)) return d;
    } catch {}
    return { version: 1, playlists: [] };
  }

  saveData(d) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(d, null, 2));
  }

  list() {
    return this.load().playlists.map(p => ({ id: p.id, name: p.name, count: p.tracks.length }));
  }

  get(id) {
    return this.load().playlists.find(p => p.id === id) || null;
  }

  create(name) {
    const d = this.load();
    const p = { id: crypto.randomUUID(), name: name || 'New Playlist', tracks: [] };
    d.playlists.push(p);
    this.saveData(d);
    return p;
  }

  rename(id, name) {
    const d = this.load();
    const p = d.playlists.find(x => x.id === id);
    if (p) { p.name = name; this.saveData(d); }
  }

  remove(id) {
    const d = this.load();
    d.playlists = d.playlists.filter(x => x.id !== id);
    this.saveData(d);
  }

  addTracks(id, rels) {
    const d = this.load();
    const p = d.playlists.find(x => x.id === id);
    if (!p) return 0;
    p.tracks.push(...rels);
    this.saveData(d);
    return rels.length;
  }

  removeAt(id, indices) {
    const d = this.load();
    const p = d.playlists.find(x => x.id === id);
    if (!p) return;
    for (const i of [...indices].sort((a, b) => b - a)) p.tracks.splice(i, 1);
    this.saveData(d);
  }

  /** Move one index or a set of indices to `to` (to === length drops at the
      end). Multi-select drags keep the moved tracks' relative order. */
  reorder(id, from, to) {
    const d = this.load();
    const p = d.playlists.find(x => x.id === id);
    if (!p) return;
    const idxs = (Array.isArray(from) ? [...from] : [from])
      .filter(i => i >= 0 && i < p.tracks.length)
      .sort((a, b) => a - b);
    if (!idxs.length) return;
    const moved = idxs.map(i => p.tracks[i]);
    for (let k = idxs.length - 1; k >= 0; k--) p.tracks.splice(idxs[k], 1);
    const before = idxs.filter(i => i < to).length;   // removed items above the target
    const insert = Math.max(0, Math.min(p.tracks.length, to - before));
    p.tracks.splice(insert, 0, ...moved);
    this.saveData(d);
  }

  /** Remove every occurrence of a file from all playlists (used when deleting tracks). */
  removeRel(rel) {
    const d = this.load();
    let changed = false;
    for (const p of d.playlists) {
      const before = p.tracks.length;
      p.tracks = p.tracks.filter(r => r !== rel);
      if (p.tracks.length !== before) changed = true;
    }
    if (changed) this.saveData(d);
  }

  /** Rewrite a moved file's path in every playlist (used by relink). */
  replaceRel(oldRel, newRel) {
    const d = this.load();
    let changed = false;
    for (const p of d.playlists) {
      p.tracks = p.tracks.map(r => {
        if (r === oldRel) { changed = true; return newRel; }
        return r;
      });
    }
    if (changed) this.saveData(d);
  }
}

module.exports = Playlists;
