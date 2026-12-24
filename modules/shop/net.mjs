// Shop (beta): the PROTOCOL between two shops. A pure library: no screen, no route, no storage of keys. Later work wires it to a pairing screen and to routes.
//
// A message is an envelope { v, op, id, from, to, ts, nonce, digest, body, sig }:
//   digest = SHA-256 (hex) of the canonical JSON of `body` (keys sorted, no whitespace);
//   sig    = Ed25519 signature (base64url) over the text `domain|v|op|id|from|to|ts|nonce|digest`.
//   id     = the STABLE identity of the logical message. A retry (outbox) re-signs the same id and body with a FRESH ts and nonce (see retry()), so it passes the clock and replay checks,
//            and the receiver recognises it as the same message with claimMessage() (idempotence). The nonce stops a copy; the id stops a second processing.
// `from` and `to` are the pairing identifiers of the two shops. The key that checks a message is the one PINNED when the two shops were paired, never a key sent in a message.
// verify() refuses, in this order: a version it does not know (answer "unsupported_version", the message is never interpreted), a malformed envelope, a `from`/`to`
// that is not the pinned pair, a body that does not match its digest, a wrong signature, a clock outside the window, a nonce already seen.
//
// LIMITS (honest):
//  - The nonces are kept for 15 minutes by a store given by the caller. A store with `claim(nonce, row, now)` (the database one) takes a nonce atomically (`addIfAbsent`, core 0.62.0):
//    with several processes exactly one copy of a message passes. A store with only `get` / `put` (memory) checks "seen ? then store" under a lock of ONE process.
//    The rest of the network (state changes of a pairing, an order, a design, the outbox) still runs under locks of one process, so the network refuses to run
//    unless the site says it runs on one server.
//  - A replay is NOT detected across a restart with the memory store of this file (`memoryNonceStore`). A store kept in the database survives a restart. A message is still bounded
//    by the clock window, so an old message is refused anyway; only a copy sent again within the window after a restart could pass with the memory store.
//  - Message ids are kept for 7 days (MSG_ID_TTL_MS), far longer than a nonce, so they outlive the outbox retry period. Same atomic claim, same restart limit as the nonces.
//  - Failures BEFORE the signature is verified (unknown pairing, bad digest, bad signature, bad version) must be rate-limited by SOURCE ADDRESS and must NEVER suspend a pairing:
//    anyone can write any `from`, so counting them against the named pairing would let a stranger shut it down. That limiter lives in pairing.mjs, not here.
//  - No private key is stored here. Keys are plain strings given by the caller.
import { createHash, createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomInt, sign as edSign, verify as edVerify } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { withLock, hashToken, sameHash, singleServerOf } = await import(`./lib.mjs${v}`);
const { claimName } = await import(`./ledger.mjs${v}`);
const Guard = await import(`./promoguard.mjs${v}`);

export const VERSION = 1;
export const SUPPORTED_VERSIONS = [1];
/** A message is accepted when its time is at most this far from ours, in either direction. */
export const WINDOW_MS = 5 * 60_000;
/** A nonce is remembered this long: more than twice the window (a message accepted at one edge can be copied until the other edge), plus a margin for clock drift. */
export const NONCE_TTL_MS = 15 * 60_000;
/** A message id is remembered this long (7 days): it must outlive the whole outbox retry period, or a late retry would be processed twice. */
export const MSG_ID_TTL_MS = 7 * 24 * 60 * 60_000;
export const MAX_BODY_BYTES = 256 * 1024;

// ── Canonical JSON and digest ─────────────────────────────────────────────────────────────────────────────────
/**
 * JSON with sorted keys and no whitespace: the same value always gives the same text on both shops.
 * Integers only (safe integers: money is in minor units; a float is written differently by different languages, so it is refused), strings and keys in Unicode NFC.
 * Throws a TypeError on everything else (float, NaN, undefined, functions, class instances, two keys that become equal after NFC).
 */
