'use client';

import { buttonClass } from '@/components/ui/Button';
import { siteOrigin } from '@/lib/base-path';
import { usePortal } from '@/components/portal/PortalContext';
import { ShareButton } from '@/components/pwa/ShareButton';
import { codeMessage, gymLink, waLink } from '@/lib/portal/share';

/** A freshly generated code: shown once, with a WhatsApp share. */
export function NewCode({ code, name, phone, children }: { code: string; name: string; phone: string; children?: React.ReactNode }) {
  const { gymName, slug } = usePortal();
  return (
    <div role="status" className="mt-2 rounded-xl bg-tile p-3">
      <div className="text-xs text-mut">New code for {name} — shown once</div>
      <div className="bc text-[32px] tracking-[.2em]" data-testid="new-code">{code}</div>
      <div className="flex flex-wrap gap-2">
        <a className={buttonClass('whatsapp', 'sm')} target="_blank" rel="noreferrer"
          href={waLink(phone, codeMessage({ gym: gymName, name, code, url: gymLink(siteOrigin(), slug) }))}>Share on WhatsApp</a>
        <ShareButton title="Your app code" text={codeMessage({ gym: gymName, name, code, url: gymLink(siteOrigin(), slug) })} phone={phone} />
        {children}
      </div>
    </div>
  );
}
