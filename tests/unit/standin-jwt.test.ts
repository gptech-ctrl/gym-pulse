import { describe, expect, it } from 'vitest';
import { sign, verify } from '@/scripts/standin/jwt.ts';

const S = 'test-secret';
const exp = () => Math.floor(Date.now() / 1000) + 60;

describe('stand-in JWT', () => {
  it('round-trips claims', () => {
    const t = sign({ sub: 'u1', role: 'authenticated', exp: exp() }, S);
    expect(verify(t, S)).toMatchObject({ sub: 'u1', role: 'authenticated' });
  });
  it('rejects a tampered payload', () => {
    const [h, , s] = sign({ sub: 'u1', role: 'authenticated', exp: exp() }, S).split('.');
    const body = Buffer.from(JSON.stringify({ sub: 'u1', role: 'service_role', exp: exp() })).toString('base64url');
    expect(verify(`${h}.${body}.${s}`, S)).toBeNull();
  });
  it('rejects another secret', () => {
    expect(verify(sign({ role: 'anon', exp: exp() }, S), 'other')).toBeNull();
  });
  it('rejects an expired token', () => {
    expect(verify(sign({ role: 'anon', exp: Math.floor(Date.now() / 1000) - 1 }, S), S)).toBeNull();
  });
});
