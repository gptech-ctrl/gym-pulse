'use client';

import { callRpc, useRpc } from '@/lib/data/rpc';

/** Trainer page data through an RPC; the last answer is cached for offline (lib/data/rpc.ts). */
export const useTrainerRpc = <T,>(fn: string | null, args: Record<string, unknown> = {}) => useRpc<T>('trainer', fn, args);
export const trainerCall = <T = unknown,>(fn: string, args: Record<string, unknown> = {}) => callRpc<T>('trainer', fn, args);
