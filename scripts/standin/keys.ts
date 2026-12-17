// Fixed local-only keys. Never used outside a developer machine or CI.
import { sign } from './jwt.ts';

export const JWT_SECRET = process.env.STANDIN_JWT_SECRET ?? 'local-standin-secret-not-for-production-0000';
const FAR = 4102444800; // 2100-01-01
export const ANON_KEY = sign({ role: 'anon', exp: FAR, iss: 'gympulse-standin' }, JWT_SECRET);
export const SERVICE_KEY = sign({ role: 'service_role', exp: FAR, iss: 'gympulse-standin' }, JWT_SECRET);

// Local VAPID pair for Web Push (the browser gets the public key via NEXT_PUBLIC_VAPID_PUBLIC_KEY in build:e2e).
export const VAPID_PUBLIC_KEY = 'BCgDgYFO6PTUi7m1CvrRBsb4TA-iXsqxx_mM5D3z38-q7o7RCfBqHwNX-XgO84YuWuZDamYTeXGRiOk7ykIUOp4';
export const VAPID_PRIVATE_KEY = 'nGqB54BnJ3qY_8DTflrfsYq_jXym1AGOdIbJe0cQ3Vw';
