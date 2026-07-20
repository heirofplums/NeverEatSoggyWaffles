const path = require('path');

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.aiff', '.aif', '.wma']);

/** Absolute path -> library-relative path with forward slashes (portable form). */
function toRel(root, abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

/** Library-relative (forward-slash) path -> absolute path for this OS. */
function toAbs(root, rel) {
  return path.join(root, ...rel.split('/'));
}

function isAudio(p) {
  return AUDIO_EXTS.has(path.extname(p).toLowerCase());
}

module.exports = { toRel, toAbs, isAudio, AUDIO_EXTS };
