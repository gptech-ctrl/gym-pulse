// Prints a stand-in key: node scripts/standin/keys-cli.ts anon|service|vapid
// `vapid-new` prints a fresh VAPID key pair for a real deployment (see docs/DEPLOY.md).
import { ANON_KEY, SERVICE_KEY, VAPID_PUBLIC_KEY } from './keys.ts';
import { generateVapidKeys } from '../../supabase/functions/_shared/webpush.ts';
const k = process.argv[2];
if (k === 'vapid-new') {
  const { publicKey, privateKey } = await generateVapidKeys();
  console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}`);
} else {
  console.log(k === 'service' ? SERVICE_KEY : k === 'vapid' ? VAPID_PUBLIC_KEY : ANON_KEY);
}
