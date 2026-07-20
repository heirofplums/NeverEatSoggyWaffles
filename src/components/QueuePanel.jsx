import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { tt } from '../i18n.js';
import { artUrl, fmtTime, keyOf, api } from '../api.js';
import { IconVol2 } from './icons.jsx';

/**
 * Right side panel: 재생 대기 (session-only up-next queue) and 재생 기록
 * (persistent listening history with its own right-click options).
 */
// Animates row list changes. Up Next: a prefix removal (jumping forward)
// collapses the played rows so the rest slide up. History: clearing fades all
// rows out together, and a song replayed from the list slides (FLIP) up to the
// top. Genuinely new top rows fade in.
function useAnimatedRows(items, keyFn, opts = {}) {
  const { growTop = false, leaveClass = 'leaving', flip = false, containerRef } = opts;
  const [rows, setRows] = useState(() => items.map(it => ({ key: keyFn(it), item: it, cls: '' })));
  const timers = useRef(new Map());
  const prevPos = useRef(new Map());
  const isLeaving = c => c === 'leaving' || c === 'leaving-fade';
  useEffect(() => {
    const next = items.map(it => ({ key: keyFn(it), item: it }));
    const nextKeys = new Set(next.map(n => n.key));
    setRows(prev => {
      const stillLeaving = prev.filter(r => isLeaving(r.cls));
      const alive = prev.filter(r => !isLeaving(r.cls));
      const aliveKeys = new Set(alive.map(r => r.key));
      let frontCount = 0;
      for (const r of alive) { if (!nextKeys.has(r.key)) frontCount++; else break; }
      const removedTotal = alive.filter(r => !nextKeys.has(r.key)).length;
      const leaving = (removedTotal > 0 && frontCount === removedTotal)
        ? alive.slice(0, frontCount).map(r => ({ ...r, cls: leaveClass }))
        : [];
      leaving.forEach(r => {
        if (timers.current.has(r.key)) return;
        const id = setTimeout(() => {
          timers.current.delete(r.key);
          setRows(cur => cur.filter(x => !(x.key === r.key && isLeaving(x.cls))));
        }, 340);
        timers.current.set(r.key, id);
      });
      const leaveKeys = new Set([...stillLeaving, ...leaving].map(r => r.key));
      const built = next
        .filter(n => !leaveKeys.has(n.key))
        .map(n => ({ key: n.key, item: n.item, cls: '' }));
      if (growTop && !leaving.length && built.length && (alive.length === 0 || alive[0].key !== built[0].key)) {
        built[0] = { ...built[0], cls: 'entering' };
      }
      return [...stillLeaving, ...leaving, ...built];
    });
  }, [items]); // eslint-disable-line
  useEffect(() => {
    const entering = rows.filter(r => r.cls === 'entering').map(r => r.key);
    if (!entering.length) return;
    const id = setTimeout(() => setRows(cur =>
      cur.map(r => entering.includes(r.key) ? { ...r, cls: '' } : r)), 360);
    return () => clearTimeout(id);
  }, [rows]);
  useLayoutEffect(() => {
    if (!flip || !containerRef || !containerRef.current) return;
    const el = containerRef.current;
    const newPos = new Map();
    for (const child of el.children) {
      const k = child.getAttribute('data-key');
      if (k) newPos.set(k, child.getBoundingClientRect().top);
    }
    for (const child of el.children) {
      const k = child.getAttribute('data-key');
      const was = prevPos.current.get(k), now = newPos.get(k);
      if (was != null && now != null && Math.abs(was - now) > 0.5) {
        child.style.transition = 'none';
        child.style.transform = `translateY(${was - now}px)`;
        requestAnimationFrame(() => {
          child.style.transition = 'transform 0.34s cubic-bezier(0.3, 0.9, 0.3, 1)';
          child.style.transform = '';
        });
      }
    }
    prevPos.current = newPos;
  }, [rows]); // eslint-disable-line
  return rows;
}

