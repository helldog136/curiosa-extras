// Shop (EXPERIMENTAL prototype): stock by reservations.
//
// The store has no atomic increment, so buyers never write a counter that others read then write. A reservation is one document (collection "reservations", key "<productId>:<variantId>")
// that says who holds what; the SEATS TAKEN of a variant live in ONE small document, the ledger (collection "stockLedger", named "<productId>:<variantId>"):
//   { holds: [{ id, q, e }] }   id = the reservation, q = pieces, e = end of the hold (ms), or null once sold.
// Every change of the ledger is a compare-and-set (core 0.62.0, `updateIf`): when two buyers (in one process or in several servers) read the same version, one write wins, the other reads
// again and sees the first one. So the last piece goes to exactly one buyer, whatever the number of processes, and whatever the order in which the store dates its rows.
// The seller writes `onHand` (the capacity). available = capacity - pieces in live holds.
// A variant that has reservations from an older version of the shop and no ledger yet gets its ledger from the live reservation documents the first time it is needed.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS } = await import(`./lib.mjs${v}`);
const { ledgerEdit, ledgerRead } = await import(`./ledger.mjs${v}`);

export const keyOf = (productId, variantId) => `${productId}:${variantId}`;
/** Seats for a variant: unlimited, one-of-a-kind, or counted. */
export function capacityOf(variant) {
  if (!variant) return 0;
  if (variant.stockMode === "unlimited") return Infinity;
  if (variant.stockMode === "single") return Math.min(1, Math.max(0, variant.onHand ?? 1));
  return Math.max(0, Math.trunc(variant.onHand ?? 0));
}
/** A reservation counts while it is sold, or held and not expired. */
export const live = (d, now) => d.state === "sold" || (d.state === "held" && d.expiresAt > now);

export async function readAll(ctx, productId, variantId) {
  const key = keyOf(productId, variantId);
  const rows = [];
  let cursor;
  for (let guard = 0; guard < 50; guard++) {
    const p = await ctx.api.store.page("reservations", { key, order: "asc", limit: 1000, cursor });
    rows.push(...p.items);
    if (!p.next) break;
    cursor = p.next;
  }
  return rows;
}
/** Greedy acceptance in creation order. Pure: used by the shop page, the admin and the reserve step alike. */
export function accepted(rows, capacity, now) {
  const ok = new Set();
  let used = 0;
  for (const r of rows) {
    if (!live(r.data, now)) continue;
    if (used + r.data.qty <= capacity) { used += r.data.qty; ok.add(r.id); }
  }
  return { ok, used };
}
const ledgerName = keyOf;
const COLLECTION = "stockLedger";
const alive = (h, now) => h.e === null || h.e > now;
/**
 * The ledger of a variant made from the reservation documents of an older version (first use). A document made by this version carries `led: 1` and is counted by the ledger only:
 * one that is only being decided (not in the ledger yet) must not be taken for a hold.
 */
const seedFrom = (ctx, productId, variantId) => async () => {
  const now = Date.now();
  return { holds: (await readAll(ctx, productId, variantId)).filter((r) => !r.data.led && live(r.data, now)).map((r) => ({ id: r.id, q: r.data.qty, e: r.data.state === "sold" ? null : r.data.expiresAt })) };
};
export async function availability(ctx, product, variant, now = Date.now()) {
  const cap = capacityOf(variant);
  if (cap === Infinity) return { capacity: cap, used: 0, available: Infinity };
  const cur = await ledgerRead(ctx, COLLECTION, ledgerName(product.id, variant.id));
  const used = cur ? cur.value.holds.filter((h) => alive(h, now)).reduce((n, h) => n + h.q, 0) : accepted(await readAll(ctx, product.id, variant.id), cap, now).used;
  return { capacity: cap, used, available: Math.max(0, cap - used) };
}

/**
 * Try to hold `qty` pieces. Returns { ok: true, id } or { ok: false, reason: "sold_out", available }.
 * `expiresAt` lets the order flow re-reserve a piece that has been released.
 */
