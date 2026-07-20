import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import AlbumsGrid from './AlbumsGrid.jsx';
import SortMenu from './SortMenu.jsx';
import { tt } from '../i18n.js';
import { IconPlay } from './icons.jsx';

export default function ArtistsView({
  tracks, artVersion, onOpenAlbum, onPlay,
  sort, sortFields, onSortChange, cmpName,
  initialArtist, onPlayAlbum, onAlbumMenu, sidebarVisible
}) {
  const artists = useMemo(() => {
    const m = new Map();
    for (const t of tracks) {
      // Artists view lists SONG artists — the album-artist tag is only a
      // fallback when a track has no artist of its own.
      const name = t.artist || t.albumartist || tt('알 수 없는 아티스트', 'Unknown Artist');
      if (!m.has(name)) m.set(name, []);
      m.get(name).push(t);
    }
    const arr = [...m.entries()];
    arr.sort((a, b) => {
      let c = sort && sort.field === 'count' ? a[1].length - b[1].length : cmpName(a[0], b[0]);
      return (sort ? sort.dir : 1) * (c || cmpName(a[0], b[0]));
    });
    return arr;
  }, [tracks, sort, cmpName]);

  const [selName, setSelName] = useState(initialArtist || null);
  React.useEffect(() => { if (initialArtist) setSelName(initialArtist); }, [initialArtist]);
  const active = artists.find(([n]) => n === selName) || artists[0];

  // sliding springy highlight for the selected artist (same as the sidebar)
  const listRef = useRef(null);
  const [hl, setHl] = useState(null);
  useLayoutEffect(() => {
    const el = listRef.current && listRef.current.querySelector('.artist-item.active');
    setHl(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [selName, artists]);

  const albums = useMemo(() => {
    if (!active) return [];
    const m = new Map();
    for (const t of active[1]) {
      if (!m.has(t.artkey)) {
        m.set(t.artkey, {
          artkey: t.artkey, libId: t.libId,
          album: t.album || tt('알 수 없는 앨범', 'Unknown Album'),
          artist: t.albumartist || t.artist || tt('알 수 없는 아티스트', 'Unknown Artist'),
          year: t.year, tracks: []
        });
      }
      m.get(t.artkey).tracks.push(t);
    }
    return [...m.values()].sort((a, b) => (a.year || 0) - (b.year || 0));
  }, [active]);

  return (
    <div className="artists">
      <div className="artist-list" ref={listRef}>
        <div className="artist-hl" style={hl
          ? { transform: `translateY(${hl.top}px)`, height: hl.height, opacity: 1 }
          : { opacity: 0 }} />
        <div className="artist-sort">
          <span style={{ flex: 1, fontSize: 11, color: 'var(--sub)', fontWeight: 600 }}>{tt('아티스트', 'Artists')}</span>
          <SortMenu sort={sort} onChange={onSortChange} fields={sortFields} />
        </div>
        {artists.map(([name, list]) => (
          <div key={name}
            className={'artist-item' + (active && active[0] === name ? ' active' : '')}
            onMouseDown={() => setSelName(name)}>
            <span>{name}</span><span className="cnt">{list.length}</span>
          </div>
        ))}
        {!artists.length && <div className="artist-item">{tt('아티스트 없음', 'No artists')}</div>}
      </div>
      <div className="artist-pane">
        {active && (
          <div className="view-head">
            <h1>{active[0]}</h1>
            <button className="btn primary btn-ico" onClick={() => onPlay(active[1], 0)}>
              <IconPlay size={13} /> {tt('모두 재생', 'Play All')}
            </button>
          </div>
        )}
        <AlbumsGrid albums={albums} artVersion={artVersion} sidebarVisible={sidebarVisible} wiggle={0}
          scrollKey={active ? 'artist:' + active[0] : undefined}
          onOpen={a => onOpenAlbum(a.artkey)}
          onPlayAlbum={onPlayAlbum} onMenu={onAlbumMenu} />
      </div>
    </div>
  );
}
