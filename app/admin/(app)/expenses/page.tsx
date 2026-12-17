'use client';

import { useState } from 'react';
import { BranchChips, Loaded, PageGate, PageHeader } from '@/components/portal/Page';
import { useGymId, usePortal, usePortalRpc } from '@/components/portal/PortalContext';
import { Button } from '@/components/ui/Button';
import { Card, SectionLabel } from '@/components/ui/Card';
import { DateInput, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Stat } from '@/components/ui/Stat';
import { EmptyState, Skeleton, doneText } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { callRpc } from '@/lib/data/rpc';
import { errorCopy } from '@/lib/data/copy';
import { ListSkeleton, portalActionError, useFieldErrors } from '@/components/portal/states';
import { uploadFile, useFileUrl } from '@/lib/data/files';
import { formatINR, parseRupees } from '@/lib/money';
import { branchArg } from '@/lib/portal/scope';

type Expense = { id: string; category: string; amount_paise: number; spent_on: string; note: string | null; receipt_path: string | null; branch: string | null; by: string | null };
type Data = { month: string; rows: Expense[]; by_category: { category: string; amount_paise: number }[]; total_paise: number; collected_paise: number; profit_paise: number };

const CATEGORIES = ['Rent', 'Salaries', 'Electricity', 'Equipment', 'Marketing', 'Supplies', 'Other'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Expenses: one month at a time, with collected / spent / profit at the top.
 * States that can't happen here:
 * - No results: there is no search; the month and branch pickers narrow the list, and an empty month shows the
 *   empty state with the way to add one.
 * - Offline queueing: expenses change profit for the month and may upload a bill, so they aren't saved for later.
 */
export default function ExpensesPage() {
  return <PageGate perm="expenses"><Expenses /></PageGate>;
}

function Expenses() {
  const { branch } = usePortal();
  const [month, setMonth] = useState(() => ymd(new Date()).slice(0, 7));
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const q = usePortalRpc<Data>('portal_expenses', { p_branch: branchArg(branch), p_month: `${month}-01` });
  return (
    <>
      <PageHeader eyebrow="Business" title="Expenses" actions={<Button size="sm" onClick={() => setAdding(true)}>Add expense</Button>} />
      <BranchChips />
      <div className="max-w-[220px]"><Input label="Month" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      <Loaded q={q} home="/admin/" offlineNote="These totals are from that time. Adding or deleting an expense needs a connection."
        skeleton={<><div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[92px] rounded-2xl" />)}</div>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]"><ListSkeleton rows={5} /><Skeleton className="h-48 rounded-2xl" /></div></>}>{(d) => (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Collected" value={formatINR(d.collected_paise)} />
            <Stat label="Expenses" value={formatINR(d.total_paise)} />
            <Stat label="Profit" value={<span className={d.profit_paise < 0 ? 'text-red' : undefined}>{formatINR(d.profit_paise)}</span>} sub="Collections − expenses" />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card pad={false}>
              <div className="px-3.5 pt-3.5"><SectionLabel>This month</SectionLabel></div>
              {d.rows.length === 0 ? <EmptyState title="No expenses this month"
                body="Add rent, salaries and bills here so the profit above is real. You can attach a photo of the bill."
                action={<Button size="sm" onClick={() => setAdding(true)}>Add an expense</Button>} /> : (
                <ul aria-label="Expenses" className="m-0 list-none divide-y divide-sep p-0">
                  {d.rows.map((e) => <Row key={e.id} e={e} onDeleted={q.reload} />)}
                </ul>
              )}
            </Card>
            <Card className="h-fit space-y-2">
              <SectionLabel>By category</SectionLabel>
              {d.by_category.length === 0 && <p className="text-sm text-mut">Totals per category show here once you add an expense this month.</p>}
              <ul aria-label="Totals by category" className="m-0 list-none space-y-2 p-0">
                {d.by_category.map((c) => (
                  <li key={c.category} className="text-sm">
                    <div className="flex justify-between"><span>{c.category}</span><b>{formatINR(c.amount_paise)}</b></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill"><div className="h-full bg-vio" style={{ width: `${(100 * c.amount_paise) / Math.max(1, d.total_paise)}%` }} /></div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}</Loaded>
      {adding && <ExpenseForm onClose={() => setAdding(false)} onSaved={(spent) => { setAdding(false); setMonth(spent.slice(0, 7)); q.reload(); toast({ text: doneText('Expense added.', 'Profit for that month is updated below.') }); }} />}
    </>
  );
}

function Row({ e, onDeleted }: { e: Expense; onDeleted: () => void }) {
  const toast = useToast();
  const bill = useFileUrl('admin', 'receipts', e.receipt_path);
  const del = async () => {
    if (!confirm(`Delete ${e.category} ${formatINR(e.amount_paise)}?`)) return;
    const r = await callRpc('admin', 'delete_expense', { p_id: e.id });
    if (!r.ok && r.error === 'signed_out') return;
    toast({ text: r.ok ? doneText('Expense deleted.', 'This month’s profit is updated.') : portalActionError(r.error, 'Deleting') });
    if (r.ok) onDeleted();
  };
  return (
    <li className="flex items-center gap-3 px-3.5 py-3">
      <div className="min-w-0 grow">
        <div><b>{e.category}</b> · {formatINR(e.amount_paise)}</div>
        <div className="text-xs text-mut">{day(e.spent_on)}{e.note ? ` · ${e.note}` : ''}{e.branch ? ` · ${e.branch}` : ' · All branches'}{e.by ? ` · ${e.by}` : ''}</div>
      </div>
      {bill && <a className="text-sm font-semibold text-vio" href={bill} target="_blank" rel="noreferrer">Bill</a>}
      <Button size="sm" variant="ghost" aria-label={`Delete ${e.category} ${formatINR(e.amount_paise)}`} onClick={del}>Delete</Button>
    </li>
  );
}

function ExpenseForm({ onClose, onSaved }: { onClose: () => void; onSaved: (spentOn: string) => void }) {
  const { session, branch } = usePortal();
  const gym = useGymId();
  const branches = session.branches ?? [];
  const owner = session.role === 'owner';
  const [category, setCategory] = useState('Rent');
  const [amount, setAmount] = useState('');
  const [spent, setSpent] = useState(() => ymd(new Date()));
  const [note, setNote] = useState('');
  const [branchId, setBranchId] = useState(branch !== 'all' ? branch : owner ? '' : branches[0]?.id ?? '');
  const [bill, setBill] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fe = useFieldErrors<'amount' | 'date' | 'bill'>();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const paise = parseRupees(amount);
    fe.clear(); setErr(null);
    let bad = false;
    if (!paise || paise <= 0) { fe.set('amount', 'Enter the amount in rupees, like 2500.'); bad = true; }
    if (!spent) { fe.set('date', 'Pick the day the money was spent.'); bad = true; }
    else if (spent > ymd(new Date())) { fe.set('date', 'This date is in the future. Pick today or an earlier day.'); bad = true; }
    if (bad) return;
    setBusy(true);
    let receipt: string | null = null;
    if (bill && gym) {
      const up = await uploadFile('admin', 'receipts', `${gym}/expenses`, bill);
      if (!up.ok) { setBusy(false); return fe.set('bill', up.error === 'offline' ? portalActionError('offline', 'The bill photo') : `${errorCopy(up.error)} You can also save without the photo.`); }
      receipt = up.path;
    }
    const r = await callRpc('admin', 'save_expense', { p: { category, amount_paise: paise, spent_on: spent, note, branch_id: branchId || null, receipt_path: receipt } });
    setBusy(false);
    if (!r.ok) {
      if (r.error === 'signed_out') return;
      if (!fe.fromServer(r.error)) setErr(portalActionError(r.error, 'An expense'));
      return;
    }
    onSaved(spent);
  }

  return (
    <Modal open onClose={onClose} title="Add expense">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
        <Input label="Amount in ₹" name="amount" inputMode="decimal" value={amount} error={fe.errors.amount} onChange={(e) => { setAmount(e.target.value); fe.set('amount', undefined); }} />
        <DateInput label="Date" name="date" value={spent} error={fe.errors.date} onChange={(e) => { setSpent(e.target.value); fe.set('date', undefined); }} />
        {branches.length > 1 && <Select label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}
          options={[...(owner ? [{ value: '', label: 'All branches (gym-wide)' }] : []), ...branches.map((b) => ({ value: b.id, label: b.name }))]} />}
        <div className="sm:col-span-2"><Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></div>
        <div className="sm:col-span-2">
          <label className="text-[13px] font-semibold text-mut" htmlFor="bill">Bill photo (optional)</label>
          <input id="bill" type="file" accept="image/*,application/pdf" className="mt-1 block text-sm" onChange={(e) => { setBill(e.target.files?.[0] ?? null); fe.set('bill', undefined); }} />
          {fe.errors.bill && <p role="alert" className="mt-1 text-xs font-semibold text-red">{fe.errors.bill}</p>}
        </div>
        {err && <p role="alert" className="text-sm font-semibold text-red sm:col-span-2">{err}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="line" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add expense'}</Button>
        </div>
      </form>
    </Modal>
  );
}
