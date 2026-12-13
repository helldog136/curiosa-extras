// Shop (beta): PAIRING of two shops (the workshop that makes, the shop that sells) and the kill switches of the link. The screens are in pairadmin.mjs.
// Read with net.mjs (the signed envelope), netaddr.mjs (is an address safe) and netroutes.mjs (the four routes).
//
// The three steps (a workshop S, a shop C that wants to sell its products):
//  1. S creates an INVITE: a short code (net.mjs shortCode, kept only SEALED with this site's own secret, 24 hours, used once, 10 open at most) and a link that carries S's address and the code.
//  2. C pastes the link. C's server reads S's terms (`net/terms`, public, no signature) and shows them. When the person accepts, C sends `pair.commit`: its pairing id,
//     its address, its name, the terms version it read and a COMMITMENT to its key (net.mjs commitTo). The message carries an HMAC keyed with the invite secret: only
//     someone who holds the code can send it. S answers with its key and a fresh nonce, under the same HMAC. C then sends `pair.reveal`, signed with its key, with
//     the key and the nonce it committed to: S checks the commitment, then the signature. Both sides compute the same six-digit control number (net.mjs controlNumber).
//  3. On S the request stays "pending" until a person with the right `network.pair` approves THIS request (name and address shown; the person types the control number that C shows and reads to them: S never shows it). Then S sends a
//     signed `pair.approve` to C. Having the link is not enough: without that approval nothing is paired.
//
// Kill switches, checked on EVERY message in and out (net.mjs gate): the shop is paused, the pairing is suspended (by either side), the product is paused (later, with the
// catalogue). Messages that only CLOSE things (`suspend` and its lifting, `revoke`, `pair.end`) pass the gate: stopping must always be possible.
//
// LIMITS (honest, also in the README):
//  - One process: the nonces, the message ids and the state changes are read then written under a lock of this process. The network refuses to run unless the setting
//    "This site runs on one server" is on (net.mjs requireSingleServer).
//  - The DNS check (netaddr.mjs) is done before every request, but the core's client resolves the name again: DNS rebinding is not closed (see netaddr.mjs).
//  - A pairing request is the claim of a shop that holds the code. Its address is not proven to be its own (S does not call it back before approval): the person who
//    approves compares the control number with the other shop by another channel.
//  - No key rotation yet: a leaked key is revoked (`revoke`, signed with the old key) and every pairing must be made again.
//  - The source and whole-shop pause (sourceBlocked) applies only to what is not signed by a pinned key: `pair.commit`, `pair.reveal`, and messages whose signature
//    fails. A message signed by the pinned key is checked first and never refused because of those counters: an unknown party must not stop a shop from signalling.
//  - Signed messages have their own limit per pairing (SIGNED_PER_HOUR, MAX_STORED_IDS): above it, only messages that close things are still applied.
//  - The catalogue and the quotes (`catalog.list`, `quote.ask`) go through the same checks; their effect is in netcatalog.mjs, given to onSigned by the route.
//  - So do the network orders (`order`, `order.answer`, `order.state`, `erase.receipt`, `erase.request`, and the state of the settlement: `order.settle`; route `order`): their effect is in netorder.mjs, and they count against the same limits.
//  - So do the designs (`design.submit`, `design.answer`, `design.withdraw`, route `design`): their effect is in netdesign.mjs.
//  - And the messages (`desk.*`, route `desk`): their effect is in desk.mjs, reached only through desknet.mjs.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Addr = await import(`./netaddr.mjs${v}`);
const Guard = await import(`./promoguard.mjs${v}`);
const State = await import(`./state.mjs${v}`);

/** An invite lasts this long (short: its code is short). */
export const INVITE_TTL_MS = 24 * L.HOUR;
export const MAX_OPEN_INVITES = 10;
/** The reveal must follow the commit within this time. */
export const FLOW_TTL_MS = 10 * L.MIN;
/** Signed messages from a paired shop that are refused for their content (not for a copy or the clock, which anyone can replay): this many in an hour suspend the pairing. */
export const ABUSE_MAX = 10;
const ABUSE_WINDOW_MS = L.HOUR;
/** A restore is suspected when the last network event is later than now by more than this. */
const CLOCK_SLACK_MS = Net.WINDOW_MS;
export const STATES = ["invited", "pending", "paired", "suspended", "ended"];
/** Why a pairing is suspended, the most serious first. `revoke` and `keylost` are never lifted: the pairing must be made again. */
export const HOLDS = ["revoke", "keylost", "restore", "auto", "peer", "self"];
const FINAL_HOLDS = ["revoke", "keylost"];
/** Messages that only close: they pass the kill switches, and the limit of signed messages per pairing. */
const CLOSING = new Set(["suspend", "revoke", "pair.end", "desk.erase", "erase.request", "erase.receipt"]);   // erase.*: they only erase a customer's details (netorder.mjs ERASE_OPS)
/** Messages that change a state carry `seq` in their signed body: it only grows, per pairing and per direction (see nextSeq). */
const SEQUENCED = new Set(["suspend", "revoke", "pair.end", "pair.approve"]);
/**
 * After a pairing ENDS, the messages that only erase a customer's details (netorder.mjs ERASE_OPS) still pass, both ways, for ERASE_AFTER_END_MS after the end:
 * an erasure asked or confirmed after the end still reaches the other shop. No other message passes an ended pairing.
 */
export const ERASE_AFTER_END_MS = 90 * L.DAY;
const ERASE_AFTER_END = new Set(["erase.request", "erase.receipt"]);
/** Is this message one of those that still pass this ended pairing (an erasure, within ERASE_AFTER_END_MS of the end, the other shop's key still pinned)? */
export function erasableAfterEnd(p, op, now = Date.now()) {
  const endedAt = Number(p?.endedAt);
  return p?.state === "ended" && ERASE_AFTER_END.has(op) && Boolean(p.peerKey) && Number.isFinite(endedAt) && now - endedAt <= ERASE_AFTER_END_MS;
}
/** Final effects (a revocation, an end) cannot be undone by order: a late one still applies. The others need a `seq` greater than the last one applied. */
const FINAL_OPS = new Set(["revoke", "pair.end"]);
/** The network orders (netorder.mjs, route `order`): an order, the workshop's answer, a later state, the receipt of an erasure. Each one carries its own order of `seq` per order. */
export const ORDER_OPS = ["order", "order.answer", "order.state", "erase.receipt", "erase.request", "order.settle"];
/** The designs negotiated before a product goes on sale (netdesign.mjs, route `design`), both ways. */
export const DESIGN_OPS = ["design.submit", "design.answer", "design.withdraw"];
/** The messages and tickets (desk.mjs through desknet.mjs, route `desk`). `desk.erase` only closes (CLOSING). */
export const DESK_OPS = ["desk.open", "desk.msg", "desk.state", "desk.erase"];
/** Signed messages one paired shop may send per hour. Above it, a message is refused with the fixed answer "limit" and counts as abuse (ABUSE_MAX). */
export const SIGNED_PER_HOUR = 120;
/**
 * Message ids kept for one sending pairing (each is kept Net.MSG_ID_TTL_MS = 7 days). Above it, same as SIGNED_PER_HOUR. An active workshop exchanges catalogue pages,
 * quotes and order messages every day: the old cap (2000 in 7 days, under 12 an hour) throttled it long before SIGNED_PER_HOUR did. The cap is now what a pairing
 * can send at IDS_PER_DAY for the whole life of an id, and never above the HARD ceiling: a pairing at its hourly limit all week long stays below it anyway.
 */
