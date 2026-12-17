'use client';

import { Suspense, useEffect, useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { Loaded, PageGate } from '@/components/portal/Page';
import { usePortalRpc } from '@/components/portal/PortalContext';
import { Button, buttonClass } from '@/components/ui/Button';
import { checkinUrl } from '@/lib/portal/share';
import { EmptyState, Skeleton } from '@/components/ui/States';

type Qr = { branch: string; gym: string; token: string };

/**
 * Printable check-in QR for one branch (?branch=).
 * States that can't happen here:
 * - No results / validation / success: nothing to search, type or save — it only prints.
 * - Offline: a poster that loaded can still be printed (the QR is drawn on this device).
 * Empty happens when no branch is chosen: it says so and links back instead of loading forever.
 */
export default function QrPage() {
  return <PageGate perm="checkin"><Suspense><QrView /></Suspense></PageGate>;
}

function QrView() {
  const branch = useSearchParams().get('branch');
  const q = usePortalRpc<Qr>(branch ? 'portal_checkin_qr' : null, { p_branch: branch });
  if (!branch) {
    return (
      <EmptyState title="Pick a branch first" body="Each branch has its own check-in QR. Go back, choose one branch in the branch chips, then tap “Print check-in QR”."
        action={<Link href="/admin/attendance/" className={buttonClass('primary', 'sm')}>Back to attendance</Link>} />
    );
  }
  return (
    <Loaded q={q} home="/admin/" offlineNote="You can still print this poster — the QR is drawn on this device."
      skeleton={<div className="mx-auto w-full max-w-[520px]"><Skeleton className="h-[560px] rounded-[28px]" /></div>}>
      {(d) => <Poster d={d} />}
    </Loaded>
  );
}

function Poster({ d }: { d: Qr }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(checkinUrl(siteOrigin(), d.token), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg);
  }, [d.token]);
  return (
    <div className="mx-auto w-full max-w-[520px] space-y-4 text-center">
      <div className="flex justify-center gap-2 print:hidden">
        <Link href="/admin/attendance/" className={buttonClass('line', 'sm')}>Back</Link>
        <Button size="sm" onClick={() => window.print()}>Print</Button>
      </div>
      <div className="rounded-[28px] bg-card p-8 shadow-card print:shadow-none">
        <div className="bc text-[34px] leading-none">{d.gym}</div>
        <div className="mt-1 text-lg font-bold" data-testid="qr-branch">{d.branch}</div>
        <div role="img" aria-label={`Check-in QR for ${d.branch}`} className="mx-auto my-6 w-[min(320px,80vw)] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="text-xl font-bold">Scan to check in</div>
        <p className="text-mut">Open your camera, point it at the code, and tap the link. Or tap “Check in” in the gym app.</p>
      </div>
    </div>
  );
}
