// Accent presets and styles. Applied to BoilerBoard's own UI (CSS variables on each shadow
// host, plus data-bb-style on each .bb wrapper) and to Brightspace's re-themed navbar and
// course pages (variables and data attributes on <html>, consumed by
// src/content/brightspace-theme.css).
export const THEMES = {
  gold: { name: 'Old Gold', accent: '#CFB991', hi: '#DAAA00', ink: '#141108', onLight: '#8E6F3E' },
  rush: { name: 'Rush', accent: '#E8C55A', hi: '#F2B705', ink: '#141108', onLight: '#8A6500' },
  steel: { name: 'Steel', accent: '#AFC3D6', hi: '#6FA8DC', ink: '#081018', onLight: '#2F6DA8' },
  field: { name: 'Field', accent: '#9AD5B0', hi: '#3FB68B', ink: '#06140C', onLight: '#1F7A57' },
};
export const themeOf = (key) => THEMES[key] || THEMES.gold;

/** Styles: the overall look. The accent color applies on top of Dark and Light; Minimal is monochrome. */
export const STYLES = {
  dark: { name: 'Dark', desc: 'The original look: dark, with your accent color.' },
  light: { name: 'Light', desc: 'Warm off-white with white cards. Easier in bright rooms.' },
  minimal: { name: 'Minimal', desc: 'Monochrome and flat. Course colors shrink to small dots; no accent color.' },
};
export const styleOf = (key) => (STYLES[key] ? key : 'dark');

const MINIMAL = { accent: '#ECECEA', hi: '#ECECEA', ink: '#101011', onLight: '#3A3A3C' };
const hexToRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };

/**
 * Set accent variables and the style on an element (a shadow host, or document.documentElement).
 * The style attribute also goes on every .bb wrapper inside it, where the style's CSS applies.
 */
export function applyTheme(el, key, styleKey = 'dark') {
  const style = styleOf(styleKey);
  const t = style === 'minimal' ? { ...themeOf(key), ...MINIMAL } : themeOf(key);
  el.style.setProperty('--accent', style === 'light' ? t.onLight : t.accent);
  el.style.setProperty('--accent-hi', t.hi);
  el.style.setProperty('--accent-text', style === 'light' ? t.onLight : t.hi);
  el.style.setProperty('--accent-ink', t.ink);
  el.style.setProperty('--accent-rgb', hexToRgb(t.hi));
  el.style.setProperty('--accent-soft-rgb', hexToRgb(t.accent));
  el.style.setProperty('--bb-accent', t.hi);
  el.style.setProperty('--bb-accent-soft', t.accent);
  el.style.setProperty('--bb-accent-on-light', t.onLight);
  el.setAttribute('data-bb-style', style);
  const scope = el.shadowRoot || (el === document.documentElement ? document : null);
  if (scope) for (const w of scope.querySelectorAll('.bb')) w.setAttribute('data-bb-style', style);
}