export const IDS_PER_DAY = 2000;
export const MAX_STORED_IDS_CEILING = 20_000;
export const MAX_STORED_IDS = Math.min(MAX_STORED_IDS_CEILING, IDS_PER_DAY * Math.ceil(Net.MSG_ID_TTL_MS / L.DAY));
const SECRET = "netPrivateKey";
/** A random value of this site, in the sealed secrets: the invite secrets are kept in the store only sealed with it. */
const INSTANCE_SECRET = "netInstanceSecret";
const SRC_NS = "netin";

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const PID = /^[a-z2-7]{16}$/;
export const newPairingId = () => L.newToken().slice(0, 16);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const sameHex = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && /^[0-9a-f]+$/.test(a) && /^[0-9a-f]+$/.test(b) && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });

// ── Storage helpers ───────────────────────────────────────────────────────────────────────────────────────────
const cfg = (ctx, key) => ctx.api.store.getByKey("config", key);
async function putCfg(ctx, key, data) {
  const r = await cfg(ctx, key);
  return r ? ctx.api.store.update(r.id, data) : Boolean(await ctx.api.store.add("config", data, { key }));
}
/** The address of this shop's routes: `<site>/m/<key>`. */
export const myBase = (ctx) => `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/m/${ctx.instance.key}`;

/** Remove up to `limit` rows of a collection whose `expiresAt` is past (the oldest first). Keeps the nonce and id registers bounded. */
export async function purgeExpired(ctx, collection, now = Date.now(), limit = 20) {
  const page = await ctx.api.store.page(collection, { order: "asc", limit });
  let n = 0;
  for (const r of page.items) if (Number(r.data?.expiresAt) < now) { await ctx.api.store.remove(r.id); n++; }
  return n;
}
/** The nonce store of the network: in the database (a restart forgets nothing), with expired rows removed on every write. */
export function nonceStore(ctx) {
  const base = Net.storeNonceStore(ctx);
  return { get: base.get, put: async (n, row) => { await base.put(n, row); await purgeExpired(ctx, "netNonces"); } };
}
/** The message-id store of one sending pairing, in the database, purged on write. */
export function messageStore(ctx, scope) {
  const base = Net.storeMessageStore(ctx, scope);
  return { get: base.get, put: async (id, row) => { await base.put(id, row); await purgeExpired(ctx, "netMsgIds"); } };
}

