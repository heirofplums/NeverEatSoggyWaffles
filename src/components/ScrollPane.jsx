import React, { useRef, useState, useEffect, useCallback } from 'react';

/**
 * Scroll container with a custom overlay scrollbar: thin by default, thicker on
 * hover, and stretches longer (top & bottom) while being dragged. The rail only
 * tints when the rail itself is hovered.
 */
export default function ScrollPane({ className = '', children, innerRef, onScroll, smoothThumb = false, hideBar = false }) {
  const ref = useRef(null);
  const [bar, setBar] = useState({ top: 0, h: 0, visible: false });
  const [pressed, setPressed] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 1) {
      setBar(b => (b.visible ? { top: 0, h: 0, ch: clientHeight, visible: false } : b));
      return;
    }
    const h = Math.max(34, (clientHeight * clientHeight) / scrollHeight);
    const top = (clientHeight - h) * (scrollTop / (scrollHeight - clientHeight));
    setBar({ top, h, ch: clientHeight, visible: true });
  }, []);

  useEffect(() => {
    update();
    const ro = new ResizeObserver(update);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [update, children]);

  const setRefs = node => {
    ref.current = node;
    if (innerRef) {
      if (typeof innerRef === 'function') innerRef(node);
      else innerRef.current = node;
    }
  };

  const thumbDown = e => {
    e.preventDefault();
    e.stopPropagation();
    setPressed(true);
    const el = ref.current;
    const startY = e.clientY;
    const startTop = el.scrollTop;
    const barH = bar.h;
    const mv = ev => {
      const ratio = (el.scrollHeight - el.clientHeight) / Math.max(1, el.clientHeight - barH);
      el.scrollTop = startTop + (ev.clientY - startY) * ratio;
    };
    const up = () => {
      setPressed(false);
      document.removeEventListener('mousemove', mv);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', mv);
    document.addEventListener('mouseup', up);
  };

  const trackDown = e => {
    if (e.target !== e.currentTarget) return;
    const el = ref.current;
    const rect = e.currentTarget.getBoundingClientRect();
    el.scrollTop = ((e.clientY - rect.top) / rect.height) * (el.scrollHeight - el.clientHeight);
  };

  return (
    <div className="scrollwrap">
      <div className={className + ' no-native-scroll'} ref={setRefs}
        onScroll={e => { update(); onScroll && onScroll(e); }}>
        {children}
      </div>
      {bar.visible && !hideBar && (
        <div className="osb-track" onMouseDown={trackDown}>
          <div className={'osb-thumb' + (pressed ? ' pressed' : '') + (smoothThumb && !pressed ? ' smooth' : '')}
            style={{
              top: bar.top,
              height: bar.h,
              // never stretch past an edge the thumb is already touching
              transformOrigin: bar.top <= 3 ? 'center top'
                : (bar.top + bar.h >= (bar.ch || 0) - 3 ? 'center bottom' : 'center')
            }}
            onMouseDown={thumbDown} />
        </div>
      )}
    </div>
  );
}
