import React, { useState, useEffect } from 'react';
import Modal from './Modal.jsx';
import { api } from '../api.js';
import { LANGUAGE_OPTIONS, tt } from '../i18n.js';
import { THEME_SCHEMES, schemeIdFor } from '../schemes.js';

export default function SettingsModal({
  settings, setSettings, libraries, scan,
  onAddFolder, onRemoveLibrary, onRescan, showToast, refresh, close
}) {
  const [dupes, setDupes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState([]);
  const [excluded, setExcluded] = useState(null);
  const [restoreSel, setRestoreSel] = useState({});

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.()
      .then(ds => setDevices(ds.filter(d =>
        d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')))
      .catch(() => {});
  }, []);

  const update = async patch => setSettings(await api.setSettings(patch));

  const scanDupes = async () => {
    setBusy(true);
    try { setDupes(await api.findDupes()); } finally { setBusy(false); }
  };

  const removeDupes = async () => {
    setBusy(true);
    try {
      const r = await api.removeDupes();
      showToast(tt(`중복 ${r.deleted}곡을 보관함에서 제거했습니다 (파일은 유지)`, `Removed ${r.deleted} duplicates from library (files kept)`));
      setDupes(null);
      refresh();
    } finally { setBusy(false); }
  };

  const loadExcluded = async () => {
    const list = await api.listExcluded();
    setExcluded(list);
    setRestoreSel(Object.fromEntries(list.map(t => [t.libId + ':' + t.id, true])));
  };
  const restoreSelected = async () => {
    const items = (excluded || []).filter(t => restoreSel[t.libId + ':' + t.id])
      .map(t => ({ libId: t.libId, id: t.id }));
    if (!items.length) return;
    const r = await api.restoreSome(items);
    showToast(tt(`${r.restored}곡을 보관함에 복원했습니다`, `Restored ${r.restored} tracks to the library`));
    setExcluded(null);
    refresh();
  };

  return (
    <Modal title={tt('설정', 'Settings')} close={close} actions={
      <button className="btn primary" onClick={close}>{tt('완료', 'Done')}</button>
    }>
      <div className="field">
        <label>{tt('화면 모드', 'Appearance')}</label>
        <div style={{ display: 'flex', gap: 14, padding: '4px 0' }}>
          {[['light', tt('라이트', 'Light')], ['dark', tt('다크', 'Dark')], ['system', tt('시스템 (자동)', 'System (auto)')]].map(([t, label]) => (
            <label key={t} style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 12.5, color: 'var(--text)' }}>
              <input type="radio" name="theme" checked={settings.theme === t}
                onChange={() => update({ theme: t })} />
              {label}
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
          <span style={{ fontSize: 12.5 }}>{tt('인터페이스 크기', 'Interface scale')}</span>
          <select aria-label={tt('인터페이스 크기', 'Interface scale')}
            value={String(settings.uiScale || 100)}
            onChange={e => update({ uiScale: parseInt(e.target.value, 10) })}>
            <option value="100">100% {tt('(기본)', '(Default)')}</option>
            <option value="110">110%</option>
            <option value="125">125%</option>
            <option value="150">150%</option>
          </select>
        </div>
        <div className="hint" style={{ margin: '5px 0 0' }}>
          {tt('고해상도 화면에서 글자, 버튼 또는 앨범 표지가 작게 보이면 높이세요. 값이 클수록 한 줄에 표시되는 항목 수가 줄어듭니다. 3440 x 1440에서는 먼저 125%를 권장합니다.',
            'Increase this when text, controls, or album art feel too small on a high-resolution display. Larger values show fewer items per row; try 125% first at 3440 x 1440.')}
        </div>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('언어', 'Language')}</label>
        <select style={{ maxWidth: 200 }} value={settings.language || 'en'}
          onChange={e => update({ language: e.target.value })}>
          {LANGUAGE_OPTIONS.map(l => (
            <option key={l.value} value={l.value}>{l.label}</option>
          ))}
        </select>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('출력 장치', 'Output Device')}</label>
        <select style={{ maxWidth: 340 }} value={settings.audioDevice || 'auto'}
          onChange={e => update({ audioDevice: e.target.value })}>
          <option value="auto">{tt('자동 (Windows 기본 장치를 따름)', 'Auto (follow Windows default device)')}</option>
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || tt(`출력 장치 ${i + 1}`, `Output device ${i + 1}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('플레이어', 'Player')}</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, color: 'var(--text)' }}>
          <input type="checkbox" checked={!!settings.combineVolEq}
            onChange={e => update({ combineVolEq: e.target.checked })} />
          {tt('볼륨과 이퀄라이저를 하나의 버튼으로 통합', 'Combine volume & equalizer into one button')}
        </label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, color: 'var(--text)', marginTop: 6 }}>
          <input type="checkbox" checked={!!settings.soundRegulator}
            onChange={e => update({ soundRegulator: e.target.checked })} />
          {tt('사운드 레귤레이터 (작은 소리를 더 크게 맞춤)', 'Sound regulator (level quiet sounds)')}
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <span style={{ fontSize: 12.5 }}>{tt(' 되감기 속도', 'Rewind speed')}</span>
          <select value={String(settings.ffSpeed || 2)} onChange={e => update({ ffSpeed: parseFloat(e.target.value) })}>
            {['1.5', '2', '3', '4', '8'].map(v => <option key={v} value={v}>{v}×</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <span style={{ fontSize: 12.5 }}>{tt('재생 속도', 'Playback speed')}</span>
          <select value={String(settings.playSpeed || 1)} onChange={e => update({ playSpeed: parseFloat(e.target.value) })}>
            {['0.5', '0.75', '1', '1.25', '1.5', '2'].map(v => <option key={v} value={v}>{v}×</option>)}
          </select>
        </div>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('안전', 'Safety')}</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, color: 'var(--text)' }}>
          <input type="checkbox" checked={!!settings.backupBeforeEdit}
            onChange={e => update({ backupBeforeEdit: e.target.checked })} />
          {tt('태그를 수정하기 전에 .musiclib/backups에 원본을 백업', 'Back up originals to .musiclib/backups before tag edits')}
        </label>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('보관함에서 제거한 항목', 'Removed from Library')}</label>
        {!excluded ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button className="btn" onClick={loadExcluded}>{tt('제거한 항목 보기…', 'Review Removed Items…')}</button>
            <span className="hint" style={{ margin: 0 }}>
              {tt('제거해도 파일이 삭제되지 않습니다 — 플레이어에서만 제거됩니다.', 'Removing does not delete files — only from the player.')}
            </span>
          </div>
        ) : excluded.length ? (
          <>
            <div className="dupe-list" style={{ maxHeight: 220 }}>
              {excluded.map(t => {
                const k = t.libId + ':' + t.id;
                return (
                  <label key={k} className="restore-row">
                    <input type="checkbox" checked={!!restoreSel[k]}
                      onChange={e => setRestoreSel(s => ({ ...s, [k]: e.target.checked }))} />
                    <span className="restore-name" title={t.relpath}>{t.title}</span>
                    <span className="restore-sub">{t.artist || ''}</span>
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
              <button className="btn primary" onClick={restoreSelected}
                disabled={!Object.values(restoreSel).some(Boolean)}>
                {tt(`선택한 ${Object.values(restoreSel).filter(Boolean).length}곡 복원`,
                  `Restore ${Object.values(restoreSel).filter(Boolean).length} Selected`)}
              </button>
              <button className="btn" onClick={() => {
                const all = Object.values(restoreSel).every(Boolean);
                setRestoreSel(Object.fromEntries(excluded.map(t => [t.libId + ':' + t.id, !all])));
              }}>{tt('전체 선택/해제', 'Toggle All')}</button>
              <button className="btn" onClick={() => setExcluded(null)}>{tt('취소', 'Cancel')}</button>
            </div>
          </>
        ) : (
          <div className="hint" style={{ margin: '4px 0' }}>
            {tt('제거한 항목이 없습니다.', 'Nothing has been removed.')}
          </div>
        )}
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('중복 항목 정리', 'Duplicate Cleanup')}</label>
        {!dupes ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button className="btn" disabled={busy} onClick={scanDupes}>
              {busy ? tt('검사 중…', 'Scanning…') : tt('중복 항목 검사', 'Scan for Duplicates')}
            </button>
            <span className="hint" style={{ margin: 0 }}>
              {tt('같은 곡(같은 파일 또는 제목·아티스트·길이 일치)을 찾습니다', 'Finds identical files or same title/artist/length')}
            </span>
          </div>
        ) : dupes.extras > 0 ? (
          <>
            <div className="hint" style={{ color: 'var(--accent-ind)', margin: '4px 0' }}>
              {tt(`중복 그룹 ${dupes.groups}개, 정리 가능한 중복 ${dupes.extras}곡을 찾았습니다. 각 그룹에서 가장 먼저 추가된 곡은 유지됩니다.`,
                `Found ${dupes.groups} duplicate groups (${dupes.extras} removable). The earliest-added track of each group is kept.`)}
            </div>
            <div className="dupe-list">
              {dupes.sample.map((g, i) => (
                <div key={i} className="dupe-item">
                  <span className="diff-new" title={g.keep}>{tt('유지', 'Keep')}: {g.keep}</span>
                  {g.extras.map(x => <span key={x} className="diff-old" title={x}>{tt('제거', 'Remove')}: {x}</span>)}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="btn danger" disabled={busy} onClick={removeDupes}>
                {tt(`중복 ${dupes.extras}곡 보관함에서 제거`, `Remove ${dupes.extras} Duplicates from Library`)}
              </button>
              <button className="btn" onClick={() => setDupes(null)}>{tt('취소', 'Cancel')}</button>
            </div>
          </>
        ) : (
          <div className="hint" style={{ margin: '4px 0' }}>
            {tt('중복 항목이 없습니다. (폴더 추가 시 동일한 파일은 자동으로 제외됩니다)', 'No duplicates found. (Identical files are skipped automatically when adding folders)')}
          </div>
        )}
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('라이브러리 폴더', 'Library Folders')}</label>
        {libraries.map(l => (
          <div key={l.id} style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '7px 0', borderBottom: '1px solid var(--border)'
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{l.name}{!l.connected && tt(' (찾을 수 없음)', ' (not found)')}</div>
              <div style={{ fontSize: 11, color: 'var(--sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={l.path}>
                {l.path}
                {scan[l.id]?.active && tt(` — 스캔 중 ${scan[l.id].done}/${scan[l.id].total}`, ` — scanning ${scan[l.id].done}/${scan[l.id].total}`)}
              </div>
            </div>
            <button className="btn" onClick={() => onRescan(l.id)} disabled={!l.connected}>{tt('재스캔', 'Rescan')}</button>
            <button className="btn" onClick={() => api.openBackups(l.id)} disabled={!l.connected}>{tt('백업', 'Backups')}</button>
            <button className="btn danger" onClick={() => onRemoveLibrary(l.id)}
              title={tt('앱에서만 제거됩니다 (파일과 .musiclib은 그대로 유지)', 'Only unregisters from the app (files and .musiclib stay)')}>{tt('제거', 'Remove')}</button>
          </div>
        ))}
        <div style={{ paddingTop: 10 }}>
          <button className="btn" onClick={onAddFolder}>＋ {tt('폴더 추가…', 'Add Folder…')}</button>
        </div>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>{tt('테마 색상', 'Theme Color')}</label>
        <div className="swatch-row">
          {THEME_SCHEMES.map(s => {
            const a0 = settings.accent || '#fa233b';
            const b0 = settings.accent2 || a0;
            const isDouble = s.a !== s.b;
            const normal = a0 === s.a && b0 === s.b;
            const inverted = isDouble && a0 === s.b && b0 === s.a;
            const active = normal || inverted || schemeIdFor(a0, b0) === s.id;
            return (
              <button key={s.id} className={'swatch' + (active ? ' on' : '')}
                title={s.name || s.a}
                onClick={() => {
                  if (!active) update({ accent: s.a, accent2: s.b, accentFlip: false });
                  else if (isDouble) update({ accent: b0, accent2: a0 });   // click again = invert
                  // single colour: click again = toggle the top-bar style
                  // (light: flip icon/logo black↔white; dark: colour the bar)
                  else update({ accentFlip: !settings.accentFlip });
                }}>
                <span className="swatch-fill" style={{
                  background: `linear-gradient(90deg, ${s.a} 0 50%, ${s.b} 50% 100%)`,
                  transform: inverted ? 'rotate(180deg)' : 'none'
                }} />
              </button>
            );
          })}
        </div>
        <div className="hint" style={{ marginTop: 4 }}>
          {tt('두 색상 스킴은 다시 누르면 색 순서가 바뀝니다. 단색은 다시 누르면 상단 바 아이콘·로고 색이 바뀌고, 다크 모드에서는 상단 바가 테마 색으로 바뀝니다.',
            'Two-tone schemes flip their colour order when you click them again. Single colours toggle the top-bar icon/logo tone — in dark mode the top bar takes the theme colour.')}
        </div>
      </div>

      <div className="hint">
        {tt('사이드바에 표시할 항목은 사이드바의 보관함 옆 ⋯ 버튼에서 선택할 수 있습니다.',
          'Choose which sections appear in the sidebar via the ⋯ button next to Library in the sidebar.')}
        <br />
        {tt('모든 데이터는 로컬에만 저장되며 어디에도 업로드되지 않습니다.',
          'All data stays on your local disk — nothing is ever uploaded.')}
      </div>
    </Modal>
  );
}
