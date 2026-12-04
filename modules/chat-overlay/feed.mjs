// What the page reads: the chat of the Twitch bot (topics `chat.message`, `chat.remove`, `chat.clear`, twitch-bot 1.26.0), cleaned and made small.
// The chat is UNTRUSTED: every field is checked again here (the bot already bounds them; a module never trusts another one), and the page only ever writes it as text.
// Never sent to a browser: the `key` of a person, the `login`, anything that is not shown. Nothing is written to the database or to a journal; the memory is bounded.

/**
 * The address of an emote picture, built by THIS module from the emote identifier only (the chat never gives an address).
 * The one place that knows the Twitch picture server. Checked against Twitch's documentation (template emoticons/v2/{id}/{format}/{theme_mode}/{scale}, read 2026-12-04): if it changes, change it here only.
 */
export const EMOTE_URL = "https://static-cdn.jtvnw.net/emoticons/v2/{id}/static/dark/1.0";
export const EMOTE_HOST = "static-cdn.jtvnw.net";

/** Bounds of what is kept and sent (the bot's own bounds, checked again). */
export const LIMITS = { display: 40, badges: 6, frags: 60, text: 300, emoteName: 40, messages: 60, removed: 200, keyIds: 600, ageMs: 5 * 60_000, graceMs: 15_000 };

/** The Twitch badges this page shows, as a short code. Anything else is dropped. */
export const BADGES = { broadcaster: "b", moderator: "m", vip: "v", subscriber: "s", founder: "s" };

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
export const EMOTE_ID_RE = /^[A-Za-z0-9_]{1,80}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// Control characters, text-direction marks (Arabic letter mark included) and isolates, zero-width space and word joiner, line and paragraph separators: never shown (the zero-width joiner stays: emoji sequences need it) (a message cannot reorder the page or break lines).
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2060\u202a-\u202e\u2066-\u2069\u2028\u2029\ufeff]/g;

export const cleanText = (value, max) => String(value ?? "").replace(UNSAFE_CHARS, " ").slice(0, max);

/**
 * `frags` of a `chat.message` record: "t:<text>" or "e:<emoteId>:<name>". Copy of `decodeFrags` in twitch-bot/chatfeed.mjs (a module cannot import another one).
 * Only the first two characters are a prefix, so a text containing "e:" or ":" stays intact. Anything else is dropped.
 */
export function decodeFrags(frags) {
  const out = [];
  for (const f of Array.isArray(frags) ? frags : []) {
    if (typeof f !== "string") continue;
    if (f.startsWith("t:")) out.push({ t: "text", v: f.slice(2) });
    else if (f.startsWith("e:")) { const rest = f.slice(2), i = rest.indexOf(":"); if (i > 0) out.push({ t: "emote", id: rest.slice(0, i), name: rest.slice(i + 1) }); }
  }
  return out;
}

const timeOf = (ts) => { const ms = typeof ts === "number" ? ts : Date.parse(String(ts ?? "")); return Number.isFinite(ms) ? ms : NaN; };

/**
 * One record of `chat.message` → what the page receives, or null. Short names keep the answer small:
 * `i` id, `t` time (ms), `n` name shown, `c` colour (#RRGGBB or ""), `b` badge codes, `f` pieces ([ "t", text ] or [ "e", emoteId, name ]).
 */
export function cleanMessage(rec) {
  if (!rec || typeof rec !== "object") return null;
  const id = String(rec.id ?? "");
  const t = timeOf(rec.ts);
  if (!ID_RE.test(id) || !Number.isFinite(t)) return null;
  const n = cleanText(rec.display, LIMITS.display).trim();
  if (!n) return null;
  const c = typeof rec.color === "string" && COLOR_RE.test(rec.color) ? rec.color.toLowerCase() : "";
  const b = [...new Set((Array.isArray(rec.badges) ? rec.badges : []).slice(0, LIMITS.badges).map((x) => (Object.hasOwn(BADGES, String(x)) ? BADGES[String(x)] : null)).filter(Boolean))]; // own keys only: « __proto__ » is not a badge
  const f = [];
  let total = 0;
  for (const p of decodeFrags(rec.frags)) {
    if (f.length >= LIMITS.frags || total >= LIMITS.text) break;
    if (p.t === "emote") {
      const name = cleanText(p.name, LIMITS.emoteName).replaceAll(":", "").trim();
      if (EMOTE_ID_RE.test(p.id) && name) { f.push(["e", p.id, name]); total += name.length; }
      else if (name) { const v = name.slice(0, LIMITS.text - total); f.push(["t", v]); total += v.length; }
    } else {
      const v = cleanText(p.v, LIMITS.text - total);
      if (v) { f.push(["t", v]); total += v.length; }
    }
  }
  if (!f.length) return null;
  return { i: id, t, n, c, b, f };
}

