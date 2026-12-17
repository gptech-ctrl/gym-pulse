import { describe, expect, it } from 'vitest';
import { resolveTheme, themeStorageKey, initialThemeScript } from '@/lib/theme';

describe('resolveTheme', () => {
  it('honours an explicit choice regardless of the system', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('follows the system in auto', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
});

describe('themeStorageKey', () => {
  it('is separate per app so the trainer app can stay dark while the member app is light', () => {
    expect(themeStorageKey('member')).toBe('gp-theme-member');
    expect(themeStorageKey('trainer')).toBe('gp-theme-trainer');
  });
});

describe('initialThemeScript', () => {
  it('embeds the app key and the gym default, and toggles html.dark', () => {
    const s = initialThemeScript('trainer', 'dark');
    expect(s).toContain('gp-theme-trainer');
    expect(s).toContain('"dark"');
    expect(s).toContain("classList.toggle('dark'");
  });
  it('falls back to the gym default for an unknown stored value', () => {
    const run = (stored: string | null, def: 'light' | 'dark' | 'auto', sysDark: boolean) => {
      const cls = new Set<string>();
      const fakeWindow = {
        localStorage: { getItem: () => stored },
        matchMedia: () => ({ matches: sysDark }),
        document: { documentElement: { classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)) } } },
      };
      new Function('window', 'localStorage', 'matchMedia', 'document', initialThemeScript('member', def))(
        fakeWindow, fakeWindow.localStorage, fakeWindow.matchMedia, fakeWindow.document,
      );
      return cls.has('dark');
    };
    expect(run('garbage', 'dark', false)).toBe(true);
    expect(run(null, 'auto', true)).toBe(true);
    expect(run('light', 'dark', true)).toBe(false);
  });
});
