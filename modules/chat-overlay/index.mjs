// Chat overlay — module of Curiosa.
//
// The chat of the channel, in OBS (a browser source of any size) and, when the person turns it on, on a public page for phones. ONE display engine (engine.mjs).
// The messages come from the Twitch bot (topics chat.message, chat.remove, chat.clear, twitch-bot 1.26.0): the page asks this module every ~1.5 s, removals apply live.
// Nothing about the chat is written to the database or to a journal; the chat is shown as text only. Contract and limits: README.md.
const V = new URL(import.meta.url).search; // same "version" for the files next to this one: never old code in memory after an update
const F = await import(`./feed.mjs${V}`);
const E = await import(`./engine.mjs${V}`);
const S = await import(`./state.mjs${V}`);
const A = await import(`./admin.mjs${V}`);

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const readOnly = (request) => request.method === "GET" || request.method === "HEAD";
const notAllowed = () => new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD", ...NO_STORE } });
const notFound = () => new Response("Not found", { status: 404, headers: NO_STORE });
const tooMany = () => new Response("Too many requests", { status: 429, headers: { "Retry-After": "30", ...NO_STORE } });

// A page cannot hammer the site: a bounded count per visitor (an opaque fingerprint from the core, never the address) and per minute.
const hits = new Map();
function limited(request, ctx, bucket, max, now = Date.now()) {
  const who = typeof ctx.api.visitor?.fingerprint === "function" ? ctx.api.visitor.fingerprint(request, bucket) : "all";
  const key = `${ctx.instance.key}|${bucket}|${who}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.delete(key); hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) { if (hits.size <= 4000) break; if (!v.some((t) => now - t < 60_000) || hits.size > 4500) hits.delete(k); }
  return recent.length > max;
}
export const resetLimits = () => hits.clear();

const lang = (ctx) => encodeURIComponent(ctx.locale);

export default {
  routes: {
    // What a page reads: the OBS source (with its secret `k`) or the phone page (`pub=1`, only while it is on). Tiny, never cached; the module writes nothing of it to its logs (a server or proxy in front may still log the address).
    async feed(request, ctx) {
      if (!readOnly(request)) return notAllowed();
      const q = new URL(request.url).searchParams;
      const c = await S.config(ctx);
      const allowed = q.get("pub") === "1" ? c.public : S.secretMatches(c, q.get("k") ?? "");
      if (!allowed) return notFound();
      if (limited(request, ctx, "feed", 150)) return tooMany();
      const snap = await F.snapshot(ctx);
      const since = Number(q.get("since"));
      return new Response(request.method === "HEAD" ? null : JSON.stringify(F.answerFor(snap, since)), { headers: { "content-type": "application/json; charset=utf-8", ...NO_STORE } });
    },

    // The public page for phones: the same display, full screen, light or dark depending on the phone. Off by default; 404 while off.
    async chat(request, ctx) {
      if (!readOnly(request)) return notAllowed();
      const c = await S.config(ctx);
      if (!c.public) return notFound();
      if (limited(request, ctx, "page", 30)) return tooMany();
      const html = await A.publicPage(ctx, new URL(request.url).searchParams); // the same arguments as the OBS address (never `k`)
      return new Response(request.method === "HEAD" ? null : html.body, {
        headers: {
          "content-type": "text/html; charset=utf-8", ...NO_STORE, "x-robots-tag": "noindex, nofollow", "x-frame-options": "DENY",
          "content-security-policy": `default-src 'none'; script-src 'nonce-${html.nonce}'; style-src 'nonce-${html.nonce}'; img-src https://${F.EMOTE_HOST}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        },
      });
    },
  },

  // THE OBS SOURCE: /overlays/<key>?k=<secret>&<arguments of the look> (engine.mjs, ARGS). Any size: the page follows the size of the source, live. A wrong or missing
  // secret: an empty page. `demo=1`: sample messages, nothing read, no secret needed. An address of 1.0 (`size=`, `w=`, `h=`) still works: without `n`, its old size gives the number of messages of 1.0 (engine.mjs, OLD_SIZE_LINES).
  async overlay(ctx, { query }) {
    const c = await S.config(ctx);
    const k = query?.get?.("k") ?? "";
    const demo = query?.get?.("demo") === "1"; // sample messages only, nothing read: no secret needed (the administration preview never carries it)
    if (!demo && !S.secretMatches(c, k)) return { title: ctx.t("overlayTitle"), css: E.OVERLAY_CSS, html: "<div></div>" }; // a wrong or missing secret: an empty, transparent page (nothing read, nothing said)
    const feed = demo ? null : `/m/${ctx.instance.key}/feed?k=${encodeURIComponent(k)}&lang=${lang(ctx)}`;
    const cfg = E.configOf(ctx, { look: E.lookOfAddress(query), feed, demo: demo ? E.demoMessages(ctx) : null, demoLoop: demo });
    return {
      title: ctx.t("overlayTitle"),
      css: E.OVERLAY_CSS,
      html: `<div id="ch-root"></div><script type="application/json" id="ch-cfg">${E.safeJson(cfg)}</script>`,
      script: E.PAGE_SCRIPT,
    };
  },

  adminPanel: (ctx, o) => A.panel(ctx, o),
  adminActions: A.actions,

  hooks: {
    // The secret address exists from the start (made here, on the server; nothing is called outside).
    async onInstanceCreate(ctx) { if (!(await S.config(ctx, { fresh: true })).secretHash) await S.newSecret(ctx); },
    async onInstanceDelete(ctx) { await ctx.api.secrets?.remove?.(S.SECRET_NAME); F.forget(ctx.instance.key); S.forgetConfig(ctx.instance.key); },
  },
};
