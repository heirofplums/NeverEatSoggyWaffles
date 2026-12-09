import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { artUrl, fmtTime, winCtl, platform } from '../api.js';
import { tt } from '../i18n.js';
import {
  IconMenu, IconShuffle, IconRepeat, IconRepeatOne, IconPrev, IconNext,
  IconPlay, IconPause, IconVolMute, IconVol0, IconVol1, IconVol2, IconKnob, IconWave,
  IconQueue, IconLyrics, IconWinMin, IconWinMax, IconWinRestore, IconWinClose
} from './icons.jsx';
import EqPanel from './Equalizer.jsx';
import logoWide from '../logo-nesw-wide.svg';
import logoSquare from '../logo-nesw-square.svg';

/** Custom min/maximize/close buttons for the frameless title bar. */
function WindowControls() {
  const [maxed, setMaxed] = useState(false);
  useEffect(() => {
    let off = () => {};
    if (winCtl.isMaximized) winCtl.isMaximized().then(setMaxed).catch(() => {});
    if (winCtl.onMaximizeChange) off = winCtl.onMaximizeChange(setMaxed);
    return off;
  }, []);
  // macOS draws its own traffic-light buttons; only Windows/Linux need these.
  if (platform === 'darwin') return null;
  return (
    <div className="win-ctrls">
      <button className="btn-icon win-btn" title={tt('최소화', 'Minimize')}
        onClick={() => winCtl.minimize && winCtl.minimize()}><IconWinMin size={16} /></button>
      <button className="btn-icon win-btn" title={maxed ? tt('이전 크기로', 'Restore') : tt('최대화', 'Maximize')}
        onClick={() => winCtl.toggleMaximize && winCtl.toggleMaximize()}>
        {maxed ? <IconWinRestore size={15} /> : <IconWinMax size={15} />}
      </button>
      <button className="btn-icon win-btn close" title={tt('닫기', 'Close')}
        onClick={() => winCtl.close && winCtl.close()}><IconWinClose size={16} /></button>
    </div>
  );
}

/** Mount/unmount wrapper that plays a fast, smooth scale/fade in BOTH directions. */
function PopAnim({ open, children }) {
  const [render, setRender] = useState(open);
  useEffect(() => {
    if (open) { setRender(true); return; }
    const t = setTimeout(() => setRender(false), 170);
    return () => clearTimeout(t);
  }, [open]);
  if (!render) return null;
  return <div className={'pop-anim' + (open ? ' in' : ' out')}>{children}</div>;
}

function VolIcon({ v, size = 20 }) {
  if (v <= 0) return <IconVolMute size={size} />;
  if (v < 0.4) return <IconVol0 size={size} />;
  if (v < 0.75) return <IconVol1 size={size} />;
  return <IconVol2 size={size} />;
}

