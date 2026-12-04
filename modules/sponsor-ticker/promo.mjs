// (T-041) "Chat promotion": when the Twitch bot really posts the promotion of a sponsor in the chat (topic `sponsor.promo`, twitch-bot 1.26.0+), the overlay shows THAT sponsor at once
// for a set time, and the rotation waits meanwhile, then goes on exactly where it was.
// THE RULES (written once, here; pure, the clock is always passed in):
// - The state lives IN MEMORY only (never in the database): `{ cur: { id, from, until } | null, queue: [{ id, dur }], shift, clock, cursor, seen, last }`.
//   A lost memory (restart, update of the module) = no promotion running and `shift` back to 0: never an endless pause. The rotation then takes the order of the plain server clock again
//   (one jump at that moment, the only one).
// - Pause without a jump: while a promotion runs, the rotation's clock stands still; when it ends, `shift` grows by its length, so the rotation slot is computed from `now - shift`
//   (rotation.mjs `scheduledId(..., shift)`) and starts again from the very point where it stopped.
// - The same sponsor again while it is on screen: the promotion is prolonged, never beyond twice the set time in all. Another sponsor: it waits in a queue of 3 at most, then is ignored.
//   The same sponsor less than 5 seconds after its last accepted promotion: ignored (a burst of the same command).
// - A sponsor that is not in the list any more, or whose share is 0 % (T-039), is never shown: its promotion is ignored (and one that disappears while on screen ends at once).
// - A promotion whose time is already over when it is read (for example the bot's memory read again after a restart of this module) is ignored: never a pause in the past.
// Neighbour file: dynamic, versioned import (docs/HOT-UPDATE.md).

/** Bounds of the "Chat promotion" setting and of the queue. */
export const PROMO = { minSec: 5, maxSec: 300, defSec: 20, queueMax: 3, burstMs: 5000, stretch: 2, readMax: 50 };

/** The set time of a promotion in ms, from the setting (seconds, clamped to 5..300, 20 by default). */
export function promoMs(seconds) {
  const n = Number(seconds);
  return Math.round(Math.min(PROMO.maxSec, Math.max(PROMO.minSec, Number.isFinite(n) && n > 0 ? n : PROMO.defSec))) * 1000;
}

/** A fresh state: nothing running, no shift. */
export const emptyPromo = () => ({ cur: null, queue: [], shift: 0, clock: -Infinity, cursor: null, seen: [], last: {} });

/** Moves the state forward to `t` (ms): ends the promotions that are over (their length goes to `shift`), starts the next valid one of the queue right when the previous one ends,
 *  and ends at once a running promotion whose sponsor is no longer valid (`ok(id)` false). Never goes back in time. Returns the state (changed in place). */
export function settle(state, t, ok) {
  if (!(t >= state.clock)) return state;
  for (;;) {
    if (state.cur && !ok(state.cur.id)) state.cur.until = Math.max(state.cur.from, Math.min(state.cur.until, t));
    if (!state.cur || state.cur.until > t) break;
    const end = state.cur.until;
    state.shift += end - state.cur.from;
    state.cur = null;
    while (state.queue.length) {
      const next = state.queue.shift();
      if (ok(next.id)) { state.cur = { id: next.id, from: end, until: end + next.dur }; break; }
    }
  }
  state.clock = t;
  return state;
}

/** One promotion of sponsor `id` posted at `ts` (ms), with the set time `dur` (ms). The state must be settled to `ts` first (see `ingest`).
 *  Returns what happened: "start", "extend", "queue", or "ignored" with a reason ("invalid", "burst", "queued", "full"). */
export function offer(state, id, ts, dur, ok) {
  if (!id || !ok(id)) return "ignored:invalid";
  const last = state.last[id];
  if (last !== undefined && ts - last < PROMO.burstMs) return "ignored:burst";
  const from = Math.max(ts, state.clock);
  if (!state.cur) {
    state.cur = { id, from, until: from + dur };
    state.last[id] = ts;
    return "start";
  }
  if (state.cur.id === id) {
    state.cur.until = Math.min(state.cur.from + PROMO.stretch * dur, Math.max(state.cur.until, from + dur));
    state.last[id] = ts;
    return "extend";
  }
  if (state.queue.some((q) => q.id === id)) return "ignored:queued";
  if (state.queue.length >= PROMO.queueMax) return "ignored:full";
  state.queue.push({ id, dur });
  state.last[id] = ts;
  return "queue";
}

/** Reads the records `{ sponsorId, ts }` of the topic (oldest first or not: they are sorted here), skips the ones already seen and the ones whose time is over at `now`,
 *  and applies the others in order. `toId` turns a sponsor id of the bot into an item id of the overlay. Returns the state. */
export function ingest(state, records, now, dur, ok, toId) {
  const list = [];
  for (const r of Array.isArray(records) ? records : []) {
    const raw = typeof r?.ts === "string" ? Date.parse(r.ts) : typeof r?.ts === "number" ? r.ts : NaN;
    const sid = typeof r?.sponsorId === "string" ? r.sponsorId : "";
    if (!Number.isFinite(raw) || !sid) continue;
    list.push({ ts: Math.min(raw, now), key: `${raw}|${sid}`, id: toId(sid), raw });
  }
  list.sort((a, b) => a.ts - b.ts || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const r of list) {
    if (state.cursor !== null && (r.raw < state.cursor || (r.raw === state.cursor && state.seen.includes(r.key)))) continue;
    if (state.cursor === null || r.raw > state.cursor) { state.cursor = r.raw; state.seen = []; }
    state.seen.push(r.key);
    if (r.ts + dur <= now) continue;   // already over: never a pause in the past
    settle(state, r.ts, ok);
    offer(state, r.id, r.ts, dur, ok);
  }
  return settle(state, now, ok);
}

/** Where to start reading the topic: what was not read yet, never older than one set time (older promotions are over anyway). */
export const readFrom = (state, now, dur) => new Date(Math.max(state.cursor ?? -Infinity, now - dur));

/** What the page and the server use at `now`: the promotion on screen (`{ id, until }`) or null, and the shift of the rotation (ms) that applies outside of it, which is the one
 *  that will apply once the running promotion ends (during a promotion nothing of the rotation is on screen). */
export function promoView(state, now) {
  const cur = state.cur && now < state.cur.until ? state.cur : null;
  return { promo: cur ? { id: cur.id, until: cur.until } : null, shift: state.shift + (cur ? cur.until - cur.from : 0) };
}

/* ───────────── The memory of this module (one state per instance) ───────────── */
const memory = new Map();
/** The state of an instance (made on first use). */
export const promoState = (key) => { let s = memory.get(key); if (!s) { s = emptyPromo(); memory.set(key, s); } return s; };
/** Forgets the state of an instance (the setting was turned off), or of all of them (a restart, in the tests). */
export const forgetPromo = (key) => { if (key === undefined) memory.clear(); else memory.delete(key); };
