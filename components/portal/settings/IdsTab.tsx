'use client';

import { Loaded } from '@/components/portal/Page';
import { usePortalRpc } from '@/components/portal/PortalContext';
import { Card, SectionLabel } from '@/components/ui/Card';
import { IdFormatEditor, type IdFormatRow } from '@/components/portal/ids/IdFormatEditor';
import { CardsSkeleton } from '@/components/portal/states';

type Data = { is_owner: boolean; year: number; formats: IdFormatRow[] };

/** Settings → ID numbers (owner only): each branch's member and trainer ID formats. */
export function IdsTab() {
  const q = usePortalRpc<Data>('portal_id_formats');
  return (
    <Loaded q={q} skeleton={<CardsSkeleton cards={2} lines={4} />} home="/admin/"
      offlineNote="These formats are from that time. Changing a format needs a connection — IDs must not clash.">{(d) => {
      const branches = [...new Map(d.formats.map((f) => [f.branch_id, f])).values()];
      return (
        <>
          <p className="m-0 text-sm text-mut">
            Each branch gives its own member and trainer IDs. Use {'{SEQ:4}'} for the running number, {'{YYYY}'} or {'{YY}'} for the year and {'{BR}'} for the branch code.
            Changing a format never changes IDs people already have.
          </p>
          {branches.map((b) => (
            <Card key={b.branch_id} className="space-y-3">
              <SectionLabel>{b.branch} · {b.code}</SectionLabel>
              {d.formats.filter((f) => f.branch_id === b.branch_id).map((f) => (
                <IdFormatEditor key={`${f.kind}-${f.template}-${f.next_seq}-${f.yearly_reset}`} row={f} year={d.year} onSaved={q.reload} />
              ))}
            </Card>
          ))}
        </>
      );
    }}</Loaded>
  );
}