// ── Pairings ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function getPairing(ctx, id) {
  if (typeof id !== "string" || !PID.test(id)) return null;
  const r = await ctx.api.store.getByKey("pairings", id);
  return r?.data ? { ...r.data, _row: r.id } : null;
}
export async function listPairings(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("pairings", { order: "asc", limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 2000);
  return out;
}
const strip = ({ _row, ...p }) => p;
async function savePairing(ctx, p) {
  const data = strip(p);
  if (p._row) return ctx.api.store.update(p._row, data);
  return Boolean(await ctx.api.store.add("pairings", data, { key: p.id }));
}
/** One change of one pairing at a time (read, change, write). `fn(p)` returns the new pairing, or null to leave it. */
async function change(ctx, id, fn) {
  return L.withLock(`${ctx.instance.key}|pairing|${id}`, async () => {
    const p = await getPairing(ctx, id);
    if (!p) return null;
    const next = await fn({ ...p, holds: { ...(p.holds ?? {}) } });
    if (!next) return p;
    await savePairing(ctx, next);
    return next;
  });
}
/** The same, for the network files next to this one (netcatalog.mjs keeps its per-day count of quotes on the pairing). */
export const changePairing = (ctx, id, fn) => change(ctx, id, fn);
/** The state of a pairing that reached "paired" follows its holds: any hold → suspended. */
function settle(p) {
  if (!["paired", "suspended"].includes(p.state)) return p;
  const by = HOLDS.find((h) => p.holds?.[h]) ?? null;
  return { ...p, state: by ? "suspended" : "paired", suspendedBy: by };
}
/** What the gate of net.mjs needs to know about a pairing. */
const gateOf = (p) => ({ suspended: !(p && p.state === "paired") });
/** What verify() of net.mjs needs: the pinned pair. */
const pinOf = (p) => ({ self: p.id, peer: p.peerId, peerPublicKey: p.peerKey });

/** The kill switches for one message. Closing messages always pass; `pair.approve` only needs the shop open (the pairing is still pending). */
export async function gateFor(ctx, p, op) {
  if (CLOSING.has(op)) return { open: true };
  const shopPaused = await State.isPaused(ctx);
  if (op === "pair.approve") return Net.gate({ shopPaused, pairing: { suspended: false } });
  return Net.gate({ shopPaused, pairing: gateOf(p) });
}

// ── This shop's key pair ──────────────────────────────────────────────────────────────────────────────────────
const keyIdOf = (publicKey) => sha(`curiosa:shop:net:key:v1|${publicKey}`).slice(0, 16);
/** The hash of a public key that the terms announce, checked against the key revealed during the pairing. */
export const keyHashOf = (publicKey) => sha(`curiosa:shop:net:key:v1|${publicKey}`);
/** Every pairing that is not ended gets a hold (and the journal one line). */
/** A request that is not finished (invited, pending) ends instead: it cannot be trusted any more either. Returns how many pairings changed. */
async function holdAll(ctx, hold) {
  let n = 0;
  for (const p of await listPairings(ctx)) {
    if (p.state === "ended") continue;
    await change(ctx, p.id, (x) => (x.state === "invited" || x.state === "pending" ? { ...x, state: "ended", endedAt: Date.now() } : settle({ ...x, holds: { ...x.holds, [hold]: true } })));
    n++;
  }
  return n;
}
/**
 * This shop's key pair: the public key in the store (`config/netKey`), the private key SEALED (`ctx.api.secrets`, never in the store, an export, a journal or a tool).
 * `create`: make one when there is none. A key whose private half cannot be opened any more (a backup restored on another server) is LOST: every pairing is suspended
 * for good (a new pairing is needed) and, with `create`, a new pair is made.
 * → { ok: true, publicKey, privateKey, keyId } | { ok: false, reason: "no_key" | "key_lost" | "busy" | "secrets" }
 */
export async function myKey(ctx, { create = false } = {}) {
  return L.withLock(`${ctx.instance.key}|netkey`, async () => {
    const row = (await cfg(ctx, "netKey"))?.data;
    if (row?.publicKey) {
      const st = await ctx.api.secrets?.state?.(SECRET);
      if (st === "set") {
        const privateKey = await ctx.api.secrets.get(SECRET);
        if (privateKey) return { ok: true, publicKey: row.publicKey, privateKey, keyId: row.keyId };
      }
      if (st === "rate-limited") return { ok: false, reason: "busy" };
      await holdAll(ctx, "keylost");
      await putCfg(ctx, "netKey", { lostAt: Date.now() });
      await log(ctx, "shop.net.keylost");
      if (!create) return { ok: false, reason: "key_lost" };
    } else if (!create) return { ok: false, reason: "no_key" };
    const pair = Net.generateKeyPair();
    const set = await ctx.api.secrets?.set?.(SECRET, pair.privateKey);
    if (!set?.ok) return { ok: false, reason: "secrets" };
    const keyId = keyIdOf(pair.publicKey);
    await putCfg(ctx, "netKey", { publicKey: pair.publicKey, keyId, createdAt: Date.now() });
    return { ok: true, publicKey: pair.publicKey, privateKey: pair.privateKey, keyId };
  });
}

// ── This site's own secret, and the sealed invite secrets ─────────────────────────────────────────────────────
/**
 * A random value of this site, kept in the sealed secrets (never in the store or a backup in clear), made on first use (`create`). Unreadable (a backup restored on
 * another server) or absent without `create`: null, and no open invite can be opened (they also expire with the restore check). → string | null
 */
async function instanceSecret(ctx, { create = false } = {}) {
  return L.withLock(`${ctx.instance.key}|netsecret`, async () => {
    const st = await ctx.api.secrets?.state?.(INSTANCE_SECRET);
    if (st === "set") { const s = await ctx.api.secrets.get(INSTANCE_SECRET); if (s) return s; }
    if (st === "rate-limited" || !create) return null;
    const s = randomBytes(32).toString("base64url");
    const set = await ctx.api.secrets?.set?.(INSTANCE_SECRET, s);
    return set?.ok ? s : null;
  });
}
/**
 * The invite secret (the hash of the code, which the other shop computes from the code it typed) is kept in the store only XORed with HMAC(site secret, invite id).
 * Whoever reads the store or a backup without the sealed secrets holds no value that depends on the code alone: they cannot test a guessed code, forge `pair.commit`
 * or compute the control number of an open invite. The same function seals and opens.
 */
export function sealInvite(siteSecret, inviteId, hex) {
  const mask = createHmac("sha256", String(siteSecret)).update(`curiosa:shop:net:inviteseal:v1|${inviteId}`).digest();
  const b = Buffer.from(String(hex ?? ""), "hex");
  return b.length === 32 && /^[0-9a-f]{64}$/.test(String(hex)) ? Buffer.from(b.map((x, i) => x ^ mask[i])).toString("hex") : null;
}

// ── Restore detection (B0 M13) ────────────────────────────────────────────────────────────────────────────────
const SEEN = (globalThis[Symbol.for("curiosa.shop.netSeen")] ??= new Map());   // instance → the latest network event this process wrote (a restore while running sets the store back)
/**
 * Called before any network work. A restore is SUSPECTED (SUPPOSÉ: the core offers no restore event) when
 *  (a) the store generation changed since the network last wrote it: the core raises it when the data is replaced from outside (backup restored, kept data taken back);
 *  (b) the last network event in the store is later than now (the clock went back, or a copy from another machine);
 *  (c) this process wrote a later network event than the one the store holds now (the data went back while the site was running).
 * Then: every pairing that was paired is suspended "to reconfirm" (hold `restore`), unfinished requests end, open invites expire. A restore after a restart, of a backup
 * taken by the core that did not raise the generation, is NOT detected: the other shop's own state is then the only check (its suspension still holds on its side).
 * → { restored: boolean }
 */
export async function startNetwork(ctx, now = Date.now()) {
  return L.withLock(`${ctx.instance.key}|netclock`, async () => {
    const r = await cfg(ctx, "netClock");
    const gen = typeof ctx.api.store.generation === "function" ? await ctx.api.store.generation() : null;
    const row = r?.data ?? null;
    const seen = SEEN.get(ctx.instance.key) ?? 0;
    const suspect = Boolean(row) && ((gen !== null && Number.isSafeInteger(row.generation) && row.generation !== gen) || Number(row.lastEventAt) > now + CLOCK_SLACK_MS || seen > Number(row.lastEventAt));
    if (suspect) {
      const n = await holdAll(ctx, "restore");
      for (const i of await listInvites(ctx)) if (!i.usedAt && i.expiresAt > now) await ctx.api.store.update(i._row, { ...strip(i), expiresAt: now });
      await log(ctx, "shop.net.restored", { count: n });
    }
    if (!row || suspect || row.generation !== gen) { await putCfg(ctx, "netClock", { generation: gen, lastEventAt: suspect ? now : Number(row?.lastEventAt ?? now) }); SEEN.set(ctx.instance.key, suspect ? now : Math.max(seen, Number(row?.lastEventAt ?? now))); }
    return { restored: suspect };
  });
}
/** Note that a network event happened now (only ever moves forward). */
async function touchClock(ctx, now = Date.now()) {
  return L.withLock(`${ctx.instance.key}|netclock`, async () => {
    const r = await cfg(ctx, "netClock");
    const last = Number(r?.data?.lastEventAt ?? 0);
    if (now <= last) return;
    const gen = r?.data?.generation ?? (typeof ctx.api.store.generation === "function" ? await ctx.api.store.generation() : null);
    await putCfg(ctx, "netClock", { generation: gen, lastEventAt: now });
    SEEN.set(ctx.instance.key, Math.max(SEEN.get(ctx.instance.key) ?? 0, now));
  });
}
/** Forget what this process remembers (a test simulates a restart). */
export const forgetProcess = (ctx) => { SEEN.delete(ctx.instance.key); };

// ── Limit on refused requests BEFORE the signature is checked ─────────────────────────────────────────────────
/**
 * Counted by SOURCE (the core's salted fingerprint of the address the request came from, never the address) and for the whole shop, with the promo limiter's steps
 * (1, 3, 5... hours, never permanent). NEVER against a pairing: anyone can write any `from`, so a failure that is not signed by the pinned key says nothing about the pairing.
 */
export const sourceOf = (ctx, request) => (typeof ctx.api.visitor?.fingerprint === "function" ? ctx.api.visitor.fingerprint(request, "net") : L.visitorOf(request));
const srcWho = (fp) => ({ code: `src:${fp}`, ip: fp, ns: SRC_NS });
export const sourceBlocked = (ctx, fp, now = Date.now()) => Guard.check(ctx, srcWho(fp), now);
export async function sourceFailed(ctx, fp, now = Date.now()) {
  const started = await Guard.fail(ctx, srcWho(fp), now);
  for (const scope of started) if (scope !== "code") await log(ctx, "shop.net.limited", { scope });
  return started;
}
/**
 * A message that was NOT verified as signed by a pinned key (unknown pairing, bad signature, copy, clock). A source already paused gets the fixed "rate" answer;
 * otherwise the failure is counted for the source and the whole shop. Never against a pairing.
 */
async function unverified(ctx, fp, now = Date.now()) {
  const b = await sourceBlocked(ctx, fp, now);
  if (b.blocked) return no("rate", { until: b.until });
  await sourceFailed(ctx, fp, now);
  return no();
}
/** Is this pairing above its limit of signed messages (per hour, or message ids kept)? */
function overLimit(p, now) {
  const t = p.traffic;
  const hour = t && now - Number(t.since) < L.HOUR ? Number(t.count) : 0;
  return hour >= SIGNED_PER_HOUR || storedIds(t, now) >= MAX_STORED_IDS;
}
/** Message ids kept for this pairing: counted per day, the days older than the life of an id dropped (an upper bound: rows expire within their day). */
const firstDay = (now) => Math.floor((now - Net.MSG_ID_TTL_MS) / L.DAY);
const storedIds = (t, now) => Object.entries(t?.idDays ?? {}).reduce((n, [d, c]) => (Number(d) >= firstDay(now) ? n + Number(c) : n), 0);
/** Count one accepted signed message (and one id row when it is new). */
function counted(x, fresh, now) {
  const t = x.traffic ?? {};
  const inHour = t.since && now - Number(t.since) < L.HOUR;
  const idDays = Object.fromEntries(Object.entries(t.idDays ?? {}).filter(([d]) => Number(d) >= firstDay(now)));
  const today = String(Math.floor(now / L.DAY));
  if (fresh) idDays[today] = Number(idDays[today] ?? 0) + 1;
  return { ...x, traffic: { since: inHour ? Number(t.since) : now, count: inHour ? Number(t.count) + 1 : 1, idDays } };
}
/** Is the state a (late) state message asks for already the state of this pairing? Then answering OK changes nothing (idempotent). */
function alreadyTrue(p, op, b) {
  if (op === "suspend") return typeof b?.suspended === "boolean" && Boolean(p.holds?.peer) === b.suspended && ["paired", "suspended"].includes(p.state);
  if (op === "pair.approve") return p.role === "client" && ["paired", "suspended"].includes(p.state);
  return false;
}
/** A nonce store that reads but never writes: used above the limit, so a flood of signed messages adds no row. */
const readOnly = (store) => ({ get: store.get, put: async () => {} });

/**
 * A signed message from the pinned key that is refused for its CONTENT (an id reused for other content, a body that breaks the rules): only the paired shop could
 * have made it. ABUSE_MAX of them in an hour suspend the pairing (hold `auto`, lifted by a person after checking).
 */
async function abused(ctx, id, now = Date.now()) {
  const p = await change(ctx, id, (x) => {
    const a = x.abuse && now - Number(x.abuse.since) < ABUSE_WINDOW_MS ? { count: Number(x.abuse.count) + 1, since: Number(x.abuse.since) } : { count: 1, since: now };
    const holds = a.count >= ABUSE_MAX ? { ...x.holds, auto: true } : x.holds;
    return settle({ ...x, abuse: a, holds });
  });
  if (p?.holds?.auto && p.abuse?.count === ABUSE_MAX) await log(ctx, "shop.net.suspended", { pairing: p.id, by: "auto" });
}

// ── Invites (on the workshop) ─────────────────────────────────────────────────────────────────────────────────
export async function listInvites(ctx) {
  const p = await ctx.api.store.page("invites", { order: "asc", limit: 200 });
  return p.items.map((r) => ({ ...r.data, _row: r.id }));
}
const openInvites = async (ctx, now) => (await listInvites(ctx)).filter((i) => !i.usedAt && Number(i.expiresAt) > now);

/** The workshop's terms, as written by the workshop part of the shop (config `supplier` and `supplierTerms`), or null while the shop does not offer them. */
export async function workshopTerms(ctx) {
  if ((await cfg(ctx, "supplier"))?.data?.enabled !== true) return null;
  const d = (await cfg(ctx, "supplierTerms"))?.data;
  if (!isObj(d) || d.schema !== 1 || !Number.isSafeInteger(d.version) || d.version < 1) return null;
  const terms = safeTerms(d);
  const modes = Array.isArray(terms?.settlementModes) ? terms.settlementModes : [];
  return terms && modes.length ? { version: d.version, terms, modes } : null;
}
/** Terms read by their SCHEMA only: short keys; values are safe integers, short words (letters, digits, underscore), or lists of them. Anything else is dropped. Never throws. */
export function safeTerms(d) {
  if (!isObj(d)) return null;
  const word = (x) => typeof x === "string" && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
  const out = {};
  for (const [k, x] of Object.entries(d).slice(0, 30)) {
    if (k === "schema" || k === "version" || !/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(k)) continue;
    if (Number.isSafeInteger(x) || word(x)) out[k] = x;
    else if (Array.isArray(x) && x.length <= 10 && x.every(word)) out[k] = [...x];
  }
  return out;
}
/** This shop's public name for another shop: the seller's name of step 1 (no other detail is sent). */
const shopName = async (ctx) => (await State.readSeller(ctx))?.name ?? "";

/**
 * A new invite. Only for a shop that offers its terms, on one server. → { ok: true, code, link, expiresAt } | { ok: false, reason }
 * The code is returned ONCE (to be shown to the person); the store keeps its hash only. It is never written to the journal.
 */
export async function createInvite(ctx, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  await startNetwork(ctx, now);
  if (!(await workshopTerms(ctx)) || !(await shopName(ctx))) return { ok: false, reason: "not_offered" };
  return L.withLock(`${ctx.instance.key}|invites`, async () => {
    if ((await openInvites(ctx, now)).length >= MAX_OPEN_INVITES) return { ok: false, reason: "too_many" };
    const key = await myKey(ctx, { create: true });
    if (!key.ok) return { ok: false, reason: key.reason };
    const site = await instanceSecret(ctx, { create: true });
    if (!site) return { ok: false, reason: "secrets" };
    const code = Net.shortCode();
    const id = newPairingId();
    await ctx.api.store.add("invites", { id, codeSeal: sealInvite(site, id, Net.hashCode(code)), expiresAt: now + INVITE_TTL_MS, usedAt: null, createdAt: now }, { key: id });
    await log(ctx, "shop.net.invited");
    await touchClock(ctx, now);
    return { ok: true, id, code, link: `${myBase(ctx)}/net/terms#${code}`, expiresAt: now + INVITE_TTL_MS };
  });
}
/** Withdraw an open invite (by its id). A used, expired or withdrawn one: { ok: false }. */
export async function cancelInvite(ctx, id, now = Date.now()) {
  const r = typeof id === "string" ? await ctx.api.store.getByKey("invites", id) : null;
  if (!r || r.data.usedAt || Number(r.data.expiresAt) <= now) return { ok: false };
  await ctx.api.store.update(r.id, { ...r.data, expiresAt: Math.min(Number(r.data.expiresAt), now) });
  return { ok: true };
}

/** The link (or "address + code") a person pasted → { base, code } | null. */
export function parseInvite(text, codeText) {
  const s = String(text ?? "").trim();
  if (!s || s.length > 400) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  const code = Net.normalizeCode(codeText ?? decodeURIComponent(u.hash.slice(1)));
  u.hash = "";
  const base = Addr.checkBaseText(u.href.replace(/\/net\/terms\/?$/, ""));
  return base.ok && code ? { base: base.base, code } : null;
}

// ── HMAC of the unsigned pairing step ─────────────────────────────────────────────────────────────────────────
const MAC_DOMAIN = "curiosa:shop:net:pairmac:v1";
/** The invite secret: the hash of the code (C computes it from the code it typed; S opens it from the sealed copy in its store, see sealInvite). */
const secretOf = (code) => Net.hashCode(code);
export const macOf = (secret, msg) => createHmac("sha256", secret).update(`${MAC_DOMAIN}|${Net.canonicalJson({ v: msg.v, op: msg.op, ts: msg.ts, nonce: msg.nonce, body: msg.body })}`).digest("hex");
function macMessage(secret, op, body, now) {
  const m = { v: Net.VERSION, op, ts: now, nonce: Net.newNonce(), body };
  return { ...m, mac: macOf(secret, m) };
}

/** The next `seq` this shop signs for a pairing: greater than the last one, and at least the clock (a restored store never sends a number already used). */
const nextSeq = (p, now) => Math.max((Number(p?.outSeq) || 0) + 1, now);

// ── Outgoing requests ─────────────────────────────────────────────────────────────────────────────────────────
const NET_OPTS = { method: "POST", timeoutMs: 8000, maxBytes: 64 * 1024, retry: 0 };
/** The largest answer read at all (a catalogue page); a signed body is never larger (Net.MAX_BODY_BYTES) plus its envelope. */
export const MAX_ANSWER_BYTES = Net.MAX_BODY_BYTES + 4096;
/** POST a JSON body to `<base>/net/<route>` of another shop, after the full address check. The answer is returned only as parsed JSON; nothing of it is ever shown or sent back. */
async function post(ctx, base, route, payload, { maxBytes = NET_OPTS.maxBytes } = {}) {
  const addr = await Addr.checkPeer(base);
  if (!addr.ok) return { ok: false, reason: addr.reason };
  const r = await ctx.api.net.request({ ...NET_OPTS, maxBytes: Math.min(maxBytes, MAX_ANSWER_BYTES), url: `${addr.base}/net/${route}`, body: payload });
  // the other shop's fixed answer code (never shown, never sent back): an outbox tells a final refusal from a pause
  if (!r?.ok || r.status !== 200 || !isObj(r.json)) return { ok: false, reason: "peer", code: typeof r?.json?.error === "string" && /^[a-z_]{1,30}$/.test(r.json.error) ? r.json.error : r?.ok ? "refused" : "network" };
  return { ok: true, json: r.json };
}
/**
 * Send one signed message to the paired shop and check its signed answer. Kill switches first, then the address (text and DNS), then the key.
 * → { ok: true, body } | { ok: false, reason: "single_server" | "closed" | "address" | "private" | "dns" | "key_lost" | "no_key" | "peer" | ... }
 */
export async function sendSigned(ctx, p, route, op, body, now = Date.now(), { maxBytes, id = null } = {}) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  if (!p?.peerKey || !p.peerId) return { ok: false, reason: "closed" };
  if ((await startNetwork(ctx, now)).restored) p = await getPairing(ctx, p.id);   // a restore found now suspends before anything leaves
  const g = await gateFor(ctx, p, op);
  if (!g.open) return { ok: false, reason: "closed", level: g.level };
  const key = await myKey(ctx);
  if (!key.ok) return { ok: false, reason: key.reason };
  if (SEQUENCED.has(op)) {
    const q = await change(ctx, p.id, (x) => ({ ...x, outSeq: nextSeq(x, now) }));
    body = { ...body, seq: q?.outSeq ?? nextSeq(p, now) };
  }
  // `id`: the stable id of a message sent again by an outbox (netorder.mjs): the same id and body, a fresh time and nonce (net.mjs retry)
  const env = id ? Net.retry({ op, from: p.id, to: p.peerId, body, id }, { privateKey: key.privateKey, now }) : Net.makeEnvelope({ op, from: p.id, to: p.peerId, body, privateKey: key.privateKey, now });
  const r = await post(ctx, p.peerUrl, route, env, { maxBytes });
  if (!r.ok) return r;
  const vr = await Net.verifyResponse(r.json, env, { ctx, pairing: pinOf(p), nonceStore: nonceStore(ctx), now });
  if (!vr.ok) return { ok: false, reason: "peer" };
  await touchClock(ctx, now);
  return { ok: true, body: vr.envelope.body };
}

