// Shop (not published): discount codes. The engine; the screens are in promoadmin.mjs (the administration) and in the cart panel of scripts/shop.js. Everything here runs on the server; the browser sends a typed code and nothing else.
//
// ONE CODE PER ORDER, no other discount. The amount comes from `priceOrder` (money.mjs): in cents, rounded down, never above the total of the targeted lines.
// ONE ANSWER FOR EVERY REFUSAL. Unknown, not started, expired, used up, not applicable, paused: the customer reads the same sentence (`promoInvalid`), with the same
// status code. The real reason goes to the shop's journal (the core's journal, no person in it) and is returned to the calling code as `detail`, never to the browser.
//
// COLLECTIONS (the store of the instance, amounts in cents)
//   promos     { code (normalised: capitals, no space; the store key too), kind "percent" | "fixed", valueBp | cents, startsAt, endsAt (ms or null), maxUses (or null),
//                perPerson, minOrderCents, productIds (or null = every product), enabled, createdAt }.  The number of uses is derived from promoUses, never stored.
//   promoUses  { promoId, code, cartId, orderId, personKey, state "reserved" | "confirmed" | "released", expiresAt, amountCents, confirmedAt }, key = promoId.
//              `personKey` is an HMAC of the normalised e-mail address (a secret kept in the store), NEVER the address. It exists only for a code limited to one use per person,
//              and it is blanked when the use is released and when the order's customer data is erased (retention.mjs). The rest (code, date, amount) is the journal of used
//              codes and stays as long as the order does; it holds no name and no address.
//   promoFails see promoguard.mjs.
//
// LIFE OF A USE. reserved when the code is accepted in the cart (it expires with the cart's reservation, and follows it each time the cart's timer restarts; once the order exists
// it expires with the order's hold), confirmed when the payment succeeds (idempotent), released when the order expires, is cancelled before payment, the cart is abandoned or removed,
// or the whole payment is refunded. A failed payment attempt alone does not release: the order can still be paid until its hold ends.
//
// LIMITS OF USES, KEPT RIGHT WITH SEVERAL SERVERS (core 0.62.0: `addIfAbsent`, `updateIf`).
//   - The uses held in carts and orders are listed in ONE small document per code, the ledger (collection "promoLedger", named by the code's id): { held: [{ id, e }] }.
//     Taking a use is a compare-and-set on that document, so two people who take the last use at the same instant cannot both succeed, in one process or in several.
//   - A payment is counted once by a claim named by the use (`addIfAbsent` in the collection "promoDone:<code id>"); a refund adds a claim in "promoUndone:<code id>".
//     The paid uses are the number of claims (plus the paid uses written before the claims existed). A payment already taken always counts first: it can fill a code beyond its limit.
//   - One use per person: a claim named by the person's key (collection "promoPerson:<code id>", `addIfAbsent`; one that belongs to an ended use is taken over by compare-and-set).
//   The documents of the uses (collection "promoUses") stay the journal and what the screens read; the ledger and the claims decide.
//   Remaining limits: a stop between two writes of one step can leave a hold that ends by itself with the cart (never a use counted twice), and the payment and the release of the SAME
//   use at the same instant are ordered by the order's own lock (orders.mjs), which lives in one process.
import { createHash, createHmac, randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, withLock, idOk, clean, formatMoney, currencyOf } = await import(`./lib.mjs${v}`);
const { ledgerEdit } = await import(`./ledger.mjs${v}`);
const { priceOrder } = await import(`./money.mjs${v}`);
const G = await import(`./promoguard.mjs${v}`);

const MAX_CODE = 32, MAX_USES = 1_000_000, MAX_TARGETS = 50, MAX_PROMOS = 200;
/** The bounds the screen tells the person about. */
export const PROMO_LIMITS = { codes: MAX_PROMOS, uses: MAX_USES };

