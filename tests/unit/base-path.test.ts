import { describe, expect, it } from 'vitest';
import { normalizeBase, prefixWith, stripFrom } from '@/lib/base-path';

// GitHub Pages serves a repository named anything but <owner>.github.io under /<repo>/ (e.g. /gym-pulse/).
describe('site base path', () => {
  it('is empty unless set, and is always "/name" with no trailing slash', () => {
    expect(normalizeBase(undefined)).toBe('');
    expect(normalizeBase('')).toBe('');
    expect(normalizeBase('/')).toBe('');
    expect(normalizeBase('gym-pulse')).toBe('/gym-pulse');
    expect(normalizeBase('/gym-pulse/')).toBe('/gym-pulse');
  });

  it('adds the base to a path inside the site', () => {
    expect(prefixWith('/gym-pulse', '/m/signin/')).toBe('/gym-pulse/m/signin/');
    expect(prefixWith('/gym-pulse', '/t/?gym=x')).toBe('/gym-pulse/t/?gym=x');
    expect(prefixWith('', '/m/')).toBe('/m/');
  });

  it('never adds it twice, and leaves other sites and relative links alone', () => {
    expect(prefixWith('/gym-pulse', '/gym-pulse/m/')).toBe('/gym-pulse/m/');
    expect(prefixWith('/gym-pulse', '/gym-pulse')).toBe('/gym-pulse');
    expect(prefixWith('/gym-pulse', 'https://wa.me/91')).toBe('https://wa.me/91');
    expect(prefixWith('/gym-pulse', '//evil.example/')).toBe('//evil.example/');
    expect(prefixWith('/gym-pulse', 'mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(prefixWith('/gym-pulse', '/gym-pulsex/')).toBe('/gym-pulse/gym-pulsex/');
  });

  it('takes the base off the address bar path (the app thinks in /m/… paths)', () => {
    expect(stripFrom('/gym-pulse', '/gym-pulse/m/inbox/')).toBe('/m/inbox/');
    expect(stripFrom('/gym-pulse', '/gym-pulse')).toBe('/');
    expect(stripFrom('/gym-pulse', '/m/')).toBe('/m/');
    expect(stripFrom('/gym-pulse', '/gym-pulsex/m/')).toBe('/gym-pulsex/m/');
    expect(stripFrom('', '/m/')).toBe('/m/');
  });
});
