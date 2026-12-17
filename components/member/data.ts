'use client';

import { callRpc, useRpc } from '@/lib/data/rpc';

/** Member page data through an RPC; the last answer is cached for offline (lib/data/rpc.ts). */
export const useMemberRpc = <T,>(fn: string | null, args: Record<string, unknown> = {}) => useRpc<T>('member', fn, args);
export const memberCall = <T = unknown,>(fn: string, args: Record<string, unknown> = {}) => callRpc<T>('member', fn, args);