// ── Step 2 on the shop that asks (C) ──────────────────────────────────────────────────────────────────────────
/** Read the terms behind a link, by their schema. → { ok: true, base, code, name, termsVersion, terms, modes, keyHash } | { ok: false, reason } */
export async function previewInvite(ctx, link, codeText) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  const inv = parseInvite(link, codeText);
  if (!inv) return { ok: false, reason: "link" };
  const addr = await Addr.checkPeer(inv.base);
  if (!addr.ok) return { ok: false, reason: addr.reason };
  const r = await ctx.api.net.request({ url: `${addr.base}/net/terms`, method: "GET", timeoutMs: 8000, maxBytes: 16 * 1024 });
  const j = r?.ok && r.status === 200 && isObj(r.json) ? r.json : null;
  const name = L.clean(j?.name, L.LIMITS.name);
  const terms = safeTerms(j?.terms);
  const modes = Array.isArray(terms?.settlementModes) ? terms.settlementModes : [];
  if (!j || j.v !== Net.VERSION || !name || !Number.isSafeInteger(j.termsVersion) || j.termsVersion < 1 || !terms || !modes.length || !/^[0-9a-f]{64}$/.test(String(j.keyHash))) return { ok: false, reason: "peer" };
  return { ok: true, base: addr.base, code: inv.code, name, termsVersion: j.termsVersion, terms, modes, keyHash: j.keyHash };
}

