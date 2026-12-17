import type { AppKind, ThemePref } from '@/lib/types';

export function resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark' {
  return pref === 'auto' ? (systemDark ? 'dark' : 'light') : pref;
}

export function themeStorageKey(app: AppKind | 'site'): string {
  return `gp-theme-${app}`;
}

export function isThemePref(v: unknown): v is ThemePref {
  return v === 'light' || v === 'dark' || v === 'auto';
}

/** Inline <head> script: sets html.dark before first paint (no flash). The user's stored choice beats the gym default. */
export function initialThemeScript(app: AppKind | 'site', gymDefault: ThemePref): string {
  return `(function(){try{var k=${JSON.stringify(themeStorageKey(app))},d=${JSON.stringify(gymDefault)};var p=localStorage.getItem(k);if(p!=='light'&&p!=='dark'&&p!=='auto')p=d;var dark=p==='dark'||(p==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',dark);}catch(e){}})();`;
}
/**
 * Static host version: the page can't be told its app by a server, so the script reads it from the path.
 * Same rules as initialThemeScript: stored choice first, then the gym default (owner app and site: Auto).
 */
export function initialThemeScriptByPath(defaults: { member: ThemePref; trainer: ThemePref }, base = ''): string {
  // base: the site's path on its host ('/gym-pulse' on GitHub Pages), taken off before reading the app.
  return `(function(){try{var b=${JSON.stringify(base)},q=location.pathname;if(b&&q.indexOf(b+'/')===0)q=q.slice(b.length);var s=q.split('/')[1]||'',a=s==='m'?'member':s==='t'?'trainer':s==='admin'?'admin':'site';var d=${JSON.stringify(defaults)}[a]||'auto';var p=localStorage.getItem('gp-theme-'+a);if(p!=='light'&&p!=='dark'&&p!=='auto')p=d;var dark=p==='dark'||(p==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',dark);}catch(e){}})();`;
}
export const THEME_CHANGE_EVENT = 'gp:theme-change';
