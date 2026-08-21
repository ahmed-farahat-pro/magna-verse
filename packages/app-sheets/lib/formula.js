/**
 * Sheets' formula engine — a tokenizer, a recursive-descent parser, an
 * evaluator, and a dependency graph with a cycle report.
 *
 * ── Why a parser and never eval() ──────────────────────────────────────────
 * A formula reaches this file from two places and one of them is a language
 * model, so both are untrusted text. `eval("SUM(A1:B9)")` is not a spreadsheet;
 * it is remote code execution wearing a spreadsheet's API, because
 * "process.exit()" is a perfectly well-formed cell value and no sanitising
 * regex closes that. Nothing here ever hands a string to the JS runtime. The
 * grammar below IS the language: what it does not accept is "#PARSE!" rather
 * than a surprise.
 *
 * ── Why a graph and not "recompute everything" ─────────────────────────────
 * Recomputing the whole sheet on every keystroke is fine at 8x24 and quadratic
 * nonsense at 40x1000, which is a size this app now reaches. Each formula
 * records what it reads; each cell records who reads it; an edit invalidates
 * the transitive closure downstream of that one cell and nothing else.
 *
 * Ranges deliberately do NOT become one edge per cell. `=SUM(A1:AZ1000)` would
 * be 52,000 edges for one formula, and rebuilding them on every edit costs more
 * than the recompute it was meant to save. Ranges are kept as boxes and tested
 * by containment, which is a handful of integer comparisons per formula.
 *
 * ── Why cycles report instead of hanging ───────────────────────────────────
 * A1=B1, B1=A1 is a thing users type by accident within a minute of being given
 * formulas. Evaluation carries an explicit stack, so re-entering a cell that is
 * already being evaluated is detected at the moment it happens; the path is
 * kept so the UI can say "A1 -> B1 -> A1" rather than the useless "#CYCLE!"
 * alone. The alternative — a recursion that runs until the stack dies — takes
 * the whole harness with it, since this runs in the harness process.
 *
 * @module @magna/app-sheets/formula
 */

/* The error values. Strings rather than symbols because they are also what the
   cell displays, what CSV export writes, and what the agent reads back. */
export const ERR = {
  PARSE: "#PARSE!",
  NAME: "#NAME?",
  REF: "#REF!",
  VALUE: "#VALUE!",
  DIV0: "#DIV/0!",
  NUM: "#NUM!",
  CYCLE: "#CYCLE!",
};

const ERR_SET = new Set(Object.keys(ERR).map((k) => ERR[k]));

/** An error is a boxed value, so a cell can legitimately CONTAIN the text "#REF!". */
const err = (code) => ({ e: code });
export const isErr = (v) => v !== null && typeof v === "object" && typeof v.e === "string";

/* ---- A1 addressing --------------------------------------------------------
   Unbounded on purpose: the grid grows, so a column index of 27 has to be "AB"
   rather than a character 26 past "Z", which is what String.fromCharCode(65+c)
   quietly produced before. */

/** 0 -> "A", 26 -> "AA". */
export function colName(c) {
  let n = Number(c);
  if (!Number.isInteger(n) || n < 0) return "";
  let s = "";
  for (;;) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
    if (n < 0) break;
  }
  return s;
}

/** "AA" -> 26. Returns -1 for anything that is not column letters. */
export function colIndex(letters) {
  const s = String(letters || "").toUpperCase();
  if (!/^[A-Z]+$/.test(s)) return -1;
  let c = 0;
  for (let i = 0; i < s.length; i++) c = c * 26 + (s.charCodeAt(i) - 64);
  return c - 1;
}

export const refOf = (c, r) => colName(c) + (r + 1);

/**
 * "B4" or "$B$4" -> {c:1, r:3}.
 *
 * The dollars are accepted and discarded. There is no fill-down here yet, so
 * absolute and relative mean the same thing — but a sheet pasted in from Excel
 * is full of them, and refusing to parse a reference we understand perfectly
 * would be pedantry the user has to fix by hand.
 */
export function parseRef(ref) {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(String(ref == null ? "" : ref).trim());
  if (!m) return null;
  const c = colIndex(m[1]);
  const r = parseInt(m[2], 10) - 1;
  if (c < 0 || r < 0) return null;
  return { c, r };
}

/* ---- literals -------------------------------------------------------------
   What a typed cell means before any formula is involved. */

/* Strict on purpose. "1,234" and "$5" are NOT numbers here: accepting them
   would make SUM depend on the user's locale and on which of two lookalike
   strings they happened to type. Formatting adds the separators on the way
   out; it does not read them on the way in. */
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** The value of a raw cell string, with no formula involved. */
export function literalOf(s) {
  const t = String(s).trim();
  if (t === "") return null;
  if (NUMERIC.test(t)) return Number(t);
  /* A trailing percent is how people type a rate. 12.5% is 0.125 and the
     percent FORMAT prints it back as 12.5%, so the round trip is stable. */
  if (/%$/.test(t) && NUMERIC.test(t.slice(0, -1))) return Number(t.slice(0, -1)) / 100;
  const up = t.toUpperCase();
  if (up === "TRUE") return true;
  if (up === "FALSE") return false;
  return String(s);
}

