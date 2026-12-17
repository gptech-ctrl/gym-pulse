'use client';

import { PageHeader } from '@/components/portal/Page';
import { ProfileTab } from '@/components/portal/settings/ProfileTab';
import { PushSwitch } from '@/components/shell/PushSwitch';
import { Card, SectionLabel } from '@/components/ui/Card';

/**
 * Every portal user's own profile (Settings → My profile needs the settings permission).
 * States that can't happen here:
 * - Loading / slow / empty / no results: the name comes from the session; there is nothing to fetch or search.
 * - Permission denied: every signed-in portal user can open their own profile.
 * Validation (name, password) shows under the field; offline says the change wasn't saved and to reconnect.
 */
export default function ProfilePage() {
  return (
    <>
      <PageHeader eyebrow="Account" title="My profile" />
      <ProfileTab />
      <Card pad={false} className="mt-4">
        <div className="px-4 pt-4"><SectionLabel>This device</SectionLabel></div>
        <PushSwitch app="admin" note="Code requests, approvals and new issues on this computer or phone" />
      </Card>
    </>
  );
}