/**
 * Accept the terms read and ask to pair: commit, then reveal. `termsVersion` is the version the person read (a change in between is refused: read again).
 * → { ok: true, pairing, control } | { ok: false, reason: "single_server" | "closed" | "link" | "address" | "private" | "dns" | "peer" | "terms_changed" | "mode" | "key_lost" | "secrets" }
 */
export async function requestPairing(ctx, link, { codeText, termsVersion, settlementMode } = {}, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  await startNetwork(ctx, now);
  if (await State.isPaused(ctx)) return { ok: false, reason: "closed" };
  const name = await shopName(ctx);
  if (!name) return { ok: false, reason: "no_name" };
  const pre = await previewInvite(ctx, link, codeText);
  if (!pre.ok) return pre;
  if (Number(termsVersion) !== pre.termsVersion) return { ok: false, reason: "terms_changed" };
  const mode = settlementMode || (pre.modes.length === 1 ? pre.modes[0] : "");
  if (!pre.modes.includes(mode)) return { ok: false, reason: "mode" };
  const key = await myKey(ctx, { create: true });
  if (!key.ok) return { ok: false, reason: key.reason };
  const mine = Addr.checkBaseText(myBase(ctx));
  if (!mine.ok) return { ok: false, reason: "self_address" };
  const secret = secretOf(pre.code), id = newPairingId(), nC = Net.pairNonce();
  const commit = macMessage(secret, "pair.commit", { client: { id, url: mine.base, name, commit: Net.commitTo(key.publicKey, nC) }, termsVersion: pre.termsVersion, settlementMode: mode }, now);
  const r1 = await post(ctx, pre.base, "pair", commit);
  if (!r1.ok) return { ok: false, reason: r1.reason };
  const a = r1.json, s = a.body?.supplier;
  // the answer must carry the invite's HMAC (only the holder of the code can make it), name OUR request, and reveal the key the terms announced
  if (a.v !== Net.VERSION || a.op !== "pair.commit.ok" || typeof a.mac !== "string" || !sameHex(macOf(secret, a), a.mac) || a.body?.req !== commit.mac
    || !isObj(s) || !PID.test(String(s.id)) || typeof s.key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(String(s.nonce)) || !sameHex(keyHashOf(s.key), pre.keyHash)) return { ok: false, reason: "peer" };
  let p = { id, role: "client", peerId: s.id, peerUrl: pre.base, peerName: pre.name, peerKey: s.key, myKeyId: key.keyId, termsVersionAccepted: pre.termsVersion, settlementMode: mode,
    state: "invited", suspendedBy: null, holds: {}, createdAt: now, myNonce: nC, peerNonce: s.nonce };
  p.control = Net.controlNumber(secret, { supplier: { id: s.id, key: s.key, nonce: s.nonce }, client: { id, key: key.publicKey, nonce: nC }, termsVersion: pre.termsVersion });
  await savePairing(ctx, p);
  p = await getPairing(ctx, id);
  const env = Net.makeEnvelope({ op: "pair.reveal", from: id, to: s.id, body: { key: key.publicKey, nonce: nC }, privateKey: key.privateKey, now });
  const r2 = await post(ctx, pre.base, "pair", env);
  const vr = r2.ok ? await Net.verifyResponse(r2.json, env, { ctx, pairing: pinOf(p), nonceStore: nonceStore(ctx), now }) : { ok: false };
  if (!vr.ok || vr.envelope.body?.state !== "pending") {
    await change(ctx, id, (x) => ({ ...x, state: "ended", endedAt: now }));
    return { ok: false, reason: "peer" };
  }
  await change(ctx, id, (x) => ({ ...x, state: "pending" }));
  await log(ctx, "shop.net.requested", { pairing: id });
  await touchClock(ctx, now);
  return { ok: true, pairing: id, control: p.control };
}

// ── Step 3 on the workshop (S) ────────────────────────────────────────────────────────────────────────────────
/**
 * Approve THIS request. `control` is the number the person typed, as the other shop read it (this screen never shows it): a different number is refused.
 * Then S tells C with a signed `pair.approve`; when C cannot be reached the approval stays and is sent again by the cleanup task.
 */
