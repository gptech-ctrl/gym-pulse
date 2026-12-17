import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleMemberSignin } from '../_shared/member-signin.ts';

Deno.serve(serveHandler(handleMemberSignin, supabaseDeps));
