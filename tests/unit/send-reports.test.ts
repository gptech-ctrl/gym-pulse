import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildPdf } from '@/supabase/functions/_shared/pdf.ts';
import { isDue, localNow, reportPeriod, sendReports, type ReportDeps } from '@/supabase/functions/_shared/send-reports.ts';
import { buildXlsx } from '@/supabase/functions/_shared/xlsx.ts';

/** Stored (uncompressed) zip entries → name: text, checking each CRC. */
function unzip(b: Uint8Array): Record<string, string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Record<string, string> = {};
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const crc = v.getUint32(p + 14, true), size = v.getUint32(p + 18, true), n = v.getUint16(p + 26, true), x = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(b.subarray(p + 30, p + 30 + n));
    const data = b.subarray(p + 30 + n + x, p + 30 + n + x + size);
    expect(crc32(data) >>> 0).toBe(crc);
    out[name] = new TextDecoder().decode(data);
    p += 30 + n + x + size;
  }
  return out;
}

describe('which period a scheduled report covers', () => {
  it('daily: that day; weekly: the Monday–Sunday before; monthly: the month before', () => {
    expect(reportPeriod('daily', '2026-12-17')).toEqual({ from: '2026-12-17', to: '2026-12-17' });
    expect(reportPeriod('weekly', '2026-12-14')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(reportPeriod('monthly', '2026-12-01')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(reportPeriod('monthly', '2027-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('the gym\'s own clock decides: daily from 8 pm, weekly on Monday, monthly on the 1st; once each', () => {
    expect(localNow(new Date('2026-12-17T14:45:00Z'), 'Asia/Kolkata')).toEqual({ date: '2026-12-17', hour: 20, dow: 4 });
    expect(isDue('daily', { date: '2026-12-17', hour: 20, dow: 4 }, null)).toBe(true);
    expect(isDue('daily', { date: '2026-12-17', hour: 19, dow: 4 }, null)).toBe(false);
    expect(isDue('daily', { date: '2026-12-17', hour: 21, dow: 4 }, '2026-12-17')).toBe(false);
    expect(isDue('weekly', { date: '2026-12-14', hour: 8, dow: 1 }, '2026-12-07')).toBe(true);
    expect(isDue('weekly', { date: '2026-12-15', hour: 8, dow: 2 }, null)).toBe(false);
    expect(isDue('monthly', { date: '2026-12-01', hour: 8, dow: 2 }, null)).toBe(true);
    expect(isDue('monthly', { date: '2026-12-02', hour: 8, dow: 3 }, null)).toBe(false);
  });
});

describe('files attached to report emails', () => {
  it('Excel: a real .xlsx with the header and rows (numbers stay numbers)', () => {
    const files = unzip(buildXlsx([{ name: 'Collections', rows: [['Member', 'Amount'], ['Asha & Co <x>', 1500], ['Ravi', null]] }]));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']));
    expect(files['xl/workbook.xml']).toContain('name="Collections"');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<t xml:space="preserve">Asha &amp; Co &lt;x&gt;</t>');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<c r="B2"><v>1500</v></c>');
  });
  it('PDF: a valid file whose cross-reference points at its objects', () => {
    const pdf = buildPdf('Collections · Iron Temple', ['Collected: ₹1,500', 'Payments: 1']);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const start = Number(/startxref\s+(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const first = /xref\s+0 \d+\s+0000000000 65535 f \s*\n(\d{10})/.exec(text)!;
    expect(text.slice(Number(first[1]), Number(first[1]) + 7)).toBe('1 0 obj');
    expect(text).toContain('(Collected: Rs 1,500)');
  });
});

describe('send-reports', () => {
  const schedule = { id: 's1', gym_id: 'g1', gym: 'Iron Temple', timezone: 'Asia/Kolkata', report: 'collections', frequency: 'monthly',
    branch_id: null, emails: ['accounts@irontemple.in'], staff_email: 'anand@irontemple.in', staff_name: 'Anand', last_sent_on: null };
  const deps = (over: Partial<ReportDeps> = {}) => {
    const calls: { name: string; args: unknown }[] = [];
    const sent: unknown[] = [];
    const d: ReportDeps = {
      async rpc<T>(name: string, args: Record<string, unknown>) {
        calls.push({ name, args });
        if (name === 'report_schedules_all') return [schedule] as T;
        if (name === 'report_run_service') return { kpis: [{ key: 'collected', label: 'Collected', value: 150000, kind: 'money' }], chart: { kind: 'pie', points: [] }, rows: [{ member: 'Asha', amount_paise: 150000 }] } as T;
        return null as T;
      },
      resendKey: 'key', from: 'GymPulse <reports@gympulse.app>',
      async fetch(_url, init) {
        sent.push(JSON.parse(String(init?.body)));
        return new Response('{"id":"e1"}', { status: 200 });
      },
      ...over,
    };
    return { d, calls, sent };
  };
  const firstOfMonth = new Date('2026-12-01T03:00:00Z'); // 08:30 in Kochi

  it('without an email service it sends nothing and says so', async () => {
    const { d, calls } = deps({ resendKey: null });
    expect(await sendReports(firstOfMonth, d)).toEqual({ skipped: 'not_configured' });
    expect(calls).toHaveLength(0);
  });
  it('sends what is due with Excel and PDF attached, to the gym admin and the extra emails, then marks it sent', async () => {
    const { d, calls, sent } = deps();
    expect(await sendReports(firstOfMonth, d)).toEqual({ sent: 1, failed: 0 });
    expect(calls.find((c) => c.name === 'report_run_service')?.args).toEqual({ p_schedule: 's1', p_from: '2026-11-01', p_to: '2026-11-30' });
    const mail = sent[0] as { to: string[]; subject: string; attachments: { filename: string }[] };
    expect(mail.to).toEqual(['anand@irontemple.in', 'accounts@irontemple.in']);
    expect(mail.subject).toBe('Collections · Iron Temple · 1 Nov – 30 Nov 2026');
    expect(mail.attachments.map((a) => a.filename)).toEqual(['collections-2026-11-01.xlsx', 'collections-2026-11-01.pdf']);
    expect(calls.find((c) => c.name === 'report_mark_sent')?.args).toEqual({ p_schedule: 's1', p_day: '2026-12-01' });
  });
  it('nothing due: nothing sent', async () => {
    const { d, sent } = deps();
    expect(await sendReports(new Date('2026-12-02T03:00:00Z'), d)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });
  it('a failed email is not marked sent, so the next run tries again', async () => {
    const { d, calls } = deps({ fetch: async () => new Response('no', { status: 500 }) });
    expect(await sendReports(firstOfMonth, d)).toEqual({ sent: 0, failed: 1 });
    expect(calls.some((c) => c.name === 'report_mark_sent')).toBe(false);
  });
});