export function QueuePanel({
  upNext, index, currentKey, artVersion,
  onJump, onQueueRemove,
  history, onHistoryPlay, onHistoryRemove, onHistoryClear,
  openMenu
}) {
  const [tab, setTab] = useState('next');
  const nextListRef = useRef(null);
  const histListRef = useRef(null);
  const nextRows = useAnimatedRows(upNext, e => keyOf(e.t) + ':' + e.qi, { leaveClass: 'leaving', containerRef: nextListRef });
  const histRows = useAnimatedRows(history, t => keyOf(t), { growTop: true, leaveClass: 'leaving-fade' });

  const row = (t, opts) => {
    const isCurrent = currentKey === keyOf(t);
    return (
      <div key={opts.key} data-key={opts.key}
        className={'sp-row' + (isCurrent ? ' cur' : '') + (opts.cls ? ' ' + opts.cls : '')}
        onDoubleClick={opts.onPlay}
        onContextMenu={e => { e.preventDefault(); openMenu(e, opts.menu); }}>
        <div className="thumb" style={artUrl(t, artVersion)
          ? { backgroundImage: `url("${artUrl(t, artVersion)}")` } : {}}>
          {isCurrent && <span className="thumb-playing"><IconVol2 size={13} /></span>}
        </div>
        <div className="sp-meta">
          <div className="sp-title" title={t.title}>{t.title}</div>
          <div className="sp-sub" title={t.artist || ''}>{t.artist || '—'}</div>
        </div>
        <span className="sp-time">{fmtTime(t.duration)}</span>
      </div>
    );
  };

  return (
    <>
      <div className="sp-tabs">
        <button className={'sp-tab' + (tab === 'next' ? ' on' : '')} onClick={() => setTab('next')}>
          {tt('재생 대기', 'Up Next')}
        </button>
        <button className={'sp-tab' + (tab === 'history' ? ' on' : '')} onClick={() => setTab('history')}>
          {tt('재생 기록', 'History')}
        </button>
      </div>

      {tab === 'next' ? (
        nextRows.length ? (
          <div className="sp-list" ref={nextListRef}>
            {nextRows.map(r => {
              const { t, qi, wrap } = r.item;
              const menu = [{ label: tt('지금 재생', 'Play Now'), onClick: () => onJump(qi) }];
              if (!wrap && qi > index) {
                menu.push({ label: tt('대기열에서 제거', 'Remove from Queue'), onClick: () => onQueueRemove(qi) });
              }
              return row(t, { key: r.key, cls: r.cls, onPlay: () => onJump(qi), menu });
            })}
          </div>
        ) : <div className="sp-empty">{tt('재생할 노래가 없습니다.', 'No songs up next.')}</div>
      ) : (
        histRows.length ? (
          <div className="sp-list" ref={histListRef}>
            {histRows.map(r => {
              const t = r.item; const i = history.indexOf(t);
              return row(t, {
                key: r.key, cls: r.cls,
                onPlay: () => onHistoryPlay(t),
                menu: [
                  { label: tt('재생', 'Play'), onClick: () => onHistoryPlay(t) },
                  { sep: true },
                  { label: tt('기록에서 제거', 'Erase from History'), onClick: () => onHistoryRemove(i) },
                  { label: tt('모든 기록 지우기', 'Clear All History'), danger: true, onClick: onHistoryClear }
                ]
              });
            })}
          </div>
        ) : <div className="sp-empty">{tt('재생 기록이 없습니다.', 'No listening history.')}</div>
      )}
    </>
  );
}

/** Lyrics panel: shows the current track's embedded lyrics. */
export function LyricsPane({ current }) {
  const [lyrics, setLyrics] = useState(null);

  useEffect(() => {
    let alive = true;
    setLyrics(null);
    if (!current) return;
    api.trackDetail(current.libId, current.id)
      .then(d => { if (alive) setLyrics((d && d.lyrics) || ''); })
      .catch(() => { if (alive) setLyrics(''); });
    return () => { alive = false; };
  }, [current && keyOf(current)]); // eslint-disable-line

  if (!current) return (
    <>
      <div className="sp-tabs-spacer" aria-hidden="true" />
      <div className="sp-empty">{tt('재생 중인 곡이 없습니다.', 'Nothing is playing.')}</div>
    </>
  );
  if (lyrics === null) return <div className="sp-empty">…</div>;
  return (
    <>
      <div className="sp-head">
        <div className="sp-title" title={current.title}>{current.title}</div>
        <div className="sp-sub">{current.artist || ''}</div>
      </div>
      {lyrics ? <div className="lyrics-box">{lyrics}</div>
        : <div className="sp-empty" style={{ flexDirection: 'column', gap: '4px' }}>
            <div>{tt('가사가 없습니다.', 'No lyrics.')}</div>
            <div style={{ opacity: 0.7 }}>{tt('상상력을 발휘해 보세요', 'Use your imagination')}</div>
          </div>}
    </>
  );
}
