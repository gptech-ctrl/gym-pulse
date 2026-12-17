'use client';

import { useEffect, useState } from 'react';
import { siteOrigin } from '@/lib/base-path';
import QRCode from 'qrcode';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { Input } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { ShareButton } from '@/components/pwa/ShareButton';
import { gymLink } from '@/lib/portal/share';
import { doneText } from '@/components/ui/States';
import { useSave } from './save';
import type { SettingsData, Theme } from './types';

const THEMES: { value: Theme; label: string }[] = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Auto' }];

export function AppsTab({ d, reload }: { d: SettingsData; reload: () => void }) {
  const save = useSave(reload);
  const [member, setMember] = useState(d.gym.member_color);
  const [trainer, setTrainer] = useState(d.gym.trainer_color);
  const [mTheme, setMTheme] = useState<Theme>(d.gym.member_theme);
  const [tTheme, setTTheme] = useState<Theme>(d.gym.trainer_theme);
  const hex = /^#[0-9a-fA-F]{6}$/;
  return (
    <>
      <Card className="space-y-4">
        <SectionLabel>App colours and themes</SectionLabel>
        <div className="grid gap-6 md:grid-cols-2">
          <AppCard title="Member app" color={member} setColor={setMember} theme={mTheme} setTheme={setMTheme} name={d.gym.short_name ?? d.gym.name} />
          <AppCard title="Trainer app" color={trainer} setColor={setTrainer} theme={tTheme} setTheme={setTTheme} name={d.gym.short_name ?? d.gym.name} />
        </div>
        <div className="flex justify-end">
          <Button disabled={!hex.test(member) || !hex.test(trainer)}
            onClick={() => save('update_gym_settings', { p: { member_color: member, trainer_color: trainer, member_theme: mTheme, trainer_theme: tTheme } }, doneText('Saved.', 'Phones pick up the new look the next time the app opens.'))}>
            Save app look
          </Button>
        </div>
      </Card>
      <ShareCard d={d} />
    </>
  );
}

function AppCard({ title, color, setColor, theme, setTheme, name }: {
  title: string; color: string; setColor: (c: string) => void; theme: Theme; setTheme: (t: Theme) => void; name: string;
}) {
  const ok = /^#[0-9a-fA-F]{6}$/.test(color);
  const dark = theme === 'dark';
  return (
    <div className="grid grid-cols-[1fr_auto] gap-4">
      <div className="space-y-3">
        <div className="font-bold">{title}</div>
        <div className="flex items-end gap-2">
          <input type="color" aria-label={`${title} colour picker`} value={ok ? color : '#000000'} onChange={(e) => setColor(e.target.value)} className="h-[46px] w-12 rounded-xl border-2 border-line" />
          <Input label={`${title} colour`} value={color} onChange={(e) => setColor(e.target.value)} error={ok ? undefined : 'Use #rrggbb'} />
        </div>
        <Segmented ariaLabel={`${title} default theme`} value={theme} onChange={setTheme} options={THEMES} />
      </div>
      <div role="img" aria-label={`${title} preview`} data-testid={`${title} preview`} className={`w-[120px] overflow-hidden rounded-[22px] border-4 border-[#16181D] ${dark ? 'bg-[#0f1013]' : 'bg-[#f4f4f6]'}`}>
        <div className="px-2.5 pt-3 pb-2 text-[11px] font-bold text-white" style={{ background: ok ? color : '#000' }} data-color={ok ? color.toLowerCase() : ''}>{name}</div>
        <div className="space-y-1.5 p-2">
          {[0, 1, 2].map((i) => <div key={i} className={`h-5 rounded-md ${dark ? 'bg-[#1c1e23]' : 'bg-white'}`} />)}
          <div className="h-6 rounded-md" style={{ background: ok ? color : '#000' }} />
        </div>
      </div>
    </div>
  );
}

function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState<'copied' | 'failed' | null>(null);
  return (
    <>
      <Button size="sm" variant="line" onClick={() => navigator.clipboard?.writeText(url).then(() => setDone('copied'), () => setDone('failed')) ?? setDone('failed')}>
        {done === 'copied' ? 'Copied ✓' : 'Copy link'}
      </Button>
      {done === 'failed' && <span role="alert" className="self-center text-xs text-red">This browser blocked copying. Select the link above and copy it by hand.</span>}
    </>
  );
}

function ShareCard({ d }: { d: SettingsData }) {
  const [url, setUrl] = useState('');
  const [svg, setSvg] = useState('');
  useEffect(() => {
    const u = gymLink(siteOrigin(), d.gym.slug);
    QRCode.toString(u, { type: 'svg', margin: 1 }).then((s) => { setUrl(u); setSvg(s); });
  }, [d.gym.slug]);
  return (
    <Card className="grid gap-4 md:grid-cols-[auto_1fr]">
      <div role="img" aria-label="Member app QR" className="w-[160px] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="space-y-2 text-sm">
        <SectionLabel>Share the member app</SectionLabel>
        <div className="break-all rounded-xl bg-tile px-3 py-2 font-mono text-[13px]" data-testid="gym-link">{url}</div>
        <div className="flex flex-wrap gap-2">
          <CopyLink url={url} />
          <ShareButton title={d.gym.name} text={`Get the ${d.gym.name} app: open this link on your phone and add it to your Home Screen.`} url={url} />
        </div>
        <ol className="m-0 space-y-1 pl-5 text-mut">
          <li><b>Android (Chrome):</b> open the link, tap <b>Install app</b> or ⋮ → <b>Add to Home screen</b>.</li>
          <li><b>iPhone (Safari):</b> open the link, tap Share → <b>Add to Home Screen</b>.</li>
          <li><b>Computer:</b> open the link in Chrome or Edge and click the install icon in the address bar.</li>
        </ol>
      </div>
    </Card>
  );
}
