import React, { useState } from 'react';
import Modal from './Modal.jsx';
import { tt } from '../i18n.js';

export default function ConfirmModal({ title, message, confirmLabel, danger, onConfirm, close, children }) {
  return (
    <Modal title={title} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
      <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={onConfirm}>
        {confirmLabel || tt('확인', 'OK')}
      </button>
    </>}>
      <div className="hint" style={{ fontSize: 13, color: 'var(--text)' }}>{message}</div>
      {children}
    </Modal>
  );
}

/** Small text-input modal (e.g. new playlist name). */
export function PromptModal({ title, placeholder, confirmLabel, onConfirm, close }) {
  const [val, setVal] = useState('');
  const ok = () => { if (val.trim()) onConfirm(val.trim()); };
  return (
    <Modal title={title} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
      <button className="btn primary" disabled={!val.trim()} onClick={ok}>{confirmLabel || tt('확인', 'OK')}</button>
    </>}>
      <div className="field">
        <input autoFocus className="search" placeholder={placeholder} value={val}
          onChange={e => setVal(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') ok(); }} />
      </div>
    </Modal>
  );
}