export function canonicalJson(value) {
  if (value === null) return "null";
  switch (typeof value) {
    case "string": return JSON.stringify(value.normalize("NFC"));
    case "boolean": return JSON.stringify(value);
    case "number": if (!Number.isSafeInteger(value)) throw new TypeError("canonicalJson: only safe integers are allowed"); return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map((x) => canonicalJson(x)).join(",")}]`;
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) throw new TypeError("canonicalJson: only plain objects");
      const keys = Object.keys(value).map((k) => [k.normalize("NFC"), k]).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
      for (let i = 1; i < keys.length; i++) if (keys[i][0] === keys[i - 1][0]) throw new TypeError("canonicalJson: duplicate key");
      return `{${keys.map(([nk, k]) => `${JSON.stringify(nk)}:${canonicalJson(value[k])}`).join(",")}}`;
    }
    default: throw new TypeError(`canonicalJson: ${typeof value} is not allowed`);
  }
}
export const digestOf = (body) => createHash("sha256").update(canonicalJson(body)).digest("hex");

// ── Keys and signatures ───────────────────────────────────────────────────────────────────────────────────────
const b64 = (buf) => Buffer.from(buf).toString("base64url");
/** A new Ed25519 pair: `publicKey` (shareable) and `privateKey` (secret, never written by this file), both base64url text. */
export function generateKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { publicKey: b64(publicKey.export({ type: "spki", format: "der" })), privateKey: b64(privateKey.export({ type: "pkcs8", format: "der" })) };
}
const privateOf = (k) => createPrivateKey({ key: Buffer.from(k, "base64url"), format: "der", type: "pkcs8" });
const publicOf = (k) => createPublicKey({ key: Buffer.from(k, "base64url"), format: "der", type: "spki" });
/** Signature (base64url) of a text. */
export const sign = (privateKey, text) => b64(edSign(null, Buffer.from(String(text), "utf8"), privateOf(privateKey)));
/** True when `signature` is the signature of `text` by the owner of `publicKey`. Never throws: a broken key or signature is just "false". */
export function verifySignature(publicKey, text, signature) {
  try { return edVerify(null, Buffer.from(String(text), "utf8"), publicOf(publicKey), Buffer.from(String(signature), "base64url")); } catch { return false; }
}

// ── Envelope ──────────────────────────────────────────────────────────────────────────────────────────────────
const OP = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;          // no "|" (the separator of the signed text) and no space
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const SIG = /^[A-Za-z0-9_-]{86}$/;                           // 64 bytes in base64url
/** Domain separation: a signature made here can never be valid for another use of the same key (a later protocol version, another kind of message). */
export const SIGN_DOMAIN = "curiosa:shop:net:msg:v1";
/** The exact text that is signed. */
export const signedText = (e) => `${SIGN_DOMAIN}|${e.v}|${e.op}|${e.id}|${e.from}|${e.to}|${e.ts}|${e.nonce}|${e.digest}`;
export const newNonce = () => randomBytes(16).toString("base64url");
/** A random message id: 16 random bytes in base64url (the first character is redrawn until it is a letter or digit, as the id rule asks). */
export const newMessageId = () => { for (;;) { const s = randomBytes(16).toString("base64url"); if (/^[A-Za-z0-9]/.test(s)) return s; } };

/** Build and sign a message. `from` / `to` are the pairing identifiers; `id` is the stable message id (random by default); `now` and `nonce` are only for tests. Throws when a field is not acceptable (so a bad message is never sent). */
export function makeEnvelope({ op, from, to, body, privateKey, now = Date.now(), nonce = newNonce(), id = newMessageId() }) {
  if (!OP.test(String(op))) throw new TypeError("makeEnvelope: bad op");
  if (!ID.test(String(from)) || !ID.test(String(to))) throw new TypeError("makeEnvelope: bad from/to");
  if (!NONCE.test(String(nonce))) throw new TypeError("makeEnvelope: bad nonce");
  if (typeof id !== "string" || !ID.test(id)) throw new TypeError("makeEnvelope: bad id");
  if (!Number.isSafeInteger(now)) throw new TypeError("makeEnvelope: bad time");
  if (Buffer.byteLength(canonicalJson(body ?? {})) > MAX_BODY_BYTES) throw new RangeError("makeEnvelope: body too large");
  const e = { v: VERSION, op, id, from, to, ts: now, nonce, digest: digestOf(body ?? {}), body: body ?? {} };
  return { ...e, sig: sign(privateKey, signedText(e)) };
}

/**
 * Send the same logical message again (outbox retry): same id, op, from, to and body, signed anew with a FRESH ts and nonce, so the receiver does not refuse it as a
 * replay or as out of the window, and recognises it by its id (claimMessage). Throws like makeEnvelope.
 */
export const retry = (envelope, { privateKey, now = Date.now(), nonce = newNonce() }) =>
  makeEnvelope({ op: envelope.op, from: envelope.from, to: envelope.to, body: envelope.body, id: envelope.id, privateKey, now, nonce });

// ── Nonces ────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A nonce store keeps nothing but the nonces. Interface: `get(nonce)` → `{ expiresAt }` or null; `put(nonce, { expiresAt })`. Both may be async.
 * This one lives in memory and forgets everything at a restart (see LIMITS above).
 */
export function memoryNonceStore() {
  const m = new Map();
  return {
    get: (n) => m.get(n) ?? null,
    put: (n, row) => {
      m.set(n, { expiresAt: row.expiresAt });
      if (m.size > 5000) { const now = Date.now(); for (const [k, r] of m) if (r.expiresAt < now) m.delete(k); }
    },
    size: () => m.size,
  };
}
/** The same interface on the shop's own store (collection `netNonces`, one document named by the nonce). A row past its time counts as absent and is taken over. `claim` is atomic. */
export function storeNonceStore(ctx) {
  return {
    claim: async (n, row, now = Date.now()) => {
      const old = await ctx.api.store.getByKey("netNonces", n);   // a row written before the documents were named: still counts while it lives
      if (old?.data && now <= Number(old.data.expiresAt)) return { won: false, value: { expiresAt: Number(old.data.expiresAt) } };
      return claimName(ctx, "netNonces", n, { expiresAt: row.expiresAt }, { now });
    },
    get: async (n) => { const r = await ctx.api.store.getByKey("netNonces", n); return r?.data ? { expiresAt: Number(r.data.expiresAt) } : null; },
    put: async (n, row) => {
      const r = await ctx.api.store.getByKey("netNonces", n);
      if (r) await ctx.api.store.update(r.id, { expiresAt: row.expiresAt }); else await ctx.api.store.add("netNonces", { expiresAt: row.expiresAt }, { key: n });
    },
  };
}
/** The network needs ONE process: its state changes (pairing, orders, designs, outbox) are read then written under locks of this process. The site owner says so in the setting. */
export const requireSingleServer = (ctx) => (singleServerOf(ctx) ? { ok: true } : { ok: false, reason: "single_server" });
/** Remember a nonce. { ok: true } the first time within its life; { ok: false, reason: "replay" } after. */
export async function claimNonce(ctx, store, nonce, now = Date.now()) {
  const one = requireSingleServer(ctx);
  if (!one.ok) return one;
  if (typeof store.claim === "function") return (await store.claim(nonce, { expiresAt: now + NONCE_TTL_MS }, now)).won ? { ok: true } : { ok: false, reason: "replay" };
  return withLock(`${ctx.instance.key}|netnonce|${nonce}`, async () => {
    const seen = await store.get(nonce);
    if (seen && now <= Number(seen.expiresAt)) return { ok: false, reason: "replay" };
    await store.put(nonce, { expiresAt: now + NONCE_TTL_MS });
    return { ok: true };
  });
}

/**
 * Idempotence on the stable id. `store` has the nonce-store interface, but a row is { digest, expiresAt }: `get(id)` → row or null, `put(id, row)`. Call it AFTER verify() accepted the message.
 * First time → { ok: true, fresh: true }. Same id and same digest → { ok: true, fresh: false, duplicate: true } (answer with the stored result, never process again).
 * Same id and another digest → { ok: false, reason: "id_conflict" } (the id is being reused for different content). A row past its time counts as absent.
 * `opts.ctx` (optional) and `opts.scope` (the sending pairing, `env.from`) scope the lock; the store must be scoped the same way (`storeMessageStore(ctx, scope)`), so one paired
 * shop can never take or block the id of another. `ttlMs` defaults to MSG_ID_TTL_MS.
 */
export async function claimMessage(store, id, digest, { ttlMs = MSG_ID_TTL_MS, now = Date.now(), ctx = null, scope = "" } = {}) {
  if (typeof id !== "string" || !ID.test(id) || !/^[0-9a-f]{64}$/.test(String(digest))) return { ok: false, reason: "malformed" };
  if (typeof store.claim === "function") {
    const row = { digest, expiresAt: now + ttlMs };
    const r = await store.claim(id, row, now);
    if (r.won) return { ok: true, fresh: true };
    return r.value?.digest === digest ? { ok: true, fresh: false, duplicate: true } : { ok: false, reason: "id_conflict" };
  }
  return withLock(`${ctx?.instance?.key ?? ""}|netmsg|${scope}|${id}`, async () => {
    const seen = await store.get(id);
    if (seen && now <= Number(seen.expiresAt)) return seen.digest === digest ? { ok: true, fresh: false, duplicate: true } : { ok: false, reason: "id_conflict" };
    await store.put(id, { digest, expiresAt: now + ttlMs });
    return { ok: true, fresh: true };
  });
}
/** An in-memory message-id store (rows carry a digest). Forgets everything at a restart; a database-backed store must keep the same interface. */
export function memoryMessageStore() {
  const m = new Map();
  return { get: (id) => m.get(id) ?? null, put: (id, row) => { m.set(id, { digest: row.digest, expiresAt: row.expiresAt }); }, size: () => m.size };
}
/** The same interface on the shop's own store (collection `netMsgIds`, one document named `<scope>|<id>`, the scope being the sending pairing). A row past its time counts as absent and is taken over. `claim` is atomic. */
export function storeMessageStore(ctx, scope) {
  const k = (id) => `${String(scope)}|${id}`;
  const nameOf = (id) => { const t = k(id); return t.length <= 200 ? t : `h:${createHash("sha256").update(t).digest("hex")}`; };
  return {
    claim: async (id, row, now = Date.now()) => {
      const old = await ctx.api.store.getByKey("netMsgIds", k(id));   // a row written before the documents were named: still counts while it lives
      if (old?.data && now <= Number(old.data.expiresAt)) return { won: false, value: { digest: String(old.data.digest), expiresAt: Number(old.data.expiresAt) } };
      return claimName(ctx, "netMsgIds", nameOf(id), { digest: row.digest, expiresAt: row.expiresAt }, { now });
    },
    get: async (id) => { const r = await ctx.api.store.getByKey("netMsgIds", k(id)); return r?.data ? { digest: String(r.data.digest), expiresAt: Number(r.data.expiresAt) } : null; },
    put: async (id, row) => {
      const r = await ctx.api.store.getByKey("netMsgIds", k(id));
      if (r) await ctx.api.store.update(r.id, { digest: row.digest, expiresAt: row.expiresAt }); else await ctx.api.store.add("netMsgIds", { digest: row.digest, expiresAt: row.expiresAt }, { key: k(id) });
    },
  };
}

// ── Verification ──────────────────────────────────────────────────────────────────────────────────────────────
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/**
 * Check a received message. `pairing` = { self, peer, peerPublicKey } (what was pinned at pairing). Returns { ok: true, envelope } or { ok: false, reason }, reason being one of
 * "unsupported_version" | "malformed" | "pairing_mismatch" | "bad_digest" | "bad_signature" | "clock" | "response_mismatch" (with `request`) | "replay" | "single_server".
 * The nonce is claimed LAST, only for a message whose signature is good, so someone without the key cannot use up nonces.
 */
export async function verify(env, { ctx, pairing, nonceStore, now = Date.now(), request = null }) {
  if (!isObj(env)) return { ok: false, reason: "malformed" };
  if (!SUPPORTED_VERSIONS.includes(env.v)) return { ok: false, reason: "unsupported_version" };   // before anything else: an unknown version is never interpreted
  if (!OP.test(String(env.op)) || typeof env.id !== "string" || !ID.test(env.id) || !ID.test(String(env.from)) || !ID.test(String(env.to)) || !NONCE.test(String(env.nonce)) || !/^[0-9a-f]{64}$/.test(String(env.digest))
    || !Number.isSafeInteger(env.ts) || !isObj(env.body) || !SIG.test(String(env.sig))) return { ok: false, reason: "malformed" };
  if (!pairing || env.from !== pairing.peer || env.to !== pairing.self) return { ok: false, reason: "pairing_mismatch" };
  let digest;
  try { if (Buffer.byteLength(canonicalJson(env.body)) > MAX_BODY_BYTES) return { ok: false, reason: "malformed" }; digest = digestOf(env.body); } catch { return { ok: false, reason: "malformed" }; }
  if (digest !== env.digest) return { ok: false, reason: "bad_digest" };
  if (!verifySignature(pairing.peerPublicKey, signedText(env), env.sig)) return { ok: false, reason: "bad_signature" };
  if (Math.abs(now - env.ts) > WINDOW_MS) return { ok: false, reason: "clock" };
  if (request && (env.body.reqNonce !== request.nonce || env.body.reqDigest !== request.digest)) return { ok: false, reason: "response_mismatch" };   // an answer to another request
  const claimed = await claimNonce(ctx, nonceStore, env.nonce, now);
  if (!claimed.ok) return claimed;
  return { ok: true, envelope: env, id: env.id };
}

// ── Responses ─────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A signed answer to a request. It carries `reqNonce` and `reqDigest` of the request INSIDE its signed body, so an answer cannot be used for another request
 * (or replayed as the answer to a repeated question). `request` is the envelope that was received.
 */
export function makeResponse(request, { op, body, privateKey, now = Date.now(), nonce = newNonce() }) {
  if (isObj(body) && ("reqNonce" in body || "reqDigest" in body)) throw new TypeError("makeResponse: reqNonce and reqDigest are set by the library");
  return makeEnvelope({ op, from: request.to, to: request.from, body: { ...(body ?? {}), reqNonce: request.nonce, reqDigest: request.digest }, privateKey, now, nonce });
}
/** Check an answer: everything verify() checks, and the answer must name THIS request (`request` = the envelope we sent). Else { ok: false, reason: "response_mismatch" }. */
export const verifyResponse = (resp, request, opts) => verify(resp, { ...opts, request });

// ── Peer address ──────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Is this a web address a shop may be paired with? Pure text check on the address, nothing is looked up. Refused: not https, a user name or password, a port other than 443,
 * a numeric address (IPv4 in any spelling, IPv6), "localhost", names ending in .local .internal .localhost, a name with no dot, an empty or too long name.
 * NOT covered here: a normal-looking name whose DNS answer is a private address. This file does not resolve names: netaddr.mjs `checkPeer` adds the DNS check, at pin
 * time and before every request. → { ok: true, origin } | { ok: false, reason: "address" }
 */
export function checkPeerAddress(input) {
  const no = { ok: false, reason: "address" };
  if (typeof input !== "string" || input.length === 0 || input.length > 300 || /[\s\u0000-\u001f]/.test(input)) return no;
  let u;
  try { u = new URL(input); } catch { return no; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port !== "" && u.port !== "443")) return no;
  const host = u.hostname.replace(/\.$/, "").toLowerCase();
  if (!host || host.length > 253 || host.startsWith("[") || !host.includes(".")) return no;
  if (/^[0-9.]+$/.test(host) || /^[0-9a-f:]+$/.test(host)) return no;   // numeric (the parser already writes 0x7f.1 or 2130706433 as 127.0.0.1)
  if (host === "localhost" || /\.(local|internal|localhost)$/.test(host)) return no;
  if (host.split(".").some((l) => l.length === 0 || l.length > 63)) return no;
  if (/^[0-9]+$/.test(host.split(".").pop())) return no;
  return { ok: true, origin: `https://${host}` };
}

