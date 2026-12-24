// Shop (beta): the storage of the optional directory's data, on the core's CONDITIONAL WRITES (core 0.62.0: `addIfAbsent`, `getWithVersion`, `updateIf`), so that two processes,
// a repeated task or a replayed message never write a line twice and never lose an update. Collections: `feeConfig` (the directory, what the workshop accepted, `joinedAt`),
// `feePolicies` (every signed version of the rule, kept), `feeIntros` (the directory's signed introductions), `feeBindings` (which pairing was born of which introduction),
// `feeLines` (one per shipped network order), `feeStatements` (one per civil month). Nothing here holds a name, an address or a text of a customer.
// A core older than 0.62.0 has no conditional writes: every call answers { ok: false, reason: "core" } and nothing is written (the directory stays off).
const MAX_TRIES = 6;
const has = (ctx) => typeof ctx?.api?.store?.addIfAbsent === "function" && typeof ctx.api.store.getWithVersion === "function" && typeof ctx.api.store.updateIf === "function";
export const supported = has;

/** Read one document (its value) or null. */
export async function read(ctx, collection, id) {
  if (!has(ctx)) return null;
  return (await ctx.api.store.getWithVersion(collection, String(id)))?.value ?? null;
}
/** Create a document once. → { ok: true, created: boolean } (false = it was there already: the same call again is harmless) | { ok: false, reason: "core" } */
export async function create(ctx, collection, id, value) {
  if (!has(ctx)) return { ok: false, reason: "core" };
  return { ok: true, created: await ctx.api.store.addIfAbsent(collection, String(id), value) };
}
/**
 * Change a document by compare-and-set: `fn(current)` returns the new value, or null for "leave it". Read again and retry on a conflict (MAX_TRIES).
 * → { ok: true, value, changed } | { ok: false, reason: "core" | "not-found" | "conflict" }
 */
export async function patch(ctx, collection, id, fn) {
  if (!has(ctx)) return { ok: false, reason: "core" };
  for (let i = 0; i < MAX_TRIES; i++) {
    const cur = await ctx.api.store.getWithVersion(collection, String(id));
    if (!cur) return { ok: false, reason: "not-found" };
    const next = fn(cur.value);
    if (next === null) return { ok: true, value: cur.value, changed: false };
    const r = await ctx.api.store.updateIf(collection, String(id), cur.version, next);
    if (r.ok) return { ok: true, value: next, changed: true };
    if (r.reason === "not-found") return { ok: false, reason: "not-found" };
  }
  return { ok: false, reason: "conflict" };
}
/** Create it, or change it when it is there: `fn(current | null)` → the value. */
export async function upsert(ctx, collection, id, fn) {
  if (!has(ctx)) return { ok: false, reason: "core" };
  const made = await ctx.api.store.addIfAbsent(collection, String(id), fn(null));
  if (made) return { ok: true, created: true };
  const r = await patch(ctx, collection, id, fn);
  return r.ok ? { ok: true, created: false } : r;
}
/** Every document of a collection (values), oldest first, at most `max`. */
export async function all(ctx, collection, max = 5000) {
  if (!has(ctx)) return [];
  const out = [];
  let cursor = null;
  do {
    const p = await ctx.api.store.page(collection, { order: "asc", limit: 128, cursor });
    for (const r of p.items) out.push(r.data);
    cursor = p.next;
  } while (cursor && out.length < max);
  return out;
}
