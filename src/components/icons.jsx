import React from 'react';

const I = ({ d, size = 16, style, className }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor"
    style={{ display: 'block', ...style }} className={className} aria-hidden="true">
    <path d={d} />
  </svg>
);

export const IconPlay = p => <I {...p} d="M8 5v14l11-7z" />;
export const IconPause = p => <I {...p} d="M6 5h4v14H6zm8 0h4v14h-4z" />;
export const IconPrev = p => <I {...p} d="M6 6h2v12H6zm14 0l-10 6 10 6z" />;
export const IconNext = p => <I {...p} d="M16 6h2v12h-2zM4 6l10 6-10 6z" />;
export const IconShuffle = p => <I {...p} d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />;
export const IconRepeat = p => <I {...p} d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />;
export const IconRepeatOne = p => <I {...p} d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z" />;
export const IconMenu = p => <I {...p} d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" />;
export const IconGear = p => <I {...p} d="M19.14 12.94a7.07 7.07 0 000-1.88l2.03-1.58a.5.5 0 00.12-.64l-1.92-3.32a.5.5 0 00-.61-.22l-2.39.96a7.03 7.03 0 00-1.62-.94l-.36-2.54a.5.5 0 00-.5-.42h-3.84a.5.5 0 00-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 00-.61.22L2.65 8.84a.5.5 0 00.12.64l2.03 1.58a7.07 7.07 0 000 1.88l-2.03 1.58a.5.5 0 00-.12.64l1.92 3.32c.13.23.4.32.61.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54a.5.5 0 00.5.42h3.84a.5.5 0 00.5-.42l.36-2.54a7.03 7.03 0 001.62-.94l2.39.96c.21.1.48.01.61-.22l1.92-3.32a.5.5 0 00-.12-.64l-2.03-1.58zM12 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z" />;
export const IconClock = p => <I {...p} d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 2a8 8 0 110 16 8 8 0 010-16zm-1 3h1.8v5l4 2.4-.9 1.5-4.9-2.9V7z" />;
export const IconKnob = ({ size = 16, style, className }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none"
    shapeRendering="geometricPrecision" style={{ display: 'block', ...style }}
    className={className} aria-hidden="true">
    <g className="knob-glyph">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.15" />
      <path d="M11.95 12.05 6.5 15.2" stroke="currentColor" strokeWidth="2.15"
        strokeLinecap="round" />
    </g>
  </svg>
);
export const IconWave = ({ size = 18, style, className }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor"
    style={{ display: 'block', ...style }} className={className} aria-hidden="true">
    <rect x="4" y="10" width="3" height="8" rx="1.5" />
    <rect x="10.5" y="5" width="3" height="13" rx="1.5" />
    <rect x="17" y="8" width="3" height="10" rx="1.5" />
  </svg>
)
export const IconMic = p => <I {...p} d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3zm5-3a5 5 0 01-10 0H5a7 7 0 006 6.92V21h2v-3.08A7 7 0 0019 11h-2z" />;
export const IconDisc = p => <I {...p} d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 13a3 3 0 110-6 3 3 0 010 6z" />;
export const IconNote = p => <I {...p} d="M12 3v10.55A4 4 0 1014 17V7h4V3h-6z" />;
export const IconHash = p => <I {...p} d="M10 3L9.2 8H5v2h3.9l-.6 4H4v2h4l-.8 5h2l.8-5h4l-.8 5h2l.8-5h4v-2h-3.7l.6-4H20V8h-3.9l.8-5h-2l-.8 5h-4l.8-5h-2zm1.1 7h4l-.6 4h-4l.6-4z" />;
export const IconSort = p => <I {...p} d="M3 6h18v2H3zm3 5h12v2H6zm4 5h4v2h-4z" />;
export const IconMore = p => <I {...p} d="M6 10a2 2 0 110 4 2 2 0 010-4zm6 0a2 2 0 110 4 2 2 0 010-4zm6 0a2 2 0 110 4 2 2 0 010-4z" />;
export const IconPencil = p => <I {...p} d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />;
export const IconTrash = p => <I {...p} d="M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />;
export const IconRevert = p => <I {...p} d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />;
export const IconCheck = p => <I {...p} d="M9 16.2l-3.5-3.5L4 14.2 9 19.2 20 8.2l-1.4-1.4z" />;
export const IconMinus = p => <I {...p} d="M5 11h14v2H5z" />;
export const IconPlus = p => <I {...p} d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z" />;
export const IconChevronR = p => <I {...p} d="M9 6l6 6-6 6z" />;
export const IconChevronD = p => <I {...p} d="M6 9l6 6 6-6z" />;
const VolBase = ({ size = 17, style, className, waves = 0, mute = false }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} style={{ display: 'block', ...style }}
    className={className} aria-hidden="true">
    <path d="M3.5 9H7l5-4.5v15L7 15H3.5z" fill="currentColor" />
    {waves >= 1 && <path d="M15 9.4a3.9 3.9 0 010 5.2" stroke="currentColor" strokeWidth="1.9"
      fill="none" strokeLinecap="round" />}
    {waves >= 2 && <path d="M17.7 7a7.4 7.4 0 010 10" stroke="currentColor" strokeWidth="1.9"
      fill="none" strokeLinecap="round" />}
    {mute && <path d="M15.6 9.8l4.6 4.6M20.2 9.8l-4.6 4.6" stroke="currentColor" strokeWidth="1.9"
      fill="none" strokeLinecap="round" />}
  </svg>
);
export const IconVolMute = p => <VolBase {...p} mute />;
export const IconVol0 = p => <VolBase {...p} />;
export const IconVol1 = p => <VolBase {...p} waves={1} />;
export const IconVol2 = p => <VolBase {...p} waves={2} />;

// Window controls (Windows-style glyphs on a 24x24 grid).
export const IconWinMin = p => <I {...p} d="M5 11.25h14v1.5H5z" />;
// Square shapes drawn as even strokes — crisper than tiny filled rings.
export const IconWinMax = ({ size = 15, style, className }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" style={{ display: 'block', ...style }}
    className={className} aria-hidden="true">
    <rect x="5" y="5" width="14" height="14" rx="1.4" />
  </svg>
);
export const IconWinRestore = ({ size = 15, style, className }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"
    style={{ display: 'block', ...style }} className={className} aria-hidden="true">
    <rect x="4.5" y="7.5" width="11" height="11" rx="1.3" />
    <path d="M8 7.5V4.5h11v11h-3" />
  </svg>
);
export const IconWinClose = p => (
  <I {...p} d="M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z" />
);

export const IconHome = p => <I {...p} d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z" />;
export const IconQueue = p => <I {...p} d="M3 6h12v2H3zm0 5h12v2H3zm0 5h8v2H3zm13-2l6 3.5-6 3.5z" />;
export const IconLyrics = p => <I {...p} d="M4 4h16a1 1 0 011 1v10a1 1 0 01-1 1h-9l-5 4v-4H4a1 1 0 01-1-1V5a1 1 0 011-1zm2 4v1.8h12V8H6zm0 4v1.8h8V12H6z" />;
