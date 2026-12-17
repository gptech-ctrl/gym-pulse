import { serveHandler } from '../_shared/http.ts';
import { pushDeps } from '../_shared/supabase-deps.ts';
import { handleSendPush } from '../_shared/send-push.ts';

Deno.serve(serveHandler(handleSendPush, pushDeps));
