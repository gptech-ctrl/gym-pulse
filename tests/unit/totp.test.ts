import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, totp, verifyTotp } from '@/scripts/standin/totp.ts';

const KEY = Buffer.from('12345678901234567890');

describe('TOTP (RFC 6238, SHA-1, 30 s steps) for the stand-in two-step sign-in', () => {
  it('matches the RFC test vectors', () => {
    expect(totp(KEY, 59)).toBe('287082');
    expect(totp(KEY, 1111111109)).toBe('081804');
    expect(totp(KEY, 1234567890, 8)).toBe('89005924');
  });
  it('base32 round-trips (authenticator apps use base32 secrets)', () => {
    expect(base32Decode(base32Encode(KEY)).equals(KEY)).toBe(true);
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });
  it('accepts the code one step either side, not two', () => {
    const s = base32Encode(KEY);
    expect(verifyTotp(s, totp(KEY, 1000 - 30), 1000)).toBe(true);
    expect(verifyTotp(s, totp(KEY, 1000 + 30), 1000)).toBe(true);
    expect(verifyTotp(s, totp(KEY, 1000 - 60), 1000)).toBe(false);
    expect(verifyTotp(s, 'abcdef', 1000)).toBe(false);
  });
});
