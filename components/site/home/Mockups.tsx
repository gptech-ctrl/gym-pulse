import { Icon } from '@/components/ui/Icon';

/**
 * Laptop and phone drawings for the home page, built in HTML/CSS (no screenshots to keep in step). The figures are
 * illustrative demo data, so the drawings are hidden from screen readers.
 */
export const G = {
  v: 'linear-gradient(135deg,#C7B9FF,#7C5CFF)', p: 'linear-gradient(135deg,#FFD9B0,#FF8A5B)', s: 'linear-gradient(135deg,#C6ECFF,#4DA8FF)',
  k: 'linear-gradient(135deg,#FFC8DE,#FF5C9A)', l: 'linear-gradient(135deg,#E6FF8A,#B6E83A)', y: '#D4FF3A',
};

const BARS = [30, 52, 44, 68, 40, 76, 58, 90, 66, 48, 82, 60];

export function Laptop({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`rounded-[18px] bg-[#101114] px-2.5 pt-2.5 pb-[18px] shadow-[0_30px_60px_rgba(22,24,29,.25)] ${className}`}>
      <div className="grid h-[330px] grid-cols-[88px_1fr] overflow-hidden rounded-[10px] bg-bg">
        <div className="flex flex-col gap-1.5 bg-[#16181D] px-2 py-2.5">
          {Array.from({ length: 7 }, (_, i) => <span key={i} className={`h-2 rounded ${i === 0 ? 'bg-volt' : 'bg-[#2E3138]'}`} />)}
        </div>
        <div className="flex flex-col gap-[9px] p-3">
          <div className="flex items-center justify-between">
            <b className="bc text-xl">Today</b>
            <span className="rounded-full bg-grnt px-2 py-0.5 text-[9px] font-bold text-grn">3 branches</span>
          </div>
          <div className="grid grid-cols-4 gap-[7px] text-[#101114]">
            {([['Collected', '₹18.5k', G.l], ['Check-ins', '86', G.y], ['On floor', '34', G.s], ['Fees due', '5', G.p]] as const).map(([l, v, g]) => (
              <div key={l} className="rounded-[10px] p-2" style={{ background: g }}>
                <small className="text-[8px] font-extrabold uppercase opacity-70">{l}</small>
                <b className="bc block text-[22px]">{v}</b>
              </div>
            ))}
          </div>
          <div className="flex h-[90px] items-end gap-[5px] rounded-[10px] bg-card p-2.5">
            {BARS.map((h, i) => <i key={i} className="flex-1 rounded-t" style={{ height: `${h}%`, background: i === 7 ? '#7C5CFF' : '#C7B9FF' }} />)}
          </div>
          {([['Aparna R. renewed Quarterly', '#B6E83A'], ['Code request · Sneha M.', '#C7B9FF'], ['Kiran wants to freeze 15 days', '#FFD9B0']] as const).map(([t, c]) => (
            <div key={t} className="flex items-center gap-2 rounded-[10px] bg-card px-[9px] py-[7px] text-[10px]">
              <em className="size-5 flex-none rounded-full" style={{ background: c }} />
              <span className="grow">{t}</span><b>›</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Phone({ children, className = '', style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div aria-hidden="true" className={`rounded-[38px] bg-[#101114] p-2 shadow-[0_30px_60px_rgba(22,24,29,.3)] ${className}`} style={style}>
      <div className="relative h-full overflow-hidden rounded-[31px] bg-bg">
        <div className="absolute top-2 left-1/2 z-10 h-[18px] w-16 -translate-x-1/2 rounded-[10px] bg-black" />
        {children}
      </div>
    </div>
  );
}

export function MemberScreen() {
  return (
    <div className="flex h-full flex-col gap-2 px-3 pt-9 pb-3 text-[10px]">
      <div className="text-[8px] font-bold text-mut">WED 9 DEC</div>
      <b className="bc text-[22px]">Hi, Aparna</b>
      <div className="flex flex-col gap-1 rounded-2xl bg-[#16181D] p-3 text-white">
        <span className="text-[8px] opacity-70">TODAY</span>
        <b className="bc text-xl">Leg day · 6 ex</b>
        <span className="rounded-[10px] bg-volt p-1.5 text-center font-extrabold text-[#101114]">Start workout</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5 text-[#101114]">
        <div className="rounded-xl p-2" style={{ background: G.y }}><b className="bc text-[22px]">12</b><div className="text-[8px]">DAY STREAK</div></div>
        <div className="rounded-xl p-2" style={{ background: G.v }}><b className="bc text-[22px]">68%</b><div className="text-[8px]">DIET DONE</div></div>
      </div>
      <div className="flex items-center gap-1.5 rounded-xl bg-card p-2">
        <Icon name="qr" size={18} />
        <span className="grow"><b>Check in</b><br /><span className="text-mut">Scan the gym QR</span></span>
      </div>
      <div className="mt-auto flex justify-around rounded-[20px] bg-card p-2">
        {(['home', 'dumb', 'leaf', 'chart', 'user'] as const).map((n, i) => <span key={n} className={i ? 'opacity-40' : ''}><Icon name={n} size={15} /></span>)}
      </div>
    </div>
  );
}

export function TrainerScreen() {
  return (
    <div className="flex h-full flex-col gap-[7px] bg-[#0F1012] px-2.5 pt-[34px] pb-2.5 text-[9px] text-[#F3F4F6]">
      <b className="bc text-[19px]">Today</b>
      <div className="grid grid-cols-3 gap-[5px]">
        {([['18', 'MY PT'], ['92%', 'RENEW'], ['6', 'SESSIONS']] as const).map(([n, l]) => (
          <div key={l} className="rounded-[10px] bg-[#1B1D21] p-1.5"><b className="bc text-[17px] text-volt">{n}</b><div className="text-[7px] opacity-70">{l}</div></div>
        ))}
      </div>
      {([['6:00', 'Ajay K. · PT', 'Done'], ['7:00', 'Sneha M. · PT', 'Done'], ['5:30 pm', 'Joel M. · PT', 'Next']] as const).map(([t, n, s]) => (
        <div key={t} className="flex gap-1.5 rounded-[10px] bg-[#1B1D21] p-[7px]">
          <b>{t}</b><span className="flex-1">{n}</span><span style={{ color: s === 'Next' ? '#D4FF3A' : '#5BD97A' }}>{s}</span>
        </div>
      ))}
      <div className="rounded-[10px] bg-viod p-2 text-white"><b>2 members to call</b><br />Away 5+ days</div>
    </div>
  );
}

/** Small round icon tile in a gradient, used across the page. */
export function IconTile({ name, bg, size = 44, icon = 22 }: { name: React.ComponentProps<typeof Icon>['name']; bg: string; size?: number; icon?: number }) {
  return (
    <i className="grid flex-none place-items-center text-[#101114]" style={{ background: bg, width: size, height: size, borderRadius: size * 0.32 }}>
      <Icon name={name} size={icon} />
    </i>
  );
}
