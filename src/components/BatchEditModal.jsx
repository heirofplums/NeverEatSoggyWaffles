import React, { useState } from 'react';
import Modal from './Modal.jsx';
import GenreInput from './GenreInput.jsx';
import { api } from '../api.js';
import { tt } from '../i18n.js';

const FIELDS = [
  ['artist', '아티스트', 'Artist'], ['album', '앨범', 'Album'], ['albumartist', '앨범 아티스트', 'Album Artist'],
  ['genre', '장르', 'Genre'], ['year', '연도', 'Year'], ['discnum', '디스크 번호', 'Disc #']
];

/** Multi-select batch editing with a before/after diff preview before committing. */
export default function BatchEditModal({ tracks, close, onSaved }) {
  const common = k => {
    const vals = new Set(tracks.map(t => String(t[k] ?? '')));
    return vals.size === 1 ? [...vals][0] : null;
  };

  const [enabled, setEnabled] = useState({});
  const [form, setForm] = useState(() => {
    const f = {};
    for (const [k] of FIELDS) f[k] = common(k) ?? '';
    return f;
  });
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const fields = {};
  for (const [k] of FIELDS) if (enabled[k]) fields[k] = form[k];

  const diffs = [];
  if (preview) {
    for (const t of tracks) {
      for (const k of Object.keys(fields)) {
        const oldV = String(t[k] ?? '');
        const newV = String(fields[k] ?? '');
        if (oldV !== newV) diffs.push({ track: t.title, field: k, oldV, newV });
      }
    }
  }

  const apply = async () => {
    setSaving(true);
    try {
      const r = await api.writeBatch(tracks.map(t => ({ libId: t.libId, id: t.id })), fields);
      if (r?.errors?.length) setError(`${r.errors.length} failed: ${r.errors[0]}`);
      onSaved(r?.updated ?? tracks.length);
    } catch (e) {
      setError('저장 실패: ' + (e.message || e));
      setSaving(false);
    }
  };

  return (
    <Modal wide title={tt(`${tracks.length}곡 편집`, `Edit ${tracks.length} Tracks`)} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
      {!preview ? (
        <button className="btn primary" disabled={!Object.keys(fields).length}
          onClick={() => setPreview(true)}>{tt('변경 사항 미리보기', 'Preview Changes')}</button>
      ) : <>
        <button className="btn" onClick={() => setPreview(false)}>‹ {tt('뒤로', 'Back')}</button>
        <button className="btn primary" disabled={saving || !diffs.length} onClick={apply}>
          {saving ? tt('저장 중…', 'Saving…') : tt(`${new Set(diffs.map(d => d.track)).size}개 파일에 적용`, `Apply to ${new Set(diffs.map(d => d.track)).size} Files`)}
        </button>
      </>}
    </>}>
      {!preview ? <>
        <div className="hint">
          {tt('변경할 필드에 체크하세요. 값은 선택한 모든 곡에 적용되며, 실제 저장 전에 변경 전/후 미리보기가 표시됩니다.', 'Tick the fields to change. Values apply to all selected tracks; a before/after preview is shown before anything is written.')}
        </div>
        <div className="form-grid">
          {FIELDS.map(([k, ko, en]) => (
            <div key={k} className="field">
              <label>
                <input type="checkbox" checked={!!enabled[k]}
                  onChange={e => setEnabled(s => ({ ...s, [k]: e.target.checked }))} />
                {tt(ko, en)}{common(k) === null && tt(' (여러 값)', ' (mixed)')}
              </label>
              {k === 'genre' ? <GenreInput value={form[k]} disabled={!enabled[k]}
                placeholder={common(k) === null ? tt('여러 값', 'Mixed') : ''}
                onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} /> : <input value={form[k]} disabled={!enabled[k]}
                list={{ genre: 'dl-genre', artist: 'dl-artist', albumartist: 'dl-albumartist', album: 'dl-album' }[k]}
                placeholder={common(k) === null ? tt('여러 값', 'Mixed') : ''}
                onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />}
            </div>
          ))}
        </div>
      </> : <>
        {diffs.length ? (
          <table className="diff-table">
            <thead><tr><th>{tt('곡', 'Track')}</th><th>{tt('필드', 'Field')}</th><th>{tt('변경 전', 'Before')}</th><th>{tt('변경 후', 'After')}</th></tr></thead>
            <tbody>
              {diffs.slice(0, 300).map((d, i) => (
                <tr key={i}>
                  <td>{d.track}</td><td>{d.field}</td>
                  <td className="diff-old">{d.oldV || tt('(비어 있음)', '(empty)')}</td>
                  <td className="diff-new">{d.newV || tt('(비어 있음)', '(empty)')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="hint">{tt('변경 사항 없음 — 선택한 곡이 이미 모두 이 값을 가지고 있습니다.', 'No changes — all selected tracks already have these values.')}</div>}
        {diffs.length > 300 && <div className="hint">{tt(`…외 ${diffs.length - 300}건의 변경.`, `…and ${diffs.length - 300} more changes.`)}</div>}
      </>}
      {error && <div className="hint" style={{ color: 'var(--accent-ind)' }}>{error}</div>}
    </Modal>
  );
}
