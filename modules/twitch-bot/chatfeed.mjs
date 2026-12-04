// (1.26.0) The chat feed for other modules: a small buffer IN MEMORY (nothing in the database, nothing in the journal) that a consumer reads with `ctx.api.topics.collect`.
// Topics provided: `chat.message`, `chat.remove`, `chat.clear` and `sponsor.promo`. The contract is in the README ("Chat feed for modules") and in docs/TOPICS.md.
// Off by default: with the setting "chatShare" off (and "sponsorPromo" off) nothing here runs, nothing is stored and no subscription exists.
// Never exposed: the Twitch ids of the person or of the channel, any token, the text of a command. Nothing here knows Twitch's details (see eventsub.mjs).
const v = new URL(import.meta.url).search; // la version du module se propage aux fichiers voisins (sinon l'ancien code resterait en cache après une mise à jour)
import { createHmac, randomBytes } from "node:crypto";
const st = await import(`./state.mjs${v}`);
const { diagnoseFast } = await import(`./listen.mjs${v}`);
const src = await import(`./sources.mjs${v}`);

/** What is kept: 100 messages, 100 removals, 50 promotions, none older than 5 minutes. */
export const KEEP = { message: 100, remove: 100, clear: 20, promo: 50, ageMs: 5 * 60_000 };
const KINDS = ["message", "remove", "clear", "promo"];
/** What a consumer reads of a person: display name 40 characters, login 40, badges 6. */
/**
 * `frags` as a list of strings (a consumer's schema holds strings only): "t:<text>" or "e:<emoteId>:<name>". Only the first two characters are a prefix, so a text that contains "e:" or ":" stays intact.
 * A consumer copies this function to read them. Anything else is dropped.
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
export const encodeFrag = (f) => (f.t === "emote" ? `e:${f.id}:${f.name}` : `t:${f.v}`);
export const BOUNDS = { display: 40, login: 40, badges: 6, frags: 60, text: 300, emoteName: 40 };

const bufferOf = (ctx) => { const m = st.memoryOf(ctx); return (m.feed ??= { message: [], remove: [], clear: [], promo: [] }); };

/**
 * The key of a person for a consumer: a salted hash that cannot be reversed (the salt is made once for the site and never leaves it), the same for one person from one message to the next
 * so that a consumer can group or remove their messages; the Twitch identifier itself is never published.
 */
export async function keyOf(ctx, userId) {
  const m = st.memoryOf(ctx);
  m.feedSalt ??= (await st.updateState(ctx, (d) => { if (typeof d.feedSalt !== "string" || d.feedSalt.length < 32) d.feedSalt = randomBytes(24).toString("hex"); })).feedSalt;
  return createHmac("sha256", m.feedSalt).update(String(userId)).digest("hex").slice(0, 24);
}
const fresh = (list, now) => { const keep = list.filter((x) => now - x.ts <= KEEP.ageMs); return keep.length === list.length ? list : keep; };
function put(ctx, kind, rec, now) {
  const b = bufferOf(ctx);
  b[kind] = fresh([...b[kind], rec], now).slice(-KEEP[kind]);
}
/** Forgets what a switch shares: the chat (messages, removals, clears) and/or the promotions. Called as soon as a read, a message or the 10-minute check finds the switch off, so nothing comes back when it is turned on again. */
export const clearFeed = (ctx, { chat = true, promo = true } = {}) => { const b = bufferOf(ctx); if (chat) { b.message = []; b.remove = []; b.clear = []; } if (promo) b.promo = []; };

/* ───────────── What goes in ───────────── */

/** A message that never goes to other modules: a command (starts with "!" or with the bot's own sign), or a known bot. */
export function filteredOut(chat, s) {
  const text = String(chat.text ?? "").trim();
  if (!text) return true;
  if (text.startsWith("!") || (s.prefix && text.startsWith(s.prefix))) return true;
  return s.bots.has(chat.login);
}

/**
 * A message from the chat arrives (called by the webhook only when the setting is on). Filters: commands, known bots, the bot's own messages, another channel's. Never throws.
 * Returns true when the message was kept.
 */
