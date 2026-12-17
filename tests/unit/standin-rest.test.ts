import { describe, expect, it } from 'vitest';
import { parseQuery, pgHttpError, rpcSql, selectSql } from '@/scripts/standin/rest.ts';

describe('stand-in REST', () => {
  it('parses a plain select with filters, order and limit', () => {
    expect(parseQuery('select=id,name&status=eq.active&order=name.asc&limit=5')).toEqual({
      cols: ['id', 'name'], filters: [['status', 'eq', 'active']], order: [['name', 'asc']], limit: 5,
    });
  });
  it('refuses embedded selects', () => {
    expect(() => parseQuery('select=a,b(c)')).toThrow('embedded_unsupported');
    expect(() => parseQuery('select=a,gyms!inner(slug)')).toThrow('embedded_unsupported');
  });
  it('builds parameterised SQL and rejects odd identifiers', () => {
    expect(selectSql('branches', parseQuery('select=id&gym_id=eq.x'))).toEqual({
      text: `select coalesce(json_agg(t), '[]') as r from (select "id" from public."branches" where "gym_id"::text = $1) t`,
      values: ['x'],
    });
    expect(() => selectSql('branches', parseQuery('select=id;drop'))).toThrow('bad identifier');
  });
  it('calls functions with named, typed arguments', () => {
    expect(rpcSql('portal_members', [{ name: 'p_branch', type: 'uuid' }], true)).toBe(
      `select coalesce(json_agg(t), '[]') as r from public.portal_members(p_branch => $1::uuid) t`,
    );
    expect(rpcSql('my_password_changed', [], false)).toBe('select to_json(public.my_password_changed()) as r');
  });
  it('maps Postgres errors like PostgREST', () => {
    expect(pgHttpError({ code: '42501', message: 'forbidden' }, 'authenticated')).toMatchObject({ status: 403, body: { code: '42501' } });
    expect(pgHttpError({ code: '42501' }, 'anon').status).toBe(401);
    expect(pgHttpError({ code: 'P0001', message: 'pin_not_set' }, 'authenticated')).toMatchObject({ status: 400, body: { message: 'pin_not_set' } });
  });
});
