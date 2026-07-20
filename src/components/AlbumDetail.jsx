import React, { useMemo } from 'react';
import SongsList from './SongsList.jsx';
import { artUrl, fmtTime, displayYear } from '../api.js';
import { tt } from '../i18n.js';
import { IconPlay, IconPencil, IconMore } from './icons.jsx';

export default function AlbumDetail({
  album, onBack, onEdit, onMenu, onArtist, menuOpen,
  onPlay, onContext, artVersion, playingKey, onDelete
}) {
  const tracks = useMemo(() =>
    [...album.tracks].sort((a, b) =>
      (a.discnum || 0) - (b.discnum || 0) || (a.tracknum || 0) - (b.tracknum || 0)),
    [album]);
  const art = artUrl({ libId: album.libId, artkey: album.artkey }, artVersion);
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);

  return (
    <>
      <div className="album-head">
        <div className="album-head-art" style={art ? { backgroundImage: `url("${art}")` } : {}}>
          {!art && '♪'}
        </div>
        <div className="album-head-info">
          <h1>{album.album}</h1>
          <div className="artist artist-link" title={tt('아티스트 페이지로 이동', 'Go to artist page')}
            onClick={() => onArtist && onArtist(album.artist)}>
            {album.artist}
          </div>
          <div className="meta">
            {[album.genre, displayYear(album.year), tt(`${tracks.length}곡`, `${tracks.length} songs`), fmtTime(total)]
              .filter(Boolean).join(' · ')}
          </div>
          <div className="actions">
            <button className="btn primary btn-ico" onClick={() => onPlay(tracks, 0)}>
              <IconPlay size={13} /> {tt('재생', 'Play')}
            </button>
            <button className="btn-icon accent" title={tt('앨범 편집', 'Edit Album')} onClick={onEdit}>
              <IconPencil />
            </button>
            <button className={'btn-icon accent' + (menuOpen ? ' on' : '')} title={tt('더 보기', 'More')}
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect();
                onMenu && onMenu({ clientX: r.left, clientY: r.bottom + 4 });
              }}>
              <IconMore />
            </button>
          </div>
        </div>
      </div>
      <div className="view-body">
        <SongsList tracks={tracks} showAlbum={false}
          onPlay={onPlay} onContext={onContext}
          artVersion={artVersion} playingKey={playingKey} onDelete={onDelete} />
      </div>
    </>
  );
}