/** "  summer 20 " → "SUMMER20". "" when the text cannot be a code (2 to 32 letters, digits, "-" or "_"). Compared case-insensitively because both sides are normalised. */
export function normalizeCode(text) {
  const t = String(text ?? "").normalize("NFKC").replace(/[\s​-‏⁠﻿]/g, "").toUpperCase();
  return t.length <= MAX_CODE && /^[\p{L}\p{N}_-]{2,32}$/u.test(t) ? t : "";
}
/** A code with a limited number of uses, or one use per person. */
export const isLimited = (p) => p?.maxUses != null || p?.perPerson === true;
/** What `priceOrder` takes. */
export const pricingOf = (p) => ({ kind: p.kind, ...(p.kind === "percent" ? { valueBp: p.valueBp } : { cents: p.cents }), minOrderCents: p.minOrderCents ?? 0, productIds: p.productIds ?? null });

const view = (r) => ({ id: r.id, ...r.data });
const isPromo = (r) => r?.data && typeof r.data.code === "string" && (r.data.kind === "percent" || r.data.kind === "fixed");

// ── The journal (the core's journal: what happened, never who) ──────────────────────────────────────────────────
const EVENT = { unknown: "shop.promo.unknown", not_started: "shop.promo.dates", expired: "shop.promo.dates", exhausted: "shop.promo.exhausted", person_used: "shop.promo.person", blocked: "shop.promo.blocked" };
/** `code` is written only for a code that EXISTS: what a visitor typed for an unknown one could be anything (even an address). */
async function journal(ctx, reason, code) {
  await ctx.api.log?.write?.({ action: EVENT[reason] ?? "shop.promo.unusable", ...(code && reason !== "unknown" && reason !== "blocked" ? { data: { code } } : {}) });   // never throws
}

// ── Codes ──────────────────────────────────────────────────────────────────────────────────────────────────────
const wholeOrNull = (x) => (x === undefined || x === null || x === "" ? null : x);
/**
 * Create (`id` null) or change a code. `input`: { code, kind, valueBp | cents, startsAt?, endsAt?, maxUses?, perPerson?, minOrderCents?, productIds?, enabled?, confirmFull? }.
 * Dates are milliseconds. Returns { ok: true, id } | { ok: false, errors: { field: code } } | { ok: false, reason: "unknown" }.
 * Refused: a 100 % code without `confirmFull: true`.
 */