export async function approvePairing(ctx, id, { control } = {}, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  await startNetwork(ctx, now);
  const before = await getPairing(ctx, id);
  if (!before || before.role !== "supplier" || before.state !== "pending") return { ok: false, reason: "unknown" };
  if (typeof control !== "string" || control.trim() !== before.control) return { ok: false, reason: "control" };
  const p = await change(ctx, id, (x) => (x.state === "pending" ? { ...x, state: "paired", pairedAt: now, approveSent: false, suspendedBy: null } : null));
  if (p?.state !== "paired") return { ok: false, reason: "unknown" };
  await log(ctx, "shop.net.paired", { pairing: id });
  await touchClock(ctx, now);
  const sent = await sendSigned(ctx, p, "pair", "pair.approve", { state: "paired" }, now);
  if (sent.ok) await change(ctx, id, (x) => ({ ...x, approveSent: true }));
  return { ok: true, told: sent.ok };
}
/** Refuse a request (or end any pairing): ended here, and the other shop is told (best effort). */
export async function endPairing(ctx, id, now = Date.now()) {
  const p = await getPairing(ctx, id);
  if (!p || p.state === "ended") return { ok: false, reason: "unknown" };
  if (p.peerKey && p.state !== "invited" && p.state !== "pending") await (await import(`./desknet.mjs${v}`)).beforeEnd(ctx, p, now);   // the messages: ask the other shop to erase them after the delay
  const told = p.peerKey ? (await sendSigned(ctx, p, "pair", "pair.end", {}, now)).ok : false;
  await change(ctx, id, (x) => ({ ...x, state: "ended", endedAt: now }));
  await log(ctx, "shop.net.ended", { pairing: id });
  return { ok: true, told };
}

// ── New terms of the workshop (on the shop that sells, C) ─────────────────────────────────────────────────────────
/**
 * The workshop's terms went to a NEWER version than the one this shop accepted (seen on a quote or a catalogue page): note it on the pairing. The pairing then shows
 * "Conditions changed: to review" and every quote under the new version is refused (netprice.mjs quoteRefusal) until a person reads and accepts them. Never lowers.
 */
export async function noteTerms(ctx, id, version) {
  if (!Number.isSafeInteger(version)) return null;
  return change(ctx, id, (x) => (x.role === "client" && version > Number(x.termsVersionAccepted) && version > Number(x.termsVersionSeen ?? 0) ? { ...x, termsVersionSeen: version } : null));
}
/** Does this pairing wait for a person to read and accept newer terms? */
export const termsToReview = (p) => p.role === "client" && Number(p.termsVersionSeen ?? 0) > Number(p.termsVersionAccepted);
/**
 * Read the workshop's CURRENT terms (its public `net/terms`), for a person to read before accepting them. The terms must come from the key pinned at pairing (its hash).
 * → { ok: true, name, termsVersion, terms, modes } | { ok: false, reason: "unknown" | "address" | "private" | "dns" | "peer" }
 */
export async function readPeerTerms(ctx, id) {
  const p = await getPairing(ctx, id);
  if (!p || p.role !== "client" || !p.peerKey || p.state === "ended") return { ok: false, reason: "unknown" };
  const addr = await Addr.checkPeer(p.peerUrl);
  if (!addr.ok) return { ok: false, reason: addr.reason };
  const r = await ctx.api.net.request({ url: `${addr.base}/net/terms`, method: "GET", timeoutMs: 8000, maxBytes: 16 * 1024 });
  const j = r?.ok && r.status === 200 && isObj(r.json) ? r.json : null;
  const terms = safeTerms(j?.terms);
  const modes = Array.isArray(terms?.settlementModes) ? terms.settlementModes : [];
  if (!j || j.v !== Net.VERSION || !Number.isSafeInteger(j.termsVersion) || j.termsVersion < 1 || !terms || !modes.length || !sameHex(keyHashOf(p.peerKey), String(j.keyHash))) return { ok: false, reason: "peer" };
  await noteTerms(ctx, id, j.termsVersion);
  return { ok: true, name: p.peerName || "", termsVersion: j.termsVersion, terms, modes };
}
/**
 * A person read the terms of version `version` and accepts them: quotes under that version are accepted from now on. Only a NEWER version than the one accepted,
 * and never one this shop has not read (`readPeerTerms` notes it). → { ok: true, version } | { ok: false, reason: "unknown" | "terms_changed" }
 */
export async function acceptTerms(ctx, id, version, now = Date.now()) {
  let done = false;
  await change(ctx, id, (x) => {
    if (x.role !== "client" || x.state === "ended" || !Number.isSafeInteger(version) || version <= Number(x.termsVersionAccepted) || version > Number(x.termsVersionSeen ?? 0)) return null;
    done = true;
    return { ...x, termsVersionAccepted: version, termsAcceptedAt: now };
  });
  if (!done) return { ok: false, reason: (await getPairing(ctx, id)) ? "terms_changed" : "unknown" };
  await log(ctx, "shop.net.accepted", { pairing: id, version: String(version) });
  return { ok: true, version };
}

// ── Suspension, revocation ────────────────────────────────────────────────────────────────────────────────────
/** Suspend (`on`) or lift this shop's own suspension. The other shop is told by a signed `suspend`; the local state changes whatever the answer. */
export async function suspendPairing(ctx, id, on, now = Date.now()) {
  const before = await getPairing(ctx, id);
  if (!before || !["paired", "suspended"].includes(before.state)) return { ok: false, reason: "unknown" };
  const p = await change(ctx, id, (x) => settle({ ...x, holds: { ...x.holds, self: on === true } }));
  await log(ctx, on ? "shop.net.suspended" : "shop.net.resumed", on ? { pairing: id, by: "self" } : { pairing: id });
  const sent = await sendSigned(ctx, p, "suspend", "suspend", { suspended: on === true }, now);
  return { ok: true, state: p.state, told: sent.ok };
}
/** Lift a hold that a person must check: after a restore or an automatic suspension, once the control number was compared again with the other shop. */
export async function reconfirmPairing(ctx, id, { control } = {}, now = Date.now()) {
  const before = await getPairing(ctx, id);
  if (!before || before.state !== "suspended") return { ok: false, reason: "unknown" };
  if (FINAL_HOLDS.some((h) => before.holds?.[h])) return { ok: false, reason: "final" };
  if (typeof control !== "string" || control.trim() !== before.control) return { ok: false, reason: "control" };
  const p = await change(ctx, id, (x) => settle({ ...x, holds: { ...x.holds, restore: false, auto: false }, abuse: null }));
  if (p.state === "paired") await log(ctx, "shop.net.resumed", { pairing: id });
  await touchClock(ctx, now);
  return { ok: true, state: p.state };
}
/**
 * "My key leaked": every pairing that is not ended is told by a signed `revoke` (with the old key, the only one the other shop trusts) and suspended for good on both
 * sides; then a new key pair replaces the old one. Every pairing must be made again. (Someone who stole the key can also send a revoke: it only suspends.)
 */
export async function revokeKey(ctx, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  let told = 0, count = 0;
  for (const p of await listPairings(ctx)) {
    if (p.state === "ended") continue;
    count++;
    if (p.peerKey && (await sendSigned(ctx, p, "revoke", "revoke", { reason: "key" }, now)).ok) told++;
    await change(ctx, p.id, (x) => (x.state === "invited" || x.state === "pending" ? { ...x, state: "ended", endedAt: now } : settle({ ...x, holds: { ...x.holds, revoke: true } })));
  }
  await L.withLock(`${ctx.instance.key}|netkey`, async () => { await ctx.api.secrets?.remove?.(SECRET); await putCfg(ctx, "netKey", { revokedAt: now }); });
  const fresh = await myKey(ctx, { create: true });
  await log(ctx, "shop.net.revoked", { count });
  return { ok: fresh.ok, count, told };
}

