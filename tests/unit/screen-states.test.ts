// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { explainLoad, errorCopy, fieldOf } from '@/lib/data/copy';
import { rpcError } from '@/lib/data/rpc-core';
import { clearDraft, restoreFields, saveDraft, snapshotFields, takeDraft } from '@/lib/states/drafts';
import { nextParam, safeNext } from '@/lib/states/expiry';
import { parsePreviewState, PREVIEW_STATES, previewAnswer, resetPreview } from '@/lib/states/preview';
import { suggestFixes } from '@/lib/states/search';

describe('error copy', () => {
  it('never falls back to a bare "Something went wrong"', () => {
    for (const code of ['server', 'offline', 'forbidden', 'signed_out', 'timeout', 'brand_new_code']) {
      expect(errorCopy(code)).not.toMatch(/something went wrong/i);
      const e = explainLoad(code);
      expect(e.what.length).toBeGreaterThan(10);
      expect(e.fix.length).toBeGreaterThan(10);
    }
    expect(explainLoad('offline').fix).toContain('Wi-Fi');
  });
  it('maps field codes to fields', () => {
    expect(fieldOf('phone_required')).toBe('phone');
    expect(fieldOf('bad_amount')).toBe('amount');
    expect(fieldOf('server')).toBeUndefined();
  });
  it('an expired or revoked token reads as signed_out', () => {
    expect(rpcError({ code: 'PGRST301', message: 'JWT expired' }, true)).toBe('signed_out');
    expect(rpcError({ code: 'PGRST303', message: 'JWT expired' }, true)).toBe('signed_out');
    expect(rpcError({ code: '42501', message: 'forbidden' }, true)).toBe('forbidden');
  });
});

describe('preview switch', () => {
  beforeEach(resetPreview);
  it('accepts exactly the ten states', () => {
    expect(PREVIEW_STATES).toHaveLength(10);
    expect(parsePreviewState('slow-network')).toBe('slow');
    expect(parsePreviewState('session-expired')).toBe('session-expired');
    expect(parsePreviewState('bogus')).toBeNull();
  });
  it('makes reads behave like the state, and never sends actions', async () => {
    let sent = 0;
    const real = async () => { sent++; return { ok: true as const, data: { items: [1, 2], name: 'x' } }; };
    expect(await previewAnswer('offline', 'member_home', true, real)).toEqual({ ok: false, error: 'offline' });
    expect(await previewAnswer('error', 'member_home', true, real)).toEqual({ ok: false, error: 'server' });
    expect(await previewAnswer('permission-denied', 'member_home', true, real)).toEqual({ ok: false, error: 'forbidden' });
    expect(await previewAnswer('session-expired', 'member_home', true, real)).toEqual({ ok: false, error: 'signed_out' });
    expect(await previewAnswer('session-expired', 'member_home', true, real)).toBeNull(); // then back to normal
    expect(await previewAnswer('empty', 'member_home', true, real)).toEqual({ ok: true, data: { items: [], name: 'x' } });
    expect(await previewAnswer('success', 'pt_book', false, real)).toEqual({ ok: true, data: null });
    expect(await previewAnswer('validation', 'add_member', false, real)).toEqual({ ok: false, error: 'invalid' });
    expect(await previewAnswer('no-results', 'member_home', true, real)).toBeNull();
    expect(await previewAnswer('no-results', 'trainer_members', true, real, { p_q: '' })).toBeNull();
    expect(await previewAnswer('no-results', 'trainer_members', true, real, { p_q: 'apa' })).toEqual({ ok: true, data: { items: [], name: 'x' } });
    expect(sent).toBe(2); // only the empty and the search reads went to the server
  });
});

describe('after sign-in', () => {
  it('goes back only to a page of the same app', () => {
    expect(safeNext('admin', '/admin/members/?id=1')).toBe('/admin/members/?id=1');
    expect(safeNext('admin', '//evil.example/admin/')).toBe('/admin/');
    expect(safeNext('admin', 'https://evil.example/admin/')).toBe('/admin/');
    expect(safeNext('admin', '/m/')).toBe('/admin/');
    expect(safeNext('member', '/m/signin/?next=/m/')).toBe('/m/');
    expect(safeNext('trainer', '/t/\\evil')).toBe('/t/');
    expect(safeNext('trainer', null)).toBe('/t/');
    expect(nextParam('/m/', '/m/')).toBe('');
    expect(nextParam('/m/', '/m/diet/')).toBe('?next=%2Fm%2Fdiet%2F');
  });
});

describe('drafts kept through a session expiry', () => {
  afterEach(() => { document.body.innerHTML = ''; localStorage.clear(); });
  const form = () => {
    document.body.innerHTML = `<main>
      <label for="a">Name</label><input id="a" />
      <input name="phone" />
      <textarea aria-label="Note"></textarea>
      <input type="password" name="password" />
      <input name="pin" />
      <select name="plan"><option value="">-</option><option value="gold">Gold</option></select>
      <input type="checkbox" name="stay" />
    </main>`;
    return document.querySelector('main')!;
  };

  it('saves what was typed (never passwords or PINs) and fills it back in', () => {
    const root = form();
    (root.querySelector('#a') as HTMLInputElement).value = 'Aparna';
    (root.querySelector('[name=phone]') as HTMLInputElement).value = '9446022871';
    (root.querySelector('textarea') as HTMLTextAreaElement).value = 'Knee pain';
    (root.querySelector('[name=password]') as HTMLInputElement).value = 'secret';
    (root.querySelector('[name=pin]') as HTMLInputElement).value = '1234';
    (root.querySelector('select') as HTMLSelectElement).value = 'gold';
    (root.querySelector('[name=stay]') as HTMLInputElement).checked = true;
    const fields = snapshotFields(root);
    expect(Object.values(fields)).toEqual(expect.arrayContaining(['Aparna', '9446022871', 'Knee pain', 'gold', true]));
    expect(JSON.stringify(fields)).not.toMatch(/secret|1234/);

    const fresh = form();
    expect(restoreFields(fresh, fields)).toBe(5);
    expect((fresh.querySelector('#a') as HTMLInputElement).value).toBe('Aparna');
    expect((fresh.querySelector('select') as HTMLSelectElement).value).toBe('gold');
    expect((fresh.querySelector('[name=stay]') as HTMLInputElement).checked).toBe(true);
  });

  it('is only given back to the same person, on the same page, within a day', () => {
    const now = Date.now();
    saveDraft(localStorage, { path: '/admin/members/', userId: 'u1', at: now, fields: { 'input:phone#0': '9' } });
    expect(takeDraft(localStorage, '/admin/plans/', 'u1', now)).toBeNull();
    expect(takeDraft(localStorage, '/admin/members/', 'u1', now)?.fields).toEqual({ 'input:phone#0': '9' });
    expect(takeDraft(localStorage, '/admin/members/', 'u2', now)).toBeNull();
    expect(localStorage.getItem('gp-draft')).toBeNull(); // another person's draft is deleted
    saveDraft(localStorage, { path: '/m/', userId: 'u1', at: now - 25 * 3600_000, fields: { x: '1' } });
    expect(takeDraft(localStorage, '/m/', 'u1', now)).toBeNull();
    clearDraft(localStorage);
  });
});

describe('no results', () => {
  it('suggests likely typo fixes from known names', () => {
    expect(suggestFixes('aparan', ['Aparna Nair', 'Rahul K'])).toContain('aparna');
    expect(suggestFixes('+91 94460 22871', [])).toEqual(['9446022871']);
    expect(suggestFixes('zzzz', ['Aparna Nair'])).toEqual([]);
  });
});
