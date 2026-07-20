import React, { useState, useEffect, useRef } from 'react';
import { IconSort, IconCheck } from './icons.jsx';
import { tt } from '../i18n.js';

/** Sort dropdown (right-aligned): pick a field and a direction; saved per view. */
export default function SortMenu({ sort, onChange, fields }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="sort-menu" ref={ref}>
      <button className={'btn-icon' + (open ? ' on' : '')} title={tt('정렬', 'Sort')}
        onClick={() => setOpen(o => !o)}><IconSort /></button>
      {open && (
        <div className="sort-pop">
          <div className="sort-pop-title">{tt('다음으로 정렬', 'Sort By')}</div>
          {fields.map(f => (
            <div key={f.v} className="sort-opt" onClick={() => onChange({ ...sort, field: f.v })}>
              <span className="sort-check">{sort.field === f.v && <IconCheck size={13} />}</span>
              {f.label}
            </div>
          ))}
          <div className="ctx-sep" />
          <div className="sort-opt" onClick={() => onChange({ ...sort, dir: 1 })}>
            <span className="sort-check">{sort.dir === 1 && <IconCheck size={13} />}</span>
            {tt('오름차순', 'Ascending')}
          </div>
          <div className="sort-opt" onClick={() => onChange({ ...sort, dir: -1 })}>
            <span className="sort-check">{sort.dir === -1 && <IconCheck size={13} />}</span>
            {tt('내림차순', 'Descending')}
          </div>
        </div>
      )}
    </div>
  );
}