export async function savePromo(ctx, id, input, now = Date.now()) {
  const errors = {};
  const code = normalizeCode(input.code);
  if (!code) errors.code = "code";
  const kind = input.kind;
  let value = {};
  if (kind === "percent") {
    const bp = input.valueBp;
    if (!Number.isInteger(bp) || bp < 1 || bp > 10_000) errors.value = "value";
    else if (bp === 10_000 && input.confirmFull !== true) errors.value = "full";   // nobody gives everything away by a slip of the keyboard
    else value = { valueBp: bp };
  } else if (kind === "fixed") {
    if (!Number.isSafeInteger(input.cents) || input.cents < 1 || input.cents > LIMITS.maxPrice) errors.value = "value"; else value = { cents: input.cents };
  } else errors.kind = "kind";
  const date = (x) => { const n = wholeOrNull(x); return n === null ? null : Number.isSafeInteger(n) && n > 0 ? n : undefined; };
  const startsAt = date(input.startsAt), endsAt = date(input.endsAt);
  if (startsAt === undefined) errors.startsAt = "date";
  if (endsAt === undefined) errors.endsAt = "date";
  if (startsAt && endsAt && startsAt >= endsAt) errors.endsAt = "dates";
  const maxUses = wholeOrNull(input.maxUses);
  if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= MAX_USES)) errors.maxUses = "maxUses";
  const minOrderCents = wholeOrNull(input.minOrderCents) ?? 0;
  if (!Number.isSafeInteger(minOrderCents) || minOrderCents < 0 || minOrderCents > LIMITS.maxPrice) errors.minOrderCents = "minOrder";
  let productIds = null;
  if (wholeOrNull(input.productIds) !== null) {
    const list = Array.isArray(input.productIds) ? [...new Set(input.productIds)] : null;
    if (!list || !list.length || list.length > MAX_TARGETS || !list.every(idOk)) errors.productIds = "products"; else productIds = list;
  }
  const perPerson = input.perPerson === true, enabled = input.enabled !== false;
  if (Object.keys(errors).length) return { ok: false, errors };

  return withLock(`${ctx.instance.key}|promocode|${code}`, async () => {
    const same = await ctx.api.store.getByKey("promos", code);
    if (same && same.id !== id) return { ok: false, errors: { code: "taken" } };
    const data = { code, kind, ...value, startsAt, endsAt, maxUses, perPerson, minOrderCents, productIds, enabled };
    if (id) {
      const row = idOk(id) ? await ctx.api.store.get(id) : null;
      if (!isPromo(row)) return { ok: false, reason: "unknown" };
      await ctx.api.store.update(id, { ...data, createdAt: row.data.createdAt ?? now }, { key: code });
      await refreshFlag(ctx, now);
      return { ok: true, id };
    }
    if ((await ctx.api.store.page("promos", { limit: MAX_PROMOS + 1 })).items.length >= MAX_PROMOS) return { ok: false, errors: { code: "limit" } };
    const added = await ctx.api.store.add("promos", { ...data, createdAt: now }, { key: code });
    await refreshFlag(ctx, now);
    return { ok: true, id: added };
  });
}
/** Turn a code on or off. */
export async function setEnabled(ctx, id, enabled) {
  const row = idOk(id) ? await ctx.api.store.get(id) : null;
  if (!isPromo(row)) return { ok: false, reason: "unknown" };
  await ctx.api.store.update(id, { ...row.data, enabled: Boolean(enabled) });
  await refreshFlag(ctx);
  return { ok: true };
}
/** Delete a code (idempotent). Placed orders keep their own copy of the discount; the uses stay as the journal of used codes and end by themselves. Carts holding the code lose its discount at once. */
export async function deletePromo(ctx, id) {
  const row = idOk(id) ? await ctx.api.store.get(id) : null;
  if (!isPromo(row)) return { ok: true };
  return withLock(`${ctx.instance.key}|promocode|${row.data.code}`, async () => { await ctx.api.store.remove(id); await refreshFlag(ctx); return { ok: true }; });
}
/** Is there at least one code turned on (the cart then offers the field to type one). Read from one small document, not from every code: see `refreshFlag`. */
export async function anyEnabled(ctx, now = Date.now()) {
  const row = await ctx.api.store.getByKey("promoFlag", FLAG_KEY);
  if (row && typeof row.data?.any === "boolean" && Number.isFinite(row.data.checkedAt) && now - row.data.checkedAt < FLAG_MAX_AGE) return row.data.any;
  return refreshFlag(ctx, now);
}
// The flag only decides whether the cart shows the field for a code (the server checks every typed code anyway). It is rewritten after each change of a code, in this process or another one,
// and recomputed from the codes when it is missing or older than a minute, so a wrong value (a crash between two writes) mends itself and never decides anything about money.
const FLAG_KEY = "flag", FLAG_MAX_AGE = 60_000;
async function refreshFlag(ctx, now = Date.now()) {
  return withLock(`${ctx.instance.key}|promoflag`, async () => {
    const any = (await ctx.api.store.page("promos", { order: "asc", limit: MAX_PROMOS })).items.some((r) => isPromo(r) && r.data.enabled === true);
    const row = await ctx.api.store.getByKey("promoFlag", FLAG_KEY);
    if (row) await ctx.api.store.update(row.id, { any, checkedAt: now }, { key: FLAG_KEY });
    else await ctx.api.store.add("promoFlag", { any, checkedAt: now }, { key: FLAG_KEY });
    return any;
  });
}
export async function getPromo(ctx, id) { const row = idOk(id) ? await ctx.api.store.get(id) : null; return isPromo(row) ? view(row) : null; }
export async function findPromo(ctx, code) { const k = normalizeCode(code); const row = k ? await ctx.api.store.getByKey("promos", k) : null; return isPromo(row) ? view(row) : null; }
/** Every code with `usedCount` (derived: confirmed uses and reservations still held), `confirmedCount` (paid) and `heldCount` (reserved in carts). */
export async function listPromos(ctx, now = Date.now()) {
  const rows = (await ctx.api.store.page("promos", { order: "asc", limit: MAX_PROMOS })).items.filter(isPromo);
  const out = [];
  for (const r of rows) {
    const uses = await useRows(ctx, r.id);
    const used = accepted(uses, { maxUses: null }, now).used, paid = uses.filter((u) => u.data.state === "confirmed").length;
    out.push({ ...view(r), usedCount: used, confirmedCount: paid, heldCount: used - paid });   // `used` = paid + reserved in carts; the screen shows the paid ones
  }
  return out;
}

