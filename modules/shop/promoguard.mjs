// Shop (not published): the limit on failed discount-code tries. Same scale as the core's limit on failed sign-ins (the core does not open its own to modules yet):
// after a number of failures the entry of codes pauses for 1 hour, then 3, 5, 8, 13, 21, 34, 55 and 89 hours at the most. A pause is NEVER permanent.
// Three scopes count at once: the typed code (hashed), the visitor's address (the core's salted fingerprint, never the address), and the whole shop.
// Kept in the store (collection "promoFails"), so a restart unlocks nobody. A failure is counted for ANY reason a code is refused (unknown, expired, used up...).
// A success does not reset anything: someone who owns one valid code must not be able to buy fresh tries with it.
// Only the entry of codes is paused: the cart, the checkout and the payment never wait for this limit.
// LIMIT: like the stock and the uses of a code, the counters are read, changed and written under a lock that lives in ONE process (see promo.mjs).
//   With several processes two failures at the same instant can be counted once: the pause then starts a little late. It never blocks anyone for good.
import { createHash } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { HOUR, DAY, withLock } = await import(`./lib.mjs${v}`);

/** Hours of pause, one step each time the failures of a scope reach its threshold again. The last step repeats. */
export const TIERS_HOURS = [1, 3, 5, 8, 13, 21, 34, 55, 89];
/** Failures before a pause starts, per scope. */
export const THRESHOLD = { code: 5, ip: 5, global: 200 };
const COUNT_QUIET_MS = DAY;        // the count of a scope restarts after a day without failure
const TIER_QUIET_MS = 7 * DAY;     // the steps fall back to the first after a week without failure

const keyOf = (scope, value) => `${scope}:${createHash("sha256").update(`shop:promofail:${scope}:${value}`).digest("hex")}`;
// `ns` (optional): another use of the same limiter (for example the pairing codes of the shop network) counts in its OWN counters, never in those of the discount codes.
// Without `ns` the keys are exactly the ones this file always used.
const scopesOf = ({ code, ip, ns }) => {
  const p = ns ? `${String(ns).slice(0, 20)}:` : "";
  return [["code", `${p}${String(code ?? "").slice(0, 80)}`], ["ip", `${p}${String(ip ?? "unknown").slice(0, 80)}`], ["global", `${p}all`]];
};

/** { blocked: false } | { blocked: true, until }: `until` is the end of the longest pause that applies (the earliest moment the entry of codes opens again). */
export async function check(ctx, who, now = Date.now()) {
  let until = 0;
  for (const [scope, value] of scopesOf(who)) {
    const row = await ctx.api.store.getByKey("promoFails", keyOf(scope, value));
    if (row?.data && Number(row.data.lockedUntil) > now) until = Math.max(until, Number(row.data.lockedUntil));
  }
  return until ? { blocked: true, until } : { blocked: false };
}

/** Count one failure on every scope. Returns the scopes whose pause started with this failure (to write one line to the journal). */
export async function fail(ctx, who, now = Date.now()) {
  const started = [];
  for (const [scope, value] of scopesOf(who)) {
    const key = keyOf(scope, value);
    await withLock(`${ctx.instance.key}|promofail|${key}`, async () => {
      const row = await ctx.api.store.getByKey("promoFails", key);
      let d = row?.data ? { ...row.data } : { scope, keyHash: key.slice(scope.length + 1), count: 0, tier: 0, lastAt: 0, lockedUntil: 0 };
      if (now - (d.lastAt ?? 0) > TIER_QUIET_MS) d = { ...d, count: 0, tier: 0 };
      else if (now - (d.lastAt ?? 0) > COUNT_QUIET_MS) d = { ...d, count: 0 };
      if (Number(d.lockedUntil) > now) return;   // already paused: the pause is not made longer by more tries
      d.count = (d.count ?? 0) + 1;
      d.lastAt = now;
      if (d.count >= THRESHOLD[scope]) {
        d.lockedUntil = now + TIERS_HOURS[Math.min(d.tier ?? 0, TIERS_HOURS.length - 1)] * HOUR;
        d.tier = (d.tier ?? 0) + 1;
        d.count = 0;
        started.push(scope);
      }
      if (row) await ctx.api.store.update(row.id, d); else await ctx.api.store.add("promoFails", d, { key });
    });
  }
  return started;
}

/** Housekeeping: counters that are quiet and not paused any more are removed. Idempotent, bounded. */
export async function purge(ctx, now = Date.now()) {
  const page = await ctx.api.store.page("promoFails", { order: "asc", limit: 200 });
  let removed = 0;
  for (const r of page.items) {
    const d = r.data ?? {};
    if (!(Number(d.lockedUntil) > now) && now - (d.lastAt ?? 0) > TIER_QUIET_MS) { await ctx.api.store.remove(r.id); removed++; }
  }
  return removed;
}