export default function TopBar({
  current, player, onToggle, onNext, onPrev, onSeek, onVolume, onMute,
  onShuffle, onRepeat, sidebarVisible, onToggleSidebar, searchSort,
  eq, onEqChange, onEqSaveProfile, onEqDeleteProfile, combineVolEq, onFF, onRW, onScrub,
  rightPanel, onTogglePanel, onPopupOpen, onArtClick
}) {
  const [volOpen, setVolOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const volumeWheel = useRef({ volume: player.volume, onVolume });
  volumeWheel.current = { volume: player.volume, onVolume };
  useEffect(() => {
    if (!(combineVolEq ? eqOpen : volOpen)) return;
    const wheel = event => {
      if (!event.deltaY || event.ctrlKey) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const delta = Math.max(-5, Math.min(5, event.deltaY * unit / 100)) * 0.02;
      const state = volumeWheel.current;
      const next = Math.max(0, Math.min(1, state.volume - delta));
      state.volume = next;
      state.onVolume(next);
    };
    window.addEventListener('wheel', wheel, { passive: false });
    return () => window.removeEventListener('wheel', wheel);
  }, [combineVolEq, eqOpen, volOpen]);
  const [volExiting, setVolExiting] = useState(false);
  const [eqExiting, setEqExiting] = useState(false);
  const [exitingPanel, setExitingPanel] = useState(null);
  const previousVolOpen = useRef(volOpen);
  const previousEqOpen = useRef(eqOpen);
  const previousPanel = useRef(rightPanel);
  const previousCombineVolEq = useRef(combineVolEq);
  const firstWave = useRef(true);
  const [waveTick, setWaveTick] = useState(0);
  const [playbackPulse, setPlaybackPulse] = useState({ shuffle: 0, previous: 0, play: 0, next: 0, repeat: 0 });
  const pulsePlayback = control => {
    setPlaybackPulse(pulses => ({ ...pulses, [control]: pulses[control] + 1 }));
  };
  useLayoutEffect(() => {
    const changed = previousCombineVolEq.current !== combineVolEq;
    previousCombineVolEq.current = combineVolEq;
    if (!changed) return;
    setVolExiting(false);
    setEqExiting(false);
  }, [combineVolEq]);
  useLayoutEffect(() => {
    const previous = previousPanel.current;
    previousPanel.current = rightPanel;
    if (!previous || previous === rightPanel) {
      setExitingPanel(null);
      return undefined;
    }
    setExitingPanel(previous);
    const timer = setTimeout(() => {
      setExitingPanel(current => current === previous ? null : current);
    }, 420);
    return () => clearTimeout(timer);
  }, [rightPanel]);
  useLayoutEffect(() => {
    const wasOpen = previousVolOpen.current;
    previousVolOpen.current = volOpen;
    if (volOpen) {
      setVolExiting(false);
      return undefined;
    }
    if (!wasOpen) return undefined;
    setVolExiting(true);
    const timer = setTimeout(() => setVolExiting(false), 420);
    return () => clearTimeout(timer);
  }, [volOpen]);
  useLayoutEffect(() => {
    const wasOpen = previousEqOpen.current;
    previousEqOpen.current = eqOpen;
    if (eqOpen) {
      setEqExiting(false);
      return undefined;
    }
    if (!wasOpen) return undefined;
    setEqExiting(true);
    const timer = setTimeout(() => setEqExiting(false), 420);
    return () => clearTimeout(timer);
  }, [eqOpen]);
  useEffect(() => {
    if (firstWave.current) { firstWave.current = false; return; }
    if (!combineVolEq) setWaveTick(t => t + 1); // one ripple per open/close
  }, [eqOpen]); // eslint-disable-line
  const volRef = useRef(null);
  const eqRef = useRef(null);

  // hold the Next button to fast-forward; a short press skips as usual
  const hold = useRef({ t: null, held: false });
  const nextDown = () => {
    hold.current.held = false;
    clearTimeout(hold.current.t);
    hold.current.t = setTimeout(() => { hold.current.held = true; onFF(true); }, 350);
  };
  const nextUp = () => {
    clearTimeout(hold.current.t);
    pulsePlayback('next');
    if (hold.current.held) { hold.current.held = false; onFF(false); }
    else onNext();
  };
  const nextCancel = () => {
    clearTimeout(hold.current.t);
    if (hold.current.held) { hold.current.held = false; onFF(false); }
  };
  // hold the Previous button to rewind
  const holdP = useRef({ t: null, held: false });
  const prevDown = () => {
    holdP.current.held = false;
    clearTimeout(holdP.current.t);
    holdP.current.t = setTimeout(() => { holdP.current.held = true; onRW(true); }, 350);
  };
  const prevUp = () => {
    clearTimeout(holdP.current.t);
    pulsePlayback('previous');
    if (holdP.current.held) { holdP.current.held = false; onRW(false); }
    else onPrev();
  };
  const prevCancel = () => {
    clearTimeout(holdP.current.t);
    if (holdP.current.held) { holdP.current.held = false; onRW(false); }
  };
  const openVol = () => { onPopupOpen && onPopupOpen(); setVolOpen(o => !o); };
  const openEq = () => { onPopupOpen && onPopupOpen(); setEqOpen(o => !o); };

  useEffect(() => {
    if (!volOpen && !eqOpen) return;
    const onDown = e => {
      if (volRef.current && !volRef.current.contains(e.target)) setVolOpen(false);
      if (eqRef.current && !eqRef.current.contains(e.target)) setEqOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [volOpen, eqOpen]);

  const art = current ? artUrl(current, player.artVersion || 0) : null;
  const dur = isFinite(player.dur) ? player.dur : 0;
  const prog = dur ? (player.time / dur) * 100 : 0;
  const panelButtonClass = kind => 'btn-icon panel-btn'
    + (rightPanel === kind ? ' on' : '')
    + (rightPanel !== kind && exitingPanel === kind ? ' exiting' : '');

  return (
    <div className="topbar">
      <div className="brand">
        <div className="brand-logo-stage" role="img" aria-label="NESW">
          <div className="brand-logo brand-logo-wide" aria-hidden="true"
            style={{ WebkitMaskImage: `url("${logoWide}")`, maskImage: `url("${logoWide}")` }} />
          <div className="brand-logo brand-logo-square" aria-hidden="true"
            style={{ WebkitMaskImage: `url("${logoSquare}")`, maskImage: `url("${logoSquare}")` }} />
        </div>
      </div>
      <button className="btn-icon" title={sidebarVisible ? tt('사이드바 숨기기', 'Hide Sidebar') : tt('사이드바 표시', 'Show Sidebar')}
        onClick={onToggleSidebar}><IconMenu size={19} /></button>

      <div className="controls">
        <button className={'btn-icon' + (player.shuffle ? ' on' : '')}
          title={tt('임의 재생', 'Shuffle')} onClick={() => { pulsePlayback('shuffle'); onShuffle(); }}>
          <span key={playbackPulse.shuffle} className={'playback-icon-stage' + (playbackPulse.shuffle ? ' exiting' : '')}>
            <IconShuffle size={17} />
          </span>
        </button>
        <button className="btn-icon" title={tt('이전 (길게 누르면 되감기)', 'Previous (hold to rewind)')}
          onMouseDown={prevDown} onMouseUp={prevUp} onMouseLeave={prevCancel}>
          <span key={playbackPulse.previous} className={'playback-icon-stage quick' + (playbackPulse.previous ? ' exiting' : '')}>
            <IconPrev size={18} />
          </span>
        </button>
        <button className="btn-icon big" onClick={() => { pulsePlayback('play'); onToggle(); }} title={tt('재생/일시정지', 'Play/Pause')}>
          <span key={playbackPulse.play} className={'playback-icon-stage quick' + (playbackPulse.play ? ' exiting' : '')}>
            {player.playing ? <IconPause size={25} /> : <IconPlay size={25} />}
          </span>
        </button>
        <button className="btn-icon" title={tt('다음 (길게 누르면 빨리 감기)', 'Next (hold to fast-forward)')}
          onMouseDown={nextDown} onMouseUp={nextUp} onMouseLeave={nextCancel}>
          <span key={playbackPulse.next} className={'playback-icon-stage quick' + (playbackPulse.next ? ' exiting' : '')}>
            <IconNext size={18} />
          </span>
        </button>
        <button className={'btn-icon' + (player.repeat !== 'off' ? ' on' : '')}
          title={player.repeat === 'one' ? tt('한 곡 반복', 'Repeat One') : player.repeat === 'all' ? tt('전체 반복', 'Repeat All') : tt('반복', 'Repeat')}
          onClick={() => { pulsePlayback('repeat'); onRepeat(); }}>
          <span key={playbackPulse.repeat} className={'playback-icon-stage' + (playbackPulse.repeat ? ' exiting' : '')}>
            {player.repeat === 'one' ? <IconRepeatOne size={17} /> : <IconRepeat size={17} />}
          </span>
        </button>
      </div>

      <div className="now-pill">
        {current ? <>
          <div className="np-art np-art-link" title={tt('앨범으로 이동', 'Go to Album')}
            onClick={onArtClick}
            style={art ? { backgroundImage: `url("${art}")` } : {}} />
          <div className="np-mid">
            <div className="np-title">{current.title}</div>
            <div className="np-sub">
              {[current.artist, current.album].filter(Boolean).join(' — ') || ' '}
            </div>
            <div className="np-seek">
              <span>{fmtTime(player.time)}</span>
              <input type="range" min="0" max={dur || 0} step="0.1"
                style={{ '--prog': prog }}
                value={Math.min(player.time, dur || 0)}
                onChange={e => onSeek(parseFloat(e.target.value))}
                onPointerDown={() => onScrub && onScrub(true)}
                onPointerUp={() => onScrub && onScrub(false)}
                onPointerCancel={() => onScrub && onScrub(false)}
                onBlur={() => onScrub && onScrub(false)} />
              <span>{fmtTime(dur || (current && current.duration))}</span>
            </div>
          </div>
        </> : <div className="np-empty">{tt('재생 중이 아님', 'Not Playing')}</div>}
      </div>

      <div className="top-right">
      <div key={combineVolEq ? 'combined' : 'split'} className={'vol-eq-set' + (combineVolEq ? ' combined' : '')}>
      {combineVolEq ? (
        <div className="pop-wrap" ref={eqRef}>
          <button className={'btn-icon panel-btn knob-panel-btn knob-button' + (eqOpen ? ' on' : eqExiting ? ' exiting' : '')} title={tt('볼륨 및 이퀄라이저', 'Volume & Equalizer')}
            onClick={openEq}>
            <span className="knob-stage">
              <IconKnob size={17} className={'knob-anim' + (eqOpen ? ' open' : '')} />
            </span>
          </button>
          <PopAnim open={eqOpen}>
            <EqPanel combined eq={eq} onChange={onEqChange} onSaveProfile={onEqSaveProfile}
              onDeleteProfile={onEqDeleteProfile}
              volume={player.volume} onVolume={onVolume} onMute={onMute} />
          </PopAnim>
        </div>
      ) : (
        <>
          <div className="pop-wrap" ref={volRef}>
            <button className={'btn-icon panel-btn volume-panel-btn' + (volOpen ? ' on' : volExiting ? ' exiting' : '')} title={tt('음량', 'Volume')}
              onClick={openVol}>
              <VolIcon v={player.volume} />
            </button>
            <PopAnim open={volOpen}>
              <div className="vol-pop" onMouseDown={e => e.stopPropagation()}>
                <button className="btn-icon" title={tt('음소거', 'Mute')} onClick={onMute}>
                  <VolIcon v={player.volume} size={20} />
                </button>
                <input className="thin-range" type="range" min="0" max="1" step="0.01"
                  style={{ '--pv': player.volume * 100 }}
                  value={player.volume} onChange={e => onVolume(parseFloat(e.target.value))} />
                <span className="vol-num">{Math.round(player.volume * 100)}</span>
              </div>
            </PopAnim>
          </div>
          <div className="pop-wrap" ref={eqRef}>
            <button className={'btn-icon wave-panel-button' + (eqOpen ? ' on' : eqExiting ? ' exiting' : '')} title={tt('이퀄라이저', 'Equalizer')}
              onClick={openEq}>
              <span className="wave-panel-stage">
                <span className="wave-enter-stage">
                  <span key={waveTick} className={'wave-anim' + (waveTick ? ' ripple' : '')}><IconWave size={19} /></span>
                </span>
              </span>
            </button>
            <PopAnim open={eqOpen}>
              <EqPanel eq={eq} onChange={onEqChange} onSaveProfile={onEqSaveProfile}
                onDeleteProfile={onEqDeleteProfile} />
            </PopAnim>
          </div>
        </>
      )}
      </div>
      <button className={panelButtonClass('lyrics')}
        title={tt('가사', 'Lyrics')} onClick={() => onTogglePanel('lyrics')}>
        <IconLyrics size={18} />
      </button>
      <button className={panelButtonClass('queue')}
        title={tt('재생 대기 및 기록', 'Up Next & History')} onClick={() => onTogglePanel('queue')}>
        <IconQueue size={18} />
      </button>
      </div>

      <div className={'topbar-search' + (!sidebarVisible ? ' open' : '')}
        aria-hidden={sidebarVisible} inert={sidebarVisible ? '' : undefined}>
        {searchSort}
      </div>

      <WindowControls />
    </div>
  );
}
