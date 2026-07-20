import React, { useState } from 'react';
import Modal from './Modal.jsx';
import { api } from '../api.js';
import { tt } from '../i18n.js';

/**
 * Shown on launch when a registered folder is missing or indexed files can't be
 * found. Offers relocation of the folder, automatic local matching
 * (filename + size), and manual per-file relinking. All matching is local.
 */
export default function RelinkModal({ statuses: initial, close, showToast, refresh }) {
  const [statuses, setStatuses] = useState(initial);
  const [match, setMatch] = useState(null); // {libId, auto, unmatched, picks}
  const [busy, setBusy] = useState(false);

  const reVerify = async () => {
    const s = await api.verifyStatus();
    setStatuses(s);
    if (!s.some(x => x.status !== 'ok')) {
      showToast('라이브러리 확인 완료 — 모든 파일을 찾았습니다');
      close();
    }
    return s;
  };

  const locate = async libId => {
    setBusy(true);
    try {
      const r = await api.relinkReroot(libId);
      if (r) { showToast(`새 위치로 다시 연결됨: ${r.path}`); await refresh(); await reVerify(); }
    } finally { setBusy(false); }
  };

  const autoMatch = async libId => {
    setBusy(true);
    try {
      const r = await api.relinkAutomatch(libId);
      setMatch({ libId, ...r, picks: {} });
    } finally { setBusy(false); }
  };

  const applyMatch = async () => {
    setBusy(true);
    try {
      const mappings = [
        ...match.auto.map(m => ({ id: m.id, newRel: m.newRel })),
        ...Object.entries(match.picks).filter(([, v]) => v).map(([id, newRel]) => ({ id: Number(id), newRel }))
      ];
      const n = await api.relinkApply(match.libId, mappings);
      showToast(`${n}개 파일의 경로를 다시 연결했습니다`);
      setMatch(null);
      await refresh();
      await reVerify();
    } finally { setBusy(false); }
  };

  const pickManually = async id => {
    const r = await api.relinkPickFile(match.libId);
    if (!r) return;
    if (r.error) { showToast('파일은 라이브러리 폴더 안에 있어야 합니다'); return; }
    setMatch(m => ({ ...m, picks: { ...m.picks, [id]: r.rel } }));
  };

  // ---- match-review screen ----
  if (match) {
    const pickCount = Object.values(match.picks).filter(Boolean).length;
    const total = match.auto.length + pickCount;
    return (
      <Modal wide title={tt('파일 다시 연결', 'Relink Files')} close={() => setMatch(null)} actions={<>
        <button className="btn" onClick={() => setMatch(null)}>‹ {tt('뒤로', 'Back')}</button>
        <button className="btn primary" disabled={busy || total === 0} onClick={applyMatch}>
          {tt(`${total}개 연결 적용`, `Apply ${total} Links`)}
        </button>
      </>}>
        {match.auto.length > 0 && <>
          <div className="hint">파일 이름과 크기로 자동 매칭됨:</div>
          <table className="diff-table">
            <thead><tr><th>이전 경로</th><th>새 경로</th></tr></thead>
            <tbody>
              {match.auto.slice(0, 200).map(m => (
                <tr key={m.id}>
                  <td className="diff-old" title={m.oldRel}>{m.oldRel}</td>
                  <td className="diff-new" title={m.newRel}>{m.newRel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>}
        {match.unmatched.length > 0 && <>
          <div className="hint" style={{ marginTop: 12 }}>
            자동 매칭 실패 — 후보를 선택하거나 직접 파일을 지정하세요:
          </div>
          <table className="diff-table">
            <thead><tr><th>찾을 수 없는 파일</th><th>다시 연결할 파일</th><th /></tr></thead>
            <tbody>
              {match.unmatched.map(u => (
                <tr key={u.id}>
                  <td className="diff-old" title={u.oldRel}>{u.oldRel}</td>
                  <td>
                    {u.candidates.length ? (
                      <select value={match.picks[u.id] || ''}
                        onChange={e => setMatch(m => ({
                          ...m, picks: { ...m.picks, [u.id]: e.target.value }
                        }))}>
                        <option value="">(건너뛰기)</option>
                        {u.candidates.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    ) : (match.picks[u.id] || <span style={{ color: 'var(--sub)' }}>후보 없음</span>)}
                  </td>
                  <td><button className="btn" onClick={() => pickManually(u.id)}>{tt('선택…', 'Pick…')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>}
        {!match.auto.length && !match.unmatched.length &&
          <div className="hint">다시 연결할 파일이 없습니다.</div>}
      </Modal>
    );
  }

  // ---- overview screen ----
  const issues = statuses.filter(s => s.status !== 'ok');
  return (
    <Modal wide title={tt('라이브러리 확인', 'Library Check')} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('나중에', 'Later')}</button>
      <button className="btn" disabled={busy} onClick={reVerify}>{tt('다시 확인', 'Re-check')}</button>
    </>}>
      {issues.map(s => (
        <div key={s.libId} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 700 }}>{s.name}</div>
          <div className="hint" style={{ margin: '2px 0 8px' }}>{s.path}</div>
          {s.status === 'missing-root' ? <>
            <div className="hint" style={{ color: 'var(--accent-ind)' }}>
              이 폴더를 찾을 수 없습니다. 이동되었거나 이름이 바뀌었거나, 드라이브가
              분리되었을 수 있습니다. 새 위치를 지정하시겠습니까?
            </div>
            <button className="btn primary" disabled={busy} onClick={() => locate(s.libId)}>
              {tt('폴더 위치 지정…', 'Locate Folder…')}
            </button>
          </> : <>
            <div className="hint" style={{ color: 'var(--accent-ind)' }}>
              색인된 {s.total}개 중 {s.missingCount}개 파일을 기존 경로에서 찾을 수
              없습니다 (폴더 내에서 이동 또는 이름 변경됨).
            </div>
            <button className="btn primary" disabled={busy} onClick={() => autoMatch(s.libId)}>
              {tt('이동된 파일 찾기…', 'Find Moved Files…')}
            </button>
          </>}
        </div>
      ))}
      {!issues.length && <div className="hint">모든 라이브러리 폴더가 정상입니다.</div>}
    </Modal>
  );
}
