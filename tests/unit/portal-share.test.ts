import { describe, expect, it } from 'vitest';
import { codeMessage, waLink } from '@/lib/portal/share';

describe('waLink', () => {
  it('uses digits only', () => expect(waLink('+91 98470 00001')).toBe('https://wa.me/919847000001'));
  it('adds 91 to a bare 10-digit Indian number', () => expect(waLink('9847000001')).toBe('https://wa.me/919847000001'));
  it('encodes the message', () => expect(waLink('+919847000001', 'Hi & bye')).toBe('https://wa.me/919847000001?text=Hi%20%26%20bye'));
});

describe('codeMessage', () => {
  it('names the gym, the code and the link', () => {
    const m = codeMessage({ gym: 'Iron Temple', name: 'Aparna R.', code: '418203', url: 'https://x.test/m/' });
    expect(m).toContain('Aparna');
    expect(m).toContain('418203');
    expect(m).toContain('Iron Temple');
    expect(m).toContain('https://x.test/m/');
  });
});

import { checkinUrl } from '@/lib/portal/share';
describe('checkinUrl', () => {
  it('opens the member check-in screen with the branch token', () =>
    expect(checkinUrl('https://gym.test', 'ab12')).toBe('https://gym.test/m/checkin/?t=ab12'));
});

import { gymLink } from '@/lib/portal/share';
describe('gymLink', () => {
  it('member app link that remembers the gym', () => expect(gymLink('https://x.test', 'irontemple')).toBe('https://x.test/m/?gym=irontemple'));
});

describe('links under a site path (GitHub Pages /gym-pulse/)', () => {
  it('keep the path between the host and the app', async () => {
    const { checkinUrl, gymLink } = await import('@/lib/portal/share');
    expect(gymLink('https://gptech-ctrl.github.io/gym-pulse', 'irontemple')).toBe('https://gptech-ctrl.github.io/gym-pulse/m/?gym=irontemple');
    expect(checkinUrl('https://gptech-ctrl.github.io/gym-pulse', 't1')).toBe('https://gptech-ctrl.github.io/gym-pulse/m/checkin/?t=t1');
  });
});

describe('gymAppLinks (the gym\'s links shown to GymPulse HQ)', () => {
  it('one shared site (GitHub Pages): the site address and path, gym in ?gym=', async () => {
    const { gymAppLinks } = await import('@/lib/portal/share');
    expect(gymAppLinks('newgym', { staticSite: true, rootDomain: 'gptech-ctrl.github.io', site: 'https://gptech-ctrl.github.io/gym-pulse' })).toEqual([
      { key: 'member', label: 'Member app', url: 'https://gptech-ctrl.github.io/gym-pulse/m/?gym=newgym' },
      { key: 'trainer', label: 'Trainer & front desk app', url: 'https://gptech-ctrl.github.io/gym-pulse/t/?gym=newgym' },
      { key: 'admin', label: 'Gym admin portal', url: 'https://gptech-ctrl.github.io/gym-pulse/admin/?gym=newgym' },
    ]);
  });
  it('a real domain: the gym\'s own subdomain', async () => {
    const { gymAppLinks } = await import('@/lib/portal/share');
    expect(gymAppLinks('flexzone', { staticSite: false, rootDomain: 'gympulse.app', site: 'https://gympulse.app' }).map((l) => l.url)).toEqual([
      'https://flexzone.gympulse.app/m/', 'https://flexzone.gympulse.app/t/', 'https://flexzone.gympulse.app/admin/',
    ]);
  });
});
