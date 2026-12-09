import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { artKeyUrl } from '../api.js';
import { tt } from '../i18n.js';
import {
  IconClock, IconMic, IconDisc, IconNote, IconHash, IconGear,
  IconMore, IconChevronR, IconChevronD, IconQueue, IconHome
} from './icons.jsx';

const collapsedInit = () => {
  try { return JSON.parse(localStorage.getItem('hy-collapsed') || '{}'); } catch { return {}; }
};

/** Playlist collage thumbnail (up to 4 album arts in a 2x2 grid). */
export function Collage({ libId, arts = [], size = 22, artVersion }) {
  const urls = arts.map(k => artKeyUrl(libId, k, artVersion));
  return (
    <div className="collage" style={{ width: size, height: size }}>
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="collage-cell"
          style={urls[i] ? { backgroundImage: `url("${urls[i]}")` } : {}} />
      ))}
    </div>
  );
}

/** Collapsible sidebar section (module-level so it never remounts mid-click). */
function Section({ id, title, extra, collapsed, onToggle, children }) {
  return (
    <>
      <div className="side-title"
        onMouseDown={e => { if (e.target.closest('button') || e.target.closest('.side-pop')) return; onToggle(id); }}>
        <span className="side-caret">{collapsed ? <IconChevronR size={12} /> : <IconChevronD size={12} />}</span>
        <span style={{ flex: 1 }}>{title}</span>
        {extra}
      </div>
      {!collapsed && children}
    </>
  );
}

