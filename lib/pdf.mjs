// Tiny dependency-free PDF writer for the visit-history report.
// A4 landscape, built-in Helvetica fonts, paginated table with a branded header.

const PAGE_W = 842;
const PAGE_H = 595;
const M = 36; // page margin

const BRAND = [1, 0.353, 0.122]; // #ff5a1f
const INK = [0.102, 0.082, 0.188]; // #1a1530
const INK_3 = [0.49, 0.467, 0.569]; // #7d7791
const LINE = [0.937, 0.91, 0.875]; // #efe8df
const HEAD_BG = [0.961, 0.937, 0.906]; // #f5efe7
const ZEBRA = [0.992, 0.984, 0.973]; // #fdfbf8
const OK = [0.071, 0.471, 0.29]; // green for "Inside"

// Rough Helvetica advance width (em) — good enough to truncate cells neatly
function textWidth(str, size, bold = false) {
  let w = 0;
  for (const ch of str) {
    if ("il.,:;|!'".includes(ch)) w += 0.28;
    else if ("ftrIJ()[] -".includes(ch)) w += 0.36;
    else if ("mwMW".includes(ch)) w += 0.86;
    else if (ch >= "A" && ch <= "Z") w += 0.68;
    else if (ch >= "0" && ch <= "9") w += 0.556;
    else w += 0.52;
  }
  return w * size * (bold ? 1.06 : 1);
}

function fit(str, size, maxW, bold) {
  let s = String(str ?? "");
  if (textWidth(s, size, bold) <= maxW) return s;
  while (s.length > 1 && textWidth(`${s}...`, size, bold) > maxW) s = s.slice(0, -1);
  return `${s}...`;
}

// PDF strings: Latin-1 only; escape \ ( )
function pdfStr(str) {
  const clean = String(str ?? "")
    .replace(/[–—]/g, "-")
    .replace(/[·•]/g, "\u00b7")
    .replace(/[^\x20-\x7e\u00a0-\u00ff]/g, "?");
  return `(${clean.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
}

const rgb = (c) => c.map((v) => v.toFixed(3)).join(" ");

class Page {
  constructor() {
    this.ops = [];
  }
  rect(x, y, w, h, color) {
    this.ops.push(`${rgb(color)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  }
  line(x1, y1, x2, y2, color, width = 0.6) {
    this.ops.push(`${rgb(color)} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }
  text(x, y, str, { size = 9, bold = false, color = INK, align = "left" } = {}) {
    let tx = x;
    if (align === "right") tx = x - textWidth(String(str), size, bold);
    this.ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb(color)} rg ${tx.toFixed(1)} ${y.toFixed(1)} Td ${pdfStr(str)} Tj ET`);
  }
}

/**
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.subtitle
 * @param {string[]} opts.summary   short "label: value" items under the header
 * @param {{label:string,width:number,align?:string}[]} opts.columns
 * @param {Array<Array<string|{text:string,color?:number[],bold?:boolean}>>} opts.rows
 * @returns {Buffer}
 */
export function buildTablePdf({ title, subtitle, summary = [], columns, rows }) {
  const ROW_H = 19;
  const HEADER_H = 74;
  const tableTop = PAGE_H - HEADER_H - 44;
  const firstPageRows = Math.floor((tableTop - 22 - M - 18) / ROW_H);
  const otherPageRows = Math.floor((PAGE_H - M - 24 - 22 - M - 18) / ROW_H);

  const chunks = [];
  let i = 0;
  chunks.push(rows.slice(0, firstPageRows));
  i = firstPageRows;
  while (i < rows.length) {
    chunks.push(rows.slice(i, i + otherPageRows));
    i += otherPageRows;
  }

  const tableW = columns.reduce((a, c) => a + c.width, 0);
  const pages = chunks.map((chunk, p) => {
    const pg = new Page();
    let y;
    if (p === 0) {
      pg.rect(0, PAGE_H - HEADER_H, PAGE_W, HEADER_H, BRAND);
      pg.text(M, PAGE_H - 38, title, { size: 19, bold: true, color: [1, 1, 1] });
      pg.text(M, PAGE_H - 56, subtitle, { size: 9, color: [1, 0.93, 0.89] });
      let sx = M;
      for (const item of summary) {
        pg.text(sx, PAGE_H - HEADER_H - 26, item, { size: 10, bold: true });
        sx += textWidth(item, 10, true) + 28;
      }
      y = tableTop;
    } else {
      pg.text(M, PAGE_H - M - 4, title, { size: 10, bold: true, color: INK_3 });
      y = PAGE_H - M - 24;
    }

    // Column header
    pg.rect(M, y - 22, tableW, 22, HEAD_BG);
    let x = M;
    for (const col of columns) {
      const label = col.label.toUpperCase();
      const tx = col.align === "right" ? x + col.width - 8 : x + 8;
      pg.text(tx, y - 14.5, label, { size: 7.5, bold: true, color: INK_3, align: col.align || "left" });
      x += col.width;
    }
    y -= 22;

    chunk.forEach((row, r) => {
      if (r % 2 === 1) pg.rect(M, y - ROW_H, tableW, ROW_H, ZEBRA);
      let cx = M;
      row.forEach((cell, c) => {
        const col = columns[c];
        const spec = typeof cell === "object" && cell !== null ? cell : { text: cell };
        const size = 8.8;
        const str = fit(spec.text, size, col.width - 14, spec.bold);
        const tx = col.align === "right" ? cx + col.width - 8 : cx + 8;
        pg.text(tx, y - 12.8, str, { size, bold: spec.bold, color: spec.color || INK, align: col.align || "left" });
        cx += col.width;
      });
      pg.line(M, y - ROW_H, M + tableW, y - ROW_H, LINE, 0.5);
      y -= ROW_H;
    });

    if (!rows.length && p === 0) {
      pg.text(M + 8, y - 20, "No visits match these filters.", { size: 10, color: INK_3 });
    }

    // Footer
    pg.line(M, M - 2, PAGE_W - M, M - 2, LINE, 0.5);
    pg.text(M, M - 16, "IIIT-NR Gym", { size: 8, color: INK_3 });
    pg.text(PAGE_W - M, M - 16, `Page ${p + 1} of ${chunks.length}`, { size: 8, color: INK_3, align: "right" });
    return pg;
  });

  // ---- Serialize ----
  const objects = []; // index = object number - 1
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };
  const catalogId = add(null);
  const pagesId = add(null);
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds = [];
  for (const pg of pages) {
    const stream = Buffer.from(pg.ops.join("\n"), "latin1");
    const contentId = add({ stream });
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
          `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`
      )
    );
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const parts = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let offset = parts[0].length;
  const offsets = [];
  objects.forEach((obj, idx) => {
    offsets.push(offset);
    let buf;
    if (obj && obj.stream) {
      buf = Buffer.concat([
        Buffer.from(`${idx + 1} 0 obj\n<< /Length ${obj.stream.length} >>\nstream\n`, "latin1"),
        obj.stream,
        Buffer.from("\nendstream\nendobj\n", "latin1"),
      ]);
    } else {
      buf = Buffer.from(`${idx + 1} 0 obj\n${obj}\nendobj\n`, "latin1");
    }
    parts.push(buf);
    offset += buf.length;
  });
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}
