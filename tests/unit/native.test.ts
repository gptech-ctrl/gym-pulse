import { describe, expect, it, vi } from 'vitest';
import { applyBadge, shareOrWhatsApp } from '@/lib/pwa/native';

describe('shareOrWhatsApp', () => {
  const data = { title: 'Receipt R-0012', text: 'Paid ₹1,500', url: 'https://irontemple.gympulse.app/m/' };
  it('uses the phone’s share sheet when there is one', async () => {
    const share = vi.fn(async () => {});
    const open = vi.fn();
    expect(await shareOrWhatsApp(data, { nav: { share }, open })).toBe('shared');
    expect(share).toHaveBeenCalledWith(data);
    expect(open).not.toHaveBeenCalled();
  });
  it('closing the share sheet is not an error and opens nothing', async () => {
    const share = vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); });
    const open = vi.fn();
    expect(await shareOrWhatsApp(data, { nav: { share }, open })).toBe('cancelled');
    expect(open).not.toHaveBeenCalled();
  });
  it('falls back to WhatsApp with the text and link (to a number when given)', async () => {
    const open = vi.fn();
    expect(await shareOrWhatsApp(data, { nav: {}, open, phone: '9446022871' })).toBe('whatsapp');
    expect(open).toHaveBeenCalledWith(`https://wa.me/919446022871?text=${encodeURIComponent('Paid ₹1,500\nhttps://irontemple.gympulse.app/m/')}`);
  });
});

describe('applyBadge', () => {
  it('sets the count, clears at zero, and does nothing where unsupported', async () => {
    const setAppBadge = vi.fn(async () => {});
    const clearAppBadge = vi.fn(async () => {});
    await applyBadge(3, { setAppBadge, clearAppBadge });
    await applyBadge(0, { setAppBadge, clearAppBadge });
    expect(setAppBadge).toHaveBeenCalledWith(3);
    expect(clearAppBadge).toHaveBeenCalledTimes(1);
    await expect(applyBadge(2, {})).resolves.toBeUndefined();
  });
});