// ── Uses ───────────────────────────────────────────────────────────────────────────────────────────────────────
const liveUse = (d, now) => d.state === "confirmed" || (d.state === "reserved" && d.expiresAt > now);
export async function useRows(ctx, promoId) {
  const rows = [];
  let cursor;
  for (let guard = 0; guard < 50; guard++) {
    const p = await ctx.api.store.page("promoUses", { key: promoId, order: "asc", limit: 1000, cursor });
    rows.push(...p.items);
    if (!p.next) break;
    cursor = p.next;
  }
  return rows;
}
/** Greedy acceptance in creation order, up to `maxUses`. A payment already taken (confirmed) always counts first: it cannot be undone. Pure. */
export function accepted(rows, promo, now) {
  const cap = promo.maxUses ?? Infinity;
  const ok = new Set();
  let used = 0;
  const live = rows.filter((r) => liveUse(r.data, now));
  for (const r of live) if (r.data.state === "confirmed") { ok.add(r.id); used++; }
  for (const r of live) if (r.data.state !== "confirmed" && used < cap) { ok.add(r.id); used++; }
  return { ok, used };
}

// ── The ledger of a code (compare-and-set) ─────────────────────────────────────────────────────────────────────
const LEDGER = "promoLedger";
const doneC = (promoId) => `promoDone:${promoId}`, undoneC = (promoId) => `promoUndone:${promoId}`, personC = (promoId) => `promoPerson:${promoId}`;
const personName = (personKey) => createHash("sha256").update(`shop:promoperson:${personKey}`).digest("hex");
/** The ledger of a code made from the uses written before it existed (documents without `led`): the live reservations. */
const seedLedger = (ctx, promoId) => async () => {
  const now = Date.now();
  return { held: (await useRows(ctx, promoId)).filter((r) => !r.data.led && r.data.state === "reserved" && r.data.expiresAt > now).map((r) => ({ id: r.id, e: r.data.expiresAt })) };
};
/** Paid uses: the claims, minus the refunded ones, plus the paid uses written before the claims existed. */
async function paidCount(ctx, promoId) {
  const st = ctx.api.store;
  const old = (await useRows(ctx, promoId)).filter((r) => !r.data.led && r.data.state === "confirmed").length;
  return (await st.count(doneC(promoId))) - (await st.count(undoneC(promoId))) + old;
}
/**
 * Hold one use of the code for `useId` until `expiresAt`: true, or false when the code has no use left. Idempotent for a use that already holds.
 * The paid uses are read AFTER the ledger (see ledgerEdit): a payment that moves a hold to "paid" in between changes the ledger and this write is tried again.
 */
async function hold(ctx, promo, useId, expiresAt, now) {
  const cap = promo.maxUses ?? Infinity;
  return ledgerEdit(ctx, LEDGER, promo.id, seedLedger(ctx, promo.id), (L, paid) => {
    const others = L.held.filter((h) => h.e > now && h.id !== useId);
    if (others.length + (paid ?? 0) >= cap) return { result: false };
    return { value: { held: [...others, { id: useId, e: expiresAt }] }, result: true };
  }, { prepare: cap === Infinity ? null : () => paidCount(ctx, promo.id) });
}
/** Change the end of a hold, or end it (`expiresAt` null). Never takes a use: false when the use holds nothing. */
async function moveHold(ctx, promoId, useId, expiresAt) {
  return ledgerEdit(ctx, LEDGER, promoId, seedLedger(ctx, promoId), (L) => {
    const at = L.held.findIndex((h) => h.id === useId);
    if (at < 0) return { result: false };
    const held = L.held.slice();
    if (expiresAt === null) held.splice(at, 1); else held[at] = { id: useId, e: expiresAt };
    return { value: { held }, result: true };
  });
}

