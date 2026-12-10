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
// LIMIT, IN PLAIN WORDS: THE COUNT OF USES IS ONLY KEPT RIGHT WHILE THE SITE RUNS IN ONE PROCESS (ONE SERVER).
// The store has no "add if absent" and no atomic counter. The last use of a code is therefore taken like the last piece of a product (see stock.mjs): the steps of one code run one
// after the other under a lock that exists in ONE process only; then the use document is added, every use of the code is read in creation order, accepted greedily up to
// `maxUses` (a payment already taken always counts first), and the use is removed when it is not accepted. With several processes (several servers on the same data) two
// people could both take the last use. The core gives no honest signal of "one process" to a module, so the person who owns the site says it in the setting `singleServer`
// (off by default), and the module REFUSES to turn on a code with a limited number of uses (`maxUses`, or one use per person) until it is on. It also refuses to apply such a code
// when the setting was turned off afterwards. A code with no limit of uses works in every case.
import { createHmac, randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, withLock, idOk, clean, formatMoney, currencyOf } = await import(`./lib.mjs${v}`);
const { priceOrder } = await import(`./money.mjs${v}`);
const G = await import(`./promoguard.mjs${v}`);

const MAX_CODE = 32, MAX_USES = 1_000_000, MAX_TARGETS = 50, MAX_PROMOS = 200;
/** The bounds the screen tells the person about. */
export const PROMO_LIMITS = { codes: MAX_PROMOS, uses: MAX_USES };
const lockKey = (ctx, promoId) => `${ctx.instance.key}|promo|${promoId}`;

/** "  summer 20 " → "SUMMER20". "" when the text cannot be a code (2 to 32 letters, digits, "-" or "_"). Compared case-insensitively because both sides are normalised. */
export function normalizeCode(text) {
  const t = String(text ?? "").normalize("NFKC").replace(/[\s​-‏⁠﻿]/g, "").toUpperCase();
  return t.length <= MAX_CODE && /^[\p{L}\p{N}_-]{2,32}$/u.test(t) ? t : "";
}
/** The person who owns the site says the site runs on one server (the setting). Nothing else makes a limited code safe. */
export const singleServer = (ctx) => ctx.setting("singleServer") === true;
/** A code whose count needs the lock: a limited number of uses, or one use per person. */
export const isLimited = (p) => p?.maxUses != null || p?.perPerson === true;
/** What `priceOrder` takes. */
export const pricingOf = (p) => ({ kind: p.kind, ...(p.kind === "percent" ? { valueBp: p.valueBp } : { cents: p.cents }), minOrderCents: p.minOrderCents ?? 0, productIds: p.productIds ?? null });

const view = (r) => ({ id: r.id, ...r.data });
const isPromo = (r) => r?.data && typeof r.data.code === "string" && (r.data.kind === "percent" || r.data.kind === "fixed");

// ── The journal (the core's journal: what happened, never who) ──────────────────────────────────────────────────
const EVENT = { unknown: "shop.promo.unknown", not_started: "shop.promo.dates", expired: "shop.promo.dates", exhausted: "shop.promo.exhausted", person_used: "shop.promo.person", single_server: "shop.promo.oneserver", blocked: "shop.promo.blocked" };
/** `code` is written only for a code that EXISTS: what a visitor typed for an unknown one could be anything (even an address). */
async function journal(ctx, reason, code) {
  await ctx.api.log?.write?.({ action: EVENT[reason] ?? "shop.promo.unusable", ...(code && reason !== "unknown" && reason !== "blocked" ? { data: { code } } : {}) });   // never throws
}

