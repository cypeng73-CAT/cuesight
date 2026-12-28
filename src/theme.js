/**
 * Light / Dark theme helpers.
 * The active theme is stored on <html data-theme="dark|light"> and every colour token
 * lives in index.css, so canvas / SVG components only need to re-read CSS variables.
 */

export const THEME_STORAGE_KEY = 'cuesight.theme.v1';

export function resolveInitialTheme() {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore storage access errors (private mode etc.)
  }
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // Ignore
  }
  return 'dark';
}

export function applyThemeToDocument(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', next);
  root.style.colorScheme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#F2F4F6' : '#080B0E');
  return next;
}

export function persistTheme(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}