export async function onChat(ctx, s, chat, { now = Date.now() } = {}) {
  try {
    if (!s.chatShare) { clearFeed(ctx, { chat: true, promo: false }); return false; }
    if (filteredOut(chat, s)) return false;
    if (st.isOwnMessage(ctx, chat.messageId) || st.saidRecently(ctx, chat.text, now)) return false;   // what the bot said itself
    const d = await diagnoseFast(ctx, s).catch(() => null);
    if (d?.code === "ready") {
      if (chat.broadcasterId !== d.broadcasterId) return false;
      if (s.replyAs === "bot" && chat.chatterId === d.senderId) return false;   // the account that speaks for the bot
    }
    if (chat.foreign === true || !chat.fragments?.length) return false;   // a message of another channel (shared chat) is not ours to show
    // Only what the consumer may read is copied: a key instead of the Twitch identifier of the person, nothing of the channel.
    let total = 0;
    const frags = [];
    for (const f of chat.fragments) {
      if (frags.length >= BOUNDS.frags || total >= BOUNDS.text) break;
      const text = f.text.slice(0, BOUNDS.text - total);
      if (!text) continue;
      total += text.length;
      frags.push(f.type === "emote" && f.emoteId && !f.emoteId.includes(":") ? { t: "emote", id: f.emoteId, name: text.replaceAll(":", "").slice(0, BOUNDS.emoteName) } : { t: "text", v: text });
    }
    if (!frags.length) return false;
    const badges = [...new Set((chat.badgeIds ?? []).map((b) => b.set_id))].slice(0, BOUNDS.badges);
    put(ctx, "message", { id: chat.messageId, key: await keyOf(ctx, chat.chatterId), login: chat.login.slice(0, BOUNDS.login), display: (chat.name || chat.login).slice(0, BOUNDS.display), color: chat.color ?? "", badges, frags, ts: chat.ts ?? now }, now);
    return true;
  } catch { return false; }
}

/**
 * A message was deleted ({ messageId }), all the messages of one person were ({ targetId }: ban, timeout) or the whole chat was cleared ({ all: true }): the messages leave the buffer at once and
 * a record is kept for the consumers that already read them. `targetId` is turned into the same key as the messages; it is never published.
 */
export async function onRemove(ctx, s, remove, { now = Date.now() } = {}) {
  try {
    if (!s.chatShare || !remove) return false;
    const b = bufferOf(ctx), ts = remove.ts ?? now;
    if (remove.all === true) { b.message = []; put(ctx, "clear", { ts }, now); return true; }
    if (remove.messageId) { b.message = b.message.filter((m) => m.id !== remove.messageId); put(ctx, "remove", { id: String(remove.messageId).slice(0, 100), ts }, now); return true; }
    if (remove.targetId) { const key = await keyOf(ctx, remove.targetId); b.message = b.message.filter((m) => m.key !== key); put(ctx, "remove", { key, ts }, now); return true; }
    return false;
  } catch { return false; }
}

/** (T-041) A command that belongs to a sponsor card was really posted in the chat: the sponsors overlay may show that partner. Only when the setting "sponsorPromo" is on. */
export function onPartnerPromo(ctx, s, sponsorId, { now = Date.now() } = {}) {
  try {
    if (!s.sponsorPromo || !sponsorId) return false;
    put(ctx, "promo", { sponsorId: String(sponsorId).slice(0, 100), ts: now }, now);
    return true;
  } catch { return false; }
}

/* ───────────── What comes out (`exports` of the module) ───────────── */

const iso = (ms) => new Date(ms).toISOString();
const since = (from) => { const ms = from instanceof Date ? from.getTime() : typeof from === "string" ? Date.parse(from) : NaN; return Number.isFinite(ms) ? ms : -Infinity; };
const pick = (ctx, kind, { from, limit } = {}, now) => {
  const b = bufferOf(ctx), at = since(from), n = Math.min(KEEP[kind], Math.max(1, Math.trunc(Number(limit)) || 50));
  b[kind] = fresh(b[kind], now);
  return b[kind].filter((x) => x.ts >= at).slice(-n);   // oldest first; the start is included (a consumer keeps the identifiers it already has)
};

/**
 * The records of a topic, oldest first. A consumer asks for what is new with `ctx.api.topics.collect(topic, { from })` (the core hands `from` over as a date; the start is included, so a
 * consumer drops what it already has by `id`). `chat.clear` has no field of its own: its records carry `ts` only, so that `from` can order them.
 */
