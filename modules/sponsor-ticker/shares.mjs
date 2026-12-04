// How often each sponsor appears (T-039): the pure rules of the split, in whole percents, the total always 100.
// THE RULE (written once, here): this file is a COPY of the core's `src/core/shares.ts` (field `kind: "shares"`, core 0.57.0): the same functions, the same results.
// The 59 shared vectors of the core (tests/fixtures/sponsor-ticker/shares-vectors.json) are replayed by tests/sponsor-ticker-shares.test.mjs against this copy, and the same file is replayed by
// the core against its own: if one side changes, its test fails. Change a rule in BOTH places, then in the vectors.
// The admin field and the assistant tools (`sponsor_shares_read`, `sponsor_shares_set`) call the same functions, so the screen and the tools never disagree.
// Neighbour file: dynamic, versioned import (docs/HOT-UPDATE.md).

/** An item may be shown at most this often (the total, in percent). */
export const SHARES_TOTAL = 100;
/** The share above which one item appears more often than all the others together. */
export const SHARES_DOMINANT = 50;

const has = (values, id) => Object.prototype.hasOwnProperty.call(values, id);
const at = (values, id) => values[id] ?? 0;
/** The locked ids: a Set, a list of ids, or a map `{ id: true }`. */
const lockedSet = (locks) => (!locks ? new Set() : locks instanceof Set ? new Set(locks) : Array.isArray(locks) ? new Set(locks) : new Set(Object.keys(locks).filter((k) => locks[k])));

/** Spreads `total` (a whole number) over `weights` in proportion, in whole numbers, by the largest remainder (ties: the earlier item first). All weights at 0 (or none positive): equal shares. Always sums to `total`. */
export function splitTotal(total, weights) {
  const n = weights.length;
  if (!n) return [];
  const t = Math.max(0, Math.round(total));
  const w = weights.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (sum > 0 ? (t * x) / sum : t / n));
  const base = raw.map(Math.floor);
  const left = t - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (let k = 0; k < left; k++) { const o = order[k]; if (o) base[o.i] = (base[o.i] ?? 0) + 1; }
  return base;
}

/** The sum of the locked shares of every item except `except`. */
export function lockedTotal(values, locks, except) {
  const l = lockedSet(locks);
  let t = 0;
  for (const id of Object.keys(values)) if (l.has(id) && id !== except) t += at(values, id);
  return t;
}

/** The highest value `id` can take: 100 minus the locked shares of the others (never below 0). */
export const maxShare = (values, locks, id) => Math.max(0, SHARES_TOTAL - lockedTotal(values, locks, id));

const orderOf = (values, order) => (order ? order.filter((id) => has(values, id)) : Object.keys(values));

/** Moves the share of `id` to `v` and spreads the rest over the unlocked others in proportion to their values (all at 0: equal shares), by the largest remainder. Returns NEW values.
 *  `id` obeys the OTHER locks only; when every other item is locked it takes everything that is left. `order`: the tie-breaker of the largest remainder (`Object.keys(values)` by default). */
export function moveShare(values, locks, id, v, order) {
  const ids = orderOf(values, order);
  if (!has(values, id)) return { ...values };
  const l = lockedSet(locks);
  const free = ids.filter((k) => k !== id && !l.has(k));
  const fixed = lockedTotal(values, l, id);
  const cap = Math.max(0, SHARES_TOTAL - fixed);
  let next = Number.isFinite(v) ? Math.max(0, Math.min(cap, Math.round(v))) : at(values, id);
  if (!free.length) next = cap;
  const parts = splitTotal(SHARES_TOTAL - next - fixed, free.map((k) => at(values, k)));
  return Object.fromEntries(ids.map((k) => [k, k === id ? next : l.has(k) ? at(values, k) : (parts[free.indexOf(k)] ?? 0)]));
}

/** "Split evenly": the unlocked items share `100 - locks` equally (largest remainder, earlier first); locked shares stay. Returns NEW values. */
export function splitEvenly(values, locks, order) {
  const ids = orderOf(values, order);
  const l = lockedSet(locks);
  const free = ids.filter((k) => !l.has(k));
  const parts = splitTotal(SHARES_TOTAL - lockedTotal(values, l), free.map(() => 1));
  return Object.fromEntries(ids.map((k) => [k, l.has(k) ? at(values, k) : (parts[free.indexOf(k)] ?? 0)]));
}

