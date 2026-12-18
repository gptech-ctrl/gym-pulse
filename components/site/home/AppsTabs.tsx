'use client';

import { useState } from 'react';
import { Segmented } from '@/components/ui/Segmented';
import { G, Laptop, MemberScreen, Phone, TrainerScreen } from './Mockups';

type Tab = 'admin' | 'trainer' | 'member';
const APPS: Record<Tab, { label: string; who: string; g: string; pts: string[] }> = {
  admin: {
    label: 'Gym admin', who: 'For owners and the front desk · on a computer, tablet or phone', g: G.p,
    pts: ['Dashboard for one branch or all branches', 'Collect fees, part payments and receipts', 'Members, plans, offers and member ID formats',
      'Leads, retention lists and announcements', 'Daily checklists, staff roles and permissions', 'Reports: joins, renewals, PT, attendance, profit'],
  },
  trainer: {
    label: 'Trainer', who: 'For trainers and coaches · on their phone', g: G.v,
    pts: ['Today: PT sessions, members to call', 'Build and send workout and diet plans', 'Add members and collect fees (if allowed)',
      'Give members their app code', 'Opening checklist at the start of each shift', 'Request leave, set availability for PT'],
  },
  member: {
    label: 'Member', who: 'For every member · on their phone, installed from the gym’s link', g: G.l,
    pts: ['Check in by scanning the gym QR', 'Today’s workout with sets and weights', 'Diet plan, water and meal ticks',
      'Progress, body map and personal records', 'Membership card, renewals and freeze requests', 'Events, announcements and feedback'],
  },
};

export function AppsTabs() {
  const [tab, setTab] = useState<Tab>('admin');
  const a = APPS[tab];
  return (
    <>
      <div className="mt-[18px] mb-[30px] max-w-[520px]">
        <Segmented ariaLabel="App" value={tab} onChange={setTab} options={(Object.keys(APPS) as Tab[]).map((k) => ({ value: k, label: APPS[k].label }))} />
      </div>
      <div className="grid items-center gap-9 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col gap-3.5">
          <span className="self-start rounded-full px-3 py-1 text-[13px] font-extrabold text-[#101114]" style={{ background: a.g }}>{a.label} app</span>
          <b className="text-[22px]">{a.who}</b>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {a.pts.map((p) => <li key={p} className="flex gap-2 text-base"><span aria-hidden="true" className="font-black text-grn">✓</span>{p}</li>)}
          </ul>
          <p className="mt-1.5 rounded-[22px] bg-tile p-4 text-sm">
            All three install from the browser as an app (PWA). They open full screen with your gym’s logo and colours, and work even when the network drops.
          </p>
        </div>
        <div>
          {tab === 'admin' ? <Laptop /> : (
            <div className="flex justify-center">
              <Phone className="h-[490px] w-[240px]">{tab === 'member' ? <MemberScreen /> : <TrainerScreen />}</Phone>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
