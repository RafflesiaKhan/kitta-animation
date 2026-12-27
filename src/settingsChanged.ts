const KEY = 'kitta.settings.changed';

/** Tells Kitta's other open tabs that a key or default was saved. */
export const settingsChanged = () => localStorage.setItem(KEY, String(Date.now()));

/** Runs `check` when Settings saves something in another tab, or when this window is active again. Returns the clean-up. */
export function onSettingsChanged(check: () => void) {
  const stored = (e: StorageEvent) => { if (e.key === KEY) check(); };
  window.addEventListener('storage', stored);
  window.addEventListener('focus', check);
  return () => { window.removeEventListener('storage', stored); window.removeEventListener('focus', check); };
}
