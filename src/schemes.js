// Theme colour schemes, shared by the Settings picker and App (which tags
// <html data-scheme="id"> so each theme can have its own scoped CSS overrides).
// a === b -> single colour; a !== b -> two-tone (invertible) scheme.
export const THEME_SCHEMES = [
  // single colours (named after an object of that colour)
  { id: 'cherry', a: '#f34a44', b: '#f34a44', name: 'Cherry' },   // coral-leaning cherry red
  { id: 'tangerine', a: '#ff9500', b: '#ff9500', name: 'Tangerine' },
  { id: 'lemon', a: '#f2b705', b: '#f2b705', name: 'Lemon' },
  { id: 'lime', a: '#34c759', b: '#34c759', name: 'Lime' },
  { id: 'sapphire', a: '#007aff', b: '#007aff', name: 'Sapphire' },
  { id: 'grape', a: '#bf5af2', b: '#bf5af2', name: 'Grape' },
  { id: 'bubblegum', a: '#ff4d97', b: '#ff4d97', name: 'Bubblegum' },
  // two-tone schemes
  { id: 'cream-black', a: '#e7dcc0', b: '#161616', name: 'Cream & Black' },
  { id: 'neon', a: '#8ede5a', b: '#5a2d82', name: 'Neon' },
  { id: 'grapefruit', a: '#ff5e62', b: '#ffb347', name: 'Grapefruit' },
  { id: 'ocean', a: '#74e7ff', b: '#0036a6', name: 'Ocean' },
  { id: 'mono', a: '#f5f5f7', b: '#1d1d1f', name: 'Mono' },
  { id: 'mint-navy', a: '#2ee6c6', b: '#1a2b5c', name: 'Mint & Navy' }
];

const LEGACY_SCHEMES = [
  { id: 'cherry', a: '#fa233b', b: '#fa233b' },
  { id: 'cherry', a: '#ff3030', b: '#ff3030' },
  { id: 'cherry', a: '#ff4f63', b: '#ff4f63' },
  { id: 'lemon', a: '#ffcc00', b: '#ffcc00' },
  { id: 'lemon', a: '#b88700', b: '#b88700' },
  { id: 'lime', a: '#5eea7d', b: '#5eea7d' },
  { id: 'ocean', a: '#00c6ff', b: '#0052d4' },
  { id: 'grapefruit', a: '#ff8a7a', b: '#ffb347' }
];

/** id of the scheme matching the two accent colours (either orientation), or null. */
export function schemeIdFor(accent, accent2) {
  const a = (accent || '').toLowerCase();
  const b = (accent2 || '').toLowerCase();
  const m = [...THEME_SCHEMES, ...LEGACY_SCHEMES].find(s => {
    const sa = s.a.toLowerCase(), sb = s.b.toLowerCase();
    return (a === sa && b === sb) || (a === sb && b === sa);
  });
  return m ? m.id : null;
}
