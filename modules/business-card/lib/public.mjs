// The public side of a card: the page /card/<address> and the picture served at /m/<key>/file/<address>.
//
// WHAT IS PUBLIC: the PUBLISHED picture of a published card (data.mjs: only an administration action writes it), the words that were on the card when it was published
// (alternative text built HERE from them), the address of the site and its logo (already public). Never an e-mail, a phone number or anything taken from the account.
//
// THE 404: ONE function, `notFound()`, answers a badly formed address, an unknown one, a card that is not published and a card whose owner is gone. The work done before the
// answer is the same in the four cases (the card is read, then the owner, then the pictures; a made-up address reads a made-up row), so neither the answer nor its time says which.
//
// THE LIMIT: the picture route knows who asks (`ctx.api.visitor.fingerprint(request)`). It uses the limiter of the core (`ctx.api.rateLimit`: its state is the core's, a GET of this module
// writes nothing to its own storage, which the conformance kit requires): the limiter blocks a key after 5 failures in a row, so a visitor gets SIX keys (steps of 5): 30 unknown addresses
// are answered 404, then `429` with `Retry-After` (the core's first tier: 1 hour) for the unknown addresses of that visitor. A card that exists is never refused, and is not counted.
// A PAGE of the site is not given the request by the core (`page(ctx, { segments })`), so nothing can be counted there: the page answers the same 404, unmetered. The address is a
// readable part and 6 random signs (30 bits), so guessing one needs its readable part first.
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { isSlug } = await import(`./schema.mjs${v}`);
const { getCard, getImages } = await import(`./data.mjs${v}`);
const { personExists } = await import(`./access.mjs${v}`);
const { altText } = await import(`./png.mjs${v}`);

export const LIMIT_SCOPE = "card-unknown";
export const LIMIT_STEPS = 6; // keys per visitor; the limiter of the core blocks a key after 5 failures in a row: 6 x 5 = 30 unknown addresses

