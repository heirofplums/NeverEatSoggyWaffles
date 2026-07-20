// Thin wrapper around sql.js (pure WASM SQLite — no native modules, works on any
// machine without build tools). The database is held in memory and persisted to
// the real .db file on disk with a short debounce after writes.
const fs = require('fs');
const path = require('path');

let SQLPromise = null;
function getSQL() {
  if (!SQLPromise) {
    const initSqlJs = require('sql.js');
    const distDir = path.dirname(require.resolve('sql.js')); // .../sql.js/dist
    SQLPromise = initSqlJs({ locateFile: f => path.join(distDir, f) });
  }
  return SQLPromise;
}

class DB {
  constructor(db, file) {
    this.db = db;
    this.file = file;
    this._timer = null;
  }

  static async open(file) {
    const SQL = await getSQL();
    let db;
    if (fs.existsSync(file)) {
      try {
        db = new SQL.Database(fs.readFileSync(file));
      } catch {
        db = new SQL.Database(); // corrupt file — start fresh
      }
    } else {
      db = new SQL.Database();
    }
    return new DB(db, file);
  }

  run(sql, params = []) {
    this.db.run(sql, params);
    this.scheduleSave();
  }

  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(sql, params = []) {
    return this.all(sql, params)[0] || null;
  }

  scheduleSave() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), 800);
  }

  save() {
    clearTimeout(this._timer);
    this._timer = null;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, Buffer.from(this.db.export()));
  }

  close() {
    try { this.save(); } catch {}
    this.db.close();
  }
}

module.exports = { DB };
