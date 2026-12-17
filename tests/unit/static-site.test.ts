// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildStaticCsp } from '@/lib/csp';
import { parsePublicEnv } from '@/lib/env';
import { initialThemeScriptByPath } from '@/lib/theme';

describe('static site (GitHub Pages) settings', () => {
  it('is off unless asked for', () => {
    expect(parsePublicEnv({}).staticSite).toBe(false);
    expect(parsePublicEnv({ NEXT_PUBLIC_STATIC_SITE: '1' }).staticSite).toBe(true);
  });
  it('the gym is named by NEXT_PUBLIC_GYM_SLUG (falls back to the dev gym)', () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_GYM_SLUG: 'powerhouse' }).devGymSlug).toBe('powerhouse');
    expect(parsePublicEnv({ NEXT_PUBLIC_DEV_GYM_SLUG: 'irontemple' }).devGymSlug).toBe('irontemple');
  });
  it('the static site has no default gym unless one is named', () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_STATIC_SITE: '1' }).defaultGymSlug).toBeNull();
    expect(parsePublicEnv({ NEXT_PUBLIC_GYM_SLUG: 'PowerHouse' }).defaultGymSlug).toBe('powerhouse');
  });
});

describe('demo gym link', () => {
  it('only when a demo gym is named, so the button never opens "gym not found"', () => {
    expect(parsePublicEnv({}).demoGymSlug).toBeNull();
    expect(parsePublicEnv({ NEXT_PUBLIC_DEMO_GYM_SLUG: ' NewGym ' }).demoGymSlug).toBe('newgym');
  });
});

describe('theme before first paint, chosen by the page path', () => {
  const run = (path: string, stored?: [string, string]) => {
    history.replaceState(null, '', path);
    localStorage.clear();
    if (stored) localStorage.setItem(stored[0], stored[1]);
    document.documentElement.classList.remove('dark');
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia;
    new Function(initialThemeScriptByPath({ member: 'light', trainer: 'dark' }))();
    return document.documentElement.classList.contains('dark');
  };
  it('uses each app\'s gym default', () => {
    expect(run('/m/')).toBe(false);
    expect(run('/t/today/')).toBe(true);
    expect(run('/admin/')).toBe(false); // owner app follows the system (light here)
  });
  it('the member\'s own choice beats the default', () => {
    expect(run('/m/', ['gp-theme-member', 'dark'])).toBe(true);
    expect(run('/t/', ['gp-theme-trainer', 'light'])).toBe(false);
  });
});

describe('Content-Security-Policy for a static host (meta tag, no per-request nonce)', () => {
  const csp = buildStaticCsp({ supabaseUrl: 'https://abc.supabase.co' });
  it('allows the app\'s own inline boot scripts but nothing from other sites', () => {
    expect(csp).toMatch(/script-src 'self' 'unsafe-inline'(;|$)/);
    expect(csp).not.toMatch(/nonce-|strict-dynamic/);
  });
  it('lets the app talk to its Supabase project only', () => {
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
  });
  it('leaves out directives a meta tag can\'t carry', () => {
    expect(csp).not.toContain('frame-ancestors');
  });
});

describe('theme before first paint, site under a path (GitHub Pages /gym-pulse/)', () => {
  it('reads the app from the path after the site path', () => {
    history.replaceState(null, '', '/gym-pulse/t/today/');
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia;
    new Function(initialThemeScriptByPath({ member: 'light', trainer: 'dark' }, '/gym-pulse'))();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

