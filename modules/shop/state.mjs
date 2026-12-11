// Shop (EXPERIMENTAL prototype): what the seller sets up (identity, payment, legal texts), the pause, and the ONE answer to "is the shop open to the public?".
// Everything here is read from the shop's own store and from the payment module; only the answer "a payment module is ready" is kept for a few seconds (see below).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, clean, validEmail, mailReady } = await import(`./lib.mjs${v}`);
const P = await import(`./payments.mjs${v}`);
const Legal = await import(`./legal.mjs${v}`);

/** The setup assistant, in order. The shop opens to the public when all three are done (and the site can send e-mail). */
export const STEPS = ["seller", "payment", "legal"];

const row = (ctx, key) => ctx.api.store.getByKey("config", key);
async function put(ctx, key, data) {
  const r = await row(ctx, key);
  return r ? ctx.api.store.update(r.id, data) : Boolean(await ctx.api.store.add("config", data, { key }));
}

// ── Step 1: who sells ──────────────────────────────────────────────────────────────────────────────────────────
/** The seller's contact details as stored (name, address, e-mail), or null. Read with the same bounds as when written, so a damaged document counts as "not done". */
export async function readSeller(ctx) {
  const r = await row(ctx, "seller");
  const d = r?.data;
  const name = clean(d?.name, LIMITS.name), address = clean(d?.address, LIMITS.address, true), email = clean(d?.email, LIMITS.email).toLowerCase();
  return name && address.length >= 5 && validEmail(email) ? { name, address, email } : null;
}
export const VAT_STATUSES = ["subject", "franchise"];
/** How the seller sells: as a business (the company number is required) or as a person (no company number). A statement about the seller, like the VAT status: no default. */
export const SELLER_KINDS = ["business", "person"];
const vatNumberOk = (n) => /^[A-Za-z]{2}[A-Za-z0-9 .-]{2,22}$/.test(n);
const httpsOk = (u) => { try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password && Boolean(x.hostname); } catch { return false; } };
/** The seller's legal identity (the contact details plus the VAT status and the rare details), or null while it is not complete. The legal pages are written from it. */
export async function readIdentity(ctx) {
  const base = await readSeller(ctx);
  const d = (await row(ctx, "seller"))?.data;
  if (!base) return null;
  const vatStatus = VAT_STATUSES.includes(d?.vatStatus) ? d.vatStatus : "";
  const vatNumber = clean(d?.vatNumber, LIMITS.vatNumber);
  const sellerKind = SELLER_KINDS.includes(d?.sellerKind) ? d.sellerKind : "";
  const companyNumber = sellerKind === "business" ? clean(d?.companyNumber, LIMITS.companyNumber) : "";
  if (!vatStatus || !sellerKind || (vatStatus === "subject" && !vatNumberOk(vatNumber)) || (sellerKind === "business" && !companyNumber)) return null;
  const privacyUrl = clean(d?.privacyUrl, LIMITS.privacyUrl);
  return {
    ...base, vatStatus, vatNumber: vatStatus === "subject" ? vatNumber : "", sellerKind,
    legalForm: sellerKind === "business" ? clean(d?.legalForm, LIMITS.legalForm) : "", companyNumber,
    mediation: clean(d?.mediation, LIMITS.mediation, true), privacyUrl: httpsOk(privacyUrl) ? privacyUrl : "",
  };
}
/** What the seller typed. Returns { value } or { errors: { field: code } }. The VAT status has no default: it is a statement about the seller, not a setting. */
export function normaliseSeller(values) {
  const errors = {};
  const name = clean(values?.name, LIMITS.name), address = clean(values?.address, LIMITS.address, true), email = clean(values?.email, LIMITS.email).toLowerCase();
  if (!name) errors.name = "name";
  if (address.length < 5) errors.address = "address";
  if (!validEmail(email)) errors.email = "email";
  const vatStatus = String(values?.vatStatus ?? "");
  const vatNumber = clean(values?.vatNumber, LIMITS.vatNumber);
  if (!VAT_STATUSES.includes(vatStatus)) errors.vatStatus = "vatStatus";
  else if (vatStatus === "subject" && !vatNumberOk(vatNumber)) errors.vatNumber = "vatNumber";
  const sellerKind = String(values?.sellerKind ?? "");
  const companyNumber = clean(values?.companyNumber, LIMITS.companyNumber);
  if (!SELLER_KINDS.includes(sellerKind)) errors.sellerKind = "sellerKind";
  else if (sellerKind === "business" && !companyNumber) errors.companyNumber = "companyNumber";
  const privacyUrl = clean(values?.privacyUrl, LIMITS.privacyUrl);
  if (privacyUrl && !httpsOk(privacyUrl)) errors.privacyUrl = "privacyUrl";
  if (Object.keys(errors).length) return { errors };
  return { value: {
    name, address, email, vatStatus, vatNumber: vatStatus === "subject" ? vatNumber : "", sellerKind,
    legalForm: sellerKind === "business" ? clean(values?.legalForm, LIMITS.legalForm) : "", companyNumber: sellerKind === "business" ? companyNumber : "",
    mediation: clean(values?.mediation, LIMITS.mediation, true), privacyUrl,
  } };
}
export const saveSeller = (ctx, value) => put(ctx, "seller", value);