// ── Inbound (called by netroutes.mjs) ─────────────────────────────────────────────────────────────────────────
/** The answer of the terms route: name, terms version, terms by schema, the hash of the key. Null while the shop offers no terms. */
export async function termsAnswer(ctx) {
  const t = await workshopTerms(ctx);
  const name = await shopName(ctx);
  const key = t && name ? await myKey(ctx) : null;
  if (!t || !name || !key?.ok) return null;
  return { v: Net.VERSION, name, termsVersion: t.version, terms: t.terms, keyHash: keyHashOf(key.publicKey) };
}

/** Fixed answers: the route turns them into HTTP. A reason is never the other shop's own text. */
const no = (code = "refused", extra = {}) => ({ ok: false, code, ...extra });

/** `pair.commit` (unsigned, HMAC of an open invite). `fp` = the source fingerprint, for the limit. */
export async function onCommit(ctx, msg, fp, now = Date.now()) {
  if (!isObj(msg.body) || typeof msg.mac !== "string" || !/^[0-9a-f]{64}$/.test(msg.mac) || !Number.isSafeInteger(msg.ts) || !/^[A-Za-z0-9_-]{16,64}$/.test(String(msg.nonce))) { await sourceFailed(ctx, fp, now); return no(); }
  if (Math.abs(now - msg.ts) > Net.WINDOW_MS) { await sourceFailed(ctx, fp, now); return no(); }
  if (await State.isPaused(ctx)) return no("closed");
  const terms = await workshopTerms(ctx);
  if (!terms) return no("closed");
  // the invite whose secret makes this HMAC (at most 10 are open: each one is tried, in constant time)
  const site = await instanceSecret(ctx);
  const invite = site ? (await openInvites(ctx, now)).map((i) => ({ ...i, secret: sealInvite(site, i.id, i.codeSeal) })).find((i) => i.secret && sameHex(macOf(i.secret, msg), msg.mac)) : null;
  if (!invite) { await sourceFailed(ctx, fp, now); return no(); }
  const c = msg.body.client, nonce = await Net.claimNonce(ctx, nonceStore(ctx), msg.nonce, now);
  if (!nonce.ok) return no(nonce.reason === "single_server" ? "unavailable" : "refused");
  const name = L.clean(c?.name, L.LIMITS.name);
  if (!isObj(c) || !PID.test(String(c.id)) || !name || !/^[0-9a-f]{64}$/.test(String(c.commit)) || !Number.isSafeInteger(msg.body.termsVersion)) return no();
  if (msg.body.termsVersion !== terms.version) return no("terms_changed");
  if (!terms.modes.includes(msg.body.settlementMode)) return no();
  const addr = await Addr.checkPeer(c.url);   // the address is pinned now: text and DNS
  if (!addr.ok) return no();
  const key = await myKey(ctx);
  if (!key.ok) return no("unavailable");
  // used once: the invite is spent under its own lock, before anything is answered
  const spent = await L.withLock(`${ctx.instance.key}|invite|${invite.id}`, async () => {
    const r = await ctx.api.store.getByKey("invites", invite.id);
    if (!r || r.data.usedAt || Number(r.data.expiresAt) <= now) return false;
    await ctx.api.store.update(r.id, { ...r.data, usedAt: now });
    return true;
  });
  if (!spent) return no();
  const id = newPairingId(), nS = Net.pairNonce();
  await savePairing(ctx, { id, role: "supplier", peerId: c.id, peerUrl: addr.base, peerName: name, peerKey: null, peerCommit: c.commit, myKeyId: key.keyId, inviteId: invite.id,
    termsVersionAccepted: terms.version, settlementMode: msg.body.settlementMode, state: "invited", suspendedBy: null, holds: {}, createdAt: now, flowExpiresAt: now + FLOW_TTL_MS, myNonce: nS });
  await touchClock(ctx, now);
  const answer = { v: Net.VERSION, op: "pair.commit.ok", ts: now, nonce: Net.newNonce(), body: { supplier: { id, key: key.publicKey, nonce: nS }, req: msg.mac } };
  return { ok: true, json: { ...answer, mac: macOf(invite.secret, answer) } };
}

/** `pair.reveal` (signed by the key that was committed to). */
async function onReveal(ctx, env, fp, now) {
  const p = await getPairing(ctx, env.to);
  const b = env.body;
  if (!p || p.role !== "supplier" || p.state !== "invited" || p.peerId !== env.from || Number(p.flowExpiresAt) <= now || !isObj(b) || typeof b.key !== "string" || typeof b.nonce !== "string") { await sourceFailed(ctx, fp, now); return no(); }
  if (!sameHex(Net.commitTo(b.key, b.nonce), p.peerCommit)) {
    // the key or the nonce is not the one committed to: the request ends (whoever sent it knew the pairing id, given only to the holder of the code)
    await change(ctx, p.id, (x) => (x.state === "invited" ? { ...x, state: "ended", endedAt: now } : null));
    await sourceFailed(ctx, fp, now);
    return no();
  }
  const vr = await Net.verify(env, { ctx, pairing: { self: p.id, peer: p.peerId, peerPublicKey: b.key }, nonceStore: nonceStore(ctx), now });
  if (!vr.ok) { await sourceFailed(ctx, fp, now); return no(vr.reason === "single_server" ? "unavailable" : "refused"); }
  const inv = await ctx.api.store.getByKey("invites", p.inviteId);
  const site = await instanceSecret(ctx);
  const secret = site && inv?.data?.codeSeal ? sealInvite(site, p.inviteId, inv.data.codeSeal) : null;
  const key = await myKey(ctx);
  if (!secret || !key.ok) return no("unavailable");
  const control = Net.controlNumber(secret, { supplier: { id: p.id, key: key.publicKey, nonce: p.myNonce }, client: { id: p.peerId, key: b.key, nonce: b.nonce }, termsVersion: p.termsVersionAccepted });
  const done = await change(ctx, p.id, (x) => (x.state === "invited" ? { ...x, state: "pending", peerKey: b.key, peerNonce: b.nonce, control, flowExpiresAt: null } : null));
  if (done?.state !== "pending") return no();
  await log(ctx, "shop.net.requested", { pairing: p.id });
  await touchClock(ctx, now);
  return { ok: true, json: Net.makeResponse(env, { op: "pair.reveal.ok", body: { state: "pending" }, privateKey: key.privateKey, now }) };
}

/**
 * A signed message on a pinned pairing: `pair.approve`, `pair.end`, `pair.ping` (route `pair`), `suspend` (route `suspend`), `revoke` (route `revoke`).
 * Order: the pairing named by `to` must exist with this `from` and a pinned key, then the signature (cheap). Anything not verified goes to the source limit
 * (unverified: a paused source gets "rate"), NEVER the pairing. A VERIFIED message is never refused because of the source or whole-shop counters.
 * Then the limit of this pairing (SIGNED_PER_HOUR, MAX_STORED_IDS: above it only closing messages pass, and nothing is stored), the id register (scoped by the
 * sending pairing), the kill switches, the order of `seq`, then the effect. Every effect only sets a state, so a duplicate (a retry already handled) is applied
 * again rather than skipped: nothing is lost when the process stops between the register and the effect. Also `catalog.list` (route `catalog`) and `quote.ask` (route `quote`).
 * `handle` (catalogue and quotes, given by the route): `handle(ctx, p, env, now)` → { ok: true, body } | { ok: false, code, abuse? }, called after every check above;
 * its refusals are fixed codes too ("refused", "closed", "limit"), and `abuse` counts a broken rule against the pairing.
 * A state message older than the last one applied answers OK with the current state when that state is the one it asks for (a retry of the outbox, or a message
 * that says what is already true: idempotent), and is refused only when it asks for something else (reserve N-1).
 */