// ── Kill switch ───────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Three levels, checked on EVERY message in and out: the shop is paused (state.mjs), the pairing is suspended (by either shop), the product is paused.
 * Pure. It fails closed: anything that is not clearly "open" closes. `product` is null when the message concerns no product.
 * → { open: true } | { open: false, level: "shop" | "pairing" | "product", reason }
 */
export function gate({ shopPaused, pairing, product = null } = {}) {
  if (shopPaused !== false) return { open: false, level: "shop", reason: "shop_paused" };
  if (!isObj(pairing)) return { open: false, level: "pairing", reason: "no_pairing" };
  if (pairing.suspended !== false) return { open: false, level: "pairing", reason: "pairing_suspended" };
  if (product !== null && (!isObj(product) || product.paused !== false)) return { open: false, level: "product", reason: "product_paused" };
  return { open: true };
}

// ── Commitment and control number ─────────────────────────────────────────────────────────────────────────────
/**
 * Why not "six digits from the two public keys": a man in the middle who sits between the two shops can generate key pairs until both sides show the same six digits
 * (about a million tries, seconds of work). Two things stop that here:
 *  1. COMMIT THEN REVEAL. The shop that asks to pair first sends only `commitTo(key, nonce)`, a hash of its key and of a fresh random nonce. The other shop then answers
 *     with its own key and its own fresh nonce, and only after that the first shop reveals its key and nonce, which must match the commitment. Whoever sits in the middle
 *     must choose its values on each side BEFORE it can know the other side's fresh nonce: it cannot search for a key that gives a chosen number. Its chance to show the
 *     same number on both sides is one in a million per try, and every try is a pairing request the workshop must approve by hand.
 *  2. THE INVITE SECRET. The number is an HMAC keyed with the secret of the invite (the hash of the pairing code), over the whole transcript (ids, keys, nonces, terms
 *     version). Someone who does not hold the code cannot compute it at all.
 * The six digits are a SECOND check, read aloud by the two people. The first check is the chain of signatures: every later message is signed by the key pinned here.
 */
