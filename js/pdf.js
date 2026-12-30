// PDF di riepilogo scritto a mano (A4, Helvetica): nessuna libreria, funziona anche offline.
const PAGE_W = 595, PAGE_H = 842, LEFT = 50, RIGHT = 545;

// Testo per il PDF: solo caratteri Latin-1, con parentesi e barre protette.
const pdfText = v => String(v).replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, '\\$&');

export function reportPdf(counts, now, title) {
  const pages = [];
  let ops, y;
  const text = (x, str, size = 11, bold = false) => ops.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${x.toFixed(1)} ${y} Td (${pdfText(str)}) Tj ET`);
  // Le cifre di Helvetica sono larghe tutte uguali: i numeri si allineano a destra senza tabelle di misure.
  const number = (n, size = 11, bold = false) => text(RIGHT - String(n).length * size * 0.556, n, size, bold);
  const line = () => ops.push(`0.7 G ${LEFT} ${y} m ${RIGHT} ${y} l S 0 G`);
  const newPage = () => {
    ops = []; pages.push(ops); y = PAGE_H - 60;
    text(LEFT, 'Riepilogo conteggi presenze', 18, true); y -= 18;
    for (const row of title ? title.match(/.{1,75}(\s|$)|.{1,75}/g) : []) { text(LEFT, row.trim(), 12); y -= 15; }
    text(LEFT, `Generato il ${new Date(now).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}`, 9); y -= 34;
  };
  const time = ms => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  newPage();
  for (const c of counts) {
    const rows = c.zones.reduce((t, z) => t + 1 + Math.ceil(z.values.length / 3), 0);
    if (y - Math.min(70 + rows * 16, 600) < 50) newPage();
    const day = new Date(c.start).toLocaleDateString('it-IT', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
    text(LEFT, `${day} - dalle ${time(c.start)} alle ${time(c.end)}${c.note ? ` (${c.note})` : ''}${c.running ? ' (in corso)' : ''}`, c.note ? 11 : 13, true); y -= 8; line(); y -= 18;
    for (const z of c.zones) {
      if (y < 85) newPage();
      text(LEFT, z.name.slice(0, 60), 11, true);
      text(370, `${z.counted} di ${z.sectors} settori`, 9);
      number(z.total, 11, true); y -= 15;
      for (let i = 0; i < z.values.length; i += 3) {
        if (y < 50) newPage();
        z.values.slice(i, i + 3).forEach((v, k) => text(LEFT + 10 + k * 165, `${v.name.slice(0, 24)}: ${v.n ?? '-'}`, 9));
        y -= 13;
      }
      y -= 6;
    }
    y -= 2; line(); y -= 17;
    text(LEFT, 'TOTALE COMPLESSIVO', 12, true);
    text(370, `${c.counted} di ${c.sectors} settori`, 9);
    number(c.total, 12, true); y -= 36;
  }

  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  const kids = pages.map(p => {
    const stream = p.join('\n'), id = objects.length + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${id + 1} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    return `${id} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;

  // Ogni carattere è un byte, quindi le posizioni nella stringa sono quelle nel file.
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(out, ch => ch.charCodeAt(0))], { type: 'application/pdf' });
}
