import { describe, expect, it } from 'vitest';
import { getGymPublic } from '@/lib/gym-public';

describe('getGymPublic (demo source)', () => {
  it('returns only branding fields for the seed gym', async () => {
    const g = await getGymPublic('irontemple');
    expect(g).toEqual({
      slug: 'irontemple',
      name: 'Iron Temple Fitness',
      shortName: 'Iron Temple',
      tagline: 'Stronger every visit',
      logoUrl: null,
      memberColor: '#16181D',
      trainerColor: '#7C5CFF',
      memberTheme: 'light',
      trainerTheme: 'dark',
      weeklyOff: [0],
      devicesPerCode: 2,
      timezone: 'Asia/Kolkata',
      status: 'active',
      access: 'ok',
      phone: '+919847000001',
      whatsapp: '+919847000001',
    });
  });
  it('returns null for an unknown gym', async () => {
    expect(await getGymPublic('nosuchgym')).toBeNull();
  });
});

describe('gymFromRow (get_gym_public → GymPublic)', () => {
  it('maps the RPC row and builds the public logo URL', async () => {
    const { gymFromRow } = await import('@/lib/gym-public');
    const g = gymFromRow(
      { slug: 'x', name: 'X Gym', short_name: null, tagline: null, logo_path: 'x/logo.png', member_color: '#111111', trainer_color: '#222222',
        member_theme: 'dark', trainer_theme: 'auto', weekly_off: [0, 3], devices_per_code: 3, timezone: 'Asia/Kolkata', status: 'active', access: 'pending', phone: '+919800000000', whatsapp: null },
      'https://p.supabase.co',
    );
    expect(g).toMatchObject({ slug: 'x', shortName: 'X Gym', logoUrl: 'https://p.supabase.co/storage/v1/object/public/branding/x/logo.png', weeklyOff: [0, 3], devicesPerCode: 3, memberTheme: 'dark', access: 'pending', phone: '+919800000000' });
  });
});
