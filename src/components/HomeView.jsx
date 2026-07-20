import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import ScrollPane from './ScrollPane.jsx';
import { artUrl } from '../api.js';
import { tt } from '../i18n.js';

const ROWS_PER_PAGE = 8;
const HOME_GRID_GAP = 30;
const HOME_GRID_PADDING = 68;
const HOME_MAX_COLUMNS = 20;
const HOME_MIN_CELL = 76;
const HOME_MAX_CELL = 140;
let pageSeq = 1;

// Seeded PRNG. Pages are seeded from a per-mount random base + their ordinal,
// so each time Home opens the mosaic is freshly randomized, yet within one
// session a width change (e.g. collapsing the sidebar) re-tiles to the SAME
// albums instead of reshuffling.
function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Pack one page as a PERFECT rectangle (cols × ROWS_PER_PAGE): greedy top-left
 * fill with random square spans, so there is never a hole regardless of
 * window size. Albums cycle (reshuffled per page) to fill every cell.
 */
function makePage(albums, cols, ordinal, base) {
  const rnd = mulberry32((base ^ Math.imul(ordinal + 1, 0x9e3779b1)) >>> 0);
  const rows = ROWS_PER_PAGE;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(false));
  const deck = shuffled(albums, rnd);
  let ai = 0;
  const nextAlbum = () => deck[ai++ % deck.length];
  const fits = (r, c, s) => {
    if (r + s > rows || c + s > cols) return false;
    for (let dr = 0; dr < s; dr++) for (let dc = 0; dc < s; dc++) {
      if (grid[r + dr][c + dc]) return false;
    }
    return true;
  };
  const tiles = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c]) continue;
      const choices = [1];
      if (fits(r, c, 2)) choices.push(2, 2, 2);
      if (fits(r, c, 3)) choices.push(3);
      const s = choices[Math.floor(rnd() * choices.length)];
      for (let dr = 0; dr < s; dr++) for (let dc = 0; dc < s; dc++) grid[r + dr][c + dc] = true;
      tiles.push({ a: nextAlbum(), span: s, col: c + 1, row: r + 1, seed: rnd() * Math.PI * 2 });
    }
  }
  return { id: pageSeq++, ordinal, tiles };
}

/**
 * Home: endless, scrollbar-less, hole-free mosaic with jellyfish physics.
 * Columns adapt to the window; every page is a solid rectangle; pages append
 * ahead of you and are trimmed silently far behind (scroll compensated).
 */
