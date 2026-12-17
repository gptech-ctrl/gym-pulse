import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleRequestCode } from '../_shared/member-request-code.ts';

Deno.serve(serveHandler(handleRequestCode, supabaseDeps));
