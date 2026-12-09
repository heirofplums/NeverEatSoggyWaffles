import React, { useState, useEffect } from 'react';
import Modal from './Modal.jsx';
import GenreInput from './GenreInput.jsx';
import { api } from '../api.js';
import { tt } from '../i18n.js';
import { IconChevronR, IconChevronD } from './icons.jsx';

const FIELDS = [
  ['title', '제목', 'Title'], ['artist', '아티스트', 'Artist'],
  ['album', '앨범', 'Album'], ['albumartist', '앨범 아티스트', 'Album Artist'],
  ['tracknum', '트랙 번호', 'Track #'], ['discnum', '디스크 번호', 'Disc #'],
  ['genre', '장르', 'Genre'], ['year', '연도', 'Year']
];

// everything else the tag format can carry
export const EXTRA_FIELDS = [
  ['composer', '작곡가', 'Composer'], ['conductor', '지휘자', 'Conductor'],
  ['grouping', '그룹', 'Grouping'], ['subtitle', '부제', 'Subtitle'],
  ['bpm', 'BPM', 'BPM'], ['initialKey', '조성 (Key)', 'Initial Key'],
  ['trackCount', '전체 트랙 수', 'Track Count'], ['discCount', '전체 디스크 수', 'Disc Count'],
  ['publisher', '발매사', 'Publisher'], ['isrc', 'ISRC', 'ISRC'],
  ['remixedBy', '리믹스', 'Remixed By'], ['copyright', '저작권', 'Copyright'],
  ['comment', '설명', 'Comment']
];

export default function TrackInfoModal({ track, close, onSaved }) {
  const [orig, setOrig] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    (async () => {
      const d = await api.trackDetail(track.libId, track.id);
      const base = {};
      for (const [k] of FIELDS) base[k] = d?.[k] ?? '';
      for (const [k] of EXTRA_FIELDS) base[k] = d?.[k] ?? '';
      base.lyrics = d?.lyrics ?? '';
      setOrig(base);
      setForm({ ...base });
    })();
  }, [track]);

  const save = async () => {
    const changed = {};
    for (const k of Object.keys(form)) {
      if (String(form[k] ?? '') !== String(orig[k] ?? '')) changed[k] = form[k];
    }
    if (!Object.keys(changed).length) { close(); return; }
    setSaving(true);
    try {
      await api.writeTrack(track.libId, track.id, changed);
      onSaved();
      close();
    } catch (e) {
      setError(tt('저장 실패: ', 'Write failed: ') + (e.message || e));
      setSaving(false);
    }
  };

  const DL = { genre: 'dl-genre', artist: 'dl-artist', albumartist: 'dl-albumartist', album: 'dl-album' };
  const input = (k, ko, en, full) => (
    <div key={k} className={'field' + (full ? ' full' : '')}>
      <label>{tt(ko, en)}</label>
      {k === 'genre'
        ? <GenreInput value={form[k] ?? ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
        : <input list={DL[k]} value={form[k] ?? ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />}
    </div>
  );

  if (!form) return <Modal title={tt('정보 보기', 'Get Info')} close={close}><div className="hint">{tt('태그를 읽는 중…', 'Reading tags…')}</div></Modal>;

  return (
    <Modal title={`${tt('정보 보기', 'Get Info')} — ${track.title || ''}`} close={close} actions={<>
      <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
      <button className="btn primary" disabled={saving} onClick={save}>
        {saving ? tt('저장 중…', 'Saving…') : tt('파일에 저장', 'Save to File')}
      </button>
    </>}>
      <div className="form-grid">
        {FIELDS.map(([k, ko, en]) => input(k, ko, en, k === 'title' || k === 'album'))}
        <div className="field full">
          <label>{tt('가사', 'Lyrics')}</label>
          <textarea value={form.lyrics} onChange={e => setForm(f => ({ ...f, lyrics: e.target.value }))} />
        </div>
      </div>

      <div className="adv-toggle" onClick={() => setAdvanced(a => !a)}>
        {advanced ? <IconChevronD size={13} /> : <IconChevronR size={13} />}
        {tt('고급', 'More')}
      </div>
      {advanced && (
        <div className="form-grid">
          {EXTRA_FIELDS.map(([k, ko, en]) => input(k, ko, en, k === 'comment' || k === 'copyright'))}
        </div>
      )}

      <div className="hint">
        {tt('저장하면 디스크에 있는 이 파일의 태그가 실제로 수정됩니다.', 'Saving physically rewrites this file’s tags on disk.')}
        {' '}{tt('파일', 'File')}: {track.relpath}
      </div>
      {error && <div className="hint" style={{ color: 'var(--accent-ind)' }}>{error}</div>}
    </Modal>
  );
}
