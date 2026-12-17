// pnpm gym:status <slug> pending|active|paused — GymPulse staff switch a gym on after the sale, or pause it.
export const GYM_STATUSES = ['pending', 'active', 'paused'] as const;
export type GymStatus = (typeof GYM_STATUSES)[number];

export function buildStatusRequest(url: string, key: string, slug: string, status: string): { url: string; init: RequestInit } {
  if (!slug.trim()) throw new Error('Give the gym address, e.g. pnpm gym:status irontemple active');
  if (!(GYM_STATUSES as readonly string[]).includes(status)) throw new Error('Status must be pending, active or paused');
  return {
    url: `${url.replace(/\/+$/, '')}/rest/v1/rpc/set_gym_status`,
    init: {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_slug: slug.trim().toLowerCase(), p_status: status }),
    },
  };
}