/* ---- the tokenizer --------------------------------------------------------
   Hand-written, one pass, no regex over the whole input: a formula is short and
   the position of a bad character is the only useful thing to say about it. */

const TK = { NUM: 1, STR: 2, REF: 3, NAME: 4, OP: 5, LP: 6, RP: 7, COMMA: 8, COLON: 9 };

/* Two-character operators first, or "<=" tokenizes as "<" then "=". */
const OPS2 = ["<=", ">=", "<>"];
const OPS1 = ["+", "-", "*", "/", "^", "&", "=", "<", ">", "%"];

class ParseError extends Error {}

function tokenize(src) {
  const out = [];
  const s = String(src);
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }

    if (ch === "(") { out.push({ t: TK.LP, at: i }); i++; continue; }
    if (ch === ")") { out.push({ t: TK.RP, at: i }); i++; continue; }
    if (ch === ":") { out.push({ t: TK.COLON, at: i }); i++; continue; }
    /* Semicolon is the argument separator in half of Europe's spreadsheets.
       Accepting both costs one line and saves a support question. */
    if (ch === "," || ch === ";") { out.push({ t: TK.COMMA, at: i }); i++; continue; }

    if (ch === '"') {
      let v = "";
      i++;
      for (;;) {
        if (i >= s.length) throw new ParseError("unterminated text");
        if (s[i] === '"') {
          /* "" inside a string is one quote — the same escape CSV uses, and
             the one people already know from Excel. */
          if (s[i + 1] === '"') { v += '"'; i += 2; continue; }
          i++; break;
        }
        v += s[i]; i++;
      }
      out.push({ t: TK.STR, v, at: i });
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let j = i;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      if (s[j] === ".") { j++; while (j < s.length && /[0-9]/.test(s[j])) j++; }
      if (s[j] === "e" || s[j] === "E") {
        let k = j + 1;
        if (s[k] === "+" || s[k] === "-") k++;
        if (/[0-9]/.test(s[k] || "")) { k++; while (k < s.length && /[0-9]/.test(s[k])) k++; j = k; }
      }
      out.push({ t: TK.NUM, v: Number(s.slice(i, j)), at: i });
      i = j;
      continue;
    }
    if (ch === "." && /[0-9]/.test(s[i + 1] || "")) {
      let j = i + 1;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      out.push({ t: TK.NUM, v: Number(s.slice(i, j)), at: i });
      i = j;
      continue;
    }

    /* A reference and a function name start the same way, so read the whole
       word and decide afterwards: letters-then-digits is a cell, anything else
       is a name. "$" only ever appears in a reference. */
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_.$]/.test(s[j])) j++;
      const word = s.slice(i, j);
      const p = parseRef(word);
      if (p) out.push({ t: TK.REF, v: word.replace(/\$/g, "").toUpperCase(), c: p.c, r: p.r, at: i });
      else if (word.indexOf("$") >= 0) throw new ParseError('"' + word + '" is not a cell reference');
      else out.push({ t: TK.NAME, v: word.toUpperCase(), at: i });
      i = j;
      continue;
    }

    const two = s.slice(i, i + 2);
    if (OPS2.indexOf(two) >= 0) { out.push({ t: TK.OP, v: two, at: i }); i += 2; continue; }
    if (OPS1.indexOf(ch) >= 0) { out.push({ t: TK.OP, v: ch, at: i }); i++; continue; }

    throw new ParseError('unexpected "' + ch + '"');
  }
  return out;
}

/* ---- the parser -----------------------------------------------------------
   Precedence climbing by one function per level, lowest first. Reading it top
   to bottom is reading the precedence table:

     comparison   =  <>  <  >  <=  >=      (lowest)
     concat       &
     additive     +  -
     term         *  /
     power        ^                        (right associative)
     unary        -x  +x
     postfix      x%
     primary      number  text  ref  range  call  ( expr )

   Unary minus binds TIGHTER than "^", which is wrong in every programming
   language and right in every spreadsheet: Excel and Sheets both answer 4 for
   =-2^2, and a sheet that answers -4 is not a sheet, it is a calculator with an
   A1 addressing scheme. Matching the tool people are transferring habits from
   matters more here than matching the tool they are typing into.

   Every node is a plain object with a `k` tag. No node holds a closure and no
   node holds source text, so an AST is JSON and could be cached on the row
   alongside the formula if that ever becomes worth doing. */

