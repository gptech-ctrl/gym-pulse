'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { usePortal } from '@/components/portal/PortalContext';
import { authErrorCopy } from '@/lib/auth/copy';
import { getAuthBackend } from '@/lib/auth/session';
import { callRpc } from '@/lib/data/rpc';
import { doneText } from '@/components/ui/States';
import { portalActionError, useFieldErrors } from '@/components/portal/states';

export function ProfileTab() {
  const { session } = usePortal();
  const toast = useToast();
  const [name, setName] = useState(session.name);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const fe = useFieldErrors<'name' | 'pw' | 'pw2'>();
  return (
    <>
      <Card className="space-y-3">
        <SectionLabel>My profile</SectionLabel>
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_auto]" onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim().length < 2) return fe.set('name', 'Enter your name — at least 2 letters.');
          const r = await callRpc('admin', 'update_my_staff_profile', { p: { name } });
          if (!r.ok && (r.error === 'signed_out' || fe.fromServer(r.error))) return;
          toast({ text: r.ok ? doneText('Saved.', 'Your new name shows after you sign in again.') : portalActionError(r.error, 'Your name') });
        }}>
          <Input label="Your name" name="name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} />
          <Button type="submit">Save</Button>
        </form>
        <p className="m-0 text-sm text-mut">To change the phone number or email you sign in with, ask the gym admin.</p>
      </Card>
      <Card className="space-y-3">
        <SectionLabel>Password</SectionLabel>
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (e) => {
          e.preventDefault();
          fe.clear();
          if (pw.length < 8 || /^\d+$/.test(pw)) return fe.set('pw', 'Use 8 or more characters, not only numbers.');
          if (pw !== pw2) return fe.set('pw2', 'This doesn’t match the new password. Type it again.');
          const r = await getAuthBackend().changePassword('admin', pw);
          if (!r.ok) return fe.set(r.error === 'weak_password' || r.error === 'same_password' ? 'pw' : 'pw2', r.error === 'offline' ? portalActionError('offline', 'A new password') : authErrorCopy(r.error));
          setPw(''); setPw2('');
          toast({ text: doneText('Password changed.', 'Use it next time you sign in on any device.') });
        }}>
          <Input label="New password" type="password" autoComplete="new-password" value={pw} error={fe.errors.pw} onChange={(e) => { setPw(e.target.value); fe.set('pw', undefined); }} />
          <Input label="Repeat new password" type="password" autoComplete="new-password" value={pw2} error={fe.errors.pw2} onChange={(e) => { setPw2(e.target.value); fe.set('pw2', undefined); }} />
          <Button type="submit">Change password</Button>
        </form>
      </Card>
    </>
  );
}
