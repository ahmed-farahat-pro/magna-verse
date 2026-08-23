/**
 * Writing a `.magna`: a plain-text header, then a ZIP the server reads with
 * Python's stdlib.
 *
 * ── Why hand-write the zip rather than take a dependency ────────────────────
 * The whole toolchain is `node tools/magna/magna.mjs` with nothing installed.
 * A developer who has cloned this repo can pack an app; that is the property
 * worth protecting, and it is worth about ninety lines. The format is also
 * fixed and ancient — this code will not need maintenance.
 *
 * ── Determinism ─────────────────────────────────────────────────────────────
 * Members sorted, timestamps pinned to the DOS epoch, no extra fields. Two
 * packs of an unchanged directory are byte-identical, so the sha256 in the
 * header means something: it identifies the input, not the moment it was run.
 *
 * @module tools/magna/archive
 */

import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";

/* CRC-32, table built once. The zip spec requires it per member and there is
   no such thing in node:crypto — that ships hashes, not checksums. */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/* 1980-01-01 00:00:00, the earliest a DOS timestamp can express. Pinned rather
   than taken from the file's mtime, which would make every rebuild differ. */
const DOS_TIME = 0;
const DOS_DATE = 0x0021;

/** Regular file, 0644. Never carried over from disk — see the server's extractor. */
const EXTERNAL_ATTR = (0o100644 << 16) >>> 0;

/**
 * Build the ZIP payload.
 *
 * @param {Array<{name: string, data: Buffer}>} entries
 * @returns {Buffer}
 */
export function writeZip(entries) {
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const entry of sorted) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const deflated = deflateRawSync(raw, { level: 9 });
    /* Store when deflating made it bigger — true for tiny files, and a zip
       whose "compressed" member is larger than the original is a small lie
       every reader has to work around. */
    const useDeflate = deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const sum = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);          // version needed
    local.writeUInt16LE(0, 6);           // flags — no encryption, no data descriptor
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);          // extra length
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);        // version made by
    central.writeUInt16LE(20, 6);        // version needed
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);        // extra
    central.writeUInt16LE(0, 32);        // comment
    central.writeUInt16LE(0, 34);        // disk number start
    central.writeUInt16LE(0, 36);        // internal attributes
    central.writeUInt32LE(EXTERNAL_ATTR, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, end]);
}

/**
 * Wrap a payload in the `.magna` header.
 *
 * The header exists so the browser can show what it is about to install
 * BEFORE the bytes leave the machine — `file.slice(0, 4096).text()` and one
 * JSON.parse, no zip reader in the page. The server re-derives every field
 * from package.json inside the payload and refuses on disagreement, so this is
 * a convenience and never an authority.
 *
 * @param {object} manifest
 * @param {Buffer} payload
 * @returns {Buffer}
 */
export function writeBundle(manifest, payload) {
  const full = {
    format: 1,
    ...manifest,
    sha256: createHash("sha256").update(payload).digest("hex"),
  };
  const json = Buffer.from(JSON.stringify(full), "utf8");
  const header = Buffer.from(`MAGNA/1 ${json.length}\n`, "ascii");
  return Buffer.concat([header, json, payload]);
}

/**
 * Read the header back. Used by `magna unpack` and by the tests; the same three
 * lines the browser runs.
 *
 * @param {Buffer} buf
 * @returns {{manifest: object, payload: Buffer}}
 */
export function readBundle(buf) {
  const head = buf.subarray(0, 64).toString("ascii");
  const m = /^MAGNA\/(\d+) (\d+)\n/.exec(head);
  if (!m) throw new Error("not a .magna file — no MAGNA/1 header");
  if (m[1] !== "1") throw new Error(`bundle format ${m[1]}, this tool writes format 1`);
  const start = m[0].length;
  const len = Number(m[2]);
  const manifest = JSON.parse(buf.subarray(start, start + len).toString("utf8"));
  return { manifest, payload: buf.subarray(start + len) };
}