function parseTokens(tokens) {
  let p = 0;
  const peek = () => tokens[p] || null;
  const at = (t, v) => {
    const k = tokens[p];
    return !!k && k.t === t && (v === undefined || k.v === v);
  };
  const eat = () => tokens[p++];
  const expect = (t, what) => {
    if (!at(t)) throw new ParseError("expected " + what);
    return eat();
  };

  function comparison() {
    let left = concat();
    while (at(TK.OP) && ["=", "<>", "<", ">", "<=", ">="].indexOf(peek().v) >= 0) {
      const op = eat().v;
      left = { k: "bin", op, a: left, b: concat() };
    }
    return left;
  }

  function concat() {
    let left = additive();
    while (at(TK.OP, "&")) { eat(); left = { k: "bin", op: "&", a: left, b: additive() }; }
    return left;
  }

  function additive() {
    let left = term();
    while (at(TK.OP) && (peek().v === "+" || peek().v === "-")) {
      const op = eat().v;
      left = { k: "bin", op, a: left, b: term() };
    }
    return left;
  }

  function term() {
    let left = power();
    while (at(TK.OP) && (peek().v === "*" || peek().v === "/")) {
      const op = eat().v;
      left = { k: "bin", op, a: left, b: power() };
    }
    return left;
  }

  function power() {
    const base = unary();
    if (at(TK.OP, "^")) {
      eat();
      /* Right associative — 2^3^2 is 2^(3^2) — and recursing into power()
         rather than unary() is what makes the exponent itself negatable. */
      return { k: "bin", op: "^", a: base, b: power() };
    }
    return base;
  }

  function unary() {
    if (at(TK.OP) && (peek().v === "-" || peek().v === "+")) {
      const op = eat().v;
      return { k: "un", op, a: unary() };
    }
    return postfix();
  }

  function postfix() {
    let node = primary();
    while (at(TK.OP, "%")) { eat(); node = { k: "pct", a: node }; }
    return node;
  }

  function primary() {
    const tk = peek();
    if (!tk) throw new ParseError("the formula ends early");

    if (tk.t === TK.NUM) { eat(); return { k: "num", v: tk.v }; }
    if (tk.t === TK.STR) { eat(); return { k: "str", v: tk.v }; }

    if (tk.t === TK.REF) {
      eat();
      if (at(TK.COLON)) {
        eat();
        const b = expect(TK.REF, "a cell reference after ':'");
        /* Normalised here rather than at every use: B9:A1 and A1:B9 are the
           same box, and containment tests downstream assume r1<=r2. */
        return {
          k: "range",
          r1: Math.min(tk.r, b.r), c1: Math.min(tk.c, b.c),
          r2: Math.max(tk.r, b.r), c2: Math.max(tk.c, b.c),
        };
      }
      return { k: "ref", ref: tk.v, c: tk.c, r: tk.r };
    }

    if (tk.t === TK.NAME) {
      eat();
      if (at(TK.LP)) {
        eat();
        const args = [];
        if (!at(TK.RP)) {
          for (;;) {
            args.push(comparison());
            if (at(TK.COMMA)) { eat(); continue; }
            break;
          }
        }
        expect(TK.RP, "a closing ')'");
        return { k: "call", name: tk.v, args };
      }
      /* A bare word. TRUE and FALSE are the only two that mean anything; the
         rest are almost always a function name typed without brackets, or a
         reference to a named range this engine does not have. */
      if (tk.v === "TRUE") return { k: "bool", v: true };
      if (tk.v === "FALSE") return { k: "bool", v: false };
      return { k: "err", v: ERR.NAME };
    }

    if (tk.t === TK.LP) {
      eat();
      const inner = comparison();
      expect(TK.RP, "a closing ')'");
      return inner;
    }

    if (tk.t === TK.OP) throw new ParseError('"' + tk.v + '" has nothing to work on');
    throw new ParseError("that is not something a formula can contain");
  }

  const ast = comparison();
  if (p < tokens.length) throw new ParseError("there is something extra after the formula");
  return ast;
}

/**
 * Parse a formula body — the part AFTER the leading "=".
 *
 * Returns `{ast}` or `{error, message}`. It never throws: a bad formula is a
 * cell state, not an exception, and half the point of typing one is watching it
 * be wrong for a moment.
 */
export function parseFormula(body) {
  try {
    return { ast: parseTokens(tokenize(body)) };
  } catch (e) {
    if (e instanceof ParseError) return { error: ERR.PARSE, message: e.message };
    throw e;
  }
}

/* ---- printing an AST back out --------------------------------------------
   Needed because sorting MOVES formulas, and a formula that moves has to be
   rewritten: `=B2*C2` dragged to row 7 must become `=B7*C7` or the total
   quietly belongs to somebody else's row. Rewriting the text with a regular
   expression would corrupt the first formula containing "A2" inside a string,
   so the rewrite goes through the parser that already exists and comes back
   out through this. */

/* Binding power, matching the grammar above exactly. If one of these changes
   without the other, printing produces a formula that means something else —
   which is the only real hazard in this direction. */
const PREC = {
  "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1,
  "&": 2,
  "+": 3, "-": 3,
  "*": 4, "/": 4,
  "^": 5,
};
const P_UNARY = 6;
const P_PCT = 7;

/**
 * An AST back to formula text, parenthesised only where it has to be.
 *
 * `min` is the binding power the surrounding context demands: an operator
 * looser than that gets brackets. Printing everything bracketed would also be
 * correct and would turn `=B2*C2` into `=((B2)*(C2))` in the user's formula
 * bar, which is correct the way a shouted sentence is grammatical.
 */
