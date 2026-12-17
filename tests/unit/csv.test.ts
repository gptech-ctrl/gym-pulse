import { describe, expect, it } from 'vitest';
import { toCsv } from '@/lib/portal/csv';

describe('toCsv', () => {
  const cols = [{ key: 'name', header: 'Name' }, { key: 'note', header: 'Note' }, { key: 'amount', header: 'Amount (₹)' }];
  it('writes a header row and CRLF line ends', () => {
    expect(toCsv(cols, [{ name: 'Aparna', note: 'ok', amount: 1500 }])).toBe('Name,Note,Amount (₹)\r\nAparna,ok,1500');
  });
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv(cols, [{ name: 'Das, Kiran', note: 'said "hi"\nthen left', amount: 0 }])).toBe('Name,Note,Amount (₹)\r\n"Das, Kiran","said ""hi""\nthen left",0');
  });
  it('defuses spreadsheet formulas', () => {
    expect(toCsv(cols, [{ name: '=HYPERLINK("x")', note: '+91 99', amount: -5 }])).toBe(`Name,Note,Amount (₹)\r\n"'=HYPERLINK(""x"")",'+91 99,-5`);
  });
  it('empty cells for null and undefined', () => {
    expect(toCsv(cols, [{ name: null, note: undefined, amount: 3 }])).toBe('Name,Note,Amount (₹)\r\n,,3');
  });
});
