'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChipGroup } from '@/components/ui/ChipGroup';
import { Input, Textarea } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { callRpc } from '@/lib/data/rpc';
import { env } from '@/lib/env';
import { normalizePhone } from '@/lib/phone';
import { G, IconTile } from './Mockups';
import { useSiteInfo } from './SiteInfo';

type Via = 'whatsapp' | 'call' | 'email';
const VIA: Record<Via, string> = { whatsapp: 'WhatsApp', call: 'Call', email: 'Email' };
const empty = { name: '', phone: '', email: '', gym: '', message: '', website: '' };

/**
 * Contact details (HQ's platform settings first, then the build settings) and the message form, which saves to
 * site_enquiries for HQ's Website enquiries list. States: sending, sent (thanks), invalid, offline, too many, error.
 */
export function Contact() {
  const { info } = useSiteInfo();
  const phone = info.supportPhone ?? env.contactPhone;
  const email = info.supportEmail ?? env.contactEmail;
  const [f, setF] = useState(empty);
  const [via, setVia] = useState<Via>('whatsapp');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2 || !normalizePhone(f.phone) || !f.message.trim()) return setErr('Add your name, a 10-digit mobile and a message.');
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('Check the email address, or leave it empty.');
    if (!navigator.onLine) return setErr('You’re offline. Connect and tap Send again — what you typed is still here.');
    setErr('');
    setBusy(true);
    const r = await callRpc('admin', 'site_enquire', { p: { ...f, via } });
    setBusy(false);
    if (!r.ok) {
      return setErr(r.error === 'rate_limited' ? 'We already have your messages from today. We’ll be in touch soon.'
        : r.error === 'offline' ? 'You’re offline. Connect and tap Send again — what you typed is still here.'
        : 'Your message didn’t send. Try again in a minute, or write to us by email.');
    }
    setSent(f.name.trim().split(/\s+/)[0]!);
    setF(empty);
  }

  const wa = phone?.replace(/[^\d]/g, '');
  return (
    <div className="grid gap-7 lg:grid-cols-[1fr_1.2fr]">
      <div className="flex flex-col gap-3.5">
        {phone && (
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[22px] bg-card p-4 no-underline shadow-card">
            <IconTile name="chat" bg={G.l} /><div><div className="text-xs font-bold text-mut">WHATSAPP / CALL</div><b>{phone}</b></div>
          </a>
        )}
        <a href={`mailto:${email}`} className="flex items-center gap-3 rounded-[22px] bg-card p-4 no-underline shadow-card">
          <IconTile name="inbox" bg={G.v} /><div><div className="text-xs font-bold text-mut">EMAIL</div><b>{email}</b></div>
        </a>
        {env.contactOffice && (
          <div className="flex items-center gap-3 rounded-[22px] bg-card p-4 shadow-card">
            <IconTile name="home" bg={G.p} /><div><div className="text-xs font-bold text-mut">OFFICE</div><b>{env.contactOffice}</b></div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 rounded-[22px] bg-card p-[26px] shadow-card">
        {sent ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center" role="status">
            <span className="grid size-[72px] place-items-center rounded-full text-[#101114]" style={{ background: G.l }}><Icon name="check" size={32} /></span>
            <b className="text-[22px]">Thanks, {sent}!</b>
            <span className="text-mut">We’ve got your message and will reach you on {VIA[via]} soon.</span>
            <Button variant="soft" onClick={() => setSent(null)}>Send another message</Button>
          </div>
        ) : (
          <form onSubmit={send} noValidate className="flex flex-col gap-3">
            <b className="text-xl">Send us a message</b>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Your name" value={f.name} onChange={set('name')} autoComplete="name" />
              <Input label="Mobile" value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" />
              <Input label="Email" type="email" value={f.email} onChange={set('email')} autoComplete="email" />
              <Input label="Gym name" value={f.gym} onChange={set('gym')} autoComplete="organization" />
            </div>
            <Textarea label="How can we help?" rows={4} value={f.message} onChange={set('message')} />
            {/* People never see this; bots that fill every field do. */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px"
              value={f.website} onChange={set('website')} />
            <span className="text-sm font-bold">Reach me on</span>
            <ChipGroup ariaLabel="Reach me on" value={via} onChange={setVia} options={(Object.keys(VIA) as Via[]).map((v) => ({ value: v, label: VIA[v] }))} />
            {err && <div role="alert" className="text-sm font-semibold text-red">{err}</div>}
            <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</Button>
            <span className="text-xs text-mut">We only use your details to reply to you.</span>
          </form>
        )}
      </div>
    </div>
  );
}
