import React, { useRef, useState, useLayoutEffect, useCallback } from 'react';
import ScrollPane from './ScrollPane.jsx';

/** Minimal fixed-row-height virtualized list with the custom overlay scrollbar.
    tailPad adds empty space below the last row (drop-at-end wiggle room). */
export default function VirtualList({ items, rowHeight, render, tailPad = 0, listKey }) {
  const elRef = useRef(null);
  const [range, setRange] = useState([0, 60]);

  const update = useCallback(() => {
    const el = elRef.current;
    if (!el) return;
    const start = Math.max(0, Math.floor(el.scrollTop / rowHeight) - 10);
    const visible = Math.ceil(el.clientHeight / rowHeight) + 20;
    setRange([start, Math.min(items.length, start + visible)]);
  }, [items.length, rowHeight]);

  useLayoutEffect(() => {
    update();
    const ro = new ResizeObserver(update);
    if (elRef.current) ro.observe(elRef.current);
    return () => ro.disconnect();
  }, [update]);

  useLayoutEffect(() => {
    if (elRef.current) elRef.current.scrollTop = 0;
    setRange([0, Math.min(items.length, 60)]);
    update();
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ScrollPane className="vlist" innerRef={elRef} onScroll={update}>
      <div style={{ height: items.length * rowHeight + tailPad, position: 'relative' }}>
        {items.slice(range[0], range[1]).map((item, i) => {
          const idx = range[0] + i;
          return (
            <div key={idx} style={{
              position: 'absolute', top: idx * rowHeight,
              left: 0, right: 0, height: rowHeight
            }}>
              {render(item, idx)}
            </div>
          );
        })}
      </div>
    </ScrollPane>
  );
}
