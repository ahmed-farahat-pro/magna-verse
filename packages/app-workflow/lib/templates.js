/**
 * Four shapes that cover most of what people actually build.
 *
 * The empty canvas said "Drag a node from the left to start", next to a list of
 * 136 things. That is a reasonable instruction and a useless one: it tells you
 * the mechanic and not the shape, and the shape is the part that is hard. Every
 * workflow anybody had built by hand was one of about four skeletons with the
 * parameters changed.
 *
 * These are those skeletons, and they are checked against the live catalogue
 * before being offered. A template that needs Docs is not shown on a deployment
 * without Docs — it is shown greyed out with the reason, because "why can I not
 * see the one from the screenshot" is a worse question than "Docs is not
 * installed".
 *
 * Every template lands with real parameters filled in, and none of them runs by
 * itself: they arrive on the canvas as an unsaved draft with a manual trigger
 * (or, where a schedule is the point, with the schedule node present but the
 * workflow's trigger still unset — enabling that is a separate, deliberate act
 * behind the capability grant).
 *
 * @module @magna/app-workflow/templates
 */

/* Fixed positions. A template is a known shape, so its layout is authored
   rather than computed — the auto-layout is for graphs nobody drew by hand. */
const COL = 300;
const X0 = 80;
const Y0 = 140;

const at = (col, row) => ({ x: X0 + col * COL, y: Y0 + (row || 0) * 150 });

/**
 * The catalogue, as authored. `requires` is checked against the live palette;
 * everything else is only read once a template is actually chosen.
 */
const TEMPLATES = [
  {
    id: "ask-and-save",
    name: "Ask a model, keep the answer",
    blurb: "One prompt, one document. The shortest useful workflow, and the best " +
           "place to see how a value moves from one node to the next.",
    requires: ["trig.manual", "ai.prompt", "app.docs.save"],
    build: () => ({
      nodes: [
        { id: "start", type: "trig.manual", ...at(0), data: {} },
        { id: "ask", type: "ai.prompt", ...at(1), data: {
          prompt: "Write a short status update about the following:\n\n{{main}}",
          format: "text",
        } },
        { id: "save", type: "app.docs.save", ...at(2), data: {
          target: "", title: "Status update", body: "{{main}}", mode: "replace",
        } },
      ],
      edges: [
        { from: "start", fromPort: "main", to: "ask", toPort: "main" },
        { from: "ask", fromPort: "main", to: "save", toPort: "main" },
      ],
    }),
  },

  {
    id: "morning-digest",
    name: "Every weekday morning, digest a folder",
    blurb: "Lists a directory, asks a model what changed, and files the answer. " +
           "The schedule node is here — turning it on is a separate step, behind the grant.",
    requires: ["trig.cron", "sys.list", "ai.prompt", "app.docs.save"],
    build: () => ({
      nodes: [
        { id: "daily", type: "trig.cron", ...at(0), data: { cron: "0 6 * * 1-5", tz: "Asia/Riyadh" } },
        { id: "files", type: "sys.list", ...at(1), data: { path: "", limit: 200 } },
        { id: "digest", type: "ai.prompt", ...at(2), data: {
          prompt: "Here is a directory listing. In five bullets, say what stands out " +
                  "and what looks stale.\n\n{{main}}",
          format: "text",
        } },
        { id: "file", type: "app.docs.save", ...at(3), data: {
          target: "", title: "Morning digest", body: "{{main}}", mode: "replace",
        } },
      ],
      edges: [
        { from: "daily", fromPort: "main", to: "files", toPort: "main" },
        { from: "files", fromPort: "main", to: "digest", toPort: "main" },
        { from: "digest", fromPort: "main", to: "file", toPort: "main" },
      ],
    }),
  },

  {
    id: "fetch-extract-write",
    name: "Fetch a page, pull out what matters, write a file",
    blurb: "An HTTP request, a model asked for JSON, and a file on disk. " +
           "Two of these three steps ask before they run.",
    requires: ["trig.manual", "sys.http", "ai.prompt", "sys.write"],
    build: () => ({
      nodes: [
        { id: "start", type: "trig.manual", ...at(0), data: {} },
        { id: "get", type: "sys.http", ...at(1), data: {
          url: "", method: "GET", headers: "{}", body: "", timeout: 30,
        } },
        { id: "extract", type: "ai.prompt", ...at(2), data: {
          prompt: "Extract the title, the date and a two-sentence summary from this " +
                  "response. Reply as JSON.\n\n{{main.body}}",
          format: "json",
        } },
        { id: "write", type: "sys.write", ...at(3), data: {
          path: "", content: "{{main}}", mode: "fail",
        } },
      ],
      edges: [
        { from: "start", fromPort: "main", to: "get", toPort: "main" },
        { from: "get", fromPort: "main", to: "extract", toPort: "main" },
        { from: "extract", fromPort: "main", to: "write", toPort: "main" },
      ],
    }),
  },

  {
    id: "check-and-branch",
    name: "Check something, and only act if it looks wrong",
    blurb: "Runs a command, tests the output, and records only the failures. " +
           "The shape to copy whenever the answer is usually 'nothing to do'.",
    requires: ["trig.cron", "sys.bash", "logic.if", "app.docs.save"],
    build: () => ({
      nodes: [
        { id: "hourly", type: "trig.cron", ...at(0), data: { cron: "0 * * * *", tz: "Asia/Riyadh" } },
        { id: "check", type: "sys.bash", ...at(1), data: {
          command: "df -h /", cwd: "", timeout: 60,
        } },
        { id: "bad", type: "logic.if", ...at(2), data: {
          left: "{{main.code}}", op: "not equals", right: "0",
        } },
        { id: "record", type: "app.docs.save", ...at(3), data: {
          target: "", title: "Check failed", body: "{{main.stdout}}\n{{main.stderr}}", mode: "append",
        } },
      ],
      edges: [
        { from: "hourly", fromPort: "main", to: "check", toPort: "main" },
        { from: "check", fromPort: "main", to: "bad", toPort: "main" },
        /* The `true` port only. Nothing is wired to `false`, which is the whole
           point of the shape: the quiet path does nothing at all. */
        { from: "bad", fromPort: "true", to: "record", toPort: "main" },
      ],
    }),
  },
];

