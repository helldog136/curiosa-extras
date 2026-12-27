// The three routes of the studio: /m/<key>/studio-data, /m/<key>/save, /m/<key>/image.
// A page of the site and a route do not know WHO is looking (only the administration does), so everything here goes through a studio key, kept in the
// address fragment of the studio page (never sent to the server) and given back in the header `X-Card-Token`.
//
// EVERY call checks again, from scratch: the key exists, has not expired and has not done its share; the person still exists (topic `core.user`);
// the card still exists and belongs to that person; and the card is the one the key was made for.
// Anything wrong with the key, the person or the card gets the SAME answer: 403 and the same body. The author who holds a good key may be told why a
// recipe, a picture or the quota is refused (that is help, not information).
// Wrong keys are counted per visitor fingerprint with the core limiter: its tiers are 5 failures in a row, then a 1 hour block (then 3, 5, 8 hours...).
// There is NO global counter: a block for everybody would let anyone lock every author out with five wrong keys, and a 128-bit key cannot be guessed anyway;
// the limiter is there to slow noise down. A good call resets the visitor's counter.
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { LIMITS, parseRecipe, recipeOf } = await import(`./schema.mjs${v}`);
const { validatePng } = await import(`./png.mjs${v}`);
const { findToken, getCard, saveRecipe, saveDraftImage, useToken } = await import(`./data.mjs${v}`);
const { personExists } = await import(`./access.mjs${v}`);
const { readBackground, readFonts } = await import(`./background.mjs${v}`);

const NO_STORE = Object.freeze({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
const DENIED = JSON.stringify({ ok: false, error: "denied" });
const JSON_TYPE = "application/json; charset=utf-8";

export const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { ...NO_STORE, "Content-Type": JSON_TYPE, ...headers } });
/** The one refusal: same status, same body, same headers whatever was wrong. */
export const denied = () => new Response(DENIED, { status: 403, headers: { ...NO_STORE, "Content-Type": JSON_TYPE } });

const SCOPE = "studio-key";

/**
 * Finds out who is calling. { ok: true, rec, card } or { response } (the answer to send, already built).
 * `cardParam`: the card the page says it works on (query `c`); it must be the card of the key.
 */
async function guard(ctx, request, url) {
  const who = ctx.api.visitor.fingerprint(request, SCOPE);
  const gate = await ctx.api.rateLimit.check(SCOPE, who);
  if (!gate.allowed) return { response: reply(429, { ok: false, error: "slow-down" }, { "Retry-After": String(gate.retryAfterSec) }) };
  const rec = await findToken(ctx, request.headers.get("x-card-token"));
  const found = rec ? await getCard(ctx, rec.cardId) : null;
  const good = !!rec && !!found && found.card.owner === rec.personId && url.searchParams.get("c") === rec.cardId && (await personExists(ctx, rec.personId));
  if (!good) {
    await ctx.api.rateLimit.fail(SCOPE, who);
    return { response: denied() };
  }
  await ctx.api.rateLimit.succeed(SCOPE, who);
  return { ok: true, rec, card: found.card };
}

/** The declared length of the body, or null. Looked at BEFORE the body is touched. */
function declaredLength(request) {
  const v = request.headers.get("content-length");
  return v !== null && /^\d{1,10}$/.test(v) ? Number(v) : null;
}

/** Reads at most `max` bytes: stops and says so when the sender goes on (a header that lies). */
async function readBounded(request, max) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

const wrongMethod = (allowed) => reply(405, { ok: false, error: "method" }, { Allow: allowed });

const PNG_REASON = { size: [413, "image-size"], dimensions: [422, "image-dimensions"] };

/** The routes of the module. */
export function studioRoutes() {
  return {
    "studio-data": async (request, ctx) => {
      if (request.method !== "GET") return wrongMethod("GET");
      const g = await guard(ctx, request, new URL(request.url));
      if (g.response) return g.response;
      const site = await ctx.api.site(ctx.locale);
      const siteUrl = String(ctx.api.siteUrl ?? "").replace(/\/+$/, "");
      const qrSvg = siteUrl ? await ctx.api.qr(siteUrl) : "";
      const background = readBackground(ctx), fonts = readFonts(ctx); // both absent on a core that does not give them: the card then keeps its plain colours and the system fonts
      return reply(200, {
        ok: true, recipe: recipeOf(g.card), card: { id: g.card.slug }, fresh: g.card.createdAt === g.card.updatedAt, // fresh: never saved yet
        site: { name: site?.name ?? "", address: siteUrl.replace(/^https?:\/\//, ""), tagline: site?.tagline ?? "", logo: typeof site?.logo === "string" && /^\/(?!\/)/.test(site.logo) ? site.logo : null },
        qrSvg, ...(background ? { background } : {}), ...(fonts ? { fonts } : {})
      });
    },

    save: async (request, ctx) => {
      if (request.method !== "POST") return wrongMethod("POST");
      const g = await guard(ctx, request, new URL(request.url));
      if (g.response) return g.response;
      const length = declaredLength(request);
      if (length === null) return reply(411, { ok: false, error: "length-required" });
      if (length > LIMITS.recipeBody) return reply(413, { ok: false, error: "recipe-size" });
      const used = await useToken(ctx, g.rec.hash, "save");
      if (!used.ok) return reply(429, { ok: false, error: "key-tired" });
      const body = await readBounded(request, LIMITS.recipeBody);
      if (!body) return reply(413, { ok: false, error: "recipe-size" });
      let raw;
      try { raw = JSON.parse(body.toString("utf8")); } catch { return reply(422, { ok: false, error: "recipe", field: "recipe", code: "json" }); }
      const parsed = parseRecipe(raw);
      if (!parsed.ok) return reply(422, { ok: false, error: "recipe", field: parsed.field, code: parsed.code });
      const saved = await saveRecipe(ctx, g.rec.cardId, parsed.value);
      if (!saved.ok) return saved.reason === "gone" ? denied() : reply(409, { ok: false, error: "busy" });
      return reply(200, { ok: true, savedAt: saved.card.updatedAt });
    },

    image: async (request, ctx) => {
      if (request.method !== "POST") return wrongMethod("POST");
      const url = new URL(request.url);
      const g = await guard(ctx, request, url);
      if (g.response) return g.response;
      const side = url.searchParams.get("side");
      if (side !== "front" && side !== "back") return reply(400, { ok: false, error: "side" });
      if ((request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() !== "image/png") return reply(415, { ok: false, error: "image-type" });
      const length = declaredLength(request);
      if (length === null) return reply(411, { ok: false, error: "length-required" });
      if (length > LIMITS.imageBody) return reply(413, { ok: false, error: "image-size" });
      const used = await useToken(ctx, g.rec.hash, "image");
      if (!used.ok) return reply(429, { ok: false, error: "key-tired" });
      const body = await readBounded(request, LIMITS.imageBody);
      if (!body) return reply(413, { ok: false, error: "image-size" });
      const png = validatePng(new Uint8Array(body.buffer, body.byteOffset, body.length));
      if (!png.ok) {
        const [status, error] = PNG_REASON[png.reason] ?? [422, "image-invalid"];
        return reply(status, { ok: false, error });
      }
      const kept = await saveDraftImage(ctx, g.rec.cardId, side, new Uint8Array(body));
      if (!kept.ok) {
        if (kept.reason === "site-bytes") return reply(409, { ok: false, error: "quota" });
        return reply(409, { ok: false, error: "busy" });
      }
      return reply(200, { ok: true, side, bleed: png.bleed });
    }
  };
}
