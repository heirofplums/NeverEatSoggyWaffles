import React, { useRef, useEffect, useLayoutEffect } from 'react';
import { artUrl, displayYear } from '../api.js';
import { tt } from '../i18n.js';
import { IconPlay, IconMore } from './icons.jsx';
import ScrollPane from './ScrollPane.jsx';

// Remembered scroll positions per view (module-level: survives unmounts), so
// going into an album and coming back lands where you left off.
const scrollMemory = new Map();

export default function AlbumsGrid({ albums, artVersion, onOpen, onPlayAlbum, onMenu, sidebarVisible, wiggle = 1, scrollKey }) {
  const gridRef = useRef(null);
  const springs = useRef(new Map());   // card -> { x, y, vx, vy }
  const rafRef = useRef(0);

  // Scroll memory: restore synchronously on mount (useLayoutEffect runs before
  // the entrance-wiggle useEffect, so the springy settle animates the cards
  // that are visible AT the restored position), then keep recording.
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el || !scrollKey) return;
    el.scrollTop = scrollMemory.get(scrollKey) || 0; // no memory yet → top
    const onScroll = () => scrollMemory.set(scrollKey, el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [scrollKey]);

  // Lazy covers — load ahead of the viewport so scrolling stays smooth. No
  // animation on scroll; covers just appear.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const obs = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) {
        const el = e.target;
        const url = el.dataset.art;
        if (url) {
          // decode OFF the paint path: setting the background directly makes
          // the browser decode a burst of covers in one frame (visible jank
          // at fullscreen, where a whole band intersects at once)
          const img = new Image();
          const apply = () => { el.style.backgroundImage = `url("${url}")`; };
          img.src = url;
          if (img.decode) img.decode().then(apply, apply);
          else img.onload = apply;
        }
        obs.unobserve(el);
      }
    }, { root: grid, rootMargin: '900px 0px' });
    grid.querySelectorAll('.album-art[data-art]').forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, [albums, artVersion]);

  // Damped spring that just settles a kick back to rest — runs only while there
  // is something to settle, then stops. The grid is otherwise perfectly still.
  const startLoop = () => {
    if (rafRef.current) return;
    const k = 0.035, damp = 0.91;   // soft, home-like wobble
    const tick = () => {
      const map = springs.current;
      let alive = false;
      for (const [card, sp] of map) {
        if (!card.isConnected) { map.delete(card); continue; }
        sp.vx = (sp.vx - sp.x * k) * damp; sp.x += sp.vx;
        sp.vy = (sp.vy - sp.y * k) * damp; sp.y += sp.vy;
        if (Math.abs(sp.x) < 0.1 && Math.abs(sp.y) < 0.1 && Math.abs(sp.vx) < 0.1 && Math.abs(sp.vy) < 0.1) {
          card.style.transform = '';
          map.delete(card);
        } else {
          alive = true;
          card.style.transform = `translate(${sp.x.toFixed(2)}px, ${sp.y.toFixed(2)}px)`;
        }
      }
      rafRef.current = alive ? requestAnimationFrame(tick) : 0;
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  // Entrance wiggle: when the grid appears (navigating to the tab, Songs→Albums,
  // switching artist…) each visible cover gets a small random kick and wobbles
  // to rest — then stays still. Nothing on scroll or on sidebar toggle.
  useEffect(() => {
    if (wiggle <= 0) return;                 // wiggle disabled (e.g. Artists)
    const grid = gridRef.current;
    if (!grid) return;
    const gr = grid.getBoundingClientRect();
    let any = false;
    grid.querySelectorAll('.album-card').forEach(card => {
      const r = card.getBoundingClientRect();
      if (r.bottom < gr.top - 40 || r.top > gr.bottom + 40) return; // visible only
      const ang = Math.random() * Math.PI * 2;
      const speed = (2 + Math.random() * 1.6) * wiggle;
      springs.current.set(card, { x: 0, y: 0, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed });
      any = true;
    });
    if (any) startLoop();
    // eslint-disable-next-line
  }, [albums]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return (
    <ScrollPane className="albums-grid" innerRef={gridRef}>
      {albums.map(a => {
        const art = artUrl({ libId: a.libId, artkey: a.artkey }, artVersion);
        return (
          <div key={a.libId + a.artkey} className="album-card"
            onClick={() => onOpen(a)}
            onContextMenu={onMenu ? e => { e.preventDefault(); e.stopPropagation(); onMenu(e, a); } : undefined}>
            <div className="album-art" data-art={art || undefined}>
              {!art && '♪'}
              {(onPlayAlbum || onMenu) && (
                <div className="art-overlay">
                  {onPlayAlbum &&
                    <button className="art-btn" title={tt('재생', 'Play')}
                      onClick={e => { e.stopPropagation(); onPlayAlbum(a); }}>
                      <IconPlay size={19} />
                    </button>}
                  {onMenu &&
                    <button className="art-btn" title={tt('더 보기', 'More')}
                      onClick={e => {
                        e.stopPropagation();
                        const r = e.currentTarget.getBoundingClientRect();
                        onMenu({ clientX: r.left, clientY: r.bottom + 4 }, a);
                      }}>
                      <IconMore size={17} />
                    </button>}
                </div>
              )}
            </div>
            <div className="album-name">{a.album}</div>
            <div className="album-sub">{a.artist}{displayYear(a.year) ? ` · ${displayYear(a.year)}` : ''}</div>
          </div>
        );
      })}
      {!albums.length && <div className="empty" style={{ gridColumn: '1/-1' }}><h2>{tt('앨범 없음', 'No albums')}</h2></div>}
    </ScrollPane>
  );
}
