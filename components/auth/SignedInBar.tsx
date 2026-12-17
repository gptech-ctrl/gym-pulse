'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from './AuthGate';
import { signOutAndLeave } from '@/lib/auth/session';
import { APP_PATH } from '@/lib/types';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';

/** Who is signed in, with Sign out. Placeholder screens use it until each app's own profile page exists. */
export function SignedInBar() {
  const { app, session, refresh } = useAuth();
  const router = useRouter();
  if (!session) return null;
  return (
    <div className="flex items-center gap-3">
      <Avatar name={session.name} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold">{session.name}</div>
        <div className="text-xs text-mut">{session.kind === 'member' ? 'Member' : roleLabel(session.role)}</div>
      </div>
      <Button
        variant="line"
        size="sm"
        onClick={() => void signOutAndLeave(app)}
      >
        Sign out
      </Button>
    </div>
  );
}

export function roleLabel(role?: string) {
  return { owner: 'Gym admin', manager: 'Manager', front_desk: 'Front desk', trainer: 'Trainer', housekeeping: 'Housekeeping' }[role ?? ''] ?? 'Staff';
}
