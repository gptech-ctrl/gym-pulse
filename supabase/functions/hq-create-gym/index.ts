import { serveHandler } from '../_shared/http.ts';
import { supabaseDeps } from '../_shared/supabase-deps.ts';
import { handleHqCreateGym } from '../_shared/hq-create-gym.ts';

Deno.serve(serveHandler(handleHqCreateGym, supabaseDeps));
