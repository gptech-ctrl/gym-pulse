'use client';

import { useState } from 'react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { planPoints, planPrice, type Cycle } from '@/lib/site/plans';
import { useSiteInfo } from './SiteInfo';

/** Plans on sale, read live (site_info). The middle plan is marked most popular when there are three or more. */
export function Pricing() {
  const { info, status } = useSiteInfo();
  const [cycle, setCycle] = useState<Cycle>('yearly');
  const pop = info.plans.length >= 3 ? Math.floor(info.plans.length / 2) : -1;
  return (
    <>
      <div className="mx-auto w-[280px]">
        <Segmented ariaLabel="Billing" value={cycle} onChange={setCycle} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
      </div>
      {status === 'loading' && <p className="mt-8 text-center text-mut" role="status">Loading plans…</p>}
      {status !== 'loading' && info.plans.length === 0 && (
        <p className="mt-8 text-center text-mut">Plans couldn’t be loaded just now. <a className="underline" href="#contact">Ask us for prices</a>.</p>
      )}
      <div className="mt-[30px] grid gap-[18px] [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
        {info.plans.map((p, i) => {
          const pr = planPrice(p, cycle);
          return (
            <article key={p.id} aria-label={p.name}
              className={`relative flex flex-col gap-3 rounded-[22px] bg-card p-6 shadow-card ${i === pop ? 'border-2 border-[#7C5CFF]' : ''}`}>
              {i === pop && <span className="absolute -top-3 left-5 rounded-full bg-viod px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-white">MOST POPULAR</span>}
              <b className="text-[22px]">{p.name}</b>
              <div><span className="bc text-[48px]">{pr.main}</span><span className="text-mut"> / {pr.per}</span></div>
              {pr.note && <span className="text-xs text-mut">{pr.note}</span>}
              {p.description && <div className="text-sm text-mut">{p.description}</div>}
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
                {planPoints(p).map((t) => <li key={t} className="flex gap-2"><span aria-hidden="true" className="font-black text-grn">✓</span>{t}</li>)}
              </ul>
              <Link href={`/register/?plan=${p.id}&cycle=${cycle}`} className={`${buttonClass(i === pop ? 'primary' : 'soft')} mt-auto`}>Start free trial</Link>
            </article>
          );
        })}
      </div>
    </>
  );
}