export function printAst(n, min = 0) {
  switch (n.k) {
    case "num": return trimNumber(n.v);
    case "str": return '"' + String(n.v).replace(/"/g, '""') + '"';
    case "bool": return n.v ? "TRUE" : "FALSE";
    case "err": return n.v;
    case "ref": return n.ref;
    case "range": return refOf(n.c1, n.r1) + ":" + refOf(n.c2, n.r2);
    case "call": return n.name + "(" + n.args.map((a) => printAst(a, 0)).join(",") + ")";
    case "pct": return printAst(n.a, P_PCT) + "%";
    case "un": {
      const s = n.op + printAst(n.a, P_UNARY);
      return P_UNARY < min ? "(" + s + ")" : s;
    }
    case "bin": {
      const p = PREC[n.op];
      /* "^" is right associative, so it is the LEFT operand that needs the
         tighter demand; everything else is the other way round. */
      const left = printAst(n.a, n.op === "^" ? p + 1 : p);
      const right = printAst(n.b, n.op === "^" ? p : p + 1);
      const s = left + n.op + right;
      return p < min ? "(" + s + ")" : s;
    }
    default: return ERR.PARSE;
  }
}

/**
 * Rewrite a formula's row references through a row permutation.
 *
 * `moveRow(r)` returns the row that row `r` became, or the same row when it did
 * not move. `covers(r1, r2)` says whether a range spans the whole moved band —
 * such a range is unchanged by a sort of the rows inside it, which is exactly
 * why `=SUM(E2:E5)` sitting under a sorted table keeps working.
 *
 * Returns `{text}` when the rewrite is sound, or `{blocked:true}` when the
 * formula reads a range that a sort would tear apart. Refusing is deliberate:
 * a formula that half-follows its data is worse than one the app declined to
 * move, because the second is visible.
 */
export function remapRows(src, moveRow, inBand, covers) {
  const parsed = parseFormula(src.slice(1));
  /* A formula that does not parse cannot be rewritten, but it also cannot be
     WRONG — it is already #PARSE!. Moving its text is harmless. */
  if (parsed.error) return { text: src };

  let blocked = false;
  const walk = (n) => {
    if (!n || typeof n !== "object") return n;
    switch (n.k) {
      case "ref": {
        if (!inBand(n.r)) return n;
        const r = moveRow(n.r);
        return r === n.r ? n : { k: "ref", ref: refOf(n.c, r), c: n.c, r };
      }
      case "range": {
        /* Entirely outside the band, or spanning the whole of it: a sort of
           rows inside the band leaves both of these meaning what they meant. */
        if (!inBand(n.r1) && !inBand(n.r2)) return n;
        if (covers(n.r1, n.r2)) return n;
        blocked = true;
        return n;
      }
      case "bin": return { k: "bin", op: n.op, a: walk(n.a), b: walk(n.b) };
      case "un": return { k: "un", op: n.op, a: walk(n.a) };
      case "pct": return { k: "pct", a: walk(n.a) };
      case "call": return { k: "call", name: n.name, args: n.args.map(walk) };
      default: return n;
    }
  };

  const next = walk(parsed.ast);
  if (blocked) return { blocked: true };
  return { text: "=" + printAst(next) };
}

/** Every reference and range an AST reads, for the dependency graph. */
export function precedents(ast) {
  const refs = new Set();
  const ranges = [];
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    if (n.k === "ref") { refs.add(n.ref); return; }
    if (n.k === "range") { ranges.push({ r1: n.r1, c1: n.c1, r2: n.r2, c2: n.c2 }); return; }
    if (n.k === "bin") { walk(n.a); walk(n.b); return; }
    if (n.k === "un" || n.k === "pct") { walk(n.a); return; }
    if (n.k === "call") { for (const a of n.args) walk(a); }
  })(ast);
  return { refs, ranges };
}

/* ---- the functions --------------------------------------------------------
   The six the app promises, plus the handful that are one line each and whose
   absence makes the six annoying. Every one takes already-evaluated values
   except IF, which is called with thunks — see the evaluator. */