/** Why this code cannot be used now ("" = it can). Switch and dates. */
export function whyNot(ctx, promo, now) {
  if (!promo.enabled) return "disabled";
  if (promo.startsAt && now < promo.startsAt) return "not_started";
  if (promo.endsAt && now >= promo.endsAt) return "expired";
  return "";
}
/** The discount of a promo on cart lines [{ productId, unitCents, qty, taxRate }], in cents: 0 when it does not apply (minimum not reached, no targeted product). */
export const discountOn = (promo, lines) => priceOrder(lines, pricingOf(promo)).discountCents;

/**
 * Take a code for a live cart: checks everything, reserves one use. `cart` is the stored cart (live, not empty), `lines` the priced lines of the cart.
 * Returns { ok: true, promo: { promoId, useId, code }, discountCents } or { ok: false, reason, detail } where `reason` is "promo" (ONE answer for the customer) and `detail` is the real reason.
 * `ip`: the visitor's salted fingerprint for the limit of failed tries. Never throws for a refusal.
 */
export async function reserve(ctx, cart, rawCode, lines, { ip = "unknown" } = {}, now = Date.now()) {
  const code = normalizeCode(rawCode);
  const who = { code: code || String(rawCode ?? "").slice(0, 64), ip };
  const pause = await G.check(ctx, who, now);
  if (pause.blocked) return { ok: false, reason: "promo", detail: "blocked" };   // not counted again, and not written again: a bot would fill the journal
  const refuse = async (detail, promo) => {
    const started = await G.fail(ctx, who, now);
    await journal(ctx, detail, promo?.code);
    if (started.length) await journal(ctx, "blocked");
    return { ok: false, reason: "promo", detail };
  };
  const promo = code ? await findPromo(ctx, code) : null;
  if (!promo) return refuse("unknown");
  const why = whyNot(ctx, promo, now);
  if (why) return refuse(why, promo);
  const discountCents = discountOn(promo, lines);
  if (discountCents < 1) return refuse("not_applicable", promo);

  // One code per order. The new use is taken FIRST; the old one is given back only after that succeeded, so a refused replacement leaves the cart exactly as it was
  // (the old code and its discount stay, and the cart and the checkout agree).
  const old = cart.promo?.useId ?? null;
  if (old) {
    const mine = await ctx.api.store.get(old);
    if (cart.promo.promoId === promo.id && mine?.data?.state === "reserved" && mine.data.expiresAt > now) return { ok: true, promo: cart.promo, discountCents };
  }
  const useId = await ctx.api.store.add("promoUses", { promoId: promo.id, code: promo.code, cartId: cart.id, orderId: null, personKey: "", state: "reserved", expiresAt: cart.expiresAt, amountCents: 0, confirmedAt: null, led: 1 }, { key: promo.id });
  let res;
  if (await hold(ctx, promo, useId, cart.expiresAt, now)) res = { ok: true, promo: { promoId: promo.id, useId, code: promo.code }, discountCents };
  else { await ctx.api.store.remove(useId); res = await refuse("exhausted", promo); }
  if (res.ok && old) await release(ctx, old);   // after the new use is taken: the old one may belong to the same code
  return res;
}

/** The use keeps living as long as the cart does (the cart's timer restarted) or, once there is an order, as long as the order's hold. Never revives an ended one. */
export async function extend(ctx, useId, expiresAt, now = Date.now()) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data || row.data.state !== "reserved" || row.data.expiresAt <= now) return false;
  if (!(await moveHold(ctx, row.data.promoId, useId, expiresAt))) return false;   // the ledger no longer holds it: never revived
  await ctx.api.store.update(useId, { ...row.data, expiresAt });
  return true;
}

/**
 * At the checkout: is the code on the cart still good for these lines, and is this person allowed one more use? Returns { ok: true, pricing, code, useId } to hand to `priceOrder`,
 * { ok: true, none: true } when the cart has no code, or { ok: false, detail }. Takes the person's key (limited per person) in the same step as the check.
 */
