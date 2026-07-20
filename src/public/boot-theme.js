(() => {
  const DEFAULT_ACCENT = '#fa233b';
  const SCHEMES = [
    ['cherry', '#f34a44', '#f34a44'],
    ['tangerine', '#ff9500', '#ff9500'],
    ['lemon', '#f2b705', '#f2b705'],
    ['lime', '#34c759', '#34c759'],
    ['sapphire', '#007aff', '#007aff'],
    ['grape', '#bf5af2', '#bf5af2'],
    ['bubblegum', '#ff4d97', '#ff4d97'],
    ['cream-black', '#e7dcc0', '#161616'],
    ['neon', '#8ede5a', '#5a2d82'],
    ['grapefruit', '#ff5e62', '#ffb347'],
    ['ocean', '#74e7ff', '#0036a6'],
    ['mono', '#f5f5f7', '#1d1d1f'],
    ['mint-navy', '#2ee6c6', '#1a2b5c']
  ];
  const LEGACY_SCHEMES = [
    ['cherry', '#fa233b', '#fa233b'],
    ['cherry', '#ff3030', '#ff3030'],
    ['cherry', '#ff4f63', '#ff4f63'],
    ['lemon', '#ffcc00', '#ffcc00'],
    ['lemon', '#b88700', '#b88700'],
    ['lime', '#5eea7d', '#5eea7d'],
    ['ocean', '#00c6ff', '#0052d4'],
    ['grapefruit', '#ff8a7a', '#ffb347']
  ];

  const valid = c => /^#[0-9a-fA-F]{6}$/.test(c || '');
  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const soft = (h, a) => {
    const [r, g, b] = rgb(h);
    return `rgba(${r},${g},${b},${a})`;
  };
  const lum = h => {
    const [r, g, b] = rgb(h);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  const on = c => (lum(c) > 0.6 ? '#141414' : '#ffffff');
  const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
  const hexByte = v => clamp(v).toString(16).padStart(2, '0');
  const mixHex = (a, b, amount) => {
    const ar = rgb(a), br = rgb(b);
    return `#${hexByte(ar[0] + (br[0] - ar[0]) * amount)}${hexByte(ar[1] + (br[1] - ar[1]) * amount)}${hexByte(ar[2] + (br[2] - ar[2]) * amount)}`;
  };
  const rgba = (h, a) => {
    const [r, g, b] = rgb(h);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };
  // WCAG 2.1 relative luminance + contrast ratio (gamma-corrected, unlike lum())
  const chan = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const relLum = h => { const [r, g, b] = rgb(h); return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b); };
  const contrast = (x, y) => { const p = relLum(x), q = relLum(y); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
  // nudge fg toward `toward` until it reads at `ratio` (WCAG AA text = 4.5:1) on bg
  const ensureContrast = (fg, bg, toward, ratio = 4.5) => {
    for (let i = 0; i <= 40; i++) {
      const c = mixHex(fg, toward, i / 40);
      if (contrast(c, bg) >= ratio) return c;
    }
    return toward;
  };
  // like on(), but decided by the real WCAG contrast ratio
  const onC = c => (contrast('#141414', c) >= contrast('#ffffff', c) ? '#141414' : '#ffffff');
  const duoIndicatorTone = (id, surface, duoDark) => {
    const lightSurface = lum(surface) > 0.6;
    const monoTone = () => ({
      darkModeFg: '#ffffff',
      lightModeFg: '#1d1d1f',
      darkModeBg: 'rgba(255, 255, 255, 0.18)',
      lightModeBg: 'rgba(0, 0, 0, 0.10)',
      topbarFg: lightSurface ? '#1d1d1f' : '#ffffff',
      topbarBg: lightSurface ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.18)'
    });
    if (id === 'mono') return monoTone();
    if (id === 'cream-black') {
      // cream letters stay in the cream family, but base cream is reserved
      // for dark mode; light mode uses a darker cream (same hue) that passes
      // WCAG AA (#796634 = 5.6:1 on white).
      return {
        darkModeFg: '#e7dcc0',
        lightModeFg: '#796634',
        darkModeBg: 'rgba(198, 184, 143, 0.34)',
        lightModeBg: 'rgba(198, 184, 143, 0.32)',
        topbarFg: lightSurface ? '#1d1d1f' : '#ffffff',
        topbarBg: lightSurface ? 'rgba(115, 102, 72, 0.26)' : 'rgba(255, 255, 255, 0.18)'
      };
    }
    // Neon's logic, generalized: tones always derive from the DARKER duo
    // colour — lightened for dark mode, deepened for light mode. (Deriving
    // from the surface broke grapefruit: darkening its light-orange surface
    // produced mud instead of staying in the scheme's colour family.)
    let darkModeFg = ensureContrast(mixHex(duoDark, '#ffffff', 0.46), '#28282b', '#ffffff');
    let lightModeFg = ensureContrast(mixHex(duoDark, '#000000', 0.12), '#f6f6f8', '#000000');
    const topbarFg = ensureContrast(lightSurface ? lightModeFg : darkModeFg, surface, lightSurface ? '#000000' : '#ffffff');
    return {
      darkModeFg,
      lightModeFg,
      darkModeBg: rgba(darkModeFg, lightSurface ? 0.32 : 0.28),
      lightModeBg: rgba(lightModeFg, lightSurface ? 0.18 : 0.16),
      topbarFg,
      topbarBg: rgba(lightSurface ? mixHex(surface, '#000000', 0.55) : topbarFg, lightSurface ? 0.34 : 0.24)
    };
  };
  const schemeIdFor = (accent, accent2) => {
    const a = (accent || '').toLowerCase();
    const b = (accent2 || '').toLowerCase();
    const match = [...SCHEMES, ...LEGACY_SCHEMES].find(([, sa, sb]) => (
      (a === sa && b === sb) || (a === sb && b === sa)
    ));
    return match ? match[0] : null;
  };

  let settings = {};
  try {
    const raw = new URLSearchParams(window.location.search).get('neswSettings');
    if (raw) settings = JSON.parse(raw);
  } catch {}

  window.__NESW_INITIAL_SETTINGS__ = settings;

  const tuneSchemeTone = (id, a, b) => {
    const same = a.toLowerCase() === b.toLowerCase();
    const single = {
      cherry: '#f34a44',   // coral-leaning cherry — softer on the eyes
      lemon: '#f2b705',
      lime: '#34c759'
    };
    if (same && single[id]) return [single[id], single[id]];
    if (id === 'grapefruit') {
      const base = '#ff5e62';
      const surface = '#ffb347';
      return lum(a) <= lum(b) ? [base, surface] : [surface, base];
    }
    if (id === 'ocean') {
      const light = '#74e7ff';
      const dark = '#0036a6';
      return lum(a) >= lum(b) ? [light, dark] : [dark, light];
    }
    return [a, b];
  };
  const rawAccent = valid(settings.accent) ? settings.accent : DEFAULT_ACCENT;
  const rawAccent2 = valid(settings.accent2) ? settings.accent2 : rawAccent;
  const schemeId = schemeIdFor(rawAccent, rawAccent2);
  const [accent, accent2] = tuneSchemeTone(schemeId, rawAccent, rawAccent2);
  const el = document.documentElement;
  const style = el.style;

  style.setProperty('--accent', accent);
  style.setProperty('--accent-soft', soft(accent, 0.16));
  style.setProperty('--accent2', accent2);

  const duo = accent2.toLowerCase() !== accent.toLowerCase();
  if (duo) {
    const light = lum(accent) >= lum(accent2) ? accent : accent2;
    const dark = light === accent ? accent2 : accent;
    style.setProperty('--duo-light', light);
    style.setProperty('--duo-dark', dark);
    const tone = duoIndicatorTone(schemeId, accent2, dark);
    style.setProperty('--duo-active-light', tone.darkModeFg);
    style.setProperty('--duo-active-dark', tone.lightModeFg);
    style.setProperty('--duo-indicator-bg-light', tone.darkModeBg);
    style.setProperty('--duo-indicator-bg-dark', tone.lightModeBg);
    style.setProperty('--topbar-active-icon', tone.topbarFg);
    style.setProperty('--topbar-active-bg', tone.topbarBg);
    style.setProperty('--topbar-fg', onC(accent2));
    style.setProperty('--on-accent', accent2);
    style.setProperty('--on-duo-light', contrast(dark, light) >= 4.5 ? dark : onC(light));
    // sliders follow the LOGO colour (the accent — flips with orientation);
    // grapefruit stays PURE in both modes (no visibility nudge);
    // mono & cream-black ignore orientation: dark tone on light, light tone on dark
    const pickSlider = bg => (
      schemeId === 'mono' ? (bg === '#ffffff' ? '#1d1d1f' : '#f5f5f7')
      : schemeId === 'cream-black' ? (bg === '#ffffff' ? '#161616' : '#e7dcc0')
      : schemeId === 'grapefruit' ? accent
      : ensureContrast(accent, bg, onC(bg), 2.5));
    style.setProperty('--duo-slider-light', pickSlider('#ffffff'));
    style.setProperty('--duo-slider-dark', pickSlider('#2a2a2d'));
    style.removeProperty('--sel');
    el.setAttribute('data-duo', '1');
    el.removeAttribute('data-topflip');
  } else {
    style.removeProperty('--duo-active-light');
    style.removeProperty('--duo-active-dark');
    style.removeProperty('--duo-indicator-bg-light');
    style.removeProperty('--duo-indicator-bg-dark');
    style.removeProperty('--topbar-active-icon');
    style.removeProperty('--topbar-active-bg');
    style.removeProperty('--on-duo-light');
    style.removeProperty('--duo-slider-light');
    style.removeProperty('--duo-slider-dark');
    style.setProperty('--sel', soft(accent, 0.18));
    // single colour: accentFlip toggles the alternate top-bar style
    const flip = !!settings.accentFlip;
    const base = on(accent);
    style.setProperty('--topbar-fg', flip ? (base === '#ffffff' ? '#141414' : '#ffffff') : base);
    style.setProperty('--on-accent', on(accent));
    el.removeAttribute('data-duo');
    if (flip) el.setAttribute('data-topflip', '1'); else el.removeAttribute('data-topflip');
  }

  const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  el.dataset.theme = dark ? 'dark' : 'light';

  if (schemeId) el.setAttribute('data-scheme', schemeId);
  else el.removeAttribute('data-scheme');
})();
