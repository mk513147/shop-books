import { useSyncExternalStore } from 'react';

/**
 * Light / dark theme. Light is the default on every device; dark only after the user switches it on
 * (the device's own setting is deliberately not followed). The choice is kept per browser.
 *
 * index.html applies the saved theme before the first paint (no flash of the wrong theme); it uses
 * the same key and colours as here (checked by theme.test.tsx).
 */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'shop-books:theme';
/** Browser / status bar colour of each theme: the page background. */
export const THEME_COLOR: Record<Theme, string> = { light: '#ffffff', dark: '#0d0e11' };

const listeners = new Set<() => void>();

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function apply(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
  listeners.forEach((notify) => notify());
}

export function setTheme(theme: Theme): void {
  apply(theme);
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage blocked: the theme still applies until the page is closed.
  }
}

/** Another tab of the app switched the theme. */
function onStorage(event: StorageEvent): void {
  if (event.key === THEME_KEY) apply(event.newValue === 'dark' ? 'dark' : 'light');
}

function subscribe(notify: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme);
}