export async function finalize(ctx, cart, email, lines, now = Date.now()) {
  const p = cart.promo;
  if (!p?.useId) return { ok: true, none: true };
  const use = await ctx.api.store.get(p.useId);
  const promo = await getPromo(ctx, p.promoId);
  const bad = async (detail) => { await journal(ctx, detail, promo?.code); return { ok: false, detail }; };
  if (!promo || use?.data?.state !== "reserved" || use.data.promoId !== promo.id || use.data.expiresAt <= now) return bad("expired");
  const why = whyNot(ctx, promo, now);
  if (why) return bad(why);
  if (discountOn(promo, lines) < 1) return bad("not_applicable");
  if (promo.maxUses != null && !(await hold(ctx, promo, p.useId, use.data.expiresAt, now))) return bad("exhausted");   // still holds its use (or takes one if the ledger lost it)
  if (promo.perPerson) {
    const key = await personKey(ctx, email);
    const rows = await useRows(ctx, promo.id);
    if (rows.some((r) => r.id !== p.useId && !r.data.led && liveUse(r.data, now) && r.data.personKey === key)) return bad("person_used");   // uses written before the claims existed
    if (!(await claimPerson(ctx, promo.id, key, p.useId, now))) return bad("person_used");
    await ctx.api.store.update(p.useId, { ...use.data, personKey: key });
  }
  return { ok: true, pricing: pricingOf(promo), code: promo.code, useId: p.useId };
}
/** One use per person: the claim named by the person's key goes to exactly one use; one that belongs to an ended use is taken over (compare-and-set). */
async function claimPerson(ctx, promoId, key, useId, now) {
  const st = ctx.api.store, coll = personC(promoId), name = personName(key);
  if (await st.addIfAbsent(coll, name, { useId })) return true;
  for (let i = 0; i < 50; i++) {
    const cur = await st.getWithVersion(coll, name);
    if (!cur) { if (await st.addIfAbsent(coll, name, { useId })) return true; continue; }
    if (cur.value.useId === useId) return true;
    const holder = cur.value.useId ? await st.get(cur.value.useId) : null;
    if (holder?.data && liveUse(holder.data, now)) return false;
    if ((await st.updateIf(coll, name, cur.version, { useId })).ok) return true;
  }
  return false;
}
/** The order exists: the use follows the order's hold and keeps the discount that was given. */
export async function attach(ctx, useId, orderId, holdUntil, amountCents) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data) return false;
  if (row.data.state === "reserved") await moveHold(ctx, row.data.promoId, useId, holdUntil);
  await ctx.api.store.update(useId, { ...row.data, orderId, expiresAt: holdUntil, amountCents });
  return true;
}
/** The payment succeeded. Idempotent. A payment that arrives after the hold ended still counts (the money is taken): it can only fill a code beyond its limit, never be refused. */
export async function confirm(ctx, useId, now = Date.now()) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data) return false;
  if (row.data.state === "confirmed") return true;
  if (!(await ctx.api.store.addIfAbsent(doneC(row.data.promoId), useId, { at: now }))) return true;   // another call counts this payment (exactly one claim wins)
  await moveHold(ctx, row.data.promoId, useId, null);                    // the use is paid: it leaves the holds (the claim above counts it from now on)
  const fresh = (await ctx.api.store.get(useId)) ?? row;
  await ctx.api.store.update(useId, { ...fresh.data, state: "confirmed", expiresAt: null, confirmedAt: now });
  await ctx.api.log?.write?.({ action: "shop.promo.used", data: { code: fresh.data.code, amount: formatMoney(fresh.data.amountCents ?? 0, currencyOf(ctx), ctx.locale) } });
  return true;
}
/** Give the use back (idempotent). A confirmed use is given back only with `force` (the whole payment was refunded). The person's key goes with it. */
export async function release(ctx, useId, { force = false } = {}) {
  const row = useId ? await ctx.api.store.get(useId) : null;
  if (!row?.data) return false;
  if (row.data.state === "released" || (row.data.state === "confirmed" && !force)) return false;
  const st = ctx.api.store;
  if (row.data.state === "confirmed" && (await st.getWithVersion(doneC(row.data.promoId), useId))) await st.addIfAbsent(undoneC(row.data.promoId), useId, { at: Date.now() });   // refunded: no longer counted
  await moveHold(ctx, row.data.promoId, useId, null);
  const fresh = (await st.get(useId)) ?? row;
  if (fresh.data.state === "released") return false;
  await st.update(useId, { ...fresh.data, state: "released", personKey: "", expiresAt: null });
  return true;
}
/** The customer data of an order is erased: the key made from the e-mail address goes too. The code, the date and the amount stay with the order. */
export async function forgetPerson(ctx, useId) {
  const row = useId ? await ctx.api.store.get(useId) : null;
  if (!row?.data?.personKey) return false;
  const cur = await ctx.api.store.getWithVersion(personC(row.data.promoId), personName(row.data.personKey));
  if (cur?.value?.useId === useId) await ctx.api.store.updateIf(personC(row.data.promoId), personName(row.data.personKey), cur.version, { useId: "" });   // the claim no longer points at anyone
  await ctx.api.store.update(useId, { ...row.data, personKey: "" });
  return true;
}
/** What the cart shows: the code and the discount it gives now ({ code: "", discountCents: 0 } when there is none, or when the code stopped being usable). */
export async function currentDiscount(ctx, cart, lines, now = Date.now()) {
  const p = cart?.promo;
  const promo = p?.promoId ? await getPromo(ctx, p.promoId) : null;
  const use = p?.useId ? await ctx.api.store.get(p.useId) : null;
  if (!promo || use?.data?.state !== "reserved" || use.data.expiresAt <= now || whyNot(ctx, promo, now)) return { code: "", discountCents: 0 };   // only a use still held gives a discount
  const discountCents = discountOn(promo, lines);
  return discountCents > 0 ? { code: promo.code, discountCents } : { code: "", discountCents: 0 };
}

