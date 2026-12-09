import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import SongsList from './SongsList.jsx';
import { Collage } from './Sidebar.jsx';
import { api, fmtTotal } from '../api.js';
import { tt } from '../i18n.js';
import { IconMore, IconPlay, IconShuffle } from './icons.jsx';

export default function PlaylistView({
  playlist, onPlay, openContext, openOptions, artVersion, playingKey,
  playingTrack, playingSource, onChanged, onDeleted, showToast, startRenaming, onDeleteFiles, onDropPlaylist
}) {
  const playlistKey = `${playlist.libId}:${playlist.id}`;
  const loadSeq = useRef(0);
  const [trackState, setTrackState] = useState({ key: null, playlist: null, tracks: [] });
  const [renaming, setRenaming] = useState(!!startRenaming);
  const [name, setName] = useState(playlist.name);
  const tracksReady = trackState.key === playlistKey;
  const displayPlaylist = tracksReady ? playlist : (trackState.playlist || playlist);
  const displayKey = `${displayPlaylist.libId}:${displayPlaylist.id}`;
  const tracks = trackState.tracks;
  const queueSource = { type: 'playlist', key: playlistKey };

  const load = useCallback(async () => {
    const key = playlistKey;
    const target = playlist;
    const seq = ++loadSeq.current;
    const next = await api.playlistTracks(playlist.libId, playlist.id);
    if (loadSeq.current === seq) setTrackState({ key, playlist: target, tracks: next });
    return next;
  }, [playlist, playlist.libId, playlist.id, playlistKey]);

  useEffect(() => { load(); }, [load, playlist.count, artVersion]);
  useEffect(() => {
    setName(displayPlaylist.name);
    setRenaming(tracksReady && !!startRenaming);
  }, [displayKey, displayPlaylist.name, startRenaming, tracksReady]);

  const totalSec = useMemo(() => tracks.reduce((s, t) => s + (t.duration || 0), 0), [tracks]);
  const duplicateIndices = useMemo(() => {
    const seen = new Set();
    const later = [];
    for (const track of tracks) {
      const path = String(track.relpath || '').replace(/\\/g, '/').normalize('NFC').toLowerCase();
      if (!path) continue;
      const identity = `${track.libId}:${path}`;
      if (seen.has(identity)) later.push(track.plIndex);
      else seen.add(identity);
    }
    return later;
  }, [tracks]);
  const displayCount = trackState.key ? tracks.length : displayPlaylist.count;
  const sourceMatches = playingSource?.type === 'playlist' && playingSource.key === playlistKey;
  const playingIndex = sourceMatches && playingTrack
    ? tracks.findIndex(t => t.plIndex === playingTrack.plIndex
      && t.libId === playingTrack.libId && t.relpath === playingTrack.relpath)
    : -1;

  const commitRename = async () => {
    setRenaming(false);
    if (!tracksReady) return;
    const n = name.trim();
    if (n && n !== playlist.name) {
      await api.renamePlaylist(playlist.libId, playlist.id, n);
      onChanged();
    } else setName(displayPlaylist.name);
  };

  const removeSelected = async list => {
    if (!tracksReady) return;
    await api.removeFromPlaylist(playlist.libId, playlist.id, list.map(t => t.plIndex));
    await load(); onChanged();
  };

  const removeDuplicates = async () => {
    if (!tracksReady || !duplicateIndices.length) return;
    await api.removeFromPlaylist(playlist.libId, playlist.id, duplicateIndices);
    await load();
    onChanged();
    const count = duplicateIndices.length;
    showToast(tt(
      `나중에 나온 중복 노래 ${count}곡을 제거했습니다`,
      `Removed ${count} later duplicate song${count === 1 ? '' : 's'}`
    ));
  };

  const reorder = async (from, to) => {
    if (!tracksReady) return;
    await api.reorderPlaylist(playlist.libId, playlist.id, from, to);
    await load();
    onChanged();   // the 4-art collage follows the track order — keep it fresh
  };

  const del = async () => {
    if (!tracksReady) return;
    await api.deletePlaylist(playlist.libId, playlist.id);
    showToast(tt(`“${playlist.name}” 플레이리스트를 삭제했습니다`, `Deleted playlist “${playlist.name}”`));
    onDeleted();
  };

  const shufflePlay = () => {
    if (!tracksReady) return;
    const q = [...tracks].filter(t => !t.missing);
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    if (q.length) onPlay(q, 0, queueSource);
  };

  const playFromPlaylist = (list, index) => onPlay(list, index, queueSource);

  const openPlaylistOptions = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    openOptions({ clientX: rect.left, clientY: rect.bottom + 4 }, [
      { label: tt('이름 변경', 'Rename Playlist'), onClick: () => setRenaming(true) },
      {
        label: tt('중복 노래 제거', 'Remove Duplicate Songs'),
        disabled: !tracksReady || !duplicateIndices.length,
        onClick: removeDuplicates
      },
      { sep: true },
      { label: tt('플레이리스트 삭제', 'Delete Playlist'), danger: true, onClick: del }
    ]);
  };

  return (
    <>
      <div className="pl-head">
        <div className="pl-collage">
          <Collage libId={displayPlaylist.libId} arts={displayPlaylist.arts} size={190} artVersion={artVersion} />
        </div>
        <div className="pl-info">
          {renaming ? (
            <input className="search pl-rename" autoFocus value={name}
              onChange={e => setName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={e => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') { setName(displayPlaylist.name); setRenaming(false); }
              }} />
          ) : (
            <h1 className="pl-title" onDoubleClick={() => tracksReady && setRenaming(true)}
              title={tt('더블클릭하여 이름 변경', 'Double-click to rename')}>
              {displayPlaylist.name}
            </h1>
          )}
          <div className="pl-meta">
            {tt(`${displayCount}개의 항목`, `${displayCount} items`)}{totalSec ? ` · ${fmtTotal(totalSec)}` : ''}
          </div>
          <div className="pl-actions">
            <button className="btn primary btn-ico" disabled={!tracksReady || !tracks.length}
              onClick={() => playFromPlaylist(tracks, 0)}><IconPlay size={13} /> {tt('재생', 'Play')}</button>
            <button className="btn primary btn-ico" disabled={!tracksReady || !tracks.length}
              onClick={shufflePlay}><IconShuffle size={13} /> {tt('임의 재생', 'Shuffle')}</button>
            <span style={{ flex: 1 }} />
            <button className="btn-icon" title={tt('플레이리스트 옵션', 'Playlist Options')}
              disabled={!tracksReady} onClick={openPlaylistOptions}><IconMore /></button>
          </div>
        </div>
      </div>
      <div className="view-body">
        <SongsList
          tracks={tracks}
          onPlay={tracksReady ? playFromPlaylist : () => {}}
          onContext={(e, list) => tracksReady && openContext(e, list, {
            onRemove: () => removeSelected(list),
            playlistView: true,
            queueSource
          })}
          artVersion={artVersion}
          playingKey={playingKey}
          playingIndex={playingIndex}
          listKey={displayKey}
          reorderable={tracksReady}
          onReorder={tracksReady ? reorder : undefined}
          onDropPlaylist={onDropPlaylist}
          onDelete={tracksReady ? removeSelected : undefined}
        />
      </div>
    </>
  );
}