export default function Sidebar({
  view, setView, playlists, genres, sections, onToggleSection,
  onCreatePlaylist, onAddFolder, onOpenSettings, onDropTracks, scan,
  searchSort, mini, onPlaylistMenu, settingsOpen
}) {
  const [dropId, setDropId] = useState(null);
  const [collapsed, setCollapsed] = useState(collapsedInit);
  const [custOpen, setCustOpen] = useState(false);
  const custRef = useRef(null);
  const custMenuRef = useRef(null);
  const [custBox, setCustBox] = useState(null);
  const previousSections = useRef(sections);

  // Detail views keep their parent section highlighted, so the nav indicator
  // never disappears (e.g. opening an album from the grid still marks Albums).
  const navType = view.type === 'album' ? 'albums' : view.type;

  useEffect(() => {
    if (!custOpen) return;
    const onDown = e => {
      if (!custRef.current?.contains(e.target) && !custMenuRef.current?.contains(e.target)) setCustOpen(false);
    };
    const onKey = e => { if (e.key === 'Escape') setCustOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [custOpen]);

  useLayoutEffect(() => {
    if (!custOpen || mini) return;
    const place = () => {
      const rect = custRef.current.getBoundingClientRect();
      const height = custMenuRef.current?.offsetHeight || 240;
      setCustBox({
        left: Math.max(8, Math.min(rect.right - 180, window.innerWidth - 188)),
        top: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - height - 8))
      });
    };
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [custOpen, sections, mini]);

  // Sliding highlight: track the active nav item's box so a springy pill can
  // glide to it (see .nav-hl). Recomputed whenever the layout/selection changes.
  const scrollRef = useRef(null);
  const [hl, setHl] = useState(null);
  useLayoutEffect(() => {
    const layoutChanged = previousSections.current !== sections;
    previousSections.current = sections;
    const sc = scrollRef.current;
    if (!sc) return;
    const el = sc.querySelector('.side-item.active');
    setHl(previous => {
      if (el) {
        return {
          top: el.offsetTop,
          height: el.offsetHeight,
          visible: true,
          snap: layoutChanged || !previous || previous.visible === false
        };
      }
      return previous ? { ...previous, visible: false, snap: true } : null;
    });
    // `mini` must be a dep: navigating while collapsed can't measure (the full
    // sidebar isn't in the DOM), so re-measure the moment it expands —
    // otherwise the pill sits at a stale position while the active item's
    // text is highlighted somewhere else.
  }, [view, sections, collapsed, playlists, genres, mini]);

  useEffect(() => {
    if (!hl?.snap) return undefined;
    const frame = requestAnimationFrame(() => {
      setHl(previous => previous?.snap ? { ...previous, snap: false } : previous);
    });
    return () => cancelAnimationFrame(frame);
  }, [hl?.snap]);

  const toggle = key => setCollapsed(c => {
    const n = { ...c, [key]: !c[key] };
    try { localStorage.setItem('hy-collapsed', JSON.stringify(n)); } catch {}
    return n;
  });

  // navigation fires on mousedown so a single press always lands, even when an
  // input elsewhere is about to blur and re-render the app
  const item = (icon, label, v, active) => (
    <div key={label} className={'side-item' + (active ? ' active' : '')}
      onMouseDown={() => setView(v)} title={label}>
      <span className="side-ico">{icon}</span>
      <span className="side-label">{label}</span>
    </div>
  );

  // ---- collapsed mode: narrow icon rail ----
  if (mini) {
    const railBtn = (icon, label, v, active) => (
      <button key={label} className={'mini-btn' + (active ? ' active' : '')} title={label}
        onMouseDown={() => setView(v)}>{icon}</button>
    );
    return (
      <div className="sidebar mini">
        <div className="mini-rail">
          {sections.home && railBtn(<IconHome size={20} />, tt('홈', 'Home'), { type: 'home' }, view.type === 'home')}
          {sections.recent && railBtn(<IconClock size={19} />, tt('최근 추가된 항목', 'Recently Added'), { type: 'recent' }, view.type === 'recent')}
          {sections.artists && railBtn(<IconMic size={19} />, tt('아티스트', 'Artists'), { type: 'artists' }, view.type === 'artists')}
          {sections.albums && railBtn(<IconDisc size={19} />, tt('앨범', 'Albums'), { type: 'albums' }, navType === 'albums')}
          {sections.songs && railBtn(<IconNote size={19} />, tt('노래', 'Songs'), { type: 'songs' }, view.type === 'songs')}
          {sections.playlists && (
            <button className={'mini-btn' + (view.type === 'playlist' ? ' active' : '')}
              title={tt('플레이리스트', 'Playlists')}
              onClick={e => onPlaylistMenu && onPlaylistMenu(e)}>
              <IconQueue size={19} />
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button className="mini-btn settings-button" title={tt('설정', 'Settings')} onMouseDown={onOpenSettings}>
            <span className={'gear-ico' + (settingsOpen ? ' open' : '')}><IconGear size={19} /></span>
          </button>
        </div>
      </div>
    );
  }

  const SECTION_DEFS = [
    ['home', tt('홈', 'Home')],
    ['recent', tt('최근 추가된 항목', 'Recently Added')],
    ['artists', tt('아티스트', 'Artists')],
    ['albums', tt('앨범', 'Albums')],
    ['songs', tt('노래', 'Songs')],
    ['genres', tt('장르', 'Genres')],
    ['playlists', tt('플레이리스트', 'Playlists')]
  ];

  return (
    <div className="sidebar">
      <div className="side-search">{searchSort}</div>
      <div className="side-scroll" ref={scrollRef}>
        <div className={'nav-hl' + (hl?.snap ? ' no-motion' : '')} style={hl
          ? { transform: `translateY(${hl.top}px)`, height: hl.height, opacity: hl.visible ? 1 : 0 }
          : { opacity: 0 }} />
        {sections.home && (
          <div className="side-home">
            {item(<IconHome size={18} />, tt('홈', 'Home'), { type: 'home' }, view.type === 'home')}
          </div>
        )}
        <Section id="lib" title={tt('보관함', 'Library')} collapsed={!!collapsed.lib} onToggle={toggle}
          extra={
            <span ref={custRef} style={{ position: 'relative', display: 'inline-flex' }}>
              <button title={tt('표시할 항목', 'Show in sidebar')}
                onMouseDown={e => { e.stopPropagation(); setCustOpen(o => !o); }}>
                <IconMore size={17} />
              </button>
              {custOpen && createPortal(
                <div ref={custMenuRef} className="side-pop" style={{ ...custBox, visibility: custBox ? 'visible' : 'hidden' }}
                  onMouseDown={e => e.stopPropagation()}>
                  <div className="side-pop-title">{tt('표시할 항목', 'Show in sidebar')}</div>
                  {SECTION_DEFS.map(([key, label]) => (
                    <label key={key} className="side-pop-item">
                      <input type="checkbox" checked={!!sections[key]}
                        onChange={() => onToggleSection(key)} />
                      {label}
                    </label>
                  ))}
                </div>, document.body
              )}
            </span>
          }>
          {sections.recent && item(<IconClock size={17} />, tt('최근 추가된 항목', 'Recently Added'), { type: 'recent' }, view.type === 'recent')}
          {sections.artists && item(<IconMic size={17} />, tt('아티스트', 'Artists'), { type: 'artists' }, view.type === 'artists')}
          {sections.albums && item(<IconDisc size={17} />, tt('앨범', 'Albums'), { type: 'albums' }, navType === 'albums')}
          {sections.songs && item(<IconNote size={17} />, tt('노래', 'Songs'), { type: 'songs' }, view.type === 'songs')}
        </Section>

        {sections.genres && genres.length > 0 && (
          <Section id="genres" title={tt('장르', 'Genres')} collapsed={collapsed.genres !== false} onToggle={toggle}>
            {genres.map(([g, n]) => (
              <div key={g}
                className={'side-item' + (view.type === 'genre' && view.genre === g ? ' active' : '')}
                onMouseDown={() => setView({ type: 'genre', genre: g })} title={g}>
                <span className="side-ico"><IconHash size={16} /></span>
                <span className="side-label">{g}</span>
                <span className="cnt">{n}</span>
              </div>
            ))}
          </Section>
        )}

        {sections.playlists && (
          <Section id="pls" title={tt('플레이리스트', 'Playlists')} collapsed={!!collapsed.pls} onToggle={toggle}
            extra={
              <button title={tt('새 플레이리스트', 'New Playlist')}
                onMouseDown={e => { e.stopPropagation(); onCreatePlaylist(); }}>＋</button>
            }>
            {playlists.map(p => {
              const active = view.type === 'playlist' && view.plId === p.id && view.libId === p.libId;
              const dk = p.libId + p.id;
              return (
                <div key={dk} data-playlist-lib={p.libId} data-playlist-id={p.id}
                  className={'side-item' + (active ? ' active' : '') + (dropId === dk ? ' droptarget' : '')}
                  onMouseDown={() => setView({ type: 'playlist', libId: p.libId, plId: p.id })}
                  title={p.name}
                  onDragOver={e => {
                    if ([...e.dataTransfer.types].includes('application/x-hy-tracks')) {
                      e.preventDefault(); setDropId(dk);
                    }
                  }}
                  onDragLeave={() => setDropId(d => (d === dk ? null : d))}
                  onDrop={e => {
                    setDropId(null);
                    const data = e.dataTransfer.getData('application/x-hy-tracks');
                    if (!data) return;
                    e.preventDefault(); e.stopPropagation();
                    try { onDropTracks(p, JSON.parse(data)); } catch {}
                  }}>
                  <Collage libId={p.libId} arts={p.arts} />
                  <span className="side-label">{p.name}</span>
                  <span className="cnt">{p.count}</span>
                </div>
              );
            })}
            {!playlists.length &&
              <div className="side-item" style={{ color: 'var(--sub)' }}>
                <span className="side-label">{tt('플레이리스트 없음', 'No playlists')}</span>
              </div>}
          </Section>
        )}
      </div>

      {scan && scan.active && (
        <div className="scan-progress">
          {tt('스캔 중', 'Scanning')}… {scan.done}/{scan.total}
          <div className="scan-bar"><div style={{ width: (scan.total ? (scan.done / scan.total) * 100 : 0) + '%' }} /></div>
        </div>
      )}
      <div className="side-foot">
        <button className="btn" style={{ flex: 1 }} onClick={onAddFolder}>＋ {tt('폴더 추가', 'Add Folder')}</button>
        <button className="btn settings-button" title={tt('설정', 'Settings')} onClick={onOpenSettings}
          style={{ display: 'inline-flex', alignItems: 'center' }}>
          <span className={'gear-ico' + (settingsOpen ? ' open' : '')}><IconGear /></span></button>
      </div>
    </div>
  );
}
