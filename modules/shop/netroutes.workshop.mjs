// Shop (beta): the WORKSHOP side of netroutes.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netroutes.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const Workshop = await import(`./workshop.mjs${v}`);   // the catalogue and the quotes: the workshop answers them through the switch (contract shop.workshop, T-088 T2)
let ANSWERS, TERMS_PER_HOUR, TERMS_PER_SOURCE_PER_HOUR, answer, front, json;   // from netroutes.mjs (wire)
export function wire(shared) { ({ ANSWERS, TERMS_PER_HOUR, TERMS_PER_SOURCE_PER_HOUR, answer, front, json } = shared); }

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
export { catalog, quote, terms };