const PROBE = "probe-card-aaaaaa"; // what a badly formed address reads, so that it does the same reads as a good one
const PROBE_OWNER = "probe-owner";
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The ONE "not found". `kind` "page": the result a page of the site returns; "route": the response of the picture route. Nothing in it depends on why. */
export function notFound(kind = "page", ctx) {
  if (kind === "page") return { notFound: true };
  return new Response(ctx.t("public.notFound"), { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

/** The answer to a visitor who asks for too many unknown addresses: neutral, the same whatever was asked. */
function slowDown(ctx, seconds) {
  return new Response(ctx.t("public.slowDown"), { status: 429, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Retry-After": String(seconds) } });
}

/**
 * Counts one unknown address for this visitor. Returns 0 when it is counted (the answer is the 404), or the seconds to wait when the visitor has used its 30.
 * The same reads and the same count whatever made the address unknown.
 */
async function countUnknown(ctx, who) {
  let wait = Infinity;
  for (let step = 0; step < LIMIT_STEPS; step++) {
    const key = `${who}:${step}`;
    const gate = await ctx.api.rateLimit.check(LIMIT_SCOPE, key);
    if (gate.allowed) { await ctx.api.rateLimit.fail(LIMIT_SCOPE, key); return 0; }
    wait = Math.min(wait, Number(gate.retryAfterSec) || 1);
  }
  return Math.max(1, wait);
}

/** The public card behind an address: { card, pub } (pub = the published picture and words) or null. The same reads whatever the address is. */
export async function resolvePublic(ctx, raw) {
  const good = typeof raw === "string" && isSlug(raw);
  const id = good ? raw : PROBE;
  const found = await getCard(ctx, id);
  const owner = await personExists(ctx, found ? found.card.owner : PROBE_OWNER);
  const images = await getImages(ctx, id);
  const pub = images?.row?.published;
  const shown = good && found && found.card.published === true && owner && pub && typeof pub.front === "string" && B64.test(pub.front);
  return shown ? { card: found.card, pub } : null;
}

/** Width and height written in the header of a PNG kept as base64 (the first 33 bytes), or null. */
function sizeOf(b64) {
  const head = Buffer.from(b64.slice(0, 48), "base64");
  return head.length >= 24 && head.toString("latin1", 12, 16) === "IHDR" ? { w: head.readUInt32BE(16), h: head.readUInt32BE(20) } : null;
}

const STYLE = `<style>
.cp{display:grid;gap:1rem;justify-items:center;max-width:56rem;margin-inline:auto}.cp>*{min-width:0}.cp p,.cp figure{margin:0}.cp [hidden]{display:none!important}
.cp-card{display:block;width:100%;height:auto;border:1px solid var(--v-line,#888);border-radius:.4rem;background:#fff}
.cp-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem 1rem}
.cp-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:.5rem 1.1rem;border-radius:var(--sk-radius-button,.6rem);border:1px solid var(--v-line,currentColor);background:transparent;color:inherit;font:inherit;text-decoration:none;cursor:pointer}
.cp-btn-main{background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.cp-btn:disabled{opacity:.6;cursor:default}.cp-btn[aria-busy="true"]{cursor:progress}
.cp-btn:focus-visible{outline:3px solid var(--v-accent,#e8a23b);outline-offset:2px}
.cp-status{min-height:1.5em;text-align:center}.cp-status.cp-bad{border-left:4px solid var(--v-danger,var(--v-warning,var(--v-accent)));padding-left:.75rem}
</style>`;

/** The page /card/<address>: the published picture, two downloads. Not found for anything that is not public. */
export async function publicPage(ctx, raw) {
  const hit = await resolvePublic(ctx, raw);
  if (!hit) return notFound("page");
  const { card, pub } = hit;
  const alt = altText({ name: pub.name, role: pub.role, phrase: pub.phrase }, ctx.locale);
  const src = `/m/${ctx.instance.key}/file/${card.slug}?v=${Number(pub.at) || 0}`;
  const size = sizeOf(pub.front);
  const t = Object.fromEntries(["public.working", "public.ready", "public.failed", "public.noBrowser"].map((k) => [k, ctx.t(k)]));
  const html = STYLE
    + `<div class="cp" id="card-public" data-src="${esc(src)}" data-file="${esc(`carte-${card.slug}`)}" data-t="${esc(JSON.stringify(t))}">`
    + `<figure><img class="cp-card" src="${esc(src)}" alt="${esc(alt)}"${size ? ` width="${size.w}" height="${size.h}"` : ""}></figure>`
    + `<div class="cp-actions"><a class="cp-btn cp-btn-main" href="${esc(src)}" download="${esc(`carte-${card.slug}.png`)}">${esc(ctx.t("public.image"))}</a>`
    + `<button type="button" class="cp-btn" id="cp-pdf" hidden>${esc(ctx.t("public.pdf"))}</button></div>`
    + `<p class="cp-status" id="cp-status" role="status"></p></div>`;
  return { title: altText({ name: pub.name }, ctx.locale), blocks: [{ type: "html", html }], scripts: ["pdf.js", "public.js"], robots: "noindex" };
}

/** The route /m/<key>/file/:slug: the published PNG, or the one 404, or (for a visitor who asks for too many unknown addresses) the neutral 429. */
export function publicRoutes() {
  return {
    "file/:slug": async (request, ctx) => {
      if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
      const who = ctx.api.visitor.fingerprint(request, LIMIT_SCOPE);
      const hit = await resolvePublic(ctx, ctx.params?.slug);
      if (!hit) {
        const wait = await countUnknown(ctx, who);
        return wait > 0 ? slowDown(ctx, wait) : notFound("route", ctx);
      }
      const body = Buffer.from(hit.pub.front, "base64");
      return new Response(body, { status: 200, headers: { "Content-Type": "image/png", "Content-Length": String(body.length), "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=300" } });
    }
  };
}
