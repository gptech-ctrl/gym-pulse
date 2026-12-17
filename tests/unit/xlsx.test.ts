import { describe, expect, it } from 'vitest';
import { inflateRawSync } from 'node:zlib';
import { buildXlsx } from '@/lib/export/xlsx';

/** Lists a stored/deflated zip's entries (enough to read what buildXlsx writes). */
function unzip(buf: Uint8Array): Map<string, string> {
  const b = Buffer.from(buf);
  const out = new Map<string, string>();
  let i = 0;
  while (b.readUInt32LE(i) === 0x04034b50) {
    const method = b.readUInt16LE(i + 8), size = b.readUInt32LE(i + 18), nameLen = b.readUInt16LE(i + 26), extra = b.readUInt16LE(i + 28);
    const name = b.subarray(i + 30, i + 30 + nameLen).toString('utf8');
    const data = b.subarray(i + 30 + nameLen + extra, i + 30 + nameLen + extra + size);
    out.set(name, (method === 8 ? inflateRawSync(data) : data).toString('utf8'));
    i += 30 + nameLen + extra + size;
  }
  return out;
}

describe('buildXlsx', () => {
  it('writes a workbook Excel can open, with values in the sheet', () => {
    const files = unzip(buildXlsx([{ name: 'New joins', rows: [['Member ID', 'Name', 'Paid'], ['IT-1001', 'Aparna R. & co <x>', 2499], ['IT-1002', null, 0]] }]));
    expect([...files.keys()]).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', '_rels/.rels']));
    const sheet = files.get('xl/worksheets/sheet1.xml')!;
    expect(sheet).toContain('<t xml:space="preserve">IT-1001</t>');
    expect(sheet).toContain('Aparna R. &amp; co &lt;x&gt;');
    expect(sheet).toContain('<c r="C2"><v>2499</v></c>');
    expect(sheet).toContain('<c r="C3"><v>0</v></c>');
    expect(files.get('xl/workbook.xml')).toContain('name="New joins"');
  });
  it('a sheet name Excel would refuse is cleaned', () => {
    const files = unzip(buildXlsx([{ name: 'Expenses/profit: [Dec]?', rows: [['a']] }]));
    expect(files.get('xl/workbook.xml')).not.toMatch(/name="[^"]*[/\\?*:[\]][^"]*"/);
  });
});