// ── Step 3: the legal pages ────────────────────────────────────────────────────────────────────────────────────
/** Done when the seller's identity is complete AND both legal pages are published. */
export async function legalDone(ctx) {
  return Boolean(await readIdentity(ctx)) && (await Legal.bothPublished(ctx));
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
 * reads), so the answer is kept for 20 seconds; the administration always reads it again, and what it reads replaces the kept answer (so the state it shows is the state the public gets from then on). The PAUSE is never kept: it is read at every request.
 */
const memo = (globalThis[Symbol.for("curiosa.shop.paymentReady")] ??= new Map());
const KEEP_MS = 20_000;
async function readyPayment(ctx, { fresh = false, now = Date.now() } = {}) {
  const k = ctx.instance.key, hit = memo.get(k);
  if (!fresh && hit && now - hit.at < KEEP_MS) return hit.providers;
  const providers = await P.readyProviders(ctx);
  if (memo.size > 200) memo.clear();
  memo.set(k, { at: now, providers });   // an administration read is always live AND becomes what the public requests use next: the page the owner sees and the shop the public sees never disagree
  return providers;
}
export const forget = (ctx) => { memo.delete(ctx.instance.key); };

/**
 * Step 1 is done only when the seller's identity is COMPLETE (the contact details, how the seller sells, the VAT status and number, the company number of a business): the legal pages are written from it.
 * `partial`: the contact details are there but something required is missing (the step then says "To complete", not "Done").
 */
export async function sellerStep(ctx) {
  const done = Boolean(await readIdentity(ctx));
  return { done, partial: !done && Boolean(await readSeller(ctx)) };
}

/**
 * { steps: [{ id, done, partial? }], opens: the three steps are done (the shop opens to the public), complete: the same (the assistant goes),
 *   providers: the payment modules ready to take a payment, choice: the id the seller chose ("" when none), chosen: that module when it is ready, else null }.
 * The payment step is done only when the seller CHOSE a module and that module is ready: a module being ready is not a choice (no "first ready one").
 */
export async function setup(ctx, { fresh = false } = {}) {
  const providers = await readyPayment(ctx, { fresh });
  const choice = await P.readChoice(ctx);   // read at every request, like the pause: a choice saved now counts now
  const chosen = choice ? providers.find((p) => p.id === choice) ?? null : null;
  const seller = await sellerStep(ctx);
  const done = { seller: seller.done, payment: Boolean(chosen), legal: await legalDone(ctx) };
  return { steps: STEPS.map((id) => ({ id, done: done[id], ...(id === "seller" && seller.partial ? { partial: true } : {}) })), opens: STEPS.every((id) => done[id]), complete: STEPS.every((id) => done[id]), providers, choice, chosen };
}

/**
 * Is the shop open to the public? "open" | "paused" | "notSetUp" (a step of the setup is not done) | "noMail" (the site cannot write to a customer).
 * Closed means: no page to buy from, no cart, no checkout, no new payment page. Orders already placed, notifications from the payment module, the seller's own work: all unchanged.
 */
export async function openState(ctx, known) {
  const s = known ?? (await setup(ctx));
  if (!s.opens) return "notSetUp";
  if (!(await mailReady(ctx))) return "noMail";
  return (await isPaused(ctx)) ? "paused" : "open";
}
export const isOpen = async (ctx) => (await openState(ctx)) === "open";