const num = (v) => {
  if (isErr(v)) return v;
  if (v === null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : err(ERR.NUM);
  if (typeof v === "boolean") return v ? 1 : 0;
  const lit = literalOf(v);
  if (typeof lit === "number") return lit;
  return err(ERR.VALUE);
};

const truth = (v) => {
  if (isErr(v)) return v;
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const up = String(v).trim().toUpperCase();
  if (up === "TRUE") return true;
  if (up === "FALSE" || up === "") return false;
  return err(ERR.VALUE);
};

/** Text as the sheet displays it in a formula — not as a format displays it. */
const text = (v) => {
  if (isErr(v)) return v;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return trimNumber(v);
  return String(v);
};

/* Aggregates skip text and blanks found INSIDE a range, the way every
   spreadsheet does — a column of figures with a header is the normal case, and
   =SUM(B1:B9) over it should be the total, not #VALUE!. A non-numeric value
   passed DIRECTLY still errors, because =SUM(A1,"x") is a typo. */
function numbersIn(args) {
  const out = [];
  for (const a of args) {
    if (a.fromRange) {
      for (const v of a.values) {
        if (isErr(v)) return v;
        if (typeof v === "number") out.push(v);
      }
    } else {
      const n = num(a.values[0]);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
}

const FUNCS = {
  SUM: (args) => {
    const ns = numbersIn(args);
    if (isErr(ns)) return ns;
    let t = 0;
    for (const n of ns) t += n;
    return t;
  },
  AVG: (args) => {
    const ns = numbersIn(args);
    if (isErr(ns)) return ns;
    if (!ns.length) return err(ERR.DIV0);
    let t = 0;
    for (const n of ns) t += n;
    return t / ns.length;
  },
  MIN: (args) => {
    const ns = numbersIn(args);
    if (isErr(ns)) return ns;
    return ns.length ? Math.min.apply(null, ns) : 0;
  },
  MAX: (args) => {
    const ns = numbersIn(args);
    if (isErr(ns)) return ns;
    return ns.length ? Math.max.apply(null, ns) : 0;
  },
  /** Numbers only, like every other spreadsheet. COUNTA is the other one. */
  COUNT: (args) => {
    let n = 0;
    for (const a of args) {
      for (const v of a.values) {
        if (isErr(v)) return v;
        if (typeof v === "number") n++;
        else if (!a.fromRange && typeof literalOf(v === null ? "" : String(v)) === "number") n++;
      }
    }
    return n;
  },
  COUNTA: (args) => {
    let n = 0;
    for (const a of args) {
      for (const v of a.values) {
        if (isErr(v)) return v;
        if (v !== null && v !== "") n++;
      }
    }
    return n;
  },
  ROUND: (args) => {
    const v = num(args[0].values[0]);
    if (isErr(v)) return v;
    const d = args.length > 1 ? num(args[1].values[0]) : 0;
    if (isErr(d)) return d;
    const f = Math.pow(10, Math.max(-10, Math.min(10, Math.trunc(d))));
    return Math.round(v * f) / f;
  },
  ABS: (args) => {
    const v = num(args[0].values[0]);
    return isErr(v) ? v : Math.abs(v);
  },
  AND: (args) => {
    let all = true;
    for (const a of args) {
      for (const v of a.values) {
        const b = truth(v);
        if (isErr(b)) return b;
        if (!b) all = false;
      }
    }
    return all;
  },
  OR: (args) => {
    let any = false;
    for (const a of args) {
      for (const v of a.values) {
        const b = truth(v);
        if (isErr(b)) return b;
        if (b) any = true;
      }
    }
    return any;
  },
  NOT: (args) => {
    const b = truth(args[0].values[0]);
    return isErr(b) ? b : !b;
  },
};

/* Aliases, so the name people actually type works. AVERAGE is the Excel
   spelling and AVG is the one the app's own documentation uses. */
FUNCS.AVERAGE = FUNCS.AVG;

/** Arity, checked before the function runs so the message names the function. */
const ARITY = {
  SUM: [1, Infinity], AVG: [1, Infinity], AVERAGE: [1, Infinity],
  MIN: [1, Infinity], MAX: [1, Infinity],
  COUNT: [1, Infinity], COUNTA: [1, Infinity],
  IF: [2, 3], ROUND: [1, 2], ABS: [1, 1],
  AND: [1, Infinity], OR: [1, Infinity], NOT: [1, 1],
};

/** The list the UI shows and the tool description quotes — one source of truth. */
export const FUNCTION_NAMES = Object.keys(ARITY).sort();

/** Numbers as a formula sees them: enough digits to be exact, no trailing zeros. */
export function trimNumber(n) {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  /* Binary floating point makes 0.1+0.2 into 0.30000000000000004. Rounding the
     DISPLAY at 12 significant digits hides that without lying about the stored
     value, which is what every spreadsheet does. */
  const s = n.toPrecision(12);
  return String(Number(s));
}

/* ---- number formats -------------------------------------------------------
   Display only. The stored value never changes, so switching a column from
   currency to general shows the same number differently rather than rounding
   it. The one exception is "text", which the engine consults — see Engine. */

export const FORMATS = [
  { id: "general", label: "General", hint: "Numbers as typed, text as typed." },
  { id: "number", label: "Number", hint: "Two decimal places." },
  { id: "integer", label: "Integer", hint: "No decimal places, rounded." },
  { id: "comma", label: "Thousands", hint: "1,234,567" },
  { id: "currency", label: "Currency", hint: "Two decimals with a symbol." },
  { id: "percent", label: "Percent", hint: "0.125 shows as 12.5%" },
  { id: "date", label: "Date", hint: "A number read as days since 1970-01-01." },
  { id: "text", label: "Text", hint: "Never a number and never a formula — keeps leading zeros." },
];

const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));
export const isFormat = (f) => FORMAT_IDS.has(f);

function group(intPart) {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function fixed(n, dp, grouped) {
  const neg = n < 0 || Object.is(n, -0);
  const s = Math.abs(n).toFixed(dp);
  const parts = s.split(".");
  const head = grouped ? group(parts[0]) : parts[0];
  return (neg ? "-" : "") + head + (parts[1] ? "." + parts[1] : "");
}

const DAY_MS = 86400000;

/**
 * A cell's display string.
 *
 * `currency` is passed in rather than baked, because a sheet belongs to a
 * workspace and the symbol is that workspace's business, not this file's.
 */
export function formatValue(value, format, opts = {}) {
  if (isErr(value)) return value.e;
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";

  const fmt = isFormat(format) ? format : "general";
  if (fmt === "text") return String(value);

  if (typeof value !== "number") {
    /* Text under a numeric format stays text. A column formatted as currency
       still has a header, and printing "$Revenue" would be absurd. */
    return String(value);
  }
  if (!Number.isFinite(value)) return ERR.NUM;

  switch (fmt) {
    case "number": return fixed(value, 2, false);
    case "integer": return fixed(value, 0, false);
    case "comma": return fixed(value, 0, true);
    case "currency": return (opts.currency || "$") + fixed(value, 2, true);
    case "percent": return fixed(value * 100, 1, false) + "%";
    case "date": {
      /* Days since 1970-01-01, NOT Excel's 1900 serial. Chosen because it is
         the one epoch that agrees with every other date in this system, and
         stated in the format's own hint so nobody has to guess which it is. */
      const ms = Math.round(value * DAY_MS);
      if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return ERR.NUM;
      return new Date(ms).toISOString().slice(0, 10);
    }
    default: return trimNumber(value);
  }
}

/** The inverse, for CSV import and for typing a date into a date-formatted cell. */
export function parseDateToSerial(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (!Number.isFinite(ms)) return null;
  return ms / DAY_MS;
}

/* ---- the engine ----------------------------------------------------------- */

const boxHas = (b, c, r) => c >= b.c1 && c <= b.c2 && r >= b.r1 && r <= b.r2;

/**
 * One sheet's cells, their formulas, and everything derived from them.
 *
 * The engine holds no storage and no IO. It is handed raw strings, it answers
 * with values, and it says which cells changed — which is what makes it the
 * one part of this app that can be reasoned about without a database.
 */
export class Engine {
  constructor(opts = {}) {
    /** ref -> the raw string the user or the agent typed. */
    this.raw = new Map();
    /** ref -> parsed AST, for formula cells only. */
    this.ast = new Map();
    /** ref -> ERR.PARSE detail, so the UI can say what is wrong with a formula. */
    this.parseError = new Map();
    /** formula ref -> Set of refs it reads directly. */
    this.reads = new Map();
    /** formula ref -> [box] it reads as ranges. Boxes, not 52,000 edges. */
    this.readsRanges = new Map();
    /** ref -> Set of formula refs that read it. The reverse of `reads`. */
    this.readBy = new Map();
    /** ref -> computed value. Deleted, never overwritten, when invalidated. */
    this.cache = new Map();
    /** A cycle's fingerprint -> the path, for the report. */
    this.cyclePaths = new Map();
    /** Refs forced to text by their format: never a number, never a formula. */
    this.textCells = new Set();
    this.bounds = { cols: opts.cols || 8, rows: opts.rows || 24 };
    this._stack = [];
    this._onStack = new Set();
  }

  /** Replace everything. Used on open and after any bulk change. */
  load(cells, opts = {}) {
    this.raw.clear(); this.ast.clear(); this.parseError.clear();
    this.reads.clear(); this.readsRanges.clear(); this.readBy.clear();
    this.cache.clear(); this.cyclePaths.clear();
    this.textCells = new Set(opts.textCells || []);
    if (opts.cols) this.bounds.cols = opts.cols;
    if (opts.rows) this.bounds.rows = opts.rows;
    for (const k of Object.keys(cells || {})) {
      const v = cells[k];
      if (v === "" || v == null) continue;
      const ref = String(k).toUpperCase();
      this.raw.set(ref, String(v));
    }
    for (const ref of this.raw.keys()) this._link(ref);
    return this;
  }

  /** Bounds changed. Everything is invalidated because #REF! depends on them. */
  resize(cols, rows) {
    this.bounds = { cols, rows };
    this.cache.clear();
    this.cyclePaths.clear();
    return this;
  }

  /** Which cells are text-formatted. Changing it changes what cells MEAN. */
  setTextCells(refs) {
    const next = new Set(refs || []);
    const changed = [];
    for (const r of next) if (!this.textCells.has(r)) changed.push(r);
    for (const r of this.textCells) if (!next.has(r)) changed.push(r);
    this.textCells = next;
    for (const r of changed) { this._unlink(r); this._link(r); }
    /* A cell that stopped being text may now be a formula with new precedents,
       so the safe move is a full invalidation rather than a clever one. */
    if (changed.length) { this.cache.clear(); this.cyclePaths.clear(); }
    return changed;
  }

  /**
   * Write one cell and recompute exactly what that touched.
   *
   * Returns the set of refs whose value may now differ — the edited cell plus
   * its transitive dependents. The caller uses it to patch the DOM rather than
   * redraw the grid, which is the difference between typing feeling instant and
   * feeling like a form submit.
   */
  set(ref, value) {
    const key = String(ref).toUpperCase();
    const next = value == null ? "" : String(value);
    const prev = this.raw.get(key);
    if ((prev === undefined && next === "") || prev === next) return { changed: [] };

    this._unlink(key);
    if (next === "") this.raw.delete(key);
    else this.raw.set(key, next);
    this._link(key);

    const dirty = this._downstream(key);
    for (const d of dirty) this.cache.delete(d);
    /* A cycle report is only true of the graph that produced it. Drop any whose
       path touches something we just invalidated, and let evaluation find it
       again if it is still there. */
    for (const [k, path] of this.cyclePaths) {
      if (path.some((x) => dirty.has(x))) this.cyclePaths.delete(k);
    }
    for (const d of dirty) this.valueOf(d);
    return { changed: [...dirty] };
  }

  /** The computed value of a cell: number, string, boolean, null, or an error box. */
  valueOf(ref) {
    const key = String(ref).toUpperCase();
    if (this.cache.has(key)) return this.cache.get(key);

    if (this._onStack.has(key)) {
      /* Here is the cycle, caught at the moment it closes. The path is the
         portion of the evaluation stack from the first visit to now — exactly
         what a person needs to see to break it. */
      const at = this._stack.indexOf(key);
      const path = this._stack.slice(at).concat([key]);
      this.cyclePaths.set(path.slice(0, -1).slice().sort().join(">"), path);
      return err(ERR.CYCLE);
    }

    this._stack.push(key);
    this._onStack.add(key);
    let v;
    try {
      v = this._compute(key);
    } finally {
      this._stack.pop();
      this._onStack.delete(key);
    }
    this.cache.set(key, v);
    return v;
  }

  /** The display string, given the format that applies to this cell. */
  textOf(ref, format, opts) {
    return formatValue(this.valueOf(ref), format, opts);
  }

  /** Every cycle currently in the sheet, as readable paths. */
  cycles() {
    /* Evaluate everything first: a cycle nobody has looked at has not been
       found yet, and "no cycles" must mean "none", not "none noticed". */
    for (const ref of this.raw.keys()) this.valueOf(ref);
    return [...this.cyclePaths.values()].map((p) => p.join(" → "));
  }

  /** Recompute from scratch. The escape hatch when a bulk edit bypassed set(). */
  recalculate() {
    this.cache.clear();
    this.cyclePaths.clear();
    for (const ref of this.raw.keys()) this.valueOf(ref);
    return this;
  }

  /** Who this cell reads and who reads it — the graph, made answerable. */
  explain(ref) {
    const key = String(ref).toUpperCase();
    this.valueOf(key);
    const reads = [...(this.reads.get(key) || [])];
    for (const b of this.readsRanges.get(key) || []) {
      reads.push(refOf(b.c1, b.r1) + ":" + refOf(b.c2, b.r2));
    }
    const inCycle = [...this.cyclePaths.values()].filter((p) => p.indexOf(key) >= 0);
    return {
      ref: key,
      raw: this.raw.get(key) || "",
      formula: this.ast.has(key),
      value: this.valueOf(key),
      parseError: this.parseError.get(key) || null,
      reads: reads.sort(),
      readBy: [...this._directDependents(key)].sort(),
      cycles: inCycle.map((p) => p.join(" → ")),
    };
  }

  /* ---- internals -------------------------------------------------------- */

  _isFormula(ref) {
    const s = this.raw.get(ref);
    return typeof s === "string" && s[0] === "=" && !this.textCells.has(ref);
  }

  _link(ref) {
    if (!this._isFormula(ref)) return;
    const parsed = parseFormula(this.raw.get(ref).slice(1));
    if (parsed.error) {
      this.parseError.set(ref, parsed.message || "");
      this.ast.set(ref, { k: "err", v: ERR.PARSE });
      return;
    }
    this.ast.set(ref, parsed.ast);
    const { refs, ranges } = precedents(parsed.ast);
    this.reads.set(ref, refs);
    if (ranges.length) this.readsRanges.set(ref, ranges);
    for (const r of refs) {
      let s = this.readBy.get(r);
      if (!s) { s = new Set(); this.readBy.set(r, s); }
      s.add(ref);
    }
  }

  _unlink(ref) {
    for (const r of this.reads.get(ref) || []) {
      const s = this.readBy.get(r);
      if (s) { s.delete(ref); if (!s.size) this.readBy.delete(r); }
    }
    this.reads.delete(ref);
    this.readsRanges.delete(ref);
    this.ast.delete(ref);
    this.parseError.delete(ref);
  }

  /**
   * Formulas that read this cell — direct edges plus any range containing it.
   *
   * The range scan is a loop over formulas-with-ranges, not over cells. A sheet
   * with 500 such formulas costs 500 integer comparisons per step, which is
   * nothing; a sheet with 50,000 would want a real interval index, and that is
   * the point at which this comment stops being true.
   */
  _directDependents(ref) {
    const out = new Set(this.readBy.get(ref) || []);
    const p = parseRef(ref);
    if (p) {
      for (const [fref, boxes] of this.readsRanges) {
        for (const b of boxes) {
          if (boxHas(b, p.c, p.r)) { out.add(fref); break; }
        }
      }
    }
    return out;
  }

  /** The edited cell and everything downstream of it. Breadth-first, cycle-safe. */
  _downstream(ref) {
    const seen = new Set([ref]);
    const queue = [ref];
    while (queue.length) {
      const cur = queue.shift();
      for (const d of this._directDependents(cur)) {
        if (seen.has(d)) continue;
        seen.add(d);
        queue.push(d);
      }
    }
    return seen;
  }

  _compute(ref) {
    const s = this.raw.get(ref);
    if (s === undefined || s === "") return null;
    if (this.textCells.has(ref)) return String(s);
    /* The apostrophe prefix every spreadsheet uses: it makes the rest of the
       cell literal text, which is how you type "=SUM" as a label, keep the
       leading zero on 007, or import a CSV field that happens to start with an
       equals sign without executing it. The apostrophe itself is not part of
       the value — it is punctuation addressed to the sheet. */
    if (s[0] === "'") return s.slice(1);
    if (s[0] !== "=") return literalOf(s);
    const ast = this.ast.get(ref);
    if (!ast) return err(ERR.PARSE);
    return this._evalNode(ast);
  }

  _cellValue(c, r) {
    if (c < 0 || r < 0 || c >= this.bounds.cols || r >= this.bounds.rows) return err(ERR.REF);
    return this.valueOf(refOf(c, r));
  }

  /** A range as a flat list of values, in reading order. */
  _rangeValues(node) {
    const out = [];
    if (node.c2 >= this.bounds.cols || node.r2 >= this.bounds.rows) return err(ERR.REF);
    for (let r = node.r1; r <= node.r2; r++) {
      for (let c = node.c1; c <= node.c2; c++) out.push(this._cellValue(c, r));
    }
    return out;
  }

  _evalNode(n) {
    switch (n.k) {
      case "num": return n.v;
      case "str": return n.v;
      case "bool": return n.v;
      case "err": return err(n.v);
      case "ref": return this._cellValue(n.c, n.r);
      case "range": {
        /* A range used where one value is wanted. Excel does implicit
           intersection here; guessing which cell was meant is worse than
           saying it is ambiguous. */
        const vs = this._rangeValues(n);
        if (isErr(vs)) return vs;
        return err(ERR.VALUE);
      }
      case "pct": {
        const v = num(this._evalNode(n.a));
        return isErr(v) ? v : v / 100;
      }
      case "un": {
        const v = num(this._evalNode(n.a));
        if (isErr(v)) return v;
        return n.op === "-" ? -v : v;
      }
      case "bin": return this._evalBin(n);
      case "call": return this._evalCall(n);
      default: return err(ERR.PARSE);
    }
  }

  _evalBin(n) {
    if (n.op === "&") {
      const a = text(this._evalNode(n.a));
      if (isErr(a)) return a;
      const b = text(this._evalNode(n.b));
      if (isErr(b)) return b;
      return a + b;
    }

    const av = this._evalNode(n.a);
    if (isErr(av)) return av;
    const bv = this._evalNode(n.b);
    if (isErr(bv)) return bv;

    if (["=", "<>", "<", ">", "<=", ">="].indexOf(n.op) >= 0) {
      /* Compare numbers as numbers and everything else as text, which is what
         makes IF(A1="done", ...) and IF(A1>5, ...) both behave. A blank
         compares as 0 against a number and as "" against text. */
      let x = av;
      let y = bv;
      const bothNumeric = (typeof x === "number" || x === null) && (typeof y === "number" || y === null);
      if (bothNumeric) { x = x === null ? 0 : x; y = y === null ? 0 : y; }
      else {
        x = text(x).toUpperCase();
        y = text(y).toUpperCase();
      }
      switch (n.op) {
        case "=": return x === y;
        case "<>": return x !== y;
        case "<": return x < y;
        case ">": return x > y;
        case "<=": return x <= y;
        default: return x >= y;
      }
    }

    const a = num(av);
    if (isErr(a)) return a;
    const b = num(bv);
    if (isErr(b)) return b;
    switch (n.op) {
      case "+": return a + b;
      case "-": return a - b;
      case "*": return a * b;
      case "/": {
        /* Division by zero is a value, not a crash, and Infinity would quietly
           poison every total downstream of it. */
        if (b === 0) return err(ERR.DIV0);
        return a / b;
      }
      case "^": {
        const v = Math.pow(a, b);
        return Number.isFinite(v) ? v : err(ERR.NUM);
      }
      default: return err(ERR.PARSE);
    }
  }

  _evalCall(n) {
    const arity = ARITY[n.name];
    if (!arity) return err(ERR.NAME);
    if (n.args.length < arity[0] || n.args.length > arity[1]) return err(ERR.VALUE);

    /* IF is the one function that must not evaluate all of its arguments:
       =IF(B1=0, 0, A1/B1) is the standard way to avoid a division by zero, and
       eagerly evaluating the untaken branch would produce the very #DIV/0! the
       formula was written to prevent. */
    if (n.name === "IF") {
      const cond = truth(this._evalNode(n.args[0]));
      if (isErr(cond)) return cond;
      if (cond) return this._evalNode(n.args[1]);
      return n.args.length > 2 ? this._evalNode(n.args[2]) : false;
    }

    const evaluated = [];
    for (const a of n.args) {
      if (a.k === "range") {
        const vs = this._rangeValues(a);
        if (isErr(vs)) return vs;
        evaluated.push({ fromRange: true, values: vs });
      } else {
        evaluated.push({ fromRange: false, values: [this._evalNode(a)] });
      }
    }
    return FUNCS[n.name](evaluated);
  }
}

/** True when a display string is one of this engine's error values. */
export const isErrorText = (s) => ERR_SET.has(String(s));
