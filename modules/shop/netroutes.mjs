// Shop (beta): the ten routes of the shop network, served on /m/<key>/net/<name>. Every answer is one of a few FIXED answers: nothing the other shop sent,
// and no detail of why a message was refused, is ever written back (the real cause stays in this shop's limiter and journal).
// Order of the checks, the cheap ones first: method, size of the raw body (before any parsing), JSON, version, one server, the restore check, then the work of
// pairing.mjs. The source and whole-shop pause is checked here only for the two pairing steps made before any key is pinned (`pair.commit`, `pair.reveal`);
// a message that names a pinned pairing is verified first (pairing.mjs onSigned): a valid signature always passes, only a failure meets the pause.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);   // the network orders of the shop that sells: their effect, called by pairing.mjs onSigned after every check; and the path of a visual behind its token
const Workshop = await import(`./workshop.mjs${v}`);   // the messages for a WORKSHOP go through the switch (contract shop.workshop, T-088 T2)
const DeskNet = await import(`./desknet.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);   // the designs negotiated before a product goes on sale (the shop that sells): their effect, the same way
// the messages: their effect is in desk.mjs, which registers itself on desknet.mjs
await import(`./desk.mjs${v}`);

/** These routes only carry small messages (a pairing step, a question for the catalogue or a quote): their raw body is refused above this size, before it is read in full or parsed. */
export const RAW_MAX_BYTES = 16 * 1024;
const TERMS_PER_SOURCE_PER_HOUR = 30, TERMS_PER_HOUR = 600;

const json = (body, status = 200, extra = {}) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra } });
const ANSWERS = {
  refused: () => json({ ok: false, error: "refused" }, 401),
  closed: () => json({ ok: false, error: "closed" }, 503),
  unavailable: () => json({ ok: false, error: "unavailable" }, 503),
  terms_changed: () => json({ ok: false, error: "terms_changed" }, 409),
  version: () => json({ ok: false, error: "unsupported_version", versions: Net.SUPPORTED_VERSIONS }, 400),
  too_large: () => json({ ok: false, error: "too_large" }, 413),
  invalid: () => json({ ok: false, error: "invalid" }, 400),
  rate: (until) => json({ ok: false, error: "rate" }, 429, { "retry-after": String(Math.max(1, Math.ceil((until - Date.now()) / 1000))) }),
  limit: () => json({ ok: false, error: "limit" }, 429),
  design: () => json({ ok: false, error: "design" }, 409),   // an order that names no design validated with this key here (netorder.mjs onOrder): final
  method: () => new Response("Method not allowed", { status: 405, headers: { allow: "POST" } }),
};
const answer = (r) => (r.ok ? json(r.json) : (ANSWERS[r.code] ?? ANSWERS.refused)(r.until));

/** The raw body, at most `max` bytes, or null when it is larger (the declared length is checked first, then the bytes as they come). */
export async function readBounded(request, max = RAW_MAX_BYTES) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { try { await reader.cancel(); } catch { /* closed already */ } return null; }
    parts.push(value);
  }
  return Buffer.concat(parts.map((p) => Buffer.from(p))).toString("utf8");
}

/** Common front of the three POST routes. → { msg, fp } or a Response. The source pause is NOT checked here (see `unsigned`). */
async function front(request, ctx) {
  if (request.method !== "POST") return ANSWERS.method();
  const raw = await readBounded(request);
  if (raw === null) return ANSWERS.too_large();
  let msg;
  try { msg = JSON.parse(raw); } catch { return ANSWERS.invalid(); }
  if (msg === null || typeof msg !== "object" || Array.isArray(msg)) return ANSWERS.invalid();
  if (!Net.SUPPORTED_VERSIONS.includes(msg.v)) return ANSWERS.version();   // an unknown version is never interpreted
  const fp = Pair.sourceOf(ctx, request);
  if (!Net.requireSingleServer(ctx).ok) return ANSWERS.unavailable();
  await Pair.startNetwork(ctx);
  return { msg, fp };
}
/** The pairing steps before a key is pinned: a paused source (or a paused shop-wide count) is refused before any work. → a Response or null. */
async function unsigned(ctx, fp) {
  const blocked = await Pair.sourceBlocked(ctx, fp);
  return blocked.blocked ? ANSWERS.rate(blocked.until) : null;
}

/** GET: the workshop's name, terms version, terms (by schema) and the hash of its key. Public, no signature, limited per source and for the whole shop. */
async function terms(request, ctx) {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
  const fp = Pair.sourceOf(ctx, request);
  if (L.limited(`netterms|${ctx.instance.key}|${fp}`, TERMS_PER_SOURCE_PER_HOUR, L.HOUR) || L.limited(`netterms|${ctx.instance.key}|all`, TERMS_PER_HOUR, L.HOUR)) return ANSWERS.rate(Date.now() + L.HOUR);
  if (!Net.requireSingleServer(ctx).ok) return ANSWERS.unavailable();
  await Pair.startNetwork(ctx);
  const t = await Workshop.termsAnswer(ctx);
  return t ? json(t) : json({ ok: false, error: "not_offered" }, 404);
}
/** POST: the pairing steps. `pair.commit` is the only unsigned message (it carries the invite's HMAC); every other one is signed. */
async function pair(request, ctx) {
  const f = await front(request, ctx);
  if (f instanceof Response) return f;
  if (f.msg.op === "pair.commit" || f.msg.op === "pair.reveal") {
    const r = await unsigned(ctx, f.fp);
    if (r) return r;
    if (f.msg.op === "pair.commit") return answer(await Pair.onCommit(ctx, f.msg, f.fp));
  }
  return answer(await Pair.onSigned(ctx, f.msg, f.fp, "pair"));
}
async function suspend(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "suspend"));
}
async function revoke(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "revoke"));
}
/** POST: one page of the workshop's catalogue, for a paired shop (signed `catalog.list`). */
async function catalog(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "catalog", Date.now(), { handle: Workshop.handle }));
}
/** POST: a signed quote for one option, for a paired shop (signed `quote.ask`). */
async function quote(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "quote", Date.now(), { handle: Workshop.handle }));
}
/** POST: a network order and what follows it (signed `order`, `order.answer`, `order.state`, `erase.receipt`), both ways: `order` and `erase.request` go to the workshop (switch). */
async function order(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "order", Date.now(), { handle: Workshop.split(NO.onMessage) }));
}
/** POST: the designs (signed `design.submit`, `design.answer`, `design.withdraw`), both ways: `design.submit` and `design.withdraw` go to the workshop (switch). */
async function design(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, ND.ROUTE, Date.now(), { handle: Workshop.split(ND.onMessage) }));
}
/** POST: the messages and tickets (signed `desk.open`, `desk.msg`, `desk.state`, `desk.erase`), both ways. */
async function desk(request, ctx) {
  const f = await front(request, ctx);
  return f instanceof Response ? f : answer(await Pair.onSigned(ctx, f.msg, f.fp, "desk", Date.now(), { handle: DeskNet.receive }));
}
export default { "net/desk": desk, "net/terms": terms, "net/pair": pair, "net/suspend": suspend, "net/revoke": revoke, "net/catalog": catalog, "net/quote": quote, "net/order": order, "net/design": design, "net/artwork": NO.artworkRoute };
