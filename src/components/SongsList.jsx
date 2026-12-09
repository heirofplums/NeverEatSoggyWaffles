import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import VirtualList from './VirtualList.jsx';
import { keyOf, artUrl, fmtTime, displayYear } from '../api.js';
import { tt } from '../i18n.js';
import { IconMore, IconVol2 } from './icons.jsx';

export default function SongsList({
  tracks, onPlay, onContext, artVersion, playingKey, playingIndex, onDelete,
  showAlbum = true, reorderable = false, onReorder, onDropPlaylist, listKey
}) {
  const [sel, setSel] = useState(() => new Set());
  const anchor = useRef(-1);
  const dragIdx = useRef(null);          // indices being dragged (multi-select aware)
  const [dropLine, setDropLine] = useState(-1);
  const wrapRef = useRef(null);
  const gestureCleanup = useRef(null);
  const suppressClick = useRef(false);
  const [dragPreview, setDragPreview] = useState(null);
  const rowKey = (track, index) => track.plIndex == null
    ? keyOf(track)
    : `${keyOf(track)}:playlist-index:${track.plIndex}`;

  useEffect(() => { setSel(new Set()); anchor.current = -1; }, [tracks]);
  useEffect(() => () => gestureCleanup.current?.(), [tracks, listKey]);

  // pressing anywhere outside the rows — or hitting Esc — clears the selection
  // (context menus and modals don't count — they act ON the selection)
  useEffect(() => {
    if (!sel.size) return;
    const clear = () => { setSel(new Set()); anchor.current = -1; };
    const onDown = e => {
      const t = e.target;
      if (t.closest && (t.closest('.row') || t.closest('.ctx') || t.closest('.modal'))) return;
      clear();
    };
    const onKey = e => {
      if (e.key !== 'Escape') return;
      // let an open menu/modal consume Esc first; clear only when none is up
      if (document.querySelector('.ctx, .modal')) return;
      clear();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [sel.size]);

  // the mouse wheel while a drag is in flight: browsers suppress wheel-driven
  // scrolling of the page during HTML5 drags, so drive the list manually
  useEffect(() => {
    const onWheel = e => {
      if (!dragIdx.current) return;
      const sc = wrapRef.current?.querySelector('.vlist');
      if (sc) sc.scrollTop += e.deltaY;
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  // edge auto-scroll during drag, listened at DOCUMENT level: it keeps
  // scrolling even when the drag goes past the list — anywhere in the window,
  // faster the further past the edge it is
  useEffect(() => {
    const onDocDragOver = e => {
      if (!dragIdx.current) return;
      const sc = wrapRef.current?.querySelector('.vlist');
      if (!sc) return;
      const r = sc.getBoundingClientRect();
      // centre-based: a small calm zone in the middle, then speed grows with
      // how far above/below centre the pointer is (works past the list too)
      const mid = (r.top + r.bottom) / 2;
      const dead = Math.min(110, (r.bottom - r.top) * 0.15);
      const dy = e.clientY - mid;
      if (Math.abs(dy) > dead) {
        const depth = Math.abs(dy) - dead;
        sc.scrollTop += Math.sign(dy) * (2 + Math.min(90, depth * 0.45));
      }
    };
    document.addEventListener('dragover', onDocDragOver);
    return () => document.removeEventListener('dragover', onDocDragOver);
  }, []);

  const selected = () => tracks.filter((t, i) => sel.has(rowKey(t, i)));

  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const list = selected();
      if (list.length && onDelete) { e.preventDefault(); onDelete(list); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const click = (e, i) => {
    if (suppressClick.current) { suppressClick.current = false; return; }
    const k = rowKey(tracks[i], i);
    setSel(prev => {
      const s = new Set(e.ctrlKey || e.metaKey ? prev : []);
      if (e.shiftKey && anchor.current >= 0) {
        const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)];
        for (let j = a; j <= b; j++) s.add(rowKey(tracks[j], j));
      } else {
        if ((e.ctrlKey || e.metaKey) && prev.has(k)) s.delete(k); else s.add(k);
        anchor.current = i;
      }
      return s;
    });
  };

  const openMenu = (e, i, pos) => {
    e.preventDefault();
    e.stopPropagation();
    let list = selected();
    const k = rowKey(tracks[i], i);
    if (!sel.has(k)) {
      setSel(new Set([k]));
      anchor.current = i;
      list = [tracks[i]];
    }
    onContext(pos || e, list, { index: i });
  };

  const moreClick = (e, i) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(e, i, { clientX: r.left, clientY: r.bottom + 4 });
  };

  const dragStart = (e, i) => {
    // dragging a selected row carries the WHOLE selection; otherwise just the row
    let idxs;
    if (sel.has(rowKey(tracks[i], i))) {
      idxs = tracks.map((t, j) => (sel.has(rowKey(t, j)) ? j : -1)).filter(j => j >= 0);
    } else {
      idxs = [i];
    }
    const list = idxs.map(j => tracks[j]);
    e.dataTransfer.setData('application/x-hy-tracks',
      JSON.stringify(list.map(t => ({ libId: t.libId, id: t.id, relpath: t.relpath }))));
    e.dataTransfer.effectAllowed = 'copyMove';
    dragIdx.current = idxs;
  };

  // Native drag-and-drop suppresses wheel events in Chromium. Playlist ordering
  // uses pointer capture so wheel scrolling and virtual rows stay available.
  const reorderDown = (event, index) => {
    if (!reorderable || event.button !== 0 || event.pointerType === 'touch'
      || event.target.closest('button') || event.ctrlKey || event.metaKey || event.shiftKey) return;
    gestureCleanup.current?.();
    suppressClick.current = false;
    const scroller = wrapRef.current.querySelector('.vlist');
    const capture = wrapRef.current;
    const pointerId = event.pointerId;
    const start = { x: event.clientX, y: event.clientY };
    let point = start;
    let active = false;
    let target = null;
    let destination = -1;
    let frame;
    let previousTime;
    const indices = sel.has(rowKey(tracks[index], index))
      ? tracks.flatMap((track, i) => sel.has(rowKey(track, i)) ? [i] : []) : [index];
    const updateTarget = () => {
      const playlist = document.elementFromPoint(point.x, point.y)?.closest('[data-playlist-id]');
      if (target !== playlist) {
        target?.classList.remove('droptarget');
        target = playlist;
        target?.classList.add('droptarget');
      }
      const rect = scroller.getBoundingClientRect();
      const inside = !target && point.x >= rect.left && point.x <= rect.right
        && point.y >= rect.top && point.y <= rect.bottom;
      destination = inside
        ? Math.max(0, Math.min(tracks.length, Math.floor((point.y - rect.top + scroller.scrollTop) / 44))) : -1;
      setDropLine(destination);
    };
    const tick = time => {
      if (active) {
        const rect = scroller.getBoundingClientRect();
        const elapsed = previousTime == null ? 1 : Math.min(2, (time - previousTime) / 16.67);
        if (!target && point.x >= rect.left && point.x <= rect.right) {
          const depth = point.y < rect.top + 48 ? point.y - rect.top - 48
            : point.y > rect.bottom - 48 ? point.y - rect.bottom + 48 : 0;
          if (depth) scroller.scrollTop += Math.sign(depth) * Math.min(18, Math.abs(depth) * 0.3) * elapsed;
        }
        updateTarget();
      }
      previousTime = time;
      frame = requestAnimationFrame(tick);
    };
    const move = e => {
      if (e.pointerId !== pointerId) return;
      point = { x: e.clientX, y: e.clientY };
      if (!active && Math.hypot(point.x - start.x, point.y - start.y) < 5) return;
      if (!active) {
        active = true;
        capture.setPointerCapture(pointerId);
        frame = requestAnimationFrame(tick);
      }
      e.preventDefault();
      setDragPreview({ ...point, title: tracks[index].title, count: indices.length });
      updateTarget();
    };
    const wheel = e => {
      if (!active) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 44 : e.deltaMode === 2 ? scroller.clientHeight : 1;
      scroller.scrollTop += e.deltaY * unit;
      updateTarget();
    };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      target?.classList.remove('droptarget');
      if (capture.hasPointerCapture(pointerId)) capture.releasePointerCapture(pointerId);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      window.removeEventListener('keydown', cancelKey, true);
      window.removeEventListener('wheel', wheel, true);
      gestureCleanup.current = null;
      if (active) suppressClick.current = true;
      setDragPreview(null);
      setDropLine(-1);
    };
    const cancelKey = e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      cleanup();
    };
    const finish = e => {
      if (e.pointerId !== pointerId) return;
      if (active) {
        point = { x: e.clientX, y: e.clientY };
        updateTarget();
        if (target) onDropPlaylist?.(target.dataset, indices.map(i => tracks[i]));
        else if (destination >= 0 && !(indices.length === 1 && indices[0] === destination)) onReorder?.(indices, destination);
      }
      cleanup();
    };
    gestureCleanup.current = cleanup;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
    window.addEventListener('keydown', cancelKey, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: false });
  };


  const doReorder = to => {
    const idxs = dragIdx.current;
    setDropLine(-1);
    dragIdx.current = null;
    if (!idxs || !onReorder) return;
    if (idxs.length === 1 && idxs[0] === to) return;
    onReorder(idxs, to);
  };

  const cls = showAlbum ? '' : ' no-album';

  return (
    <>
      <div className={'songs-header' + cls}>
        <div>{tt('노래', 'Song')}</div><div>{tt('아티스트', 'Artist')}</div>
        {showAlbum && <div>{tt('앨범', 'Album')}</div>}
        <div>{tt('장르', 'Genre')}</div>
        <div className="num">{tt('연도', 'Year')}</div>
        <div className="num">{tt('시간', 'Time')}</div>
        <div />
      </div>
      <div ref={wrapRef}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
        onDragOver={reorderable ? e => {
          if (!dragIdx.current) return;
          e.preventDefault();
          // over the empty space below the rows → drop at the very end
          if (!(e.target.closest && e.target.closest('.row'))) setDropLine(tracks.length);
        } : undefined}
        onDrop={reorderable ? e => { e.preventDefault(); doReorder(tracks.length); } : undefined}
        onDragLeave={reorderable ? () => setDropLine(d => (d === tracks.length ? -1 : d)) : undefined}>
      <VirtualList items={tracks} rowHeight={44} tailPad={reorderable ? 26 : 0} listKey={listKey} render={(t, i) => {
        const isPlaying = Number.isInteger(playingIndex)
          ? playingIndex === i
          : playingKey === keyOf(t);
        return (
        <div
          className={'row' + cls +
            (i % 2 === 1 ? ' odd' : '') +
            (sel.has(rowKey(t, i)) ? ' sel' : '') +
            (isPlaying ? ' playing' : '') +
            (t.missing ? ' missing' : '') +
            (dropLine === i ? ' reorder-line' : '') +
            (dropLine === tracks.length && i === tracks.length - 1 ? ' reorder-line-end' : '')}
          onClick={e => click(e, i)}
          onDoubleClick={() => !t.missing && onPlay(tracks, i)}
          onContextMenu={e => openMenu(e, i)}
          draggable={!reorderable}
          onPointerDown={e => reorderDown(e, i)}
          onDragStart={e => dragStart(e, i)}
          onDragOver={reorderable ? e => {
            if (dragIdx.current) { e.preventDefault(); e.stopPropagation(); setDropLine(i); }
          } : undefined}
          onDragLeave={reorderable ? () => setDropLine(d => (d === i ? -1 : d)) : undefined}
          onDrop={reorderable ? e => {
            e.preventDefault(); e.stopPropagation();
            doReorder(i);
          } : undefined}
          onDragEnd={() => { dragIdx.current = null; setDropLine(-1); }}
        >
          <div className="c-title">
            <div className="thumb" style={artUrl(t, artVersion)
              ? { backgroundImage: `url("${artUrl(t, artVersion)}")` } : {}}>
              {isPlaying && <span className="thumb-playing"><IconVol2 size={13} /></span>}
            </div>
            <span title={t.title}>{t.title}{t.missing ? tt(' (파일 없음)', ' (missing)') : ''}</span>
          </div>
          <div className="c" title={t.artist || ''}>{t.artist || '—'}</div>
          {showAlbum && <div className="c" title={t.album || ''}>{t.album || '—'}</div>}
          <div className="c">{t.genre || ''}</div>
          <div className="c num">{displayYear(t.year)}</div>
          <div className="c num">{fmtTime(t.duration)}</div>
          <button className="row-more" title={tt('더 보기', 'More')} onClick={e => moreClick(e, i)}>
            <IconMore size={15} />
          </button>
        </div>
      );
      }} />
      </div>
      {dragPreview && createPortal(
        <div className="song-drag-preview" style={{ left: dragPreview.x + 14, top: dragPreview.y + 14 }}>
          {dragPreview.title}{dragPreview.count > 1 ? ` (+${dragPreview.count - 1})` : ''}
        </div>, document.body
      )}
    </>
  );
}
