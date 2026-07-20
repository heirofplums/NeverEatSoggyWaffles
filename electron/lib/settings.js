// App-level (PC-specific) settings: theme, backup toggle, registered library folders.
// Stored in the OS app-data dir — deliberately separate from per-library .musiclib data.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const UI_SCALES = new Set([100, 110, 125, 150]);
const normalizeUiScale = value => UI_SCALES.has(Number(value)) ? Number(value) : 100;

const DEFAULTS = {
  theme: 'system',
  language: 'en',
  languageExplicit: false,
  uiScale: 100,
  audioDevice: 'auto',
  combineVolEq: false,
  soundRegulator: false,
  ffSpeed: 2,
  playSpeed: 1,
  accent: '#fa233b',
  accent2: '#fa233b',          // secondary colour for two-tone schemes
  accentFlip: false,           // single colour re-press: alternate top-bar style
  backupBeforeEdit: true,
  libraries: [],
  // which sections appear in the sidebar (user-customizable)
  sidebar: { home: true, recent: true, artists: true, albums: true, songs: true, genres: false, playlists: true }
};

class Settings {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'app-settings.json');
    let saved = {};
    try {
      saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      saved = {};
    }
    this.data = { ...DEFAULTS, ...saved };
    this.data.uiScale = normalizeUiScale(this.data.uiScale);
    if (this.data.language === 'ko' && !saved.languageExplicit) {
      this.data.language = 'en';
    }
  }
  get() { return this.data; }
  set(patch) {
    for (const k of Object.keys(patch)) {
      if (k in DEFAULTS) {
        this.data[k] = k === 'uiScale' ? normalizeUiScale(patch[k]) : patch[k];
        if (k === 'language') this.data.languageExplicit = true;
      }
    }
    this.save();
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
}

module.exports = Settings;