/**
 * The templates, each marked with whether this machine can actually build it.
 *
 * @param cat the live palette.
 * @returns one row per template, `missing` naming the node types it lacks.
 */
export function listTemplates(cat) {
  return TEMPLATES.map((t) => {
    const missing = t.requires.filter((type) => !cat[type] || cat[type].unavailable);
    return {
      id: t.id,
      name: t.name,
      blurb: t.blurb,
      steps: t.requires.map((type) => (cat[type] ? cat[type].name : type)),
      available: missing.length === 0,
      missing,
    };
  });
}

/**
 * Instantiate one template.
 *
 * Ids are freshened per instantiation so a template can be dropped onto a
 * canvas that already holds one, and edges are rewritten to match. The
 * definition that comes out is the same shape the browser sends to `save`, so
 * nothing here knows about the picture.
 *
 * @throws if the template does not exist or the catalogue cannot build it.
 */
export function buildTemplate(id, cat) {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error('workflow: no template "' + id + '"');
  const missing = t.requires.filter((type) => !cat[type] || cat[type].unavailable);
  if (missing.length) {
    throw new Error(
      'The "' + t.name + '" template needs ' + missing.join(", ") +
      ", which this deployment does not have.",
    );
  }

  const shape = t.build();
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const idOf = new Map(shape.nodes.map((n) => [n.id, n.id + "-" + stamp]));

  return {
    name: t.name,
    nodes: shape.nodes.map((n) => {
      const def = cat[n.type];
      /* Authored data first, then any declared default the template did not
         mention. A template should not have to restate every default, and it
         must not be able to leave a field the palette says has one empty. */
      const data = {};
      for (const f of def.params || []) if (f.d !== undefined && f.d !== "") data[f.k] = f.d;
      Object.assign(data, n.data || {});
      return { id: idOf.get(n.id), type: n.type, x: n.x, y: n.y, data };
    }),
    edges: shape.edges.map((e, i) => ({
      id: "e-" + stamp + "-" + i,
      from: idOf.get(e.from), fromPort: e.fromPort || "main",
      to: idOf.get(e.to), toPort: e.toPort || "main",
    })),
  };
}
