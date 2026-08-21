/**
 * Reading action items out of meeting notes — as SUGGESTIONS, never as facts.
 *
 * Everything in this file produces candidates. Nothing in this file writes a
 * task. That separation is the whole design: a line of notes is something a
 * person wrote and is therefore true of the meeting; a task extracted from it
 * is something software decided, and software decides wrong. The two must not
 * end up in the same table looking identical, so `source` and `source_ref`
 * follow every promoted candidate into `app.tasks` and the board keeps drawing
 * the difference.
 *
 * Two extractors, and the caller is told which one ran:
 *
 *   `scan`  — rules. Deterministic, offline, and able to say WHY each line
 *             matched. It misses things phrased as prose.
 *   `parse` — a model's reply. Catches the prose, and can invent. Every
 *             candidate it returns is checked against the note text, and one
 *             whose quoted evidence is not actually in the note comes back
 *             `grounded:false` — the single most useful thing to show a person
 *             about to accept a suggestion.
 *
 * Neither one guesses a due date it cannot justify. A phrase this file does not
 * understand becomes no date at all plus the phrase itself, shown to the user,
 * rather than a plausible timestamp nobody can trace.
 *
 * @module @magna/app-tasks/extract
 */

/** The JQL-free half of the app has its own vocabulary. These are the words. */
const MARKER = /^(?:action item|action|ai|todo|to-?do|task|next step|follow[ -]?up)\s*[:\-\u2013]\s*/i;

/* "Sam will send the deck", "Ops team to confirm", "@nadia needs to review".
   A name, then a word that hands responsibility to it.

   The name may run to three words: "Ops team" and "Nadia B" are both how people
   write one, and requiring every word to be capitalised missed the first. The
   regex backtracks out of over-reaching on its own — "Sam will send the deck"
   tries "Sam will send" as the name, finds no handover word after it, and walks
   back to "Sam" + "will".

   The name is captured because it is worth showing; it is NOT written into
   `assignee`, which is a uuid — see `ownerNote` below. */
const OWNED = /^(@?[A-Z][\w.'\u2019-]*(?:\s+[A-Za-z][\w.'\u2019-]*){0,2}|@[a-z][\w.'-]*)\s+(will|to|is going to|should|needs? to|must|has to|agreed to|owns?|takes?|is taking|picks? up)\s+(.{4,})$/;

/* A pronoun is not an owner. "We should write a runbook" is a commitment with
   nobody's name on it, and reporting it as "We is named and given something to
   do" is both wrong and faintly ridiculous. */
const PRONOUN = /^(?:we|i|you|they|it|he|she|the|this|that|these|those|our|us|everyone|someone|somebody|nobody|all|team)$/i;

/* Weaker: a commitment with no owner. Still worth offering, and the UI shows
   it came from a weaker rule. */
const MODAL = /\b(?:we|i|you|they|someone)\s+(?:need to|needs to|should|must|will|have to|has to)\s+(.{4,})/i;

/* A checkbox already ticked is a record of something done, not a request. */
const DONE_BOX = /^\[[xX\u2713]\]\s*/;
const OPEN_BOX = /^\[\s*\]\s*/;

const BULLET = /^\s*(?:[-*\u2022\u2023\u25e6\u2043]|\d+[.)])\s+/;

/** Words that make something urgent, and what that means as a 1-5 priority. */
const PRIORITY_WORDS = [
  [/\b(p0|p1|urgent|asap|critical|blocker|blocking|today)\b/i, 1],
  [/\b(p2|high priority|important|high)\b/i, 2],
  [/\b(p4|low priority|nice to have|when there is time|whenever)\b/i, 4],
  [/\b(p5|someday|backlog|parking lot)\b/i, 5],
];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * A date-only due date, as an instant.
 *
 * A due date with no time is a whole day, and something due "by Friday" is due
 * at the end of Friday rather than at midnight when Friday starts. 17:00 local
 * is the end of a working day and is built in the HOST's timezone deliberately:
 * midnight UTC renders as the previous day for anyone west of Greenwich, which
 * is how a task quietly appears overdue a day early.
 *
 * Exported because Jira's `duedate` is the same shape — a bare YYYY-MM-DD — and
 * one place should decide what a date without a time means.
 */
export function endOfDay(y, m, d) {
  const dt = new Date(y, m - 1, d, 17, 0, 0, 0);
  return isNaN(dt.getTime()) ? null : dt.toISOString();
}

