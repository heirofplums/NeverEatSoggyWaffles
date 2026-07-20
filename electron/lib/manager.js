const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Library = require('./library');

class Manager {
  constructor(settings, emit) {
    this.settings = settings;
    this.emit = emit;
    this.libs = new Map();
  }

  async openAll() {
    for (const l of this.settings.get().libraries) {
      if (fs.existsSync(l.path)) {
        try { await this.openLib(l.id, l.path); } catch (e) { console.error(e); }
      }
    }
  }

  async openLib(id, root) {
    const lib = new Library(id, root, this.emit);
    await lib.open();
    this.libs.set(id, lib);
    lib.watch();
    return lib;
  }

  async addLibrary(root) {
    root = path.resolve(root);
    const st = fs.statSync(root);
    if (!st.isDirectory()) throw new Error('Not a folder');
    const existing = this.settings.get().libraries
      .find(l => path.resolve(l.path).toLowerCase() === root.toLowerCase());
    if (existing) {
      const lib = this.libs.get(existing.id);
      if (lib) lib.scan();
      return { id: existing.id, existed: true };
    }
    const id = crypto.randomUUID();
    this.settings.get().libraries.push({ id, path: root, name: path.basename(root) });
    this.settings.save();
    const lib = await this.openLib(id, root);
    lib.scan(); // fire-and-forget; progress arrives via events
    return { id };
  }

  removeLibrary(id) {
    const lib = this.libs.get(id);
    if (lib) lib.close();
    this.libs.delete(id);
    const s = this.settings.get();
    s.libraries = s.libraries.filter(l => l.id !== id);
    this.settings.save();
  }

  /** Point a registered library at a new folder location (after the user moved it). */
  async rerootLibrary(id, newRoot) {
    const s = this.settings.get();
    const entry = s.libraries.find(l => l.id === id);
    if (!entry) throw new Error('Unknown library');
    const old = this.libs.get(id);
    if (old) old.close();
    this.libs.delete(id);
    entry.path = path.resolve(newRoot);
    entry.name = path.basename(newRoot);
    this.settings.save();
    const lib = await this.openLib(id, entry.path);
    lib.scan();
    return { ...entry };
  }

  listLibraries() {
    return this.settings.get().libraries.map(l => ({ ...l, connected: this.libs.has(l.id) }));
  }
}

module.exports = Manager;
