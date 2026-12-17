'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { SwitchRow } from '@/components/ui/Switch';
import { gstinValid } from '@/lib/gst';
import { doneText } from '@/components/ui/States';
import { useFieldErrors } from '@/components/portal/states';
import { useSave } from './save';
import type { SettingsData } from './types';

const COPY: Record<string, string> = {
  gstin_invalid: 'Check the GSTIN — it’s 15 characters and the last-but-one is Z, like 32ABCDE1234F1Z5.',
  legal_name_required: 'Add the legal name as on the GST certificate.',
  bad_rate: 'The rate must be between 0% and 28%.',
  bad_sac: 'The SAC code is 4 to 8 digits.',
};

/** Settings → Tax (GST), owner only (design §GST). */
export function TaxTab({ d, reload }: { d: SettingsData; reload: () => void }) {
  const save = useSave(reload);
  const g = d.gym;
  const [on, setOn] = useState(g.gst_enabled);
  const [gstin, setGstin] = useState(g.gstin ?? '');
  const [name, setName] = useState(g.gst_legal_name ?? '');
  const [address, setAddress] = useState(g.gst_address ?? '');
  const [rate, setRate] = useState(String(g.gst_rate_bp / 100));
  const [sac, setSac] = useState(g.gst_sac);
  const [inclusive, setInclusive] = useState(g.gst_inclusive);
  const fe = useFieldErrors<'gstin' | 'name' | 'rate' | 'sac'>();
  const code = gstin.trim().toUpperCase();
  const gstinErr = code && !gstinValid(code) ? COPY.gstin_invalid : undefined;
  const rateBp = Math.round(Number(rate) * 100);
  const rateErr = rate.trim() === '' || !Number.isFinite(rateBp) || rateBp < 0 || rateBp > 2800 ? COPY.bad_rate : undefined;

  return (
    <Card className="space-y-3">
      <SectionLabel>GST on receipts</SectionLabel>
      <p className="m-0 text-sm text-mut">When GST is on, receipts become tax invoices with CGST and SGST. Each receipt keeps the figures it was printed with, even if you change these settings later.</p>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        fe.clear();
        let bad = false;
        if (on && !code) { fe.set('gstin', 'Enter your GSTIN to charge GST, or switch “Charge GST” off.'); bad = true; }
        if (on && !name.trim()) { fe.set('name', COPY.legal_name_required!); bad = true; }
        if (on && !/^\d{4,8}$/.test(sac.trim())) { fe.set('sac', COPY.bad_sac!); bad = true; }
        if (bad || (on && gstinErr) || rateErr) return;
        const field: Record<string, 'gstin' | 'name' | 'rate' | 'sac'> = { gstin_invalid: 'gstin', legal_name_required: 'name', bad_rate: 'rate', bad_sac: 'sac' };
        await save('update_gst_settings', { p: { gst_enabled: on, gstin: code, gst_legal_name: name, gst_address: address, gst_rate_bp: rateBp, gst_sac: sac, gst_inclusive: inclusive } },
          on ? doneText('GST saved.', 'New receipts are tax invoices from now on; old receipts don’t change.') : doneText('Saved — GST is off.', 'New receipts won’t show GST.'),
          COPY, (c) => (field[c] ? (fe.set(field[c], COPY[c]), true) : false));
      }}>
        <div className="divide-y divide-sep rounded-2xl bg-fill">
          <SwitchRow label="Charge GST" note="Turn on once your gym is registered for GST." checked={on} onChange={setOn} />
          <SwitchRow label="Plan prices include GST" note={inclusive ? 'A ₹1,800 plan is ₹1,800 with GST inside it.' : 'GST is added on top: a ₹1,800 plan becomes ₹2,124 at 18%.'}
            checked={inclusive} onChange={setInclusive} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="GSTIN" value={gstin} maxLength={15} autoCapitalize="characters" spellCheck={false} error={fe.errors.gstin ?? gstinErr} onChange={(e) => { setGstin(e.target.value); fe.set('gstin', undefined); }} />
          <Input label="Legal name" value={name} error={fe.errors.name} onChange={(e) => { setName(e.target.value); fe.set('name', undefined); }} hint="As on the GST certificate" />
          <Input label="Invoice address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <Input label="GST rate (%)" inputMode="decimal" value={rate} error={fe.errors.rate ?? rateErr} onChange={(e) => { setRate(e.target.value); fe.set('rate', undefined); }} hint="Gyms are usually 18%" />
          <Input label="SAC code" inputMode="numeric" value={sac} error={fe.errors.sac} onChange={(e) => { setSac(e.target.value); fe.set('sac', undefined); }} hint="999723 is for gyms and fitness centres" />
        </div>
        <div className="flex justify-end"><Button type="submit">Save</Button></div>
      </form>
    </Card>
  );
}
