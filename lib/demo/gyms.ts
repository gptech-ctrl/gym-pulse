import type { GymPublic } from '@/lib/types';

/** Demo-mode branding, mirroring supabase/seed.sql. */
export const DEMO_GYMS: GymPublic[] = [
  {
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
  },
];
