import type { NextRequest } from 'next/server';
import { manifestResponse } from '@/lib/pwa/routes';

export function GET(req: NextRequest) {
  return manifestResponse('member', req);
}