/** "2026-09-03" -> an instant at the end of that day. Anything else -> null. */
export function dayToIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  return m ? endOfDay(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

function atOffset(now, days) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return endOfDay(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** The next occurrence of a weekday, today counting as "today" rather than +7. */
function nextWeekday(now, want) {
  const delta = (want - now.getDay() + 7) % 7;
  return atOffset(now, delta);
}

/**
 * A due date out of free text, plus the phrase that produced it.
 *
 * Returns `{ due, phrase }` where `due` may be null while `phrase` is set —
 * that is the case worth caring about. It means "the note says something about
 * timing and this parser did not understand it", which the review sheet shows
 * so a person can type the date rather than accept a guess.
 */
export function whenOf(text, now) {
  const t = " " + String(text || "") + " ";
  const at = now instanceof Date ? now : new Date();

  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (iso) return { due: endOfDay(+iso[1], +iso[2], +iso[3]), phrase: iso[0] };

  if (/\btomorrow\b/i.test(t)) return { due: atOffset(at, 1), phrase: "tomorrow" };
  if (/\b(today|tonight|eod|end of day|by end of day)\b/i.test(t)) return { due: atOffset(at, 0), phrase: "end of today" };
  if (/\b(eow|end of (?:the )?week)\b/i.test(t)) return { due: nextWeekday(at, 5), phrase: "end of the week" };

  const inDays = /\bin (\d{1,2}) (day|week)s?\b/i.exec(t);
  if (inDays) {
    const n = Number(inDays[1]) * (/week/i.test(inDays[2]) ? 7 : 1);
    return { due: atOffset(at, n), phrase: inDays[0].trim() };
  }

  /* Either a preposition introduces the day, or the word "next" does. Matching
     a bare weekday would turn "Friday's release went out" into a due date. */
  const wd = /\b(?:(?:by|on|before|due|for)\s+(?:next\s+)?|next\s+)(sun|mon|tues?|wed(?:nes)?|thur?s?|fri|sat)[a-z]*\b/i.exec(t);
  if (wd) {
    const idx = DAYS.indexOf(wd[1].slice(0, 3).toLowerCase().replace("tues", "tue").replace("thur", "thu"));
    if (idx >= 0) {
      const base = nextWeekday(at, idx);
      /* "next Friday" is the Friday after this one, which is a real distinction
         in a standup and the reason this is not folded into the branch above. */
      if (/next\s+/i.test(wd[0])) {
        const d = new Date(base);
        d.setDate(d.getDate() + 7);
        return { due: endOfDay(d.getFullYear(), d.getMonth() + 1, d.getDate()), phrase: wd[0].trim() };
      }
      return { due: base, phrase: wd[0].trim() };
    }
  }

  if (/\bnext week\b/i.test(t)) return { due: nextWeekday(at, 1), phrase: "next week" };

  const dm = /\b(\d{1,2})\s*(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(t)
          || /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\s*(?:st|nd|rd|th)?\b/i.exec(t);
  if (dm) {
    const monthFirst = MONTHS.indexOf(String(dm[1]).slice(0, 3).toLowerCase()) >= 0;
    const mon = MONTHS.indexOf(String(monthFirst ? dm[1] : dm[2]).slice(0, 3).toLowerCase()) + 1;
    const day = Number(monthFirst ? dm[2] : dm[1]);
    if (mon > 0 && day >= 1 && day <= 31) {
      /* No year in the text. A month already past means next year — "by 3 Jan"
         said in December is January, not eleven months ago. */
      const year = at.getFullYear() + (mon < at.getMonth() + 1 ? 1 : 0);
      return { due: endOfDay(year, mon, day), phrase: dm[0].trim() };
    }
  }

  /* Timing was mentioned and not understood. Say so rather than dropping it. */
  const vague = /\b(this week|this month|next month|end of (?:the )?month|end of (?:the )?sprint|soon|before the demo|before launch|q[1-4])\b/i.exec(t);
  if (vague) return { due: null, phrase: vague[0].trim() };

  return { due: null, phrase: null };
}

function priorityOf(text) {
  for (const [re, p] of PRIORITY_WORDS) if (re.test(text)) return p;
  return 3;
}

/** Trim the decoration a person types in front of a line. */
function undecorate(line) {
  return String(line).replace(BULLET, "").replace(/^\s*>\s?/, "").trim();
}

/** A literal string, safe to drop into a RegExp. */
function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Sentence case without destroying an acronym, plus a hard length cap. */
function tidy(s) {
  const out = String(s || "").replace(/\s+/g, " ").replace(/^[\s\-\u2013:]+/, "").replace(/[.;,]+$/, "").trim();
  return out.slice(0, 300);
}

/**
 * Where a name goes when there is no user to attach it to.
 *
 * `app.tasks.assignee` is a uuid referencing `auth.users`. "Sam" is not a uuid,
 * and inventing a mapping from a first name in a meeting note to an account
 * would be the exact kind of confident guess this app exists to avoid. So the
 * name is preserved verbatim in the detail, where it is obviously a quotation
 * rather than an assignment the system stands behind.
 */
function ownerNote(owner) {
  return owner ? "Named in the notes as: " + owner.replace(/^@/, "") : "";
}

/**
 * Rules over a note. Returns candidates, ordered as they appear in the text.
 *
 * `key` is positional — "L7" for line 7 — because a candidate has no id: it is
 * a suggestion, and nothing has been saved for an id to belong to. It exists so
 * a caller can talk about one candidate ("L7 and M2 are the same item") before
 * any of them are real.
 */
export function scan(text, now) {
  const at = now instanceof Date ? now : new Date();
  const lines = String(text || "").split(/\r?\n/);
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;

    let line = undecorate(raw);
    if (DONE_BOX.test(line)) continue;              /* already done, not a request */
    const boxed = OPEN_BOX.test(line);
    if (boxed) line = line.replace(OPEN_BOX, "").trim();

    /* A heading is not a task. "Agenda:", "Attendees:", "Decisions" on their
       own line are structure, and offering them as work is how a review sheet
       loses the user's trust in the first ten seconds. */
    if (/^[#=]+\s/.test(raw) || (/^[A-Za-z ]{2,30}:$/.test(line))) continue;
    if (line.length < 8) continue;

    let title = null, owner = "", why = "", weight = 0;

    const marked = MARKER.exec(line);
    if (marked) {
      title = line.slice(marked[0].length);
      why = "the line is labelled " + marked[0].replace(/[\s:\-\u2013]+$/, "").toUpperCase();
      weight = 3;
    } else if (boxed) {
      title = line;
      why = "an unticked checkbox";
      weight = 3;
    } else {
      const owned = OWNED.exec(line);
      if (owned && !PRONOUN.test(owned[1].split(/\s+/)[0])) {
        owner = owned[1];
        title = owned[3];
        why = owner.replace(/^@/, "") + " is named and given something to do";
        weight = 2;
      } else {
        const modal = MODAL.exec(line);
        if (modal) {
          title = modal[1];
          why = "a commitment with no owner named";
          weight = 1;
        }
      }
    }

    if (!title) continue;
    title = tidy(title);
    if (title.length < 5) continue;

    const when = whenOf(line, at);
    /* "Send the deck by Friday" becomes "Send the deck", due Friday. Leaving
       the phrase in both places means every card repeats its own due date, and
       editing the date in the review sheet leaves the title contradicting it. */
    if (when.phrase) {
      const trimmed = tidy(title.replace(
        new RegExp("\\s*(?:by|on|before|due|for)?\\s*" + escapeRe(when.phrase) + "\\s*$", "i"), ""));
      if (trimmed.length >= 5) title = trimmed;
    }
    out.push({
      key: "L" + i,
      title: title.charAt(0).toUpperCase() + title.slice(1),
      detail: ownerNote(owner),
      owner: owner.replace(/^@/, ""),
      priority: priorityOf(line),
      due_at: when.due,
      duePhrase: when.phrase,
      /* The line as the user wrote it. This is what makes a suggestion
         checkable in one glance instead of an assertion to be trusted. */
      evidence: raw.trim(),
      line: i + 1,
      grounded: true,
      confidence: weight >= 3 ? "high" : weight === 2 ? "medium" : "low",
      why,
      how: "rules",
    });
  }
  return out;
}

/**
 * The prompt. Deliberately demands a verbatim quotation for every item.
 *
 * Asking for evidence is not politeness — it is the check. A model that has to
 * quote the line it drew a task from either finds one or produces a quotation
 * that is not in the note, and the second case is detectable, which is the
 * whole point of `parse` below.
 */
export function promptFor(text, now) {
  const at = now instanceof Date ? now : new Date();
  return [
    "Read these meeting notes and list the action items — things somebody is expected to do next.",
    "",
    "Rules:",
    '- Reply with a JSON array only. No prose, no code fences. An empty array is a valid answer.',
    '- Each element: {"title": string, "owner": string, "due": "YYYY-MM-DD" or "", "priority": 1-5, "evidence": string}',
    '- "evidence" MUST be copied verbatim from the notes: the exact line the item came from.',
    "- Do not invent an item that is not supported by a line in the notes.",
    "- Do not invent a due date. Leave it empty unless the notes state or clearly imply one.",
    "- A decision, a status update or a piece of background is NOT an action item.",
    "- priority 1 is urgent, 3 is normal, 5 is someday. Use 3 unless the notes say otherwise.",
    "",
    "Today is " + at.toISOString().slice(0, 10) + ".",
    "",
    "NOTES:",
    String(text || ""),
  ].join("\n");
}

/** Whitespace-insensitive containment, which is how a quotation gets checked. */
function contains(haystack, needle) {
  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  const n = norm(needle);
  return n.length >= 8 && norm(haystack).indexOf(n) >= 0;
}

/**
 * A model's reply, turned into candidates and checked against the note.
 *
 * Two failures are handled rather than thrown: a reply wrapped in a code fence
 * despite being told not to, and an object with the array under some key. Both
 * are the model being unhelpful in a recoverable way. A reply that is not JSON
 * at all IS thrown, because silently returning nothing would look identical to
 * "this note has no action items", and those are opposite facts.
 */
export function parse(raw, noteText, now, label) {
  const at = now instanceof Date ? now : new Date();
  let body = String(raw || "").trim();

  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(body);
  if (fence) body = fence[1].trim();

  let data;
  try {
    data = JSON.parse(body);
  } catch {
    const first = body.indexOf("[");
    const last = body.lastIndexOf("]");
    if (first < 0 || last <= first) {
      throw new Error("The model did not reply with JSON, so nothing could be read from it.");
    }
    try { data = JSON.parse(body.slice(first, last + 1)); }
    catch { throw new Error("The model's reply was not valid JSON, so nothing could be read from it."); }
  }
  if (!Array.isArray(data)) {
    data = (data && Array.isArray(data.items)) ? data.items
         : (data && Array.isArray(data.tasks)) ? data.tasks
         : (data && Array.isArray(data.actions)) ? data.actions
         : null;
    if (!data) throw new Error("The model replied with JSON that was not a list of action items.");
  }

  const out = [];
  for (let i = 0; i < data.length && i < 40; i++) {
    const it = data[i] || {};
    const title = tidy(it.title || it.task || it.action || "");
    if (title.length < 5) continue;
    const evidence = String(it.evidence || it.quote || it.line || "").trim();
    const grounded = contains(noteText, evidence);
    const stated = dayToIso(it.due || it.due_at || it.when || "");
    /* The model's date is preferred, but the note's own phrasing is still
       parsed — so a model that returned no date does not lose one the text
       plainly contains. */
    const fallback = whenOf(evidence || title, at);
    const pr = Number(it.priority);
    out.push({
      key: "M" + i,
      title: title.charAt(0).toUpperCase() + title.slice(1),
      detail: ownerNote(String(it.owner || "").trim()),
      owner: String(it.owner || "").trim(),
      priority: pr >= 1 && pr <= 5 ? Math.round(pr) : priorityOf(evidence || title),
      due_at: stated || fallback.due,
      duePhrase: stated ? String(it.due) : fallback.phrase,
      evidence: evidence || null,
      line: null,
      grounded,
      confidence: grounded ? "medium" : "low",
      why: grounded
        ? "quoted from the notes"
        : "the model did not quote anything that appears in these notes",
      how: label ? "model:" + label : "model",
    });
  }
  return out;
}

/**
 * Merge rule hits and model hits, preferring whichever found it first.
 *
 * Titles are compared loosely because the two extractors phrase the same item
 * differently — "send the deck to finance" and "Send deck to Finance" are one
 * task, and showing both would make the review sheet feel careless.
 */
export function merge(a, b) {
  /* Filler words are dropped before comparing. Without that, "send the revised
     deck to finance" and "send revised deck to finance" are two different
     tasks — which is exactly the pair the two extractors produce for one line. */
  const FILLER = /^(?:the|a|an|to|of|for|our|their|its|and|then|please|just|some)$/;
  const keyOf = (c) => String(c.title).toLowerCase().replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/).filter((w) => w && !FILLER.test(w)).join(" ");
  const out = [];
  for (const c of [...a, ...b]) {
    const k = keyOf(c);
    if (!k) continue;
    /* Equal, or one contains the other. A model asked to list action items
       rewrites the line it read — "Send revised deck to finance" against the
       note's "send the revised deck to finance by Friday" — and showing both
       makes the review sheet look careless. Containment needs 12 characters to
       count, or "review" would swallow "review the RLS policies". */
    const had = out.filter((o) => {
      const ok = keyOf(o);
      return ok === k || (k.length >= 12 && ok.indexOf(k) >= 0) || (ok.length >= 12 && k.indexOf(ok) >= 0);
    })[0];
    if (!had) { out.push(c); continue; }
    /* Keep the one that can point at a line, and record that both agreed — two
       independent methods finding the same item is worth showing, and it is the
       strongest signal the review sheet has. */
    if (!had.evidence && c.evidence) {
      had.title = c.title; had.evidence = c.evidence; had.line = c.line; had.grounded = c.grounded;
    }
    if (had.how !== c.how) {
      had.agreed = true;
      had.why = had.why + "; also found by " + c.how;
      had.confidence = "high";
    }
    if (!had.due_at && c.due_at) { had.due_at = c.due_at; had.duePhrase = c.duePhrase; }
  }
  return out;
}