export default function HomeView({ albums, artVersion, onOpen, onMenu }) {
  const withArt = useMemo(() => albums.filter(a => a.artkey), [albums]);
  const [cols, setCols] = useState(8);
  const [rowSize, setRowSize] = useState(HOME_MIN_CELL);
  const [pages, setPages] = useState([]);
  const scrollerRef = useRef(null);
  const hoverArtRef = useRef(null);
  const pageRefs = useRef(new Map());
  const springs = useRef(new Map());
  const state = useRef({ mx: -9999, my: -9999, hoverEl: null, overlayEl: null, pendingAdjust: 0 });
  const ord = useRef(0); // next page ordinal (stable seed source)
  const seedBase = useRef((Math.random() * 0x100000000) >>> 0); // new random each mount

  // columns follow the container width (rebuild = no holes after resize)
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.max(0, el.clientWidth - HOME_GRID_PADDING);
      const c = Math.max(4, Math.min(HOME_MAX_COLUMNS, Math.round(w / 106)));
      const available = Math.max(0, w - HOME_GRID_GAP * (c - 1));
      const cell = Math.max(HOME_MIN_CELL, Math.min(HOME_MAX_CELL, Math.floor(available / c)));
      setCols(prev => (prev === c ? prev : c));
      setRowSize(prev => (prev === cell ? prev : cell));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // reset stream when the library or column count changes
  useEffect(() => {
    springs.current.clear();
    pageRefs.current.clear();
    ord.current = 0;
    setPages(withArt.length ? [makePage(withArt, cols, ord.current++, seedBase.current)] : []);
  }, [withArt.length, cols]); // eslint-disable-line

  const grow = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !withArt.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight * 1.5) {
      setPages(p => [...p, makePage(withArt, cols, ord.current++, seedBase.current)]);
    }
  }, [withArt, cols]);

  const onScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !withArt.length) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight * 1.5) {
      setPages(p => [...p, makePage(withArt, cols, ord.current++, seedBase.current)]);
      return;
    }
    // silent trim far above the viewport — position compensated, no jump
    setPages(prev => {
      let removed = 0, removedH = 0;
      for (const pg of prev) {
        const node = pageRefs.current.get(pg.id);
        if (!node) break;
        if (node.offsetTop + node.offsetHeight < el.scrollTop - el.clientHeight) {
          removed++;
          removedH += node.offsetHeight;
        } else break;
      }
      if (!removed) return prev;
      state.current.pendingAdjust = removedH;
      for (const pg of prev.slice(0, removed)) pageRefs.current.delete(pg.id);
      const next = prev.slice(removed);
      return next.length ? next : [makePage(withArt, cols, ord.current++, seedBase.current)];
    });
  }, [withArt, cols]);

  // after every layout: apply trim compensation, then keep filling until the
  // stream is comfortably taller than the window (works in fullscreen too)
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (state.current.pendingAdjust && el) {
      el.scrollTop = Math.max(0, el.scrollTop - state.current.pendingAdjust);
      state.current.pendingAdjust = 0;
    }
    if (el && withArt.length && pages.length && pages.length < 20 &&
        el.scrollHeight < el.clientHeight * 2.2) {
      setPages(p => [...p, makePage(withArt, cols, ord.current++, seedBase.current)]);
    }
  }, [pages, withArt.length, cols]); // eslint-disable-line

  // ---- jellyfish spring physics ----
  useEffect(() => {
    let running = true;
    let raf = 0;
    const updateHoverArt = tile => {
      const st = state.current;
      const overlay = hoverArtRef.current;
      const image = tile && tile.querySelector('img');
      if (!overlay || !image) {
        if (st.overlayEl) st.overlayEl.classList.remove('hover-ported');
        st.overlayEl = null;
        if (overlay) overlay.style.display = 'none';
        return;
      }
      const rect = image.getBoundingClientRect();
      if (st.overlayEl !== tile) {
        if (st.overlayEl) st.overlayEl.classList.remove('hover-ported');
        st.overlayEl = tile;
        tile.classList.add('hover-ported');
      }
      const src = image.currentSrc || image.src;
      if (overlay.src !== src) overlay.src = src;
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.display = 'block';
    };
    const tick = () => {
      if (!running) return;
      const sc = scrollerRef.current;
      const st = state.current;
      if (sc) {
        const t = performance.now() / 1000;
        const scTop = sc.getBoundingClientRect().top;
        let overlayTile = null;
        const nodes = sc.querySelectorAll('.home-tile');
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const key = n.dataset.key;
          let sp = springs.current.get(key);
          if (!sp) { sp = { x: 0, y: 0, vx: 0, vy: 0 }; springs.current.set(key, sp); }
          const previousY = sp.y;
          const r = n.getBoundingClientRect();
          if (r.bottom < -120 || r.top > window.innerHeight + 120) continue;
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const seed = parseFloat(n.dataset.seed) || 0;

          let tx = Math.sin(t * 0.32 + seed) * 4;
          let ty = Math.cos(t * 0.27 + seed * 1.7) * 4;

          let k = 0.012, damp = 0.93;
          const hovered = st.hoverEl === n;
          if (hovered) {
            const fx = Math.max(-16, Math.min(16, (st.mx - cx) * 0.35));
            const fy = Math.max(-16, Math.min(16, (st.my - cy) * 0.35));
            tx += fx; ty += fy;
            k = 0.07; damp = 0.84;
          } else {
            let dx = cx - st.mx, dy = cy - st.my;
            const dist = Math.hypot(dx, dy) || 1;
            const push = Math.max(0, 1 - dist / 300) * 22;
            tx += (dx / dist) * push;
            ty += (dy / dist) * push;
          }
          sp.vx = (sp.vx + (tx - sp.x) * k) * damp;
          sp.vy = (sp.vy + (ty - sp.y) * k) * damp;
          sp.x += sp.vx;
          sp.y += sp.vy;
          n.style.transform = `translate(${sp.x.toFixed(2)}px, ${sp.y.toFixed(2)}px)`;
          const nextTop = r.top + sp.y - previousY;
          const atBannerEdge = nextTop >= scTop - 32 && nextTop <= scTop + 18;
          if (hovered && atBannerEdge && n.dataset.firstRow === '1') overlayTile = n;
        }
        updateHoverArt(overlayTile);
      } else {
        updateHoverArt(null);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { running = false; cancelAnimationFrame(raf); updateHoverArt(null); };
  }, []);

  const trackMouse = e => {
    const st = state.current;
    st.mx = e.clientX; st.my = e.clientY;
    const el = e.target.closest && e.target.closest('.home-tile');
    st.hoverEl = el || null;
  };

  return (
    <ScrollPane className="home-scroll" innerRef={scrollerRef} onScroll={onScroll} hideBar>
      <div className="home-pages"
        onMouseMove={trackMouse}
        onMouseLeave={() => { state.current.mx = -9999; state.current.my = -9999; state.current.hoverEl = null; }}>
        {pages.map(pg => (
          <div key={pg.id} className="home-grid" style={{ '--hcols': cols, '--hrow': `${rowSize}px` }}
            ref={node => { if (node) pageRefs.current.set(pg.id, node); }}>
            {pg.tiles.map(({ a, span, col, row, seed }, i) => (
              <div key={pg.id + '-' + i} data-key={pg.id + '-' + i} data-seed={seed}
                data-first-row={row === 1 ? '1' : undefined}
                className="home-tile"
                style={{
                  gridColumn: `${col} / span ${span}`,
                  gridRow: `${row} / span ${span}`
                }}
                title={a.album + ' — ' + a.artist}
                onClick={() => onOpen(a)}
                onContextMenu={e => { e.preventDefault(); onMenu(e, a); }}>
                {/* real <img>, not a background: rectangular art keeps its own
                    shape, and the rounded corners/shadow sit on the ART itself
                    — no dead space inside the tile box */}
                <img src={artUrl({ libId: a.libId, artkey: a.artkey }, artVersion)}
                  alt="" loading="lazy" draggable={false} />
              </div>
            ))}
          </div>
        ))}
        {!withArt.length &&
          <div className="empty" style={{ minHeight: 300 }}>
            <h2>{tt('앨범 아트가 아직 없습니다', 'No album art yet')}</h2>
          </div>}
      </div>
      {createPortal(<img ref={hoverArtRef} className="home-hover-art" alt="" draggable={false} />, document.body)}
    </ScrollPane>
  );
}
