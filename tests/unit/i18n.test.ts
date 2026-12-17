import { describe, expect, it } from 'vitest';
import { t } from '@/lib/i18n';

describe('t', () => {
  it('fills placeholders', () => {
    expect(t('home.hi', { name: 'Aparna' })).toBe('Hi, Aparna');
    expect(t('welcome.step', { n: 1, total: 5 })).toBe('Step 1 of 5');
  });
  it('leaves a missing placeholder visible', () => {
    expect(t('home.hi')).toBe('Hi, {name}');
  });
});
