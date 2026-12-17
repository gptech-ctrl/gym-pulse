// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { rememberSlug, resolveStaticSlug, storedSlug } from '@/lib/static-gym';

describe('static site: which gym this page is for', () => {
  beforeEach(() => localStorage.clear());
  it('takes ?gym= from the link, lower-cased', () => {
    expect(resolveStaticSlug('?gym=IronTemple', null, null)).toBe('irontemple');
  });
  it('the link beats the gym this phone used last', () => {
    expect(resolveStaticSlug('?gym=powerhouse', 'irontemple', null)).toBe('powerhouse');
  });
  it('with no ?gym=, the gym this phone used last', () => {
    expect(resolveStaticSlug('', 'irontemple', 'demo')).toBe('irontemple');
  });
  it('with nothing else, the build default (or none)', () => {
    expect(resolveStaticSlug('?x=1', null, 'demo')).toBe('demo');
    expect(resolveStaticSlug('', null, null)).toBeNull();
  });
  it('a bad gym code in the link is ignored', () => {
    expect(resolveStaticSlug('?gym=../x', null, 'demo')).toBe('demo');
    expect(resolveStaticSlug('?gym=%3Cscript%3E', 'irontemple', null)).toBe('irontemple');
    expect(resolveStaticSlug('', '../evil', null)).toBeNull();
  });
  it('remembers the gym on this phone', () => {
    rememberSlug('irontemple');
    expect(storedSlug()).toBe('irontemple');
    rememberSlug('Bad Slug!');
    expect(storedSlug()).toBe('irontemple');
  });
});
