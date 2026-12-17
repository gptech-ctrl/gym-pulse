'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Switch';
import { useSave } from '@/components/portal/settings/save';
import { doneText } from '@/components/ui/States';
import { ID_ERROR_COPY, previewIds, templateError, type IdTemplateError } from '@/lib/ids';

export type IdFormatRow = {
  branch_id: string; branch: string; code: string; kind: 'member' | 'trainer'; template: string; next_seq: number;
  yearly_reset: boolean; seq_year: number | null; is_default: boolean; used: boolean;
};

const KIND_LABEL = { member: 'Member ID', trainer: 'Trainer ID' } as const;

/** One branch's member or trainer ID format: template with tokens, next number, yearly restart and a live preview (docs/ID-NUMBERS.md §2–3). */
export function IdFormatEditor({ row, year, onSaved }: { row: IdFormatRow; year: number; onSaved: () => void }) {
  const save = useSave(onSaved);
  const [template, setTemplate] = useState(row.template);
  const [next, setNext] = useState(String(row.next_seq));
  const [yearly, setYearly] = useState(row.yearly_reset);
  const [digits, setDigits] = useState('4');
  const [confirming, setConfirming] = useState(false);
  const t = template.trim();
  const err: IdTemplateError | null = templateError(t, yearly);
  const nextNo = /^\d{1,9}$/.test(next) && Number(next) >= 1 ? Number(next) : null;
  const ids = !err && nextNo ? previewIds({ template: t, next_seq: nextNo, yearly_reset: yearly, seq_year: yearly ? year : null }, row.code, year) : [];
  const changed = t !== row.template || nextNo !== row.next_seq || yearly !== row.yearly_reset;
  const add = (tok: string) => { setTemplate((v) => v + tok); setConfirming(false); };
  const kind = row.kind === 'member' ? 'member' : 'trainer';

  const submit = async () => {
    if (await save('set_id_format', { p_branch: row.branch_id, p_kind: row.kind, p_template: t, p_next_seq: nextNo, p_yearly: yearly }, doneText('ID format saved.', ids[0] ? `The next ${kind} gets ${ids[0]}. Existing IDs don’t change.` : 'Existing IDs don’t change.'), ID_ERROR_COPY)) setConfirming(false);
  };

  return (
    <section role="group" aria-label={`${row.branch} · ${KIND_LABEL[row.kind]}`} className="space-y-3 rounded-2xl bg-fill p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">{KIND_LABEL[row.kind]}</h3>
        {row.is_default && <span className="text-xs text-mut">Using the default format — set your own</span>}
      </div>
      <Input label="Format" value={template} autoCapitalize="characters" spellCheck={false} maxLength={40}
        error={err ? ID_ERROR_COPY[err] : undefined} onChange={(e) => { setTemplate(e.target.value); setConfirming(false); }} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-28">
          <Select label="Digits" value={digits} onChange={(e) => setDigits(e.target.value)}
            options={Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
        </div>
        <Button variant="line" size="sm" onClick={() => add(`{SEQ:${digits}}`)}>Add {'{SEQ}'}</Button>
        <Button variant="line" size="sm" onClick={() => add('{YYYY}')}>Add {'{YYYY}'}</Button>
        <Button variant="line" size="sm" onClick={() => add('{YY}')}>Add {'{YY}'}</Button>
        <Button variant="line" size="sm" onClick={() => add('{BR}')}>Add {'{BR}'}</Button>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Input label="Next number" inputMode="numeric" value={next} error={nextNo ? undefined : 'Enter the next running number, 1 or more.'}
          onChange={(e) => { setNext(e.target.value.replace(/\D/g, '')); setConfirming(false); }} />
        <Switch label="Restart every year" checked={yearly} onChange={(v) => { setYearly(v); setConfirming(false); }} />
      </div>
      {ids.length > 0 && (
        <p aria-live="polite" className="m-0 text-sm">
          <b>Next {kind} ID: {ids[0]}</b>
          <span className="block text-xs text-mut">Then {ids.slice(1).join(', ')}</span>
        </p>
      )}
      {confirming ? (
        <div role="alert" className="space-y-2 rounded-xl bg-card p-3 text-sm">
          <p className="m-0">Existing IDs stay as they are. New people get the new format from now on.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={submit}>Use the new format</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" disabled={!!err || !nextNo || !changed} onClick={() => (row.used ? setConfirming(true) : submit())}>Save</Button>
      )}
    </section>
  );
}
