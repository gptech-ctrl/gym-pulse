import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleHqInviteAdmin } from '../_shared/hq-invite-admin.ts';

Deno.serve(serveHandler(handleHqInviteAdmin, supabaseDeps));
