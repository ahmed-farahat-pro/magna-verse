/**
 * Connector definitions.
 *
 * Each entry describes a real integration: how it authenticates, which endpoint
 * proves the credentials work, and what to show once they do. There is no entry
 * for a system nothing can reach — the screen this replaces listed ten, six of
 * them showing a green "linked" tick, and admitted at the bottom that no OAuth
 * handshake ever happened and no token was ever stored.
 *
 * Three honest tiers, and the UI shows which tier each one is in:
 *
 *   `verified`   — built and tested against the live service.
 *   `untested`   — the protocol is standard and the code is real, but it needs
 *                  a server on your network to try, so nobody here has run it.
 *   `elsewhere`  — connecting happens in another app, and this row links there
 *                  rather than duplicating the flow.
 *
 * A connector is never marked connected because a form was filled in. It is
 * marked connected because `verify` called the service and the service
 * answered.
 *
 * @module @magna/app-connections/connectors
 */

/** Shared fetch with a timeout, so a wrong host cannot hang the UI. */
async function call(url, opts, timeoutMs) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs || 20000);
  try {
    return await fetch(url, { ...opts, signal: ac.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Read a total count out of a paginated `Link: …rel="last"` header. */
function countFromLink(link) {
  if (!link) return null;
  const m = /[?&]page=(\d+)>;\s*rel="last"/.exec(link);
  return m ? Number(m[1]) : null;
}

const basic = (u, p) => "Basic " + Buffer.from(u + ":" + p).toString("base64");

/** Normalise a host the user typed into an https origin. */
function origin(raw, fallback) {
  const s = String(raw || fallback || "").trim().replace(/\/+$/, "");
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s : "https://" + s;
}

/**
 * Flatten Atlassian Document Format into text.
 *
 * REST v3 returns `description` as a nested ADF document, not a string. Passing
 * it straight into a text field stores "[object Object]", which looks like a
 * bug in whatever displays it rather than in whatever fetched it — so the
 * flattening happens here, next to the API that made it necessary.
 */
function adfText(node, depth) {
  if (node == null || (depth || 0) > 12) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map((n) => adfText(n, (depth || 0) + 1)).join("");
  if (typeof node !== "object") return "";
  if (node.type === "text") return String(node.text || "");
  if (node.type === "hardBreak") return "\n";
  const inner = adfText(node.content, (depth || 0) + 1);
  /* Block-level nodes end a line; inline ones do not, or every word in a
     sentence with a link in it lands on its own row. `listItem` is deliberately
     absent from the list: its child paragraph already ends the line, and
     including it put a blank line between every bullet. */
  const block = ["paragraph", "heading", "blockquote", "codeBlock", "rule"];
  return block.indexOf(node.type) >= 0 ? inner + "\n" : inner;
}

/**
 * Jira's priority names, as a 1-5 rank.
 *
 * Jira lets an admin rename these, so an unrecognised name becomes 3 (normal)
 * rather than being dropped or guessed at from its position in a list.
 */
const JIRA_PRIORITY = {
  highest: 1, blocker: 1, critical: 1, urgent: 1,
  high: 2, major: 2,
  medium: 3, normal: 3,
  low: 4, minor: 4,
  lowest: 5, trivial: 5,
};

/** What "my open work" means, in Jira's own language. */
const MY_OPEN_ISSUES = "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC";

export const CONNECTORS = {

  /* ---------------------------------------------------------------- GitHub */
  github: {
    name: "GitHub", ab: "GH", brand: "#24292F", tier: "verified",
    blurb: "Repositories, issues and pull requests",
    egress: "api.github.com",
    /* A fine-grained or classic PAT rather than an OAuth app: a PAT needs no
       app registration, no callback URL and no client secret, and the user can
       scope and revoke it themselves on a page they already trust. */
    fields: [
      { k: "token", l: "Personal access token", secret: true,
        hint: "github.com → Settings → Developer settings → Tokens. Read-only scopes are enough." },
    ],
    async verify(cfg, secret) {
      const res = await call("https://api.github.com/user", {
        headers: { authorization: "Bearer " + secret, accept: "application/vnd.github+json" },
      });
      if (res.status === 401) throw new Error("GitHub rejected that token.");
      if (res.status === 403) throw new Error("GitHub refused: the token is valid but lacks the needed scope, or you are rate-limited.");
      if (!res.ok) throw new Error("GitHub returned HTTP " + res.status + ".");
      const me = await res.json();
      return { account: me.login, name: me.name || me.login };
    },
    async probe(cfg, secret) {
      const res = await call("https://api.github.com/user/repos?per_page=1&affiliation=owner,collaborator,organization_member", {
        headers: { authorization: "Bearer " + secret, accept: "application/vnd.github+json" },
      });
      if (!res.ok) return {};
      const n = countFromLink(res.headers.get("link"));
      const scopes = res.headers.get("x-oauth-scopes");
      return {
        detail: (n != null ? n + " repositories" : "connected") + (scopes ? " · scopes: " + scopes : ""),
      };
    },
    /** Repositories this token can reach, most recently pushed first. */
    async repos(cfg, secret) {
      const res = await call(
        "https://api.github.com/user/repos?per_page=100&sort=pushed" +
        "&affiliation=owner,collaborator,organization_member",
        { headers: { authorization: "Bearer " + secret, accept: "application/vnd.github+json" } },
      );
      if (!res.ok) throw new Error("GitHub returned HTTP " + res.status + " listing repositories.");
      const list = await res.json();
      return (Array.isArray(list) ? list : []).map((r) => ({
        id: String(r.id),
        name: r.name,
        full: r.full_name,
        /* clone_url, not ssh_url: the Code app only accepts https, and only
           without credentials embedded. */
        url: r.clone_url,
        private: !!r.private,
        updated: r.pushed_at || null,
        description: r.description || "",
      }));
    },
  },

  /* ---------------------------------------------------------------- GitLab */
  gitlab: {
    name: "GitLab", ab: "GL", brand: "#E24329", tier: "verified",
    blurb: "Projects, issues and merge requests · works with self-managed",
    egress: "gitlab.com or your instance",
    fields: [
      { k: "host", l: "Instance URL", d: "https://gitlab.com",
        hint: "Your own server if it is self-managed — nothing leaves your network in that case." },
      { k: "token", l: "Personal access token", secret: true,
        hint: "Profile → Access tokens. `read_api` is enough to browse." },
    ],
    /**
     * Two calls, because one cannot tell the difference that matters.
     *
     * `/api/v4/user` needs `read_user` or `api`. A token created to clone with —
     * `read_repository`, the scope the GitLab UI nudges you toward — gets 401
     * there, and reporting "GitLab rejected that token" for a token that works
     * perfectly is the most misleading thing this screen could say. So a refusal
     * on the identity call is followed by a projects call: if THAT works, the
     * token is good and only the scope is narrow, and we say exactly that.
     *
     * A 403 is kept distinct from a 401 too. GitLab uses 403 for a token whose
     * scopes are insufficient and 401 for one it does not recognise at all, and
     * those need different things from the reader.
     */
    async verify(cfg, secret) {
      const base = origin(cfg.host, "https://gitlab.com");
      const head = { headers: { "PRIVATE-TOKEN": secret } };

      const res = await call(base + "/api/v4/user", head);
      if (res.ok) {
        const me = await res.json();
        return { account: me.username, name: me.name || me.username };
      }

      if (res.status === 401 || res.status === 403) {
        /* Can it see projects? Then the credential is valid and this is a scope
           question, not a bad token. */
        const proj = await call(base + "/api/v4/projects?membership=true&per_page=1", head);
        if (proj.ok) {
          return {
            account: "(token has repository access only)",
            name: "Connected with a narrow token",
            note: "This token can reach your projects but not your profile — it is missing " +
                  "`read_user` or `read_api`. Cloning and browsing repositories work; the " +
                  "account name cannot be shown. Add `read_api` if you want it.",
          };
        }
        throw new Error(
          res.status === 403
            ? "GitLab accepted the token but its scopes do not allow this. Add `read_api` " +
              "(or `read_user`) to the token, or create a new one with it."
            : "GitLab did not recognise that token. Check it was copied whole, has not " +
              "expired, and belongs to " + base.replace(/^https?:\/\//, "") + ".",
        );
      }
      throw new Error("GitLab returned HTTP " + res.status + " from " + base + ".");
    },

    /**
     * The projects this token can reach, newest activity first.
     *
     * `membership=true` rather than `owned=true`: a repository you were added to
     * is one you want to open, and asking only for the ones you own quietly
     * hides most of a team's work.
     */
    async repos(cfg, secret) {
      const base = origin(cfg.host, "https://gitlab.com");
      const res = await call(
        base + "/api/v4/projects?membership=true&per_page=100&order_by=last_activity_at",
        { headers: { "PRIVATE-TOKEN": secret } },
      );
      if (!res.ok) throw new Error("GitLab returned HTTP " + res.status + " listing projects.");
      const list = await res.json();
      return (Array.isArray(list) ? list : []).map((p) => ({
        id: String(p.id),
        name: p.name,
        full: p.path_with_namespace,
        /* http_url_to_repo is the clone URL WITHOUT credentials in it, which is
           the only form the Code app's validator accepts. */
        url: p.http_url_to_repo,
        private: p.visibility !== "public",
        updated: p.last_activity_at || null,
        description: p.description || "",
      }));
    },
    async probe(cfg, secret) {
      const base = origin(cfg.host, "https://gitlab.com");
      const res = await call(base + "/api/v4/projects?membership=true&per_page=1", { headers: { "PRIVATE-TOKEN": secret } });
      if (!res.ok) return {};
      const n = res.headers.get("x-total");
      return { detail: (n ? n + " projects" : "connected") + " · " + base.replace(/^https?:\/\//, "") };
    },
  },

  /* ------------------------------------------------- Jira & Confluence ---- */
  atlassian: {
    name: "Jira & Confluence", ab: "AT", brand: "#0052CC", tier: "verified",
    blurb: "Issues, boards, pages and spaces",
    egress: "your-site.atlassian.net",
    /* One connector for both: they share a site, an account and an API token,
       and splitting them would mean asking for the same credential twice. */
    fields: [
      { k: "site", l: "Site URL", d: "", hint: "e.g. magna.atlassian.net" },
      { k: "email", l: "Account email", d: "" },
      { k: "token", l: "API token", secret: true,
        hint: "id.atlassian.com → Security → API tokens." },
    ],
    async verify(cfg, secret) {
      const base = origin(cfg.site);
      if (!base) throw new Error("Give the Atlassian site URL first.");
      if (!cfg.email) throw new Error("Atlassian needs the account email as well as the token.");
      const res = await call(base + "/rest/api/3/myself", {
        headers: { authorization: basic(cfg.email, secret), accept: "application/json" },
      });
      if (res.status === 401) throw new Error("Atlassian rejected that email and token pair.");
      if (res.status === 404) throw new Error("No Jira found at " + base + " — check the site URL.");
      if (!res.ok) throw new Error("Atlassian returned HTTP " + res.status + ".");
      const me = await res.json();
      return { account: me.emailAddress || cfg.email, name: me.displayName || cfg.email };
    },
    async probe(cfg, secret) {
      const base = origin(cfg.site);
      const auth = { authorization: basic(cfg.email, secret), accept: "application/json" };
      let projects = null, spaces = null;
      try {
        const p = await call(base + "/rest/api/3/project/search?maxResults=1", { headers: auth });
        if (p.ok) projects = (await p.json()).total;
      } catch { /* Jira may be absent on a Confluence-only site */ }
      try {
        const s = await call(base + "/wiki/api/v2/spaces?limit=1", { headers: auth });
        if (s.ok) spaces = ((await s.json()).results || []).length ? "yes" : null;
      } catch { /* Confluence may be absent */ }
      const bits = [];
      if (projects != null) bits.push(projects + " Jira projects");
      if (spaces) bits.push("Confluence present");
      return { detail: bits.join(" · ") || "connected" };
    },

    /**
     * The issues assigned to whoever this token belongs to, still unresolved.
     *
     * Shaped after `repos` above and for the same reason: the app that wants
     * the data — Tasks — should never hold the credential, so it asks for "my
     * issues" and the token is resolved here, by ref, out of the credential
     * store. The return is a NORMALISED issue, not Jira's JSON: this file knows
     * what Jira means and the Tasks app knows what a task row is, and neither
     * should have to learn the other's vocabulary.
     *
     * `currentUser()` rather than an email in the JQL. The token identifies the
     * account, so Jira already knows who is asking, and hard-coding an address
     * would silently return the wrong person's work after a rename.
     *
     * Two endpoints are tried in order. `/rest/api/3/search/jql` is the current
     * one; the older `/rest/api/3/search` was deprecated and then removed from
     * Jira Cloud, but it is still what Data Center and older self-managed sites
     * serve. Asking for the new one first and falling back on 404/410 covers
     * both without asking the user which flavour of Jira they run — a question
     * most people cannot answer about their own instance.
     */
    async issues(cfg, secret, opts) {
      const base = origin(cfg.site);
      if (!base) throw new Error("Give the Atlassian site URL first.");
      const auth = { authorization: basic(cfg.email, secret), accept: "application/json" };
      const jql = String((opts && opts.jql) || MY_OPEN_ISSUES);
      const fields = "summary,description,duedate,priority,status,updated,project,issuetype";
      const query = "?jql=" + encodeURIComponent(jql) +
                    "&maxResults=" + Math.min(Number(opts && opts.limit) || 100, 100) +
                    "&fields=" + fields;

      let res = await call(base + "/rest/api/3/search/jql" + query, { headers: auth });
      if (res.status === 404 || res.status === 410) {
        res = await call(base + "/rest/api/3/search" + query, { headers: auth });
      }
      if (res.status === 401) throw new Error("Jira rejected the stored token. Reconnect Jira in Connections.");
      if (res.status === 403) throw new Error("Jira accepted the token but refused the search — the account may not have Browse Projects permission.");
      if (res.status === 400) {
        /* Jira puts the real reason in the body and a 400 in the status. A bad
           JQL and a missing field are both 400 and need different fixes. */
        let why = "";
        try { const b = await res.json(); why = (b.errorMessages || [])[0] || ""; } catch { /* not JSON */ }
        throw new Error("Jira rejected the query" + (why ? ": " + why : "."));
      }
      if (res.status === 404) throw new Error("No Jira found at " + base + " — this may be a Confluence-only site.");
      if (!res.ok) throw new Error("Jira returned HTTP " + res.status + " searching for issues.");

      const body = await res.json();
      const list = Array.isArray(body.issues) ? body.issues : [];
      const host = base.replace(/^https?:\/\//, "");

      return {
        jql,
        host,
        /* What the server said it had, when it says. `total` is absent from the
           newer endpoint's reply by design, so this is null rather than a
           number invented from the page length. */
        total: typeof body.total === "number" ? body.total : null,
        truncated: !!body.nextPageToken || (typeof body.total === "number" && body.total > list.length),
        issues: list.map((it) => {
          const f = it.fields || {};
          const cat = ((f.status || {}).statusCategory || {}).key || "";
          const statusName = String((f.status || {}).name || "");
          const prName = String((f.priority || {}).name || "").toLowerCase();
          return {
            /* The site is part of the identity. Two Jira sites can both own a
               "PLAT-14", and a task table keyed on the bare key would have them
               overwrite each other on the next sync. */
            id: "jira:" + host.toLowerCase() + ":" + it.key,
            key: it.key,
            title: String(f.summary || it.key),
            detail: adfText(f.description).replace(/\n{3,}/g, "\n\n").trim(),
            url: base + "/browse/" + it.key,
            /* Three facts about state, because they answer different questions:
               the board needs a column, the card needs Jira's own word for it. */
            status: cat === "done" ? "done"
                  : /block/i.test(statusName) ? "blocked"
                  : cat === "indeterminate" ? "doing"
                  : "open",
            statusName,
            priority: JIRA_PRIORITY[prName] || 3,
            priorityName: String((f.priority || {}).name || ""),
            /* A bare YYYY-MM-DD. Left as Jira wrote it — the importing app
               decides what a date with no time means, so that decision is made
               in one place rather than two. */
            due: f.duedate || null,
            updated: f.updated || null,
            project: ((f.project || {}).key) || "",
            type: ((f.issuetype || {}).name) || "",
          };
        }),
      };
    },
  },

  /* ------------------------------------------------------------ ServiceNow */
  servicenow: {
    name: "ServiceNow", ab: "SN", brand: "#62D84E", tier: "untested",
    blurb: "Incidents, changes and CMDB records",
    egress: "your-instance.service-now.com",
    fields: [
      { k: "instance", l: "Instance", d: "", hint: "e.g. magna.service-now.com" },
      { k: "user", l: "Username", d: "" },
      { k: "password", l: "Password", secret: true },
    ],
    async verify(cfg, secret) {
      const base = origin(cfg.instance);
      if (!base) throw new Error("Give the ServiceNow instance first.");
      const res = await call(base + "/api/now/table/sys_user?sysparm_limit=1", {
        headers: { authorization: basic(cfg.user, secret), accept: "application/json" },
      });
      if (res.status === 401) throw new Error("ServiceNow rejected those credentials.");
      if (!res.ok) throw new Error("ServiceNow returned HTTP " + res.status + ".");
      return { account: cfg.user, name: cfg.user };
    },
    async probe(cfg, secret) {
      const base = origin(cfg.instance);
      const res = await call(base + "/api/now/table/incident?sysparm_limit=1&sysparm_query=active=true", {
        headers: { authorization: basic(cfg.user, secret), accept: "application/json" },
      });
      if (!res.ok) return {};
      const n = res.headers.get("x-total-count");
      return { detail: n ? n + " active incidents" : "connected" };
    },
  },

  /* ----------------------------------------------------- generic REST/OData
     SAP S/4HANA and Primavera P6 both expose OData or REST behind a corporate
     gateway. There is no public instance to build against, so rather than
     inventing a vendor-shaped connector that has never spoken to the vendor,
     this is one honest generic: you give the endpoint and the credentials, and
     it calls exactly what you tell it to. */
  odata: {
    name: "SAP, Primavera or any REST endpoint", ab: "EP", brand: "#0FAAFF", tier: "untested",
    blurb: "A generic connector for an OData or REST service on your network",
    egress: "whatever endpoint you give it",
    fields: [
      { k: "label", l: "Name it", d: "", hint: "e.g. SAP S/4HANA, Primavera P6" },
      { k: "base", l: "Base URL", d: "", hint: "e.g. https://sap.internal/sap/opu/odata/sap/API_PURCHASEORDER_PROCESS_SRV" },
      { k: "probe", l: "Test path", d: "/", hint: "A cheap GET that proves the credentials work." },
      { k: "user", l: "Username", d: "" },
      { k: "password", l: "Password or token", secret: true },
    ],
    async verify(cfg, secret) {
      const base = origin(cfg.base);
      if (!base) throw new Error("Give the base URL first.");
      const res = await call(base + (cfg.probe || "/"), {
        headers: {
          ...(cfg.user ? { authorization: basic(cfg.user, secret) } : { authorization: "Bearer " + secret }),
          accept: "application/json",
        },
      });
      if (res.status === 401 || res.status === 403) throw new Error("The endpoint rejected those credentials (HTTP " + res.status + ").");
      if (!res.ok) throw new Error("The endpoint returned HTTP " + res.status + ".");
      return { account: cfg.user || "token", name: cfg.label || base };
    },
    async probe(cfg) {
      return { detail: (cfg.label || "endpoint") + " · " + origin(cfg.base).replace(/^https?:\/\//, "") };
    },
  },

  /* --------------------------------------------------------- Microsoft 365
     Not duplicated here. Signing in happens in Mail, where the device-code
     flow and the token refresh already live; a second copy would mean two
     token stores for one account. This row reports that connection and sends
     you to the app that owns it. */
  microsoft: {
    name: "Microsoft 365", ab: "MS", brand: "#0078D4", tier: "elsewhere",
    blurb: "Outlook mail today. SharePoint and Teams need extra Graph scopes.",
    egress: "graph.microsoft.com",
    connectIn: { appId: "mail", label: "Connect in Mail" },
    fields: [],
  },
};

/** Everything the browser needs to draw a card, minus the executable half. */
export function describe(id) {
  const c = CONNECTORS[id];
  if (!c) return null;
  /* Every function, not a named few. The old form listed `verify` and `probe`
     by hand, so each new capability — `repos`, now `issues` — quietly joined
     the object handed to the browser. They vanish in JSON either way, which is
     precisely why nobody would notice the day one of them did not. */
  const out = { id };
  for (const k of Object.keys(c)) if (typeof c[k] !== "function") out[k] = c[k];
  /* What it CAN do is still worth saying — as data, so a caller can offer the
     right button without holding the code behind it. */
  out.can = { repos: typeof c.repos === "function", issues: typeof c.issues === "function" };
  return out;
}

export const IDS = Object.keys(CONNECTORS);
