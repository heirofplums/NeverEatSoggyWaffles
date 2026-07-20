// Physical tag writing via node-taglib-sharp (pure JS TagLib# port — no native deps,
// no network). Handles single-track edits, album-level cascade, batch edits, and
// embedded album art. Optionally backs up each file before the first edit of the day.
const fs = require('fs');
const path = require('path');
const { File, Picture, PictureType, ByteVector } = require('node-taglib-sharp');
const { toAbs } = require('./paths');

function backupFile(lib, rel) {
  const day = new Date().toISOString().slice(0, 10);
  const dest = path.join(lib.backupsDir, day, ...rel.split('/'));
  if (fs.existsSync(dest)) return; // keep the first backup of the day
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(toAbs(lib.root, rel), dest);
}

/** Write the given fields into the file's real tags on disk. */
function writeFileTags(lib, row, fields, backup, art) {
  const abs = toAbs(lib.root, row.relpath);
  if (backup) { try { backupFile(lib, row.relpath); } catch (e) { console.error('backup failed', e.message); } }
  const f = File.createFromPath(abs);
  try {
    const t = f.tag;
    if ('title' in fields) t.title = fields.title || '';
    if ('artist' in fields) t.performers = fields.artist ? [fields.artist] : [];
    if ('album' in fields) t.album = fields.album || '';
    if ('albumartist' in fields) t.albumArtists = fields.albumartist ? [fields.albumartist] : [];
    if ('genre' in fields) t.genres = fields.genre ? [fields.genre] : [];
    if ('year' in fields) t.year = Math.max(0, parseInt(fields.year, 10) || 0);
    if ('tracknum' in fields) t.track = Math.max(0, parseInt(fields.tracknum, 10) || 0);
    if ('discnum' in fields) t.disc = Math.max(0, parseInt(fields.discnum, 10) || 0);
    if ('lyrics' in fields) t.lyrics = fields.lyrics || '';
    // extended metadata
    if ('composer' in fields) t.composers = fields.composer ? [fields.composer] : [];
    if ('conductor' in fields) t.conductor = fields.conductor || '';
    if ('comment' in fields) t.comment = fields.comment || '';
    if ('copyright' in fields) t.copyright = fields.copyright || '';
    if ('bpm' in fields) t.beatsPerMinute = Math.max(0, parseInt(fields.bpm, 10) || 0);
    if ('grouping' in fields) t.grouping = fields.grouping || '';
    if ('subtitle' in fields) t.subtitle = fields.subtitle || '';
    if ('publisher' in fields) t.publisher = fields.publisher || '';
    if ('isrc' in fields) t.isrc = fields.isrc || '';
    if ('remixedBy' in fields) t.remixedBy = fields.remixedBy || '';
    if ('initialKey' in fields) t.initialKey = fields.initialKey || '';
    if ('trackCount' in fields) t.trackCount = Math.max(0, parseInt(fields.trackCount, 10) || 0);
    if ('discCount' in fields) t.discCount = Math.max(0, parseInt(fields.discCount, 10) || 0);
    if (art) {
      const pic = Picture.fromData(ByteVector.fromByteArray(art.buffer));
      pic.type = PictureType.FrontCover;
      if (art.mime) pic.mimeType = art.mime;
      t.pictures = [pic];
    }
    f.save();
  } finally {
    f.dispose();
  }
}

function numify(fields) {
  const out = { ...fields };
  for (const k of ['year', 'tracknum', 'discnum']) {
    if (k in out) out[k] = out[k] === '' || out[k] == null ? null : parseInt(out[k], 10) || null;
  }
  return out;
}

function writeTrack(lib, id, fields, backup) {
  const row = lib.getTrack(id);
  if (!row) throw new Error('Track not found');
  const art = fields.artDataBase64
    ? { buffer: Buffer.from(fields.artDataBase64, 'base64'), mime: fields.artMime }
    : null;
  const clean = { ...fields };
  delete clean.artDataBase64; delete clean.artMime;
  writeFileTags(lib, row, clean, backup, art);
  const dbFields = numify(clean);
  delete dbFields.lyrics; // lyrics live in the file only
  lib.updateRow(id, dbFields);
  if (art) {
    const updated = lib.getTrack(id);
    lib.replaceArtCache(updated.artkey, art.buffer, art.mime);
  }
  lib.db.save();
  lib.emit('lib:changed', { libId: lib.id });
}

/** Album-level edit: cascade the fields (and optional art) into every track of the album. */
function writeAlbum(lib, artkey, fields, backup) {
  const rows = lib.db.all('SELECT * FROM tracks WHERE artkey=?', [artkey]);
  if (!rows.length) throw new Error('Album not found');
  const art = fields.artDataBase64
    ? { buffer: Buffer.from(fields.artDataBase64, 'base64'), mime: fields.artMime }
    : null;
  const clean = { ...fields };
  delete clean.artDataBase64; delete clean.artMime;
  const errors = [];
  for (const row of rows) {
    try {
      writeFileTags(lib, row, clean, backup, art);
      lib.updateRow(row.id, numify(clean));
    } catch (e) {
      errors.push(row.relpath + ': ' + e.message);
    }
  }
  // artkey may have changed if the album / album-artist was renamed —
  // report the new key so the UI can keep following the album
  const after = lib.getTrack(rows[0].id);
  const newArtkey = (after && after.artkey) || artkey;
  if (art && after) lib.replaceArtCache(newArtkey, art.buffer, art.mime);
  lib.db.save();
  lib.emit('lib:changed', { libId: lib.id });
  return { updated: rows.length - errors.length, errors, artkey: newArtkey };
}

/** Multi-select batch edit: apply shared fields to each selected track. */
function writeBatch(lib, ids, fields, backup) {
  const errors = [];
  for (const id of ids) {
    const row = lib.getTrack(id);
    if (!row) continue;
    try {
      writeFileTags(lib, row, fields, backup, null);
      lib.updateRow(id, numify(fields));
    } catch (e) {
      errors.push(row.relpath + ': ' + e.message);
    }
  }
  lib.db.save();
  lib.emit('lib:changed', { libId: lib.id });
  return { updated: ids.length - errors.length, errors };
}

/** Full tag read (via taglib, same lib we write with) for the Get Info dialog. */
function readFullTags(lib, id) {
  const row = lib.getTrack(id);
  if (!row) return null;
  const abs = toAbs(lib.root, row.relpath);
  const f = File.createFromPath(abs);
  try {
    const t = f.tag;
    return {
      ...row,
      lyrics: t.lyrics || '',
      composer: (t.composers || [])[0] || '',
      conductor: t.conductor || '',
      comment: t.comment || '',
      copyright: t.copyright || '',
      bpm: t.beatsPerMinute || '',
      grouping: t.grouping || '',
      subtitle: t.subtitle || '',
      publisher: t.publisher || '',
      isrc: t.isrc || '',
      remixedBy: t.remixedBy || '',
      initialKey: t.initialKey || '',
      trackCount: t.trackCount || '',
      discCount: t.discCount || ''
    };
  } finally {
    f.dispose();
  }
}

module.exports = { writeTrack, writeAlbum, writeBatch, readFullTags };
