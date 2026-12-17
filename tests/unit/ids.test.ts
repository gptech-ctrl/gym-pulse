import { describe, expect, it } from 'vitest';
import { fillTemplate, previewIds, templateError } from '@/lib/ids';

describe('ID templates (docs/ID-NUMBERS.md §2, same rules as id_template_error)', () => {
  it('accepts valid templates', () => {
    expect(templateError('IT-{SEQ:4}', false)).toBeNull();
    expect(templateError('ITK/{YY}/{SEQ:3}', true)).toBeNull();
    expect(templateError('{BR}-T-{SEQ:3}', false)).toBeNull();
  });
  it('names what is wrong', () => {
    expect(templateError('IT-', false)).toBe('seq_missing');
    expect(templateError('IT-{SEQ:9}', false)).toBe('seq_missing');
    expect(templateError('{SEQ:2}{SEQ:2}', false)).toBe('seq_twice');
    expect(templateError('it-{SEQ:4}', false)).toBe('bad_char');
    expect(templateError('ABCDEFGHIJKLMN-{SEQ:8}', false)).toBe('too_long');
    expect(templateError('IT-{SEQ:4}', true)).toBe('year_needed');
  });
  it('fills a template', () => {
    expect(fillTemplate('ITK/{YY}/{SEQ:3}', 7, 2026, 'KDV')).toBe('ITK/26/007');
    expect(fillTemplate('{BR}-{YYYY}-{SEQ:2}', 123, 2026, 'EDP')).toBe('EDP-2026-123');
  });
  it('previews the next IDs', () => {
    expect(previewIds({ template: '{BR}-T-{SEQ:3}', next_seq: 2, yearly_reset: false, seq_year: null }, 'KDV', 2026))
      .toEqual(['KDV-T-002', 'KDV-T-003', 'KDV-T-004', 'KDV-T-005']);
    expect(previewIds({ template: 'ITL-{YY}-{SEQ:4}', next_seq: 143, yearly_reset: true, seq_year: 2025 }, 'EDP', 2026, 2))
      .toEqual(['ITL-26-0001', 'ITL-26-0002']);
  });
});