// ── Codes ──────────────────────────────────────────────────────────────────────────────────────────────────────
const wholeOrNull = (x) => (x === undefined || x === null || x === "" ? null : x);
/**
 * Create (`id` null) or change a code. `input`: { code, kind, valueBp | cents, startsAt?, endsAt?, maxUses?, perPerson?, minOrderCents?, productIds?, enabled?, confirmFull? }.
 * Dates are milliseconds. Returns { ok: true, id } | { ok: false, errors: { field: code } } | { ok: false, reason: "unknown" }.
 * Refused: a 100 % code without `confirmFull: true`; an enabled code with limited uses while `singleServer` is off (errors.enabled = "single_server").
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
  if (enabled && (maxUses !== null || perPerson) && !singleServer(ctx)) errors.enabled = "single_server";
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
/** Turn a code on or off. Turning on a code with limited uses is refused unless the site is declared to run on one server: { ok: false, reason: "single_server" }. */
export async function setEnabled(ctx, id, enabled) {
  const row = idOk(id) ? await ctx.api.store.get(id) : null;
  if (!isPromo(row)) return { ok: false, reason: "unknown" };
  if (enabled && isLimited(row.data) && !singleServer(ctx)) return { ok: false, reason: "single_server" };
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
/** The words of a refusal of `setEnabled` that the person who sells must read. */
export const refusalMessage = (ctx, reason) => (reason === "single_server" ? ctx.t("promoNeedsOneServer") : ctx.t("promoInvalid"));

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

/** Why this code cannot be used now ("" = it can). Dates, switch, and the one-server rule for a limited code. */
export function whyNot(ctx, promo, now) {
  if (!promo.enabled) return "disabled";
  if (promo.startsAt && now < promo.startsAt) return "not_started";
  if (promo.endsAt && now >= promo.endsAt) return "expired";
  if (isLimited(promo) && !singleServer(ctx)) return "single_server";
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
  const res = await withLock(lockKey(ctx, promo.id), async () => {
    const useId = await ctx.api.store.add("promoUses", { promoId: promo.id, code: promo.code, cartId: cart.id, orderId: null, personKey: "", state: "reserved", expiresAt: cart.expiresAt, amountCents: 0, confirmedAt: null }, { key: promo.id });
    if (isLimited(promo)) {
      const { ok } = accepted(await useRows(ctx, promo.id), promo, now);
      if (!ok.has(useId)) { await ctx.api.store.remove(useId); return refuse("exhausted", promo); }
    }
    return { ok: true, promo: { promoId: promo.id, useId, code: promo.code }, discountCents };
  });
  if (res.ok && old) await release(ctx, old);   // outside the lock above: the old use may belong to the same code
  return res;
}

/** The use keeps living as long as the cart does (the cart's timer restarted) or, once there is an order, as long as the order's hold. Never revives an ended one. */
export async function extend(ctx, useId, expiresAt, now = Date.now()) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data || row.data.state !== "reserved" || row.data.expiresAt <= now) return false;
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
  return withLock(lockKey(ctx, p.promoId), async () => {
    const use = await ctx.api.store.get(p.useId);
    const promo = await getPromo(ctx, p.promoId);
    const bad = async (detail) => { await journal(ctx, detail, promo?.code); return { ok: false, detail }; };
    if (!promo || use?.data?.state !== "reserved" || use.data.promoId !== promo.id || use.data.expiresAt <= now) return bad("expired");
    const why = whyNot(ctx, promo, now);
    if (why) return bad(why);
    if (discountOn(promo, lines) < 1) return bad("not_applicable");
    const rows = await useRows(ctx, promo.id);
    if (isLimited(promo) && !accepted(rows, promo, now).ok.has(p.useId)) return bad("exhausted");
    if (promo.perPerson) {
      const key = await personKey(ctx, email);
      if (rows.some((r) => r.id !== p.useId && liveUse(r.data, now) && r.data.personKey === key)) return bad("person_used");
      await ctx.api.store.update(p.useId, { ...use.data, personKey: key });
    }
    return { ok: true, pricing: pricingOf(promo), code: promo.code, useId: p.useId };
  });
}
/** The order exists: the use follows the order's hold and keeps the discount that was given. */
export async function attach(ctx, useId, orderId, holdUntil, amountCents) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data) return false;
  await ctx.api.store.update(useId, { ...row.data, orderId, expiresAt: holdUntil, amountCents });
  return true;
}
/** The payment succeeded. Idempotent. A payment that arrives after the hold ended still counts (the money is taken): it can only fill a code beyond its limit, never be refused. */
export async function confirm(ctx, useId, now = Date.now()) {
  const row = await ctx.api.store.get(useId);
  if (!row?.data) return false;
  return withLock(lockKey(ctx, row.data.promoId), async () => {
    const fresh = await ctx.api.store.get(useId);
    if (!fresh?.data || fresh.data.state === "confirmed") return Boolean(fresh?.data);
    await ctx.api.store.update(useId, { ...fresh.data, state: "confirmed", expiresAt: null, confirmedAt: now });
    await ctx.api.log?.write?.({ action: "shop.promo.used", data: { code: fresh.data.code, amount: formatMoney(fresh.data.amountCents ?? 0, currencyOf(ctx), ctx.locale) } });
    return true;
  });
}
/** Give the use back (idempotent). A confirmed use is given back only with `force` (the whole payment was refunded). The person's key goes with it. */
export async function release(ctx, useId, { force = false } = {}) {
  const row = useId ? await ctx.api.store.get(useId) : null;
  if (!row?.data) return false;
  return withLock(lockKey(ctx, row.data.promoId), async () => {
    const fresh = await ctx.api.store.get(useId);
    if (!fresh?.data || fresh.data.state === "released" || (fresh.data.state === "confirmed" && !force)) return false;
    await ctx.api.store.update(useId, { ...fresh.data, state: "released", personKey: "", expiresAt: null });
    return true;
  });
}
/** The customer data of an order is erased: the key made from the e-mail address goes too. The code, the date and the amount stay with the order. */
export async function forgetPerson(ctx, useId) {
  const row = useId ? await ctx.api.store.get(useId) : null;
  if (!row?.data?.personKey) return false;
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
  return withLock(`${ctx.instance.key}|promosecret`, async () => {
    const row = await ctx.api.store.getByKey("config", "promoSecret");
    if (typeof row?.data?.k === "string" && row.data.k.length >= 32) return row.data.k;
    const k = randomBytes(32).toString("hex");
    if (row) await ctx.api.store.update(row.id, { k }); else await ctx.api.store.add("config", { k }, { key: "promoSecret" });
    return k;
  });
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