/** Reads the saved text (or an object): `{id: number}` with finite numbers of 0 or more only, `null` when it is not an object at all. Other entries are dropped. */
export function parseShares(raw) {
  let data = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return null;
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const entries = [];
  for (const [k, x] of Object.entries(data)) {
    const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
    if (Number.isFinite(n) && n >= 0) entries.push([k, n]);
  }
  return Object.fromEntries(entries);
}

/** The shares to use for the items `ids`, from what was saved (`raw`): absent, invalid or empty: equal shares (34/33/33); an id that is no longer in `ids` is dropped and its share goes to the others
 *  in proportion; a new id arrives at `floor(100 / (n + 1))`, n being how many there were before it, taken from the others in proportion; whole numbers, in the order of `ids`, ALWAYS 100 in total. */
export function normalizeShares(ids, raw) {
  const list = [...new Set(ids.map(String))];
  if (!list.length) return {};
  const saved = parseShares(raw);
  const known = saved ? list.filter((id) => has(saved, id)) : [];
  if (!saved || !known.length) { const even = splitTotal(SHARES_TOTAL, list.map(() => 1)); return Object.fromEntries(list.map((id, i) => [id, even[i] ?? 0])); }
  let ordered = known;
  let current = splitTotal(SHARES_TOTAL, known.map((id) => at(saved, id)));
  for (const id of list.filter((x) => !known.includes(x))) {
    const arrive = Math.floor(SHARES_TOTAL / (ordered.length + 1));
    current = [...splitTotal(SHARES_TOTAL - arrive, current), arrive];
    ordered = [...ordered, id];
  }
  const placed = Object.fromEntries(ordered.map((id, i) => [id, current[i] ?? 0]));
  return Object.fromEntries(list.map((id) => [id, placed[id] ?? 0]));
}

/** True when every share is a whole number from 0 to 100 and the total is 100. */
export const isValidSplit = (values) => {
  const v = Object.values(values);
  return v.every((x) => Number.isInteger(x) && x >= 0 && x <= SHARES_TOTAL) && (v.length === 0 || v.reduce((a, b) => a + b, 0) === SHARES_TOTAL);
};

/** Is the split "equal shares" (no lock, every share within 1 of the others)? Drives the "Equal shares" / "Custom split" state. */
export function isEven(values, locks) {
  const l = lockedSet(locks);
  const v = Object.values(values);
  return v.length > 0 && l.size === 0 && Math.max(...v) - Math.min(...v) <= 1;
}

/** What `sponsor_shares_set` asks, applied with the rules above. `ids`: the sponsors now; `current`: `{ id: share }` (already normalised); `locked`: ids; `changes`: `[{ id, share?, locked? }]`; `equalize`.
 *  Order: the locks first, then the shares one by one (each obeys the locks of the others, like moving a slider), then "split evenly" when asked.
 *  Returns `{ ok: true, values, locked, adjusted }` (`adjusted`: ids whose share changed although they were not named with a share) or `{ ok: false, code, ...params }`:
 *  `unknown` (id), `range` (a share that is not a whole number from 0 to 100; `max` is 100), `cap` (above `max`, with `locked` the total of the locks of the others), `locks` (every sponsor locked and the total is not 100). */
export function applyChanges(ids, current, locked, changes, equalize) {
  const list = [...new Set(ids)];
  for (const c of changes) if (!list.includes(c.id)) return { ok: false, code: "unknown", id: c.id };
  const locks = new Set(list.filter((id) => locked.includes(id)));
  for (const c of changes) if (typeof c.locked === "boolean") { if (c.locked) locks.add(c.id); else locks.delete(c.id); }
  let values = Object.fromEntries(list.map((id) => [id, at(current, id)]));
  const named = new Set();
  for (const c of changes) {
    if (c.share === undefined) continue;
    if (!Number.isInteger(c.share) || c.share < 0 || c.share > SHARES_TOTAL) return { ok: false, code: "range", max: SHARES_TOTAL, id: c.id };
    const cap = maxShare(values, locks, c.id);
    if (c.share > cap) return { ok: false, code: "cap", max: cap, locked: SHARES_TOTAL - cap, id: c.id };
    values = moveShare(values, locks, c.id, c.share, list);
    named.add(c.id);
  }
  if (equalize) values = splitEvenly(values, locks, list);
  if (list.length && locks.size === list.length && Object.values(values).reduce((a, b) => a + b, 0) !== SHARES_TOTAL) return { ok: false, code: "locks" };
  const adjusted = list.filter((id) => values[id] !== at(current, id) && !named.has(id));
  return { ok: true, values, locked: list.filter((id) => locks.has(id)), adjusted };
}
