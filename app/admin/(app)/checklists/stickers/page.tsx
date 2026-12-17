'use client';

import { Suspense, useEffect, useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import { Loaded, PageGate } from '@/components/portal/Page';
import { usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/States';

type Sticker = { id: string; name: string; slot: string; qr_token: string; branch: string };

/**
 * Printable QR stickers for "scan sticker" tasks. Owners and managers only (the RPC refuses others, and Loaded
 * then shows who to ask).
 * States that can't happen here:
 * - No results / validation / success: nothing to search, type or save — it only prints.
 * - Offline: the stickers that loaded can still be printed (the QR is drawn on this device).
 */
export default function StickersPage() {
  return <PageGate perm="staff"><Suspense><Stickers /></Suspense></PageGate>;
}

function Stickers() {
  const branch = useSearchParams().get('branch');
  const q = usePortalRpc<Sticker[]>('checklist_stickers', { p_branch: branch });
  return (
    <div className="space-y-4">
      <div className="flex justify-center gap-2 print:hidden">
        <Link href="/admin/checklists/" className={buttonClass('line', 'sm')}>Back</Link>
        <Button size="sm" onClick={() => window.print()}>Print</Button>
      </div>
      <Loaded q={q} home="/admin/" offlineNote="You can still print the stickers shown — the QR codes are drawn on this device."
        skeleton={<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-2xl" />)}</div>}>{(d) => d.length === 0 ? (
        <Card><EmptyState title="No sticker tasks" body="Stickers are for tasks whose proof is “Scan sticker”. Edit a task and set its proof to that, then come back to print."
          action={<Link href="/admin/checklists/" className={buttonClass('primary', 'sm')}>Go to checklists</Link>} /></Card>
      ) : (
        <ul aria-label="Stickers" className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 print:grid-cols-3">
          {d.map((s) => <li key={s.id}><StickerCard s={s} /></li>)}
        </ul>
      )}</Loaded>
    </div>
  );
}

function StickerCard({ s }: { s: Sticker }) {
  const { gymName } = usePortal();
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(`${siteOrigin()}/t/checklist/?qr=${encodeURIComponent(s.qr_token)}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg);
  }, [s.qr_token]);
  return (
    <div className="break-inside-avoid rounded-2xl border border-sep bg-card p-3 text-center">
      <div className="text-xs font-bold text-mut">{gymName} · {s.branch}</div>
      <div role="img" aria-label={`Sticker for ${s.name}`} className="mx-auto my-2 w-full max-w-[180px] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="font-bold">{s.name}</div>
      <div className="text-xs text-mut">Scan with the trainer app to tick</div>
    </div>
  );
}