export const commitTo = (publicKey, nonce) => createHash("sha256").update(`curiosa:shop:net:commit:v1|${String(publicKey)}|${String(nonce)}`).digest("hex");
/** A fresh pairing nonce: 32 random bytes, base64url (43 characters). */
export const pairNonce = () => randomBytes(32).toString("base64url");
/**
 * Six digits, the same on both shops: HMAC-SHA256 keyed with the invite secret over the canonical transcript of the pairing
 * `{ supplier: { id, key, nonce }, client: { id, key, nonce }, termsVersion }`. Throws a TypeError on a transcript that is not complete.
 */
export function controlNumber(secret, transcript) {
  const side = (s) => ({ id: String(s?.id ?? ""), key: String(s?.key ?? ""), nonce: String(s?.nonce ?? "") });
  const t = { supplier: side(transcript?.supplier), client: side(transcript?.client), termsVersion: transcript?.termsVersion };
  if (typeof secret !== "string" || secret.length < 16 || ![t.supplier, t.client].every((s) => s.id && s.key && s.nonce) || !Number.isSafeInteger(t.termsVersion)) throw new TypeError("controlNumber: incomplete transcript");
  const h = createHmac("sha256", secret).update(`curiosa:shop:net:control:v2|${canonicalJson(t)}`).digest();
  return String(h.readUIntBE(0, 6) % 1_000_000).padStart(6, "0");
}

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";   // no 0, 1, O, I, L
/** An invite code such as "FNR-7Q4K": three letters, a dash, four characters, from a secure random source. */
export function shortCode() {
  const pick = (n, set) => Array.from({ length: n }, () => set[randomInt(set.length)]).join("");
  return `${pick(3, ALPHABET.replace(/[0-9]/g, ""))}-${pick(4, ALPHABET)}`;
}
/** The code as typed (case, spaces, a missing dash) → canonical form, or null when it cannot be a code. */
export function normalizeCode(input) {
  const s = String(input ?? "").toUpperCase().replace(/[\s-]/g, "");
  return s.length === 7 && [...s].every((c, i) => ALPHABET.includes(c) && (i >= 3 || c > "9")) ? `${s.slice(0, 3)}-${s.slice(3)}` : null;
}
/** What is kept of a code: its hash (the shop's token hash, SHA-256), never the code. */
export const hashCode = (code) => { const c = normalizeCode(code); return c ? hashToken("netcode", c) : null; };
/** Constant-time comparison of a typed code with a stored hash (`sameHash` uses timingSafeEqual). */
export const compareCode = (typed, storedHash) => { const h = hashCode(typed); return h !== null && sameHash(h, storedHash); };

// ── Limit on failed code tries (the existing limiter, its own counters) ───────────────────────────────────────
const NS = "pair";
/** { blocked: false } | { blocked: true, until }. Same steps as the discount codes (1, 3, 5... hours, never permanent), counted apart (`ns`). `visitor` is the core's fingerprint, never an address. */
export const checkCodeAttempt = (ctx, { code, visitor }, now = Date.now()) => Guard.check(ctx, { code: normalizeCode(code) ?? "invalid", ip: visitor, ns: NS }, now);
/** Count one refused try. Returns the scopes whose pause started. */
export const failCodeAttempt = (ctx, { code, visitor }, now = Date.now()) => Guard.fail(ctx, { code: normalizeCode(code) ?? "invalid", ip: visitor, ns: NS }, now);
