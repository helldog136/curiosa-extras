// Shop (EXPERIMENTAL prototype): what the seller sets up (identity, payment, legal texts), the pause, and the ONE answer to "is the shop open to the public?".
// Everything here is read from the shop's own store and from the payment module; nothing is cached, so a change shows at the next request.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, clean, validEmail, mailReady } = await import(`./lib.mjs${v}`);
const P = await import(`./payments.mjs${v}`);

/** The setup assistant, in order. Steps 1 and 2 open the shop; step 3 (the legal texts) is written in a later task and stays "to do" until then. */
export const STEPS = ["seller", "payment", "legal"];

const row = (ctx, key) => ctx.api.store.getByKey("config", key);
async function put(ctx, key, data) {
  const r = await row(ctx, key);
  return r ? ctx.api.store.update(r.id, data) : Boolean(await ctx.api.store.add("config", data, { key }));
}

// ── Step 1: who sells ──────────────────────────────────────────────────────────────────────────────────────────
/** The seller's details as stored, or null. Read with the same bounds as when written, so a damaged document counts as "not done". */
export async function readSeller(ctx) {
  const r = await row(ctx, "seller");
  const d = r?.data;
  const name = clean(d?.name, LIMITS.name), address = clean(d?.address, LIMITS.address, true), email = clean(d?.email, LIMITS.email).toLowerCase();
  return name && address.length >= 5 && validEmail(email) ? { name, address, email } : null;
}
/** What the seller typed. Returns { value } or { errors: { field: code } }. */
export function normaliseSeller(values) {
  const errors = {};
  const name = clean(values?.name, LIMITS.name), address = clean(values?.address, LIMITS.address, true), email = clean(values?.email, LIMITS.email).toLowerCase();
  if (!name) errors.name = "name";
  if (address.length < 5) errors.address = "address";
  if (!validEmail(email)) errors.email = "email";
  return Object.keys(errors).length ? { errors } : { value: { name, address, email } };
}
export const saveSeller = (ctx, value) => put(ctx, "seller", value);

// ── Step 3: the legal texts (a later task writes them; until then nothing can mark this step done) ─────────────
export async function legalDone(ctx) {
  const r = await row(ctx, "legal");
  return r?.data?.ready === true;
}

// ── The pause ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function isPaused(ctx) {
  return (await row(ctx, "pause"))?.data?.paused === true;
}
/** Pause or reopen. Says the state wanted and never flips (a double click cannot undo itself). Writes one line to the core journal, with no personal data. */
export async function setPaused(ctx, paused, now = Date.now()) {
  const before = await isPaused(ctx);
  if (before === paused) return { ok: true, changed: false };
  if (!(await put(ctx, "pause", { paused, at: now }))) return { ok: false };
  await ctx.api.log?.write?.({ action: paused ? "shop.paused" : "shop.reopened" });   // never throws
  return { ok: true, changed: true };
}

// ── The setup assistant and the one answer ─────────────────────────────────────────────────────────────────────
/**
 * The payment modules ready to take a payment. The public requests (a cart, a checkout) would each ask the payment module, which reads its sealed access code (the core limits those
 * reads), so the answer is kept for 20 seconds; the administration and a seller's change always read it again. The PAUSE is never kept: it is read at every request.
 */
const memo = (globalThis[Symbol.for("curiosa.shop.paymentReady")] ??= new Map());
const KEEP_MS = 20_000;
async function readyPayment(ctx, { fresh = false, now = Date.now() } = {}) {
  const k = ctx.instance.key, hit = memo.get(k);
  if (!fresh && hit && now - hit.at < KEEP_MS) return hit.providers;
  const providers = await P.readyProviders(ctx);
  if (!fresh) { if (memo.size > 200) memo.clear(); memo.set(k, { at: now, providers }); }   // an administration read is always live and leaves what the public requests kept as it is
  return providers;
}
export const forget = (ctx) => { memo.delete(ctx.instance.key); };

/** { steps: [{ id, done }], opens: steps 1 and 2 are done, complete: all three, providers: the payment modules ready to take a payment }. */
export async function setup(ctx, { fresh = false } = {}) {
  const providers = await readyPayment(ctx, { fresh });
  const done = { seller: Boolean(await readSeller(ctx)), payment: providers.length > 0, legal: await legalDone(ctx) };
  return { steps: STEPS.map((id) => ({ id, done: done[id] })), opens: done.seller && done.payment, complete: STEPS.every((id) => done[id]), providers };
}

/**
 * Is the shop open to the public? "open" | "paused" | "notSetUp" (steps 1 and 2 are not done) | "noMail" (the site cannot write to a customer).
 * Closed means: no page to buy from, no cart, no checkout, no new payment page. Orders already placed, notifications from the payment module, the seller's own work: all unchanged.
 */
export async function openState(ctx, known) {
  const s = known ?? (await setup(ctx));
  if (!s.opens) return "notSetUp";
  if (!(await mailReady(ctx))) return "noMail";
  return (await isPaused(ctx)) ? "paused" : "open";
}
export const isOpen = async (ctx) => (await openState(ctx)) === "open";
