// Accent presets. Applied to BoilerBoard's own UI (CSS variables on each shadow host)
// and to Brightspace's re-themed navbar and course pages (variables on <html>, consumed
// by src/content/brightspace-theme.css).
export const THEMES = {
  gold: { name: 'Old Gold', accent: '#CFB991', hi: '#DAAA00', ink: '#141108', onLight: '#8E6F3E' },
  rush: { name: 'Rush', accent: '#E8C55A', hi: '#F2B705', ink: '#141108', onLight: '#8A6500' },
  steel: { name: 'Steel', accent: '#AFC3D6', hi: '#6FA8DC', ink: '#081018', onLight: '#2F6DA8' },
  field: { name: 'Field', accent: '#9AD5B0', hi: '#3FB68B', ink: '#06140C', onLight: '#1F7A57' },
};
export const themeOf = (key) => THEMES[key] || THEMES.gold;

const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };

/** Set accent variables on an element (a shadow host, or document.documentElement). */
export function applyTheme(el, key) {
  const t = themeOf(key);
  el.style.setProperty('--accent', t.accent);
  el.style.setProperty('--accent-hi', t.hi);
  el.style.setProperty('--accent-ink', t.ink);
  el.style.setProperty('--accent-rgb', hexToRgb(t.hi));
  el.style.setProperty('--accent-soft-rgb', hexToRgb(t.accent));
  el.style.setProperty('--bb-accent', t.hi);
  el.style.setProperty('--bb-accent-soft', t.accent);
  el.style.setProperty('--bb-accent-on-light', t.onLight);
}
