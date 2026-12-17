'use client';

import { nextFromLocation } from '@/lib/states/expiry';
import { withBase } from '@/lib/base-path';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthFrame } from './AuthFrame';
import { useAuth } from './AuthGate';
import { roleLabel } from './SignedInBar';
import { getAuthBackend } from '@/lib/auth/session';
import { saveScope, type Scope } from '@/lib/auth/scope';
import { env } from '@/lib/env';
import { APP_PATH } from '@/lib/types';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { buttonClass } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';

type Option = { key: string; title: string; sub: string; scope?: Scope; href?: string };

export function ChooseContext() {
  const { app, slug, session } = useAuth();
  const router = useRouter();
  const [branches, setBranches] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    getAuthBackend().listBranches(app, slug).then(setBranches).catch(() => setBranches([]));
  }, [app, slug]);
  if (!session) return null;
  if (branches === null) {
    return (
      <AuthFrame title="Choose where to go">
        <div className="space-y-2" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" />
        </div>
      </AuthFrame>
    );
  }

  const here = session.contexts?.find((c) => c.slug === slug);
  const mine = branches.filter((b) => here?.branch_ids.includes(b.id));
  const label = roleLabel(here?.role);
  const options: Option[] = [];
  if (app === 'admin' && here && (here.role === 'owner' || here.role === 'manager')) {
    options.push({ key: 'all', title: `${label} · All branches`, sub: `${mine.length || here.branch_ids.length} branches`, scope: { gymSlug: slug, branchId: null, view: 'full' } });
    for (const b of mine) options.push({ key: b.id, title: `${label} · ${b.name}`, sub: 'This branch only', scope: { gymSlug: slug, branchId: b.id, view: 'full' } });
    options.push({ key: 'desk', title: 'Front desk view', sub: 'Collect fees and check members in', scope: { gymSlug: slug, branchId: here.branch_ids[0] ?? null, view: 'desk' } });
  } else if (here) {
    options.push({ key: 'here', title: `${label} · ${here.gym_name}`, sub: 'This gym', scope: { gymSlug: slug, branchId: null, view: 'full' } });
  }
  for (const c of session.contexts ?? []) {
    if (c.slug !== slug) options.push({ key: c.slug, title: `${roleLabel(c.role)} · ${c.gym_name}`, sub: 'Opens that gym', href: env.staticSite
      // One shared static site: the gym travels in ?gym= (no per-gym subdomains on GitHub Pages).
      ? withBase(`/${APP_PATH[app]}/signin/?gym=${encodeURIComponent(c.slug)}`)
      : `https://${c.slug}.${env.rootDomain}/${APP_PATH[app]}/signin/` });
  }

  if (!options.length) {
    return (
      <AuthFrame title="Nothing to open here">
        <p className="text-mut">This account has no active role at this gym, so there is nowhere to go. The gym admin may have switched it off or moved you to another gym.</p>
        <a className={buttonClass('primary', undefined, true)} href={withBase(`/${APP_PATH[app]}/signin/`)}>Sign in with another account</a>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Choose where to go">
      <p className="text-sm text-mut">This account has more than one role.</p>
      <Card pad={false} className="divide-y divide-line">
        {options.map((o) => {
          const inner = (
            <>
              <Avatar name={o.title} size={38} />
              <span className="min-w-0 flex-1 text-left">
                <b className="block truncate">{o.title}</b>
                <span className="text-xs text-mut">{o.sub}</span>
              </span>
              <span aria-hidden>›</span>
            </>
          );
          return o.href ? (
            <a key={o.key} href={o.href} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 no-underline">{inner}</a>
          ) : (
            <button
              key={o.key}
              type="button"
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2"
              onClick={() => {
                saveScope(app, o.scope!);
                router.replace(nextFromLocation(app));
              }}
            >
              {inner}
            </button>
          );
        })}
      </Card>
    </AuthFrame>
  );
}
