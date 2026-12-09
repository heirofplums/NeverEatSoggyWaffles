import React, { useState, useRef, useEffect } from 'react';
import Modal from './Modal.jsx';
import GenreInput from './GenreInput.jsx';
import ArtEditor from './ArtEditor.jsx';
import { api, artUrl } from '../api.js';
import { tt } from '../i18n.js';
import { IconPencil, IconChevronR, IconChevronD } from './icons.jsx';

const ALBUM_EXTRA = [
  ['composer', '작곡가', 'Composer'], ['conductor', '지휘자', 'Conductor'],
  ['grouping', '그룹', 'Grouping'], ['publisher', '발매사', 'Publisher'],
  ['discCount', '전체 디스크 수', 'Disc Count'], ['copyright', '저작권', 'Copyright'],
  ['comment', '설명', 'Comment']
];

/**
 * Album-level editing: fields cascade to the tags of EVERY track in the album,
 * and new artwork is embedded into every track file (all locally).
 */
export default function AlbumEditModal({ album, artVersion, close, onSaved }) {
  const [form, setForm] = useState({
    album: album.album || '',
    albumartist: album.tracks[0]?.albumartist || '',
    artist: album.tracks.every(t => t.artist === album.tracks[0]?.artist) ? (album.tracks[0]?.artist || '') : '',
    year: album.year || '',
    genre: album.genre || ''
  });
  const orig = useRef({ ...form });
  const [advanced, setAdvanced] = useState(false);

  // prefill extended fields from the first track's real tags
  useEffect(() => {
    (async () => {
      const first = album.tracks[0];
      if (!first) return;
      const d = await api.trackDetail(first.libId, first.id).catch(() => null);
      if (!d) return;
      const extra = {};
      for (const [k] of ALBUM_EXTRA) extra[k] = d[k] ?? '';
      orig.current = { ...orig.current, ...extra };
      setForm(f => ({ ...extra, ...f }));
    })();
  }, [album]); // eslint-disable-line
  const [newArt, setNewArt] = useState(null);   // final cropped dataURL
  const [rawImage, setRawImage] = useState(null); // dataURL being cropped
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const fileInput = useRef(null);

  const loadImageFile = file => {
    if (!file || !file.type.startsWith('image/')) return;
    const r = new FileReader();
    r.onload = () => setRawImage(r.result);
    r.readAsDataURL(file);
  };

  const save = async () => {
    const fields = {};
    for (const k of Object.keys(form)) {
      if (String(form[k] ?? '') !== String(orig.current[k] ?? '')) fields[k] = form[k];
    }
    if (newArt) {
      fields.artDataBase64 = newArt.split(',')[1];
      fields.artMime = 'image/jpeg';
    }
    if (!Object.keys(fields).length) { close(); return; }
    setSaving(true);
    try {
      const r = await api.writeAlbum(album.libId, album.artkey, fields);
      if (r?.errors?.length) {
        // keep the modal open so the error is actually readable
        setSaving(false);
        setError(tt(
          `${r.errors.length}개 파일 저장 실패: ${r.errors[0]}`,
          `${r.errors.length} file(s) failed: ${r.errors[0]}`));
        return;
      }
      onSaved(r?.updated ?? album.tracks.length, r?.artkey);
    } catch (e) {
      setError(tt('저장 실패: ', 'Save failed: ') + (e.message || e));
      setSaving(false);
    }
  };

  const currentArt = newArt || artUrl({ libId: album.libId, artkey: album.artkey }, artVersion);

  return (
    <>
      <Modal title={`${tt('앨범 편집', 'Edit Album')} — ${album.album}`} close={close} actions={<>
        <button className="btn" onClick={close}>{tt('취소', 'Cancel')}</button>
        <button className="btn primary" disabled={saving} onClick={save}>
          {saving ? tt('저장 중…', 'Saving…') : tt(`${album.tracks.length}개 파일에 저장`, `Save to ${album.tracks.length} Files`)}
        </button>
      </>}>
        <div
          className={'art-drop' + (over ? ' over' : '')}
          style={currentArt ? { backgroundImage: `url("${currentArt}")`, color: 'transparent' } : {}}
          onClick={() => fileInput.current?.click()}
          onDragOver={e => { e.preventDefault(); e.stopPropagation(); setOver(true); }}
          onDragLeave={e => { e.stopPropagation(); setOver(false); }}
          onDrop={e => {
            e.preventDefault(); e.stopPropagation(); setOver(false);
            loadImageFile(e.dataTransfer.files?.[0]);
          }}>
          {tt('이미지를 여기에 드래그하거나 클릭하여 선택하세요 — 아트워크가 이 앨범의 모든 트랙에 삽입됩니다', 'Drop an image here or click to choose — the artwork is embedded into every track of this album')}
          <button type="button" className="art-edit-badge" title={tt('이미지 선택', 'Choose image')}
            onClick={e => { e.stopPropagation(); fileInput.current?.click(); }}>
            <IconPencil size={14} />
          </button>
        </div>
        <input ref={fileInput} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { loadImageFile(e.target.files?.[0]); e.target.value = ''; }} />

        <div className="form-grid">
          <div className="field full">
            <label>{tt('앨범', 'Album')}</label>
            <input list="dl-album" value={form.album} onChange={e => setForm(f => ({ ...f, album: e.target.value }))} />
          </div>
          <div className="field full">
            <label>{tt('앨범 아티스트', 'Album Artist')}</label>
            <input list="dl-albumartist" value={form.albumartist} onChange={e => setForm(f => ({ ...f, albumartist: e.target.value }))} />
          </div>
          <div className="field full">
            <label>{tt('아티스트 (모든 트랙에 적용)', 'Artist (applied to all tracks)')}</label>
            <input list="dl-artist" value={form.artist} onChange={e => setForm(f => ({ ...f, artist: e.target.value }))} />
          </div>
          <div className="field">
            <label>{tt('연도', 'Year')}</label>
            <input value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} />
          </div>
          <div className="field">
            <label>{tt('장르', 'Genre')}</label>
            <GenreInput value={form.genre} onChange={e => setForm(f => ({ ...f, genre: e.target.value }))} />
          </div>
        </div>
        <div className="adv-toggle" onClick={() => setAdvanced(a => !a)}>
          {advanced ? <IconChevronD size={13} /> : <IconChevronR size={13} />}
          {tt('고급', 'More')}
        </div>
        {advanced && (
          <div className="form-grid">
            {ALBUM_EXTRA.map(([k, ko, en]) => (
              <div key={k} className={'field' + (k === 'comment' || k === 'copyright' ? ' full' : '')}>
                <label>{tt(ko, en)}</label>
                <input value={form[k] ?? ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
              </div>
            ))}
          </div>
        )}

        <div className="hint">
          {tt(`변경 사항은 이 앨범의 ${album.tracks.length}개 트랙 전체에 적용되며, 각 파일의 태그가 디스크에서 수정됩니다.`, `Changes cascade to all ${album.tracks.length} tracks in this album — each file\u2019s tags are rewritten on disk.`)}
        </div>
        {error && <div className="hint" style={{ color: 'var(--accent-ind)' }}>{error}</div>}
      </Modal>

      {rawImage && (
        <ArtEditor dataUrl={rawImage}
          onApply={cropped => { setNewArt(cropped); setRawImage(null); }}
          close={() => setRawImage(null)} />
      )}
    </>
  );
}