export function records(ctx, s, topic, query = {}, now = Date.now()) {
  if (!s.chatShare && topic.startsWith("chat.")) clearFeed(ctx, { chat: true, promo: false });
  if (!s.sponsorPromo && topic === "sponsor.promo") clearFeed(ctx, { chat: false, promo: true });
  if (topic === "chat.message") {
    if (!s.chatShare) return [];
    return pick(ctx, "message", query, now).map((m) => ({ id: m.id, ts: iso(m.ts), key: m.key, login: m.login, display: m.display, color: m.color, badges: [...m.badges], frags: m.frags.map(encodeFrag) }));
  }
  if (topic === "chat.remove") return s.chatShare ? pick(ctx, "remove", query, now).map((r) => ({ id: r.id ?? "", key: r.key ?? "", ts: iso(r.ts) })) : [];
  if (topic === "chat.clear") return s.chatShare ? pick(ctx, "clear", query, now).map((r) => ({ ts: iso(r.ts) })) : [];
  if (topic === "sponsor.promo") return s.sponsorPromo ? pick(ctx, "promo", query, now).map((p) => ({ sponsorId: p.sponsorId, ts: iso(p.ts) })) : [];
  return [];
}

/* ───────────── (1.26.1) The state of the sharing, for the admin card AND for the topic `chat.status` ───────────── */

/**
 * The reasons a consumer may read in `chat.status` (a fixed list, never free text), by the code the card works with. Empty reason: nothing to report.
 */
export const REASONS = { silent: "no_message", pending: "waiting_twitch", need_scope: "permission_missing", refused: "refused", twitch_down: "twitch_down", twitch_busy: "twitch_busy", need_chat: "chat_not_connected", unknown: "unknown" };

/**
 * The ONE place where the state of the sharing is decided (the card of the admin page and the topic `chat.status` both call it; the page is drawn only once the switch is on).
 * `d` = the diagnosis of the chat (`diagnose`), `state` = the stored state. Returns { state: "off" | "configured" | "degraded" | "notConfigured", code }, where `code` (a key of REASONS, or "") says why:
 * off = the switch is off; notConfigured = the chat itself is not connected; degraded = a subscription is missing or refused, or nothing came in for 10 minutes while live.
 */
export async function shareState(ctx, s, d, state, { now = Date.now() } = {}) {
  if (s.chatShare !== true) return { state: "off", code: "" };
  const sub = state?.feedSub ?? {};
  if (sub.code === "listening") {
    const last = Math.max(state.lastMessageAt ?? 0, sub.since ?? 0);
    const live = d.channel && now - last > 10 * 60_000 ? await src.liveState(ctx, d.channel).catch(() => null) : null;
    return live?.live ? { state: "degraded", code: "silent" } : { state: "configured", code: "" };
  }
  if (sub.code === "need_chat" || d.code !== "ready") return { state: "notConfigured", code: "need_chat" };
  return { state: "degraded", code: Object.hasOwn(REASONS, sub.code) && sub.code !== "silent" && sub.code !== "need_chat" ? sub.code : "unknown" };
}

/**
 * (1.26.1) The topic `chat.status`: ONE flat record `{ ts, sharing, state, reason }`, worked out at the time of the reading and never kept. `state` is "off" (the switch is off), "configured", "degraded" or "not_configured"
 * (the same as the card of the admin page; when the chat itself is not connected: "not_configured", reason "chat_not_connected"). `reason` is "" or a value of REASONS (only for degraded and not_configured). No identifier, no channel.
 */
export async function statusRecords(ctx, s, now = Date.now()) {
  let r = { state: "off", code: "" };
  if (s.chatShare === true) {
    try { r = await shareState(ctx, s, await diagnoseFast(ctx, s), await st.readState(ctx), { now }); } catch { r = { state: "degraded", code: "unknown" }; }
  }
  const state = r.state === "notConfigured" ? "not_configured" : r.state;
  return [{ ts: iso(now), sharing: s.chatShare === true, state, reason: state === "degraded" || state === "not_configured" ? REASONS[r.code] ?? "unknown" : "" }];
}

/** How many records are kept, by kind (for the tests and the card). */
export const counts = (ctx) => Object.fromEntries(KINDS.map((k) => [k, bufferOf(ctx)[k].length]));
