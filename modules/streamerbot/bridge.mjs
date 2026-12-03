// The heart of the module: the queue of actions for Streamer.bot, the cut switch, the pairing, the allow list, the signals received from Streamer.bot.
// Streamer.bot ALWAYS comes to fetch (a timer in Streamer.bot runs the code copied from the page): nothing is opened on the streamer's computer, and the site never
// sends code, only the NAME of an allowed action and a few cleaned words (who, which reward, the viewer's message).
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
const v = new URL(import.meta.url).search; // the module version is passed on to neighbour files (otherwise an update would keep the old code in cache)
const S = await import(`./store.mjs${v}`);
const { liveNow, isOpen, shouldNoteLive } = await import(`./live.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);
const { line, actionName, nameKey } = await import(`./clean.mjs${v}`);
const { allowList, allowedName, resetAllow } = await import(`./allow.mjs${v}`);

export const REF_RE = /^[A-Za-z0-9._:-]{1,80}$/;
export const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
export const SECRET_RE = /^[A-Za-z0-9_-]{32,80}$/;
export const OFFLINE_MS = 60_000;
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // no 0/O nor 1/I/L
export const CODE_LENGTH = 8, CODE_TTL_MS = 10 * 60_000, CODE_TRIES = 5;
export const ACK_STATUSES = ["done", "failed", "ignored"];
export const ACK_CODES = ["ok", "unmapped", "error", "expired"];
export const REASONS = ["off", "offline", "not_live", "busy", "unknown_key", "not_paired"];
export const SIGNAL_KINDS = ["scene", "game", "event"];
export const ARG_MAX = { user: 25, reward: 45, message: 200 };
export const TEST_LIMITS = { gapMs: 3000, perHour: 30, burst: 5 };
export const EVENT_SECRET = "eventSecret";   // name of the sealed value (ctx.api.secrets) that lets the page show the event address again
const iso = (ms) => new Date(ms).toISOString();
export const sha256hex = (s) => createHash("sha256").update(String(s)).digest("hex");
const safeEqualHex = (a, b) => a.length === b.length && a.length > 0 && timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const label = (s, n = 40) => line(typeof s === "string" ? s : "", n);

/* ───────────── In memory: rates, last sign of life ───────────── */

const mems = new Map();
const mem = (ctx) => {
  const k = ctx.instance.key;
  if (!mems.has(k)) mems.set(k, { seen: 0, pull: 0, pairFp: new Map(), pairAll: [], fails: new Map(), acks: [], tests: [], events: [] });
  return mems.get(k);
};
export const resetMemory = () => { mems.clear(); resetAllow(); };

function slide(list, now, windowMs, max) {
  while (list.length && now - list[0] >= windowMs) list.shift();
  if (list.length >= max) return Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000));
  list.push(now);
  return 0;
}
function slideKey(map, key, now, windowMs, max, cap = 2000) {
  let list = map.get(key);
  if (!list) { list = []; map.set(key, list); if (map.size > cap) for (const [k, l] of map) { if (!l.length || now - l[l.length - 1] >= windowMs) map.delete(k); if (map.size <= cap) break; } }
  return slide(list, now, windowMs, max);
}

export const noteSeen = (ctx, now) => { mem(ctx).seen = now; };
export const lastSeenOf = (ctx, core) => Math.max(core.lastSeenAt || 0, mem(ctx).seen || 0);
/** One poll: 0 when it passes, otherwise the seconds to wait (at least 1 s between two). */
export function takePull(ctx, now) {
  const m = mem(ctx);
  if (now - m.pull < 1000 && now >= m.pull) return Math.max(1, Math.ceil((1000 - (now - m.pull)) / 1000));
  m.pull = now;
  return 0;
}
export const takeAck = (ctx, now) => slide(mem(ctx).acks, now, 10_000, 60);
/** Signals from Streamer.bot: 30 per minute for the whole instance. */
export const takeEvent = (ctx, now) => slide(mem(ctx).events, now, 60_000, 30);
export function takeTest(ctx, now) {
  const m = mem(ctx);
  while (m.tests.length && now - m.tests[0] >= 3600_000) m.tests.shift();
  const recent = m.tests.filter((t) => now - t < TEST_LIMITS.gapMs);
  if (recent.length >= TEST_LIMITS.burst) return Math.max(1, Math.ceil((TEST_LIMITS.gapMs - (now - recent[0])) / 1000));
  if (m.tests.length >= TEST_LIMITS.perHour) return Math.max(1, Math.ceil((3600_000 - (now - m.tests[0])) / 1000));
  m.tests.push(now);
  return 0;
}
/** Pairing: 10 tries per hour and per visitor, 60 in all. */
export function takePair(ctx, who, now) {
  const m = mem(ctx);
  return Math.max(slideKey(m.pairFp, who, now, 3600_000, 10), slide(m.pairAll, now, 3600_000, 60));
}
/** Refused tokens or addresses: 20 per 5 minutes and per visitor, then only "wait". */
export function failedAuth(ctx, who, now) { return slideKey(mem(ctx).fails, who, now, 300_000, 20); }
export function authBlocked(ctx, who, now) { const l = mem(ctx).fails.get(who); return !!l && l.filter((t) => now - t < 300_000).length >= 20; }

/* ───────────── Paired Streamer.bot ───────────── */

/** Checks "Authorization: Bearer …": the state document if the token is the paired one, otherwise null. Constant-time comparison of hashes. */
export async function authenticate(ctx, request) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec((request.headers.get("authorization") ?? "").trim());
  const core = await S.peek(ctx, "core");
  const stored = core.paired?.tokenHash;
  const same = safeEqualHex(sha256hex(m ? m[1] : "no-token"), typeof stored === "string" ? stored : sha256hex("no-device"));
  return m && stored && same ? core : null;
}

function randomCode() {
  let out = "";
  while (out.length < CODE_LENGTH) for (const b of randomBytes(16)) { if (b < 248 && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length]; }
  return out;   // 248 = 31 × 8: no bias
}
const normalizeCode = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A new pairing code (the previous one stops working). Returns { code, expiresAt }. */
export function createPairing(ctx, { now = Date.now() } = {}) {
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const code = randomCode();
    core.pending = { code, createdAt: now, expiresAt: now + CODE_TTL_MS, tries: 0 };
    await S.addLog(db, { kind: "system", event: "pair_code" });
    return { code, expiresAt: now + CODE_TTL_MS };
  }, { now });
}

/**
 * Streamer.bot shows the code (first run of the copied code). Returns { ok: true, token } or { ok: false }.
 * The token is given only here, once; only its SHA-256 hash is kept. A code works once; 5 wrong tries cancel it; it lives 10 minutes.
 */
export function redeemCode(ctx, { code }, { now = Date.now() } = {}) {
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (core.pending && core.pending.expiresAt <= now) core.pending = null;
    if (!core.pending) return { ok: false };
    const given = normalizeCode(code);
    if (!(given.length === CODE_LENGTH && safeEqualHex(sha256hex(given), sha256hex(core.pending.code)))) {
      core.pending.tries = (core.pending.tries || 0) + 1;
      if (core.pending.tries >= CODE_TRIES) { core.pending = null; await S.addLog(db, { kind: "system", event: "pair_locked" }); S.noteEvent(db, "pairing.locked", null, "warn"); }
      return { ok: false };
    }
    const token = randomBytes(32).toString("base64url");
    const replaced = !!core.paired;
    core.paired = { tokenHash: sha256hex(token), at: now };
    core.pending = null;
    core.unmapped = [];
    core.lastSeenAt = 0;
    mem(ctx).seen = 0;
    await S.addLog(db, { kind: "system", event: replaced ? "repaired" : "paired" });
    S.noteEvent(db, "device.paired", { replaced });   // the pairing happens from Streamer.bot, not from the page: the core does not see it by itself
    return { ok: true, token };
  }, { now });
}

/** Unpairs: the token stops working, what waited in the queue is refused (points are given back by the caller). */
export function unpair(ctx, { now = Date.now() } = {}) {
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (!core.paired) return { ok: true, changed: false };
    core.paired = null; core.pending = null; core.unmapped = []; core.lastSeenAt = 0;
    mem(ctx).seen = 0;
    await cancelQueue(db, "not_paired");
    await S.addLog(db, { kind: "system", event: "unpaired" });
    return { ok: true, changed: true };
  }, { now });
}

/* ───────────── The event address (Streamer.bot → site) ───────────── */

/**
 * A new secret event address: `<site>/m/<key>/event/<secret>`. Only the hash is used to check a call; the value itself is sealed (ctx.api.secrets)
 * so that the page can show it again in its "Edit" window. The previous address stops working. Returns { ok: true, secret } or { ok: false }.
 */
export async function createEventAddress(ctx, { now = Date.now() } = {}) {
  const secret = randomBytes(24).toString("base64url");
  const sealed = await ctx.api.secrets?.set?.(EVENT_SECRET, secret);
  if (!sealed?.ok) return { ok: false };
  await S.transact(ctx, async (db) => {
    const core = await db.core();
    const replaced = !!core.eventHash;
    core.eventHash = sha256hex(secret);
    core.eventAt = now;
    await S.addLog(db, { kind: "system", event: replaced ? "event_new" : "event_on" });
  }, { now, sweep: false });
  return { ok: true, secret };
}
export async function removeEventAddress(ctx, { now = Date.now() } = {}) {
  await ctx.api.secrets?.remove?.(EVENT_SECRET);
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (!core.eventHash) return { ok: true, changed: false };
    core.eventHash = null; core.eventAt = 0;
    await S.addLog(db, { kind: "system", event: "event_off" });
    return { ok: true, changed: true };
  }, { now, sweep: false });
}
/** The full event address, or null (none, or sealed on another server: the page then offers a new one). */
export async function eventAddress(ctx, core) {
  if (!core.eventHash) return null;
  const secret = await ctx.api.secrets?.get?.(EVENT_SECRET);
  if (typeof secret !== "string" || !SECRET_RE.test(secret) || !safeEqualHex(sha256hex(secret), core.eventHash)) return null;
  return `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/m/${ctx.instance.key}/event/${secret}`;
}
export function eventAuth(core, secret) {
  const ok = typeof secret === "string" && SECRET_RE.test(secret);
  return safeEqualHex(sha256hex(ok ? secret : "no-secret"), typeof core.eventHash === "string" ? core.eventHash : sha256hex("no-address")) && ok && !!core.eventHash;
}

/** A signal from Streamer.bot: { kind: scene | game | event, name?, value? }, cleaned. Returns { ok: true } or { ok: false, error }. Kept: the last 20. */
export function recordSignal(ctx, raw, now = Date.now()) {
  const kind = typeof raw?.kind === "string" ? raw.kind.trim().toLowerCase() : "";
  if (!SIGNAL_KINDS.includes(kind)) return Promise.resolve({ ok: false, error: "bad_kind" });
  const name = kind === "event" ? label(raw?.name, 40) : "";
  const value = label(raw?.value, 100);
  if (kind === "event" ? !name : !value) return Promise.resolve({ ok: false, error: "empty" });
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    core.signals = [{ kind, ...(name ? { name } : {}), ...(value ? { value } : {}), at: now }, ...core.signals].slice(0, S.LIMITS.signals);
    return { ok: true };
  }, { now, sweep: false });
}
/** The latest scene and game seen, and the latest signals. */
export const latest = (core, kind) => core.signals.find((s) => s && s.kind === kind) ?? null;

/* ───────────── The allow list (owner's names) ───────────── */

/** Adds a name. Returns { ok: true, name } or { ok: false, code: "empty" | "long" | "dup" | "too_many" }. */
export function allowAdd(ctx, raw, now = Date.now()) {
  const n = actionName(raw);
  if (!n.ok) return Promise.resolve({ ok: false, code: n.code });
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (core.allowed.some((a) => nameKey(a?.name) === nameKey(n.text))) return { ok: false, code: "dup" };
    if (core.allowed.length >= S.LIMITS.allowed) return { ok: false, code: "too_many" };
    core.allowed.push({ name: n.text, at: now });
    return { ok: true, name: n.text };
  }, { now, sweep: false });
}
export function allowRemove(ctx, raw, now = Date.now()) {
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const before = core.allowed.length;
    core.allowed = core.allowed.filter((a) => nameKey(a?.name) !== nameKey(raw));
    return { ok: core.allowed.length !== before };
  }, { now, sweep: false });
}

/* ───────────── Cut switch ───────────── */

async function cancelQueue(db, code) {
  const queue = await db.queue();
  const gone = queue.items;
  queue.items = [];
  for (const a of gone) {
    await S.addResult(db, { id: a.id, ref: a.ref ?? null, status: "refused", code });
    await S.updateLog(db, a.id, { status: "refused", code });
  }
  return gone.length;
}

/** The page button and the assistants are noted by the core already: only the calls from another module (Twitch bot…) go to the history. */
const whoLogged = (who) => who !== "admin" && !who.startsWith("mcp:");
const byOf = (by) => label(typeof by === "string" ? by : "", 40);

/** "Cut everything": nothing is sent any more, what waited is refused. `by`: who asks ("owner", "mod:name", "admin"…). */
export function stop(ctx, args, now = Date.now()) {
  const who = byOf(args?.by);
  if (!who) return Promise.resolve({ ok: false, reason: "invalid_by" });
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const was = core.enabled;
    core.enabled = false;
    if (was) { core.stoppedAt = now; core.stoppedBy = who; }
    const cancelled = await cancelQueue(db, "off");
    if (was || cancelled) await S.addLog(db, { kind: "system", event: "stop", by: /^mod:/i.test(who) ? "mod" : who === "admin" ? "admin" : "other" });
    if (was && whoLogged(who)) S.noteEvent(db, "circuit.cut", null, "warn");   // never the name of who cut
    return { ok: true, enabled: false };
  }, { now });
}

/** "Resume". A moderator ("mod:…") may cut, never resume. */
export function start(ctx, args, now = Date.now()) {
  const who = byOf(args?.by);
  if (!who) return Promise.resolve({ ok: false, reason: "invalid_by" });
  if (/^mod:/i.test(who)) return Promise.resolve({ ok: false, reason: "forbidden" });
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (!core.enabled) {
      await S.addLog(db, { kind: "system", event: "start" });
      if (whoLogged(who)) S.noteEvent(db, "circuit.resumed");
    }
    core.enabled = true; core.stoppedAt = null; core.stoppedBy = null;
    return { ok: true, enabled: true };
  }, { now });
}

/* ───────────── State ───────────── */

export async function openNow(db, live, { note = true } = {}) {
  const core = await db.core();
  if (note && shouldNoteLive(live, core.lastLiveAt || 0, db.now)) core.lastLiveAt = db.now;
  return isOpen(live, core.lastLiveAt || 0, db.now);
}

/** { enabled, paired, lastSeenAt, live, queued }: no secret. */
export async function status(ctx, now = Date.now()) {
  const live = await liveNow(ctx, now);
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const open = await openNow(db, live, { note: false });
    const seen = lastSeenOf(ctx, core);
    return { enabled: core.enabled !== false, paired: !!core.paired, lastSeenAt: seen ? iso(seen) : null, live: open, queued: (await db.queue()).items.length };
  }, { now });
}

/* ───────────── Queue an action ───────────── */

/** The arguments given to Streamer.bot: three cleaned words at most, nothing else. */
export function argsOf(a, test) {
  const out = {};
  const user = test ? "Test" : label(a.viewer, ARG_MAX.user);
  const reward = label(a.reward, ARG_MAX.reward);
  const message = label(a.text, ARG_MAX.message);
  if (user) out.user = user;
  if (reward) out.reward = reward;
  if (message) out.message = message;
  return out;
}

/**
 * The service contract: enqueue({ name, viewer?, reward?, text?, ref, test? }) → { ok: true, id } | { ok: false, reason }.
 * `name` must be on the allow list (otherwise `unknown_key`). A test (`test: true`) may run outside a live, never when cut nor unpaired, carries `test: true`.
 */
export async function enqueue(ctx, args, { test = false, counted = false, now = Date.now() } = {}) {
  const a = args && typeof args === "object" ? args : {};
  if (test && !counted) {
    const wait = takeTest(ctx, now);
    if (wait) return { ok: false, reason: "rate", retryAfter: wait };
  }
  const ref = typeof a.ref === "string" && REF_RE.test(a.ref) ? a.ref : null;
  const s = settingsOf(ctx);
  const core0 = await S.peek(ctx, "core");
  const name = await allowedName(ctx, core0, a.name, now);
  const live = !test && name ? await liveNow(ctx, now) : { source: "none", live: false, known: false };
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const refuse = async (reason) => {
      await S.addLog(db, { id: null, kind: "action", name: label(a.name, 60), status: "refused", code: reason, ...(test ? { test: true } : {}) });
      if (reason === "offline" && !test) S.noteEvent(db, "link.offline", { action: label(a.name, 60) }, "warn");
      return { ok: false, reason };
    };
    if (!name) return refuse("unknown_key");
    if (!core.paired) return refuse("not_paired");
    if (core.enabled === false) return refuse("off");
    const open = await openNow(db, live);
    if (!test && !open) return refuse("not_live");
    if (now - lastSeenOf(ctx, core) > OFFLINE_MS) return refuse("offline");
    const queue = await db.queue();
    if (ref) {
      const known = queue.items.find((x) => x.ref === ref) ?? (await db.results()).items.find((x) => x.ref === ref);
      if (known) return { ok: true, id: known.id };
    }
    if (queue.items.length >= S.LIMITS.queue) return refuse("busy");
    core.seq += 1;
    const id = S.newId();
    const params = argsOf(a, test);
    queue.items.push({ id, seq: core.seq, name, args: params, ref, issuedAt: now, expiresAt: now + s.expirySeconds * 1000, deliveries: 0, ...(test ? { test: true } : {}) });
    await S.addLog(db, { id, kind: "action", name, status: "queued", code: null, ...(params.user && !test ? { viewer: params.user } : {}), ...(test ? { test: true } : {}) });
    return { ok: true, id };
  }, { now });
}

/** The owner's test: 1 every 3 seconds, 30 per hour. */
export async function testSend(ctx, { name }, now = Date.now()) {
  const m = mem(ctx);
  const gap = m.tests.length ? Math.ceil((TEST_LIMITS.gapMs - (now - m.tests[m.tests.length - 1])) / 1000) : 0;
  if (gap > 0) return { ok: false, reason: "rate", retryAfter: gap };
  const wait = takeTest(ctx, now);
  if (wait) return { ok: false, reason: "rate", retryAfter: wait };
  return enqueue(ctx, { name, ref: null }, { test: true, counted: true, now });
}

/* ───────────── Poll and acknowledgement (routes) ───────────── */

/** Gives the actions to Streamer.bot: those after `cursor`, never more than 3 times each, only when open (not cut, live). */
export async function pull(ctx, { cursor, limit }, now = Date.now()) {
  const idle = (await S.peek(ctx, "queue")).items.length === 0;
  const live = await liveNow(ctx, now, { passive: idle });
  const s = settingsOf(ctx);
  noteSeen(ctx, now);
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    if (now - (core.lastSeenAt || 0) >= 20_000) core.lastSeenAt = now;
    const open = await openNow(db, live);
    const queue = await db.queue();
    const actions = [];
    let maxSeq = 0;
    if (core.enabled !== false) {
      for (const a of queue.items) {
        if (actions.length >= limit) break;
        if (a.seq <= cursor || a.deliveries >= S.LIMITS.deliveries) continue;
        if (!open && !a.test) continue;
        a.deliveries += 1;
        maxSeq = Math.max(maxSeq, a.seq);
        actions.push({ id: a.id, name: a.name, args: { ...(a.args ?? {}) }, expiresAt: iso(a.expiresAt), ...(a.test ? { test: true } : {}) });
        if (a.deliveries === 1) await S.updateLog(db, a.id, { status: "delivered", deliveredAt: now });
      }
    }
    const delivered = actions.length ? maxSeq : Math.min(cursor, core.seq);
    return { enabled: core.enabled !== false, live: open, cursor: delivered, pollSeconds: s.pollSeconds, actions };
  }, { now });
}

/** Streamer.bot's acknowledgement. Returns { ok: true, result: "recorded" | "already" | "unknown" } or { ok: false, error: "bad_request" }. */
export function ack(ctx, { id, status, code }, now = Date.now()) {
  if (!ACK_STATUSES.includes(status) || !ACK_CODES.includes(code) || (status === "done") !== (code === "ok")) return Promise.resolve({ ok: false, error: "bad_request" });
  return S.transact(ctx, async (db) => {
    const queue = await db.queue();
    const i = queue.items.findIndex((a) => a.id === id);
    if (i < 0) return { ok: true, result: (await db.results()).items.some((r) => r.id === id) ? "already" : "unknown" };
    const [a] = queue.items.splice(i, 1);
    await S.addResult(db, { id: a.id, ref: a.ref ?? null, status, code });
    await S.updateLog(db, a.id, { status, code, doneAt: now });
    const core = await db.core();
    if (status === "ignored" && code === "unmapped") { S.noteUnmapped(core, a.name, now); if (!a.test) S.noteEvent(db, "action.unknown", { action: a.name }, "warn"); }
    else if (status === "done") S.dropUnmapped(core, a.name);
    else if (!a.test) S.noteEvent(db, "action.failed", { action: a.name }, "error");
    return { ok: true, result: "recorded" };
  }, { now });
}

/* ───────────── Published topics ───────────── */

/** `streamerbot.result`: what happened to the actions that have an exchange reference (tests have none). Newest first. */
export async function resultItems(ctx, limit = 50, now = Date.now()) {
  return S.transact(ctx, async (db) => (await db.results()).items.filter((r) => r.ref).slice(0, Math.min(50, Math.max(1, limit))).map((r) => ({ ref: r.ref, id: r.id, status: r.status, code: r.code, at: iso(r.at) })), { now });
}
/** `streamerbot.state`: one item, with the latest scene and game Streamer.bot said. */
export async function stateItem(ctx, now = Date.now()) {
  const st = await status(ctx, now);
  const core = await S.peek(ctx, "core");
  const scene = latest(core, "scene"), game = latest(core, "game");
  return { enabled: st.enabled, live: st.live, paired: st.paired, ...(st.lastSeenAt ? { lastSeenAt: st.lastSeenAt } : {}), ...(scene ? { scene: scene.value } : {}), ...(game ? { game: game.value } : {}) };
}
/** `streamerbot.signal`: the latest signals (scene, game, named event), newest first. */
export async function signalItems(ctx, limit = 20) {
  const core = await S.peek(ctx, "core");
  return core.signals.slice(0, Math.min(20, Math.max(1, limit))).map((s) => ({ kind: s.kind, ...(s.name ? { name: s.name } : {}), ...(s.value ? { value: s.value } : {}), at: iso(s.at) }));
}

export { allowList };
