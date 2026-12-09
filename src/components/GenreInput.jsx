import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconChevronD } from './icons.jsx';
import { searchKey } from '../search.js';
import { tt } from '../i18n.js';

const readOptions = () => Array.from(document.getElementById('dl-genre')?.options || [], option => option.value);

export default function GenreInput({ value, onChange, disabled, placeholder }) {
  const id = useId();
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [options, setOptions] = useState([]);
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState(null);
  const matches = options.filter(option => !filtering || searchKey(option).includes(searchKey(value)));

  useLayoutEffect(() => {
    if (!open || disabled) return;
    setOptions(readOptions());
  }, [open, disabled]);

  useLayoutEffect(() => {
    if (!open || disabled) return;
    const place = () => {
      const rect = rootRef.current.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const desired = Math.min(208, matches.length * 30 + 8);
      const up = below < desired && above > below;
      const height = Math.max(0, Math.min(desired, up ? above : below));
      setBox({ left: rect.left, width: rect.width, top: up ? rect.top - height - 4 : rect.bottom + 4, height, up });
    };
    const outside = event => {
      if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(rootRef.current);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open, disabled, matches.length]);

  useLayoutEffect(() => {
    menuRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = option => {
    onChange({ target: { value: option } });
    setOpen(false);
    setActive(-1);
    inputRef.current.focus();
  };

  return (
    <div className="genre-input" ref={rootRef}>
      <input ref={inputRef} value={value} disabled={disabled} placeholder={placeholder}
        role="combobox" aria-label={tt('장르', 'Genre')} aria-autocomplete="list"
        aria-expanded={open && !disabled && matches.length > 0} aria-controls={id}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        onChange={event => { onChange(event); setFiltering(true); setOpen(true); setActive(-1); }}
        onBlur={event => {
          if (!rootRef.current?.contains(event.relatedTarget) && !menuRef.current?.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const candidates = open ? matches : readOptions();
            if (!open) { setOptions(candidates); setFiltering(false); setOpen(true); }
            setActive(index => {
              if (!candidates.length) return -1;
              if (!open || index < 0) return event.key === 'ArrowDown' ? 0 : candidates.length - 1;
              return (index + (event.key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length;
            });
          } else if (event.key === 'Enter' && open && active >= 0 && matches[active]) {
            event.preventDefault(); choose(matches[active]);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault(); event.stopPropagation(); setOpen(false);
          } else if (event.key === 'Tab') setOpen(false);
        }} />
      <button type="button" className="genre-toggle" disabled={disabled}
        title={tt('장르', 'Genre')} aria-label={tt('장르', 'Genre')} aria-expanded={open && !disabled}
        onMouseDown={event => event.preventDefault()}
        onClick={() => { inputRef.current.focus(); setFiltering(false); setActive(-1); setOpen(current => !current); }}>
        <IconChevronD size={14} className={open && box?.up ? 'points-up' : ''} />
      </button>
      {open && !disabled && box && matches.length > 0 && createPortal(
        <div id={id} ref={menuRef} role="listbox" className="genre-options" data-direction={box.up ? 'up' : 'down'}
          style={{ left: box.left, top: box.top, width: box.width, maxHeight: box.height }}>
          {matches.map((option, index) => (
            <div key={option} id={`${id}-${index}`} role="option" aria-selected={active === index}
              className="genre-option" onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActive(index)} onClick={() => choose(option)}>{option}</div>
          ))}
        </div>, document.body
      )}
    </div>
  );
}