export async function onSigned(ctx, env, fp, route, now = Date.now(), { handle = null } = {}) {
  if (route === "pair" && env.op === "pair.reveal") return onReveal(ctx, env, fp, now);
  const ops = { pair: ["pair.approve", "pair.end", "pair.ping"], suspend: ["suspend"], revoke: ["revoke"], catalog: handle ? ["catalog.list"] : [], quote: handle ? ["quote.ask"] : [], order: handle ? ORDER_OPS : [], design: handle ? DESIGN_OPS : [], desk: handle ? DESK_OPS : [] }[route] ?? [];
  const p = typeof env.to === "string" ? await getPairing(ctx, env.to) : null;
  if (!p || p.peerId !== env.from || !p.peerKey || (p.state === "ended" && !(route === "order" && erasableAfterEnd(p, env.op, now)))) return unverified(ctx, fp, now);
  const over = overLimit(p, now);
  const vr = await Net.verify(env, { ctx, pairing: pinOf(p), nonceStore: over ? readOnly(nonceStore(ctx)) : nonceStore(ctx), now });
  if (!vr.ok) {
    if (vr.reason === "single_server") return no("unavailable");
    return unverified(ctx, fp, now);   // a copy, a bad clock, a bad signature: maybe not the paired shop at all
  }
  // from here on only the paired shop could have made this message
  if (!ops.includes(env.op)) { await abused(ctx, p.id, now); return no(); }
  if (over && !CLOSING.has(env.op)) { await abused(ctx, p.id, now); return no("limit"); }
  let duplicate = false;
  if (!over) {
    const claim = await Net.claimMessage(messageStore(ctx, env.from), env.id, env.digest, { ctx, scope: env.from, now });
    if (!claim.ok) { await abused(ctx, p.id, now); return no(); }
    duplicate = claim.duplicate === true;
    await change(ctx, p.id, (x) => counted(x, claim.fresh, now));
  }
  const g = await gateFor(ctx, p, env.op);
  if (!g.open) return no("closed");
  const b = env.body;
  const key = await myKey(ctx);
  if (!key.ok) return no("unavailable");
  const reply = (body) => ({ ok: true, json: Net.makeResponse(env, { op: `${env.op}.ok`, body, privateKey: key.privateKey, now }) });
  if (SEQUENCED.has(env.op)) {
    // `seq` only grows (nextSeq); at most the clock window ahead, so a message can never push it far into the future
    if (!Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > now + Net.WINDOW_MS) { await abused(ctx, p.id, now); return no(); }
    // older than a state already applied: a late or replayed message changes nothing. When what it asks is already true (the same message sent again by the outbox,
    // or the same state), the answer is OK with the current state, so the sender stops retrying; otherwise it is refused.
    if (!FINAL_OPS.has(env.op) && b.seq <= (Number(p.inSeq) || 0)) return duplicate || alreadyTrue(p, env.op, b) ? reply({ state: p.state }) : no();
  }
  const seqOf = (y) => (SEQUENCED.has(env.op) ? { inSeq: Math.max(Number(y.inSeq) || 0, b.seq) } : {});
  let out;
  switch (env.op) {
    case "pair.approve": {
      if (p.role !== "client" || !["pending", "paired"].includes(p.state)) { await abused(ctx, p.id, now); return no(); }
      const x = await change(ctx, p.id, (y) => (y.state === "pending" ? { ...y, ...seqOf(y), state: "paired", pairedAt: now } : { ...y, ...seqOf(y) }));
      if (x?.state === "paired" && p.state === "pending") await log(ctx, "shop.net.paired", { pairing: p.id });
      out = reply({ state: "paired" });
      break;
    }
    case "pair.end": {
      await change(ctx, p.id, (y) => (y.state === "ended" ? null : { ...y, ...seqOf(y), state: "ended", endedAt: now }));
      await log(ctx, "shop.net.ended", { pairing: p.id });
      out = reply({ state: "ended" });
      break;
    }
    case "pair.ping": out = reply({ pong: true }); break;
    case "catalog.list": case "quote.ask": case "order": case "order.answer": case "order.state": case "erase.receipt": case "erase.request": case "order.settle":
    case "design.submit": case "design.answer": case "design.withdraw":
    case "desk.open": case "desk.msg": case "desk.state": case "desk.erase": {
      const r = await handle(ctx, p, env, now);
      if (!r?.ok) { if (r?.abuse) await abused(ctx, p.id, now); return no(r?.code ?? "refused"); }
      out = reply(r.body);
      break;
    }
    case "suspend": {
      if (typeof b.suspended !== "boolean" || !["paired", "suspended"].includes(p.state)) { await abused(ctx, p.id, now); return no(); }
      // the order is checked again under the lock: two messages handled at once apply in the order of their seq
      const x = await change(ctx, p.id, (y) => (b.seq <= (Number(y.inSeq) || 0) ? null : settle({ ...y, ...seqOf(y), holds: { ...y.holds, peer: b.suspended } })));
      if (Boolean(p.holds?.peer) !== b.suspended && x?.inSeq === b.seq) await log(ctx, b.suspended ? "shop.net.suspended" : "shop.net.resumed", b.suspended ? { pairing: p.id, by: "peer" } : { pairing: p.id });
      out = reply({ state: x.state });
      break;
    }
    case "revoke": {
      const x = await change(ctx, p.id, (y) => (y.state === "pending" || y.state === "invited" ? { ...y, ...seqOf(y), state: "ended", endedAt: now } : settle({ ...y, ...seqOf(y), holds: { ...y.holds, revoke: true } })));
      if (!p.holds?.revoke) await log(ctx, "shop.net.suspended", { pairing: p.id, by: "revoke" });
      out = reply({ state: x.state });
      break;
    }
    default: await abused(ctx, p.id, now); return no();
  }
  await touchClock(ctx, now);
  return out;
}

// ── Housekeeping ──────────────────────────────────────────────────────────────────────────────────────────────
/** Expired nonces, ids and quote digests (netcatalog.mjs: kept until validUntil + 30 days), old invites, requests never revealed, approvals not yet delivered. Bounded, safe to replay. */
export async function cleanupNetwork(ctx, now = Date.now()) {
  const out = { nonces: await purgeExpired(ctx, "netNonces", now, 200), ids: await purgeExpired(ctx, "netMsgIds", now, 200), quotes: await purgeExpired(ctx, "netQuotes", now, 200), invites: 0, flows: 0, told: 0 };
  for (const i of await listInvites(ctx)) if (Number(i.expiresAt) + INVITE_TTL_MS < now || (i.usedAt && Number(i.usedAt) + INVITE_TTL_MS < now)) { await ctx.api.store.remove(i._row); out.invites++; }
  if (!Net.requireSingleServer(ctx).ok) return out;
  for (const p of await listPairings(ctx)) {
    if (p.state === "invited" && Number(p.flowExpiresAt) <= now) { await change(ctx, p.id, (x) => (x.state === "invited" ? { ...x, state: "ended", endedAt: now } : null)); out.flows++; }
    else if (p.role === "supplier" && p.state === "paired" && p.approveSent === false && now - Number(p.pairedAt) < L.DAY) {
      if ((await sendSigned(ctx, p, "pair", "pair.approve", { state: "paired" }, now)).ok) { await change(ctx, p.id, (x) => ({ ...x, approveSent: true })); out.told++; }
    }
  }
  return out;
}
