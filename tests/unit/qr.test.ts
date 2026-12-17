import { describe, expect, it } from 'vitest';
import { parseCheckinQr, parseStickerQr } from '@/lib/pwa/qr';

const O = 'https://irontemple.gympulse.app';

describe('parseCheckinQr', () => {
  it('reads the branch token from our check-in link', () => {
    expect(parseCheckinQr(`${O}/m/checkin/?t=abc123`, O)).toEqual({ ok: true, token: 'abc123' });
    expect(parseCheckinQr(`${O}/m/checkin?t=a%2Fb`, O)).toEqual({ ok: true, token: 'a/b' });
  });
  it('refuses another site, another app, or no token', () => {
    expect(parseCheckinQr('https://evil.example/m/checkin/?t=abc', O)).toEqual({ ok: false, why: 'foreign' });
    expect(parseCheckinQr('https://othergym.gympulse.app/m/checkin/?t=abc', O)).toEqual({ ok: false, why: 'foreign' });
    expect(parseCheckinQr(`${O}/t/checklist/?qr=abc`, O)).toEqual({ ok: false, why: 'wrong-kind' });
    expect(parseCheckinQr(`${O}/m/checkin/`, O)).toEqual({ ok: false, why: 'wrong-kind' });
    expect(parseCheckinQr('WIFI:S:gym;T:WPA;P:pass;;', O)).toEqual({ ok: false, why: 'foreign' });
  });
});

describe('parseStickerQr', () => {
  it('reads the sticker token', () => {
    expect(parseStickerQr(`${O}/t/checklist/?qr=tok-1`, O)).toEqual({ ok: true, token: 'tok-1' });
  });
  it('refuses a member check-in code', () => {
    expect(parseStickerQr(`${O}/m/checkin/?t=abc`, O)).toEqual({ ok: false, why: 'wrong-kind' });
  });
});