/** The journal of used codes: [{ code, at, amountCents }], the newest last. No name, no address, no key. */
export async function usedCodes(ctx, { limit = 200 } = {}) {
  const out = [];
  let cursor;
  for (let guard = 0; guard < 50 && out.length < limit; guard++) {
    const p = await ctx.api.store.page("promoUses", { order: "asc", limit: 1000, cursor });
    for (const r of p.items) if (r.data?.state === "confirmed" && out.length < limit) out.push({ code: r.data.code, at: new Date(r.data.confirmedAt).toISOString(), amountCents: r.data.amountCents ?? 0 });
    if (!p.next) break;
    cursor = p.next;
  }
  return out;
}

// ── The key of a person ────────────────────────────────────────────────────────────────────────────────────────
async function secret(ctx) {
  const st = ctx.api.store;
  const old = await st.getByKey("config", "promoSecret");   // written before the document was named
  if (typeof old?.data?.k === "string" && old.data.k.length >= 32) return old.data.k;
  await st.addIfAbsent("promoSecret", "secret", { k: randomBytes(32).toString("hex") });   // one wins: every process then reads the same secret
  return (await st.getWithVersion("promoSecret", "secret")).value.k;
}
/** HMAC of the e-mail address as a customer types it (trimmed, lower case). Aliases of one mailbox ("name+a@…") are different people to it: this is not a protection against fraud. */
export async function personKey(ctx, email) {
  return createHmac("sha256", await secret(ctx)).update(clean(email, LIMITS.email).toLowerCase()).digest("hex");
}

/** Housekeeping, idempotent, bounded: released uses and reservations that ended long ago, and the counters of failed tries that went quiet. */
export async function purge(ctx, now = Date.now(), graceMs = 3_600_000) {
  const page = await ctx.api.store.page("promoUses", { order: "asc", limit: LIMITS.purgeBatch });
  let removed = 0;
  for (const r of page.items) {
    const d = r.data ?? {};
    if (d.state === "released" || (d.state === "reserved" && d.expiresAt < now - graceMs)) { await ctx.api.store.remove(r.id); removed++; }
  }
  return { uses: removed, fails: await G.purge(ctx, now) };
}