export async function reserve(ctx, { cartId, product, variant, qty, expiresAt, now = Date.now(), orderId = null }) {
  const cap = capacityOf(variant);
  if (cap !== Infinity && cap < 1) return { ok: false, reason: "sold_out", available: 0 };
  const hold = { cartId, orderId, productId: product.id, variantId: variant.id, qty, state: "held", expiresAt, at: now };
  if (cap === Infinity) return { ok: true, id: await ctx.api.store.add("reservations", { ...hold, free: true }, { key: keyOf(product.id, variant.id) }) };   // nothing to count: no ledger
  const id = await ctx.api.store.add("reservations", { ...hold, led: 1 }, { key: keyOf(product.id, variant.id) });
  // The decision is the compare-and-set on the ledger. The document above only describes the hold: it counts for nobody until the ledger says so.
  const taken = await ledgerEdit(ctx, COLLECTION, ledgerName(product.id, variant.id), seedFrom(ctx, product.id, variant.id), (L) => {
    const holds = L.holds.filter((h) => alive(h, now) && h.id !== id);
    const used = holds.reduce((n, h) => n + h.q, 0);
    if (used + qty > cap) return { result: { ok: false, used } };
    return { value: { holds: [...holds, { id, q: qty, e: expiresAt }] }, result: { ok: true } };
  });
  if (taken.ok) return { ok: true, id };
  await ctx.api.store.remove(id);
  return { ok: false, reason: "sold_out", available: Math.max(0, cap - taken.used) };
}
/** Change what the ledger says about one reservation (never creates a hold). `edit(hold)` returns the new hold, or null to drop it. Returns false when the reservation has no hold. */
async function changeHold(ctx, row, id, edit) {
  if (row.data.free) return true;                          // a piece of an unlimited variant: no ledger
  const { productId, variantId } = row.data;
  return ledgerEdit(ctx, COLLECTION, ledgerName(productId, variantId), seedFrom(ctx, productId, variantId), (L) => {
    const at = L.holds.findIndex((h) => h.id === id);
    if (at < 0) return { result: false };
    const next = edit(L.holds[at]);
    const holds = L.holds.slice();
    if (next === null) holds.splice(at, 1); else holds[at] = next;
    return { value: { holds }, result: true };
  });
}
export async function release(ctx, id) {
  const row = await ctx.api.store.get(id);
  if (row?.data?.productId) await changeHold(ctx, row, id, () => null);   // the ledger first: a stop in between leaves a document nobody counts, never a hold nobody can end
  await ctx.api.store.remove(id);
}
/** Extend a reservation that is still live. Never revives an expired one (someone else may have taken the piece). */
export async function extend(ctx, id, expiresAt, now = Date.now(), patch = {}) {
  const row = await ctx.api.store.get(id);
  if (!row || !live(row.data, now)) return false;
  if (row.data.state === "held" && !(await changeHold(ctx, row, id, (h) => ({ ...h, e: expiresAt })))) return false;
  await ctx.api.store.update(id, { ...row.data, ...patch, expiresAt });
  return true;
}
export async function markSold(ctx, id, now = Date.now()) {
  const row = await ctx.api.store.get(id);
  if (!row || !live(row.data, now)) return false;
  if (!(await changeHold(ctx, row, id, (h) => ({ ...h, e: null })))) return false;
  await ctx.api.store.update(id, { ...row.data, state: "sold", expiresAt: null });
  return true;
}
/** Count of live reservations on the whole shop (the global anti-hoarding cap). Bounded read. */
export async function heldCount(ctx, now = Date.now()) {
  const p = await ctx.api.store.page("reservations", { limit: LIMITS.heldGlobal + 1 });
  return p.items.filter((r) => r.data.state === "held" && r.data.expiresAt > now).length;
}
/** Old held documents are dead weight: remove them (idempotent, bounded). */
export async function purgeDead(ctx, now = Date.now(), graceMs = 3_600_000) {
  const p = await ctx.api.store.page("reservations", { order: "asc", limit: LIMITS.purgeBatch });
  let removed = 0;
  for (const r of p.items) if (r.data.state === "held" && r.data.expiresAt < now - graceMs) { await ctx.api.store.remove(r.id); removed++; }
  return removed;
}
