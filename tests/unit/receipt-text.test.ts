import { describe, expect, it } from 'vitest';
import { receiptText } from '@/components/portal/collect/receipt-text';
import type { Receipt } from '@/components/portal/collect/types';

const base: Receipt = {
  id: 'p1', receipt_no: 'IT/26-27/000101', received_on: '2026-12-10', created_at: '2026-12-10T05:00:00Z',
  gym: { name: 'Iron Temple Fitness', phone: null, address: null }, branch: 'Iron Temple Fitness',
  member_name: 'Joel Mathew', member_no: 'IT-0962', member_phone: '+919745022981', plan: 'GST Monthly', starts_on: '2026-12-10', ends_on: '2027-01-09',
  items: [], total_paise: 180000, discount_paise: 0, amount_paise: 180000, paid_paise: 180000, balance_paise: 0, method: 'cash', reference: null, note: null,
  voided: false, void_reason: null, collected_by: 'Anand', gst: null,
};

describe('receiptText', () => {
  it('prints the tax lines on a GST receipt', () => {
    const t = receiptText({ ...base, gst: { gstin: '27AAPFU0939F1ZV', legal_name: 'Iron Temple Fitness LLP', address: 'Kadavanthra, Kochi', sac: '999723',
      rate_bp: 1800, inclusive: true, taxable_paise: 152542, cgst_paise: 13729, sgst_paise: 13729 } });
    expect(t).toContain('Tax invoice IT/26-27/000101');
    expect(t).toContain('GSTIN 27AAPFU0939F1ZV');
    expect(t).toContain('Taxable value ₹1,525.42');
    expect(t).toContain('CGST 9% ₹137.29');
    expect(t).toContain('SGST 9% ₹137.29');
  });
  it('has no tax lines without GST', () => {
    const t = receiptText(base);
    expect(t).toContain('Receipt IT/26-27/000101');
    expect(t).not.toMatch(/GSTIN|CGST|SGST|Taxable/);
  });
});
