import React from 'react';

const MENU_W = 210;   // main menu width estimate
const SUB_W = 200;    // submenu width estimate
const ITEM_H = 30;

/**
 * Context menu with edge-aware positioning: the main menu is clamped to the
 * window, and submenus flip to the LEFT when there is not enough room on the
 * right (so nothing is ever hidden off-screen).
 */
export default function ContextMenu({ menu, close }) {
  if (!menu) return null;
  const count = menu.items.length;
  const left = Math.max(4, Math.min(menu.x, window.innerWidth - MENU_W - 8));
  const top = Math.max(4, Math.min(menu.y, window.innerHeight - count * ITEM_H - 24));
  const subLeft = left + MENU_W + SUB_W > window.innerWidth; // flip submenu side

  return (
    <div className="ctx-overlay" onMouseDown={close}
      onContextMenu={e => { e.preventDefault(); close(); }}>
      <div className="ctx" style={{ left, top }} onMouseDown={e => e.stopPropagation()}>
        {menu.items.map((it, i) => {
          if (it.sep) return <div key={i} className="ctx-sep" />;
          return (
            <div key={i}
              className={'ctx-item' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : '')}
              onClick={() => { if (!it.sub && it.onClick) { it.onClick(); close(); } }}>
              <span>{it.label}</span>
              {it.sub && <span>{subLeft ? '◂' : '▸'}</span>}
              {it.sub && (
                <div className={'sub-menu' + (subLeft ? ' sub-left' : '')}
                  style={{ top: Math.min(0, window.innerHeight - (top + i * ITEM_H) - Math.min(it.sub.length, 10) * ITEM_H - 20) }}>
                  {it.sub.map((s, j) => s.sep
                    ? <div key={j} className="ctx-sep" />
                    : (
                      <div key={j} className={'ctx-item' + (s.disabled ? ' disabled' : '')}
                        onClick={e => { e.stopPropagation(); if (s.onClick) { s.onClick(); close(); } }}>
                        {s.label}
                      </div>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
