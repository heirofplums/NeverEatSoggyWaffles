# NeverEatSoggyWaffles

![NeverEatSoggyWaffles home screen](assets/home.png)

**A music player for people who still own their files.**

If the majority of music players with good UIs had **File Bridging** and **Audio Pass-through via device**, this would've never existed.

## Core Function

**Your folder becomes the library.**

All library data (track index, playlists, settings) is stored in a `.musiclib/` folder **inside your music folder itself**, using relative paths

Make sure to add the folder that is highest in the hierarchy to hook it up to file system.

```text
Music/
├── Artist A/
│   └── Album X/
│       └── 01 Track.mp3
└── .musiclib/
    ├── library.db       (SQLite track index)
    ├── playlists.json   (playlists using relative paths)
    └── backups/         (original tag backups)
```

Move the whole music folder to another PC, connect it in NESW, and your playlists and library connect automatically.

## Installing it

For people who don't use GIT and never intend to install GIT, **Go into Releases on the right side.**

You will find a **easy click and install setup.exe** - Download it and comeback once every 6 months or so for new updates.


## Tweaking it

Requires [Node.js](https://nodejs.org) 18+ (22 recommended).

```
cd NeverEatSoggyWaffles
npm install
npm start
```

`npm start` builds the UI and launches the app. To package an installer: `npm run dist`.

No Windows build tools are required. The app uses prebuilt/runtime dependencies, including sql.js for WebAssembly SQLite.

My biggest regret is not writing in C++

## Notes

- Supported formats: mp3, flac, m4a, aac, wav, ogg, opus, aiff, wma (tag-write support varies by format; mp3/flac/m4a are best)
- Enable Backups in Settings if you want to keep original tags intact. This creates duplicate files. (I disable it to keep folders clean)
- Playlists belong to a library folder (they travel with it), so a playlist can only contain tracks from its own folder (Root Folder)
