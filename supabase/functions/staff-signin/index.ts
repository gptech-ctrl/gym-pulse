import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleStaffSignin } from '../_shared/staff-signin.ts';

Deno.serve(serveHandler(handleStaffSignin, supabaseDeps));