/* ───────────── Memory per instance (bounded, nothing written anywhere) ───────────── */

const memory = new Map(); // instance key → { ids: Map(personKey → { ids: Set, at }), snap, snapAt, lastMessageAt }
const mem = (instanceKey) => {
  let m = memory.get(instanceKey);
  if (!m) { m = { ids: new Map(), snap: null, snapAt: 0, lastMessageAt: 0 }; memory.set(instanceKey, m); }
  return m;
};
/** Forgets everything (tests; a deleted instance). */
export const forget = (instanceKey) => { if (instanceKey === undefined) memory.clear(); else memory.delete(instanceKey); };
/** When a message was last seen for this instance (ms), or 0. */
export const lastMessageAt = (instanceKey) => memory.get(instanceKey)?.lastMessageAt ?? 0;

/** Remembers which message belongs to which person (the `key` of the bot), so that a removal "all messages of this person" becomes a list of message ids. The key never leaves the server. */
function remember(m, personKey, id, now) {
  if (typeof personKey !== "string" || !personKey || personKey.length > 100) return;
  const e = m.ids.get(personKey) ?? { ids: new Set(), at: now };
  e.ids.add(id); e.at = now;
  if (e.ids.size > 60) e.ids.delete(e.ids.values().next().value);
  m.ids.delete(personKey); m.ids.set(personKey, e);
  let total = 0;
  for (const v of m.ids.values()) total += v.ids.size;
  for (const [k, v] of m.ids) { if (total <= LIMITS.keyIds && now - v.at <= 2 * LIMITS.ageMs) break; m.ids.delete(k); total -= v.ids.size; }
}

const safeCollect = async (ctx, topic, opts) => { try { const r = await ctx.api.topics.collect(topic, opts); return Array.isArray(r) ? r : []; } catch { return null; } }; // null: the reading failed

/**
 * What the chat holds now: messages of the last 5 minutes (oldest first, 60 at most), the ids removed since, the time of the last clear.
 * Computed at most once a second per instance, whatever the number of pages that ask (an OBS source and every phone).
 */
export async function snapshot(ctx, { now = Date.now() } = {}) {
  const m = mem(ctx.instance.key);
  if (m.snap && now - m.snapAt < 1000 && now >= m.snapAt) return m.snap;
  const from = new Date(now - LIMITS.ageMs);
  const read = await Promise.all([
    safeCollect(ctx, "chat.message", { from, limit: 100 }),
    safeCollect(ctx, "chat.remove", { from, limit: 100 }),
    safeCollect(ctx, "chat.clear", { from, limit: 20 }),
  ]);
  const failed = read.some((r) => r === null);
  const [rawMsgs, rawRemoves, rawClears] = read.map((r) => r ?? []);
  const seen = new Set();
  const msgs = [];
  for (const rec of rawMsgs) {
    const c = cleanMessage(rec);
    if (!c || seen.has(c.i)) continue;
    seen.add(c.i);
    remember(m, rec.key, c.i, now);
    msgs.push(c);
  }
  msgs.sort((a, b) => a.t - b.t);
  const removed = [];
  for (const r of rawRemoves) {
    const t = timeOf(r?.ts);
    if (!Number.isFinite(t)) continue;
    const id = String(r?.id ?? "");
    if (id && ID_RE.test(id)) removed.push([id, t]);
    else if (typeof r?.key === "string" && r.key) for (const x of m.ids.get(r.key)?.ids ?? []) removed.push([x, t]);
  }
  let clear = 0;
  for (const c of rawClears) { const t = timeOf(c?.ts); if (Number.isFinite(t) && t > clear) clear = t; }
  const gone = new Set(removed.map((r) => r[0]));
  const kept = msgs.filter((x) => !gone.has(x.i) && x.t > clear).slice(-LIMITS.messages);
  if (kept.length) m.lastMessageAt = now;
  m.snap = { now, msgs: kept, removed: removed.slice(-LIMITS.removed), clear, failed };
  m.snapAt = now;
  return m.snap;
}

/** The answer for one page: what is new since `since` (ms, from the previous answer), with a margin for records that arrive late. Small on purpose. */
export function answerFor(snap, since) {
  const s = Number.isFinite(since) && since > 0 ? since - LIMITS.graceMs : 0;
  return {
    now: snap.now,
    msgs: snap.msgs.filter((x) => x.t >= s),
    rm: [...new Set(snap.removed.filter((r) => r[1] >= s).map((r) => r[0]))],
    clear: snap.clear >= s ? snap.clear : 0,
  };
}
