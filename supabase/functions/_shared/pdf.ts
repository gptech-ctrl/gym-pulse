// No imports: a plain-text PDF (Helvetica, A4, as many pages as the lines need) for report emails.
// Text outside Latin-1 is simplified (₹ → "Rs ", other symbols → "?").

const W = 595, H = 842, M = 48, SIZE = 10, LEAD = 14;
const PER_PAGE = Math.floor((H - 2 * M - 30) / LEAD);

function pdfText(s: string): string {
  return s.replace(/₹\s?/g, 'Rs ').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/·/g, '-')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/([\\()])/g, '\\$1');
}

export function buildPdf(title: string, lines: string[]): Uint8Array {
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(lines.length, 1); i += PER_PAGE) pages.push(lines.slice(i, i + PER_PAGE));
  const objs: string[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const kids: number[] = [];
  pages.forEach((pl, i) => {
    const page = 5 + i * 2, content = page + 1;
    kids.push(page);
    let y = H - M;
    let s = `BT /F2 14 Tf ${M} ${y} Td (${pdfText(title)}) Tj ET\n`;
    y -= 26;
    for (const l of pl) {
      s += `BT /F1 ${SIZE} Tf ${M} ${y} Td (${pdfText(l)}) Tj ET\n`;
      y -= LEAD;
    }
    s += `BT /F1 8 Tf ${M} ${M - 20} Td (Page ${i + 1} of ${pages.length}) Tj ET\n`;
    objs[page] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`;
    objs[content] = `<< /Length ${s.length} >>\nstream\n${s}endstream`;
  });
  objs[2] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = out.length;
    out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return bytes;
}
