/**
 * CSV in and CSV out.
 *
 * Its own file because CSV is not a one-liner and pretending it is has a long
 * history. `text.split(",")` destroys the first cell containing a comma, which
 * in real data is the first address, the first "Doe, Jane" and every currency
 * amount written in half of Europe. This is a character-by-character reader
 * that understands quoting, embedded newlines, doubled quotes and CRLF,
 * which is the whole of RFC 4180 and about sixty lines.
 *
 * Why import at all: the sheet is now a real spreadsheet, and the first thing
 * anyone does with a real spreadsheet is put existing data into it. The path in
 * has to be as good as the path out or the app is a demo.
 *
 * @module @magna/app-sheets/csv
 */

/* Delimiters worth sniffing. Comma is the name of the format; semicolon is what
   Excel writes in locales where the comma is the decimal separator; tab is what
   the clipboard holds when a range is copied out of any other spreadsheet. */
const CANDIDATES = [",", ";", "\t", "|"];

/**
 * Guess the delimiter by counting candidates outside quotes on the first few
 * lines, and preferring the one whose count is most CONSISTENT between rows.
 *
 * Counting totals alone picks the wrong one on prose: a file of sentences has
 * more commas than semicolons but not the same number per line, whereas the
 * real delimiter appears exactly (columns - 1) times in every row.
 */
export function sniffDelimiter(text) {
  const sample = String(text).split(/\r?\n/).filter((l) => l.trim() !== "").slice(0, 12);
  if (!sample.length) return ",";
  let best = ",";
  let bestScore = -1;
  for (const d of CANDIDATES) {
    const counts = sample.map((line) => {
      let n = 0;
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { inQ = !inQ; continue; }
        if (!inQ && ch === d) n++;
      }
      return n;
    });
    const first = counts[0];
    if (!first) continue;
    const consistent = counts.filter((c) => c === first).length / counts.length;
    /* Consistency dominates; the raw count only breaks ties between two
       delimiters that both appear in every row the same number of times. */
    const score = consistent * 100 + Math.min(first, 20);
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

/**
 * Parse CSV into rows of strings. Never throws: a malformed file yields the
 * best reading of it, because refusing an import outright tells the user
 * nothing they can act on and they cannot edit the file from here anyway.
 */
export function parseCsv(text, opts = {}) {
  const src = String(text == null ? "" : text).replace(/^﻿/, "");
  const d = opts.delimiter || sniffDelimiter(src);
  const rows = [];
  let row = [];
  let field = "";
  let inQ = false;
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"') {
      /* An opening quote only counts at the start of a field. Mid-field it is
         literal — which is how a stray inch mark in 6"x4" survives. */
      if (field === "") { inQ = true; i++; continue; }
      field += ch; i++; continue;
    }
    if (ch === d) { row.push(field); field = ""; i++; continue; }
    if (ch === "\r") {
      if (src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = ""; i++;
      continue;
    }
    if (ch === "\n") {
      row.push(field); rows.push(row); row = []; field = ""; i++;
      continue;
    }
    field += ch; i++;
  }
  /* An unterminated quote leaves `inQ` true; the partial field is still the
     user's data and dropping it would be the one unrecoverable outcome. */
  if (field !== "" || row.length) { row.push(field); rows.push(row); }

  /* A trailing newline produces a final empty row. Every file has one. */
  while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  return { rows, delimiter: d };
}

/** One field, quoted only when it has to be. */
function quote(v, d) {
  const s = v == null ? "" : String(v);
  if (s === "") return "";
  const needs = s.indexOf(d) >= 0 || s.indexOf('"') >= 0 ||
                s.indexOf("\n") >= 0 || s.indexOf("\r") >= 0 ||
                s !== s.trim();
  if (!needs) return s;
  return '"' + s.replace(/"/g, '""') + '"';
}

/**
 * Rows to CSV.
 *
 * CRLF because RFC 4180 says so and because Excel on Windows renders a
 * bare-LF file as one enormous line. `﻿` is prepended by default for the
 * same audience: without the byte-order mark Excel reads UTF-8 as the local
 * code page, and every non-ASCII name in the file arrives mangled.
 */
export function toCsv(rows, opts = {}) {
  const d = opts.delimiter || ",";
  const body = (rows || [])
    .map((r) => (r || []).map((c) => quote(c, d)).join(d))
    .join("\r\n");
  return (opts.bom === false ? "" : "﻿") + body + (body ? "\r\n" : "");
}
