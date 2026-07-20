import React, { useState, useRef, useEffect } from 'react';
import { tt } from '../i18n.js';
import { IconCheck, IconRevert, IconTrash, IconVolMute, IconVol0, IconVol1, IconVol2 } from './icons.jsx';

export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS = [
  ['flat', '플랫', 'Flat', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  ['bass', '베이스 부스트', 'Bass Boost', [6, 5, 4, 2, 1, 0, 0, 0, 0, 0]],
  ['treble', '트레블 부스트', 'Treble Boost', [0, 0, 0, 0, 0, 1, 2, 4, 5, 6]],
  ['vocal', '보컬', 'Vocal', [-2, -1, 0, 1, 3, 4, 3, 1, 0, -1]],
  ['rock', '록', 'Rock', [5, 4, 2, 0, -1, -1, 1, 3, 4, 4]],
  ['pop', '팝', 'Pop', [-1, 0, 2, 4, 4, 2, 0, -1, -1, -2]],
  ['jazz', '재즈', 'Jazz', [3, 2, 0, 1, 2, 2, 0, 1, 2, 3]],
  ['classical', '클래식', 'Classical', [4, 3, 2, 0, 0, 0, -1, 1, 2, 3]],
  ['electronic', '일렉트로닉', 'Electronic', [5, 4, 1, 0, -1, 1, 0, 3, 4, 5]]
];

function VI({ v }) {
  if (v <= 0) return <IconVolMute size={20} />;
  if (v < 0.4) return <IconVol0 size={20} />;
  if (v < 0.75) return <IconVol1 size={20} />;
  return <IconVol2 size={20} />;
}

/**
 * Equalizer popup. `combined` adds a volume row on top. Custom profiles get a
 * grey trash button; "Save Profile" morphs smoothly into a highlighted input
 * (and back) with a check button inside.
 */
export default function EqPanel({
  eq, onChange, onSaveProfile, onDeleteProfile,
  combined = false, volume = 1, onVolume, onMute
}) {
  const [saveMode, setSaveMode] = useState(false);
  const [name, setName] = useState('');
  const [spin, setSpin] = useState(false);
  const inputRef = useRef(null);
  const sel = eq.preset || 'custom';
  const selProfile = sel.startsWith('profile:') ? sel.slice(8) : null;

  useEffect(() => {
    if (saveMode) setTimeout(() => inputRef.current && inputRef.current.focus(), 60);
    else setName('');
  }, [saveMode]);

  const pick = v => {
    if (v.startsWith('profile:')) {
      const g = (eq.profiles || {})[v.slice(8)];
      if (g) onChange([...g], v);
      return;
    }
    const p = EQ_PRESETS.find(x => x[0] === v);
    if (p) onChange([...p[3]], v);
  };

  const commitSave = () => {
    const n = name.trim();
    if (!n) { setSaveMode(false); return; }
    onSaveProfile(n);
    setSaveMode(false);
  };

  const presetSelect = (
    <div className="eq-preset-wrap">
      <select className="eq-select" value={sel} onChange={e => pick(e.target.value)}>
        {EQ_PRESETS.map(([k, ko, en]) => <option key={k} value={k}>{tt(ko, en)}</option>)}
        {Object.keys(eq.profiles || {}).map(n =>
          <option key={'profile:' + n} value={'profile:' + n}>{n}</option>)}
        <option value="custom" disabled>{tt('사용자 설정', 'Custom')}</option>
      </select>
      {selProfile && onDeleteProfile && (
        <button className="eq-trash" title={tt('프로필 삭제', 'Delete Profile')}
          onClick={() => onDeleteProfile(selProfile)}>
          <IconTrash size={14} />
        </button>
      )}
    </div>
  );

  return (
    <div className="eq-pop"
      onMouseDown={e => {
        e.stopPropagation();
        if (saveMode && !e.target.closest('.save-input')) setSaveMode(false);
      }}>
      {combined ? (
        <div className="eqv-row">
          <button className="btn-icon" title={tt('음소거', 'Mute')} onClick={onMute}>
            <VI v={volume} />
          </button>
          <input className="thin-range" type="range" min="0" max="1" step="0.01"
            style={{ '--pv': volume * 100 }}
            value={volume} onChange={e => onVolume(parseFloat(e.target.value))} />
          <span className="vol-num">{Math.round(volume * 100)}</span>
          {presetSelect}
        </div>
      ) : (
        <div className="eq-head">{presetSelect}</div>
      )}

      <div className="eq-bands">
        {EQ_FREQS.map((f, i) => (
          <div key={f} className="eq-band">
            <input type="range" min="-12" max="12" step="0.5"
              value={eq.gains[i] ?? 0}
              style={{ '--fill': (((eq.gains[i] ?? 0) + 12) / 24 * 100) + '%' }}
              onChange={e => {
                const g = [...eq.gains];
                g[i] = parseFloat(e.target.value);
                onChange(g, 'custom');
              }} />
            <span>{f >= 1000 ? (f / 1000) + 'k' : f}</span>
          </div>
        ))}
      </div>

      <div className="eq-foot">
        <button className="btn-icon accent" title={tt('초기화', 'Reset')}
          onClick={() => {
            onChange(Array(10).fill(0), 'flat');
            setSaveMode(false);
            setSpin(true);
            setTimeout(() => setSpin(false), 520);
          }}>
          <span className={'revert-spin' + (spin ? ' go' : '')}><IconRevert /></span>
        </button>
        <div className={'save-morph' + (saveMode ? ' open' : '')}>
          <button className="btn primary save-btn" onClick={() => setSaveMode(true)}>
            {tt('프로필 저장', 'Save Profile')}
          </button>
          <div className="save-input">
            <input ref={inputRef} placeholder={tt('프로필 이름', 'Profile name')}
              value={name} onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') commitSave();
                if (e.key === 'Escape') setSaveMode(false);
              }} />
            <button className="save-check" title={tt('저장', 'Save')} onClick={commitSave}>
              <IconCheck size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
