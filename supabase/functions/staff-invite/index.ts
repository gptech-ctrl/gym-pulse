import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleStaffInvite } from '../_shared/staff-invite.ts';

Deno.serve(serveHandler(handleStaffInvite, supabaseDeps));
