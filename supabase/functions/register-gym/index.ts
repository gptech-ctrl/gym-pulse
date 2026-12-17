import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleRegisterGym } from '../_shared/register-gym.ts';

Deno.serve(serveHandler(handleRegisterGym, supabaseDeps));
