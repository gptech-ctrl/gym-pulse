import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleStaffReset } from '../_shared/staff-reset.ts';

Deno.serve(serveHandler(handleStaffReset, supabaseDeps));
