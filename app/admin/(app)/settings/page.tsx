'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { AppsTab } from '@/components/portal/settings/AppsTab';
import { GymTab } from '@/components/portal/settings/GymTab';
import { IdsTab } from '@/components/portal/settings/IdsTab';
import { TaxTab } from '@/components/portal/settings/TaxTab';
import { ProfileTab } from '@/components/portal/settings/ProfileTab';
import { PinForm, SecurityTab } from '@/components/portal/settings/SecurityTab';
import { UsersTab } from '@/components/portal/settings/UsersTab';
import { HelpTab } from '@/components/portal/settings/HelpTab';
import type { SettingsData } from '@/components/portal/settings/types';
import { cn } from '@/lib/cn';
import { FormSkeleton } from '@/components/portal/states';

const TABS: { key: string; label: string; owner?: boolean }[] = [
  { key: 'gym', label: 'Gym & holidays' }, { key: 'users', label: 'Users & access' }, { key: 'apps', label: 'Apps & install' }, { key: 'ids', label: 'ID numbers', owner: true }, { key: 'tax', label: 'Tax (GST)', owner: true },
  { key: 'security', label: 'Security & log' }, { key: 'profile', label: 'My profile' }, { key: 'help', label: 'Help', owner: true },
];

/**
 * Settings: tabs for gym & holidays, users, apps, ID numbers, tax, security and my profile.
 * States that can't happen here:
 * - Empty: settings always exist for a gym (created at sign-up); lists inside (holidays, log) explain when empty.
 * - No results: there is no search except the member search under Users, which has its own no-results state.
 * - Offline queueing: settings change how the whole gym works, so they're never saved for later.
 * Gym admin only tabs (ID numbers, Tax) are hidden for managers rather than shown as "no access".
 */
export default function SettingsPage() {
  return <PageGate perm="settings"><Suspense><Settings /></Suspense></PageGate>;
}

function Settings() {
  const params = useSearchParams();
  const router = useRouter();
  const q = usePortalRpc<SettingsData>('portal_settings');
  const { slug } = usePortal();
  const tabs = TABS.filter((t) => !t.owner || q.data?.is_owner);
  const tab = tabs.find((t) => t.key === params.get('tab'))?.key ?? 'gym';
  return (
    <>
      <PageHeader eyebrow="Business" title="Settings" />
      <div role="tablist" aria-label="Settings" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => router.replace(`/admin/settings/?tab=${t.key}`)}
            className={cn('min-h-11 shrink-0 rounded-xl px-3.5 text-sm font-bold', tab === t.key ? 'bg-pri text-onpri' : 'bg-fill')}>{t.label}</button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tabs.find((t) => t.key === tab)!.label} className="flex flex-col gap-4">
        {tab === 'ids' ? <IdsTab /> : tab === 'help' ? <HelpTab slug={slug} /> : tab === 'profile' ? (
          <>
            <ProfileTab />
            {q.data?.is_owner && <PinForm pinSet={q.data.gym.pin_set} reload={q.reload} />}
          </>
        ) : (
          <Loaded q={q} home="/admin/" offlineNote="These settings are from that time. Saving changes needs a connection."
            skeleton={<FormSkeleton fields={5} />}>{(d) => (
            tab === 'gym' ? <GymTab key={d.gym.id} d={d} reload={q.reload} />
              : tab === 'users' ? <UsersTab gymId={d.gym.id} />
              : tab === 'apps' ? <AppsTab d={d} reload={q.reload} />
              : tab === 'tax' ? <TaxTab key={String(d.gym.gst_enabled) + d.gym.gst_inclusive} d={d} reload={q.reload} />
              : <SecurityTab d={d} reload={q.reload} />
          )}</Loaded>
        )}
      </div>
    </>
  );
}
