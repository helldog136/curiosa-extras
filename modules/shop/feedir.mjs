// Shop (beta): the OPTIONAL client of a directory. With no directory configured this file does nothing at all: no screen, no network call, no text, nothing written
// (`configured()` is false and every entry point answers at once). The shop works as before, and this file holds no rate, threshold or any figure of a rule: they all come
// from documents the directory signs (feepolicy.mjs) and are only read here.
//
// What this client does:
//  - `register`: reads the signed rule FIRST (the whole chain, version 1 up). With no valid version read there is no registration (nothing is configured, nothing is kept).
//    It pins the directory's key (the one given when registering) and never reads a key from a document. The workshop's agreement (`accept`) is a separate, explicit step.
//  - `refresh`: reads the rule again once a day, and before every statement; an answer that fails or does not verify changes nothing (the newest signed version keeps
//    applying); `health` says "degraded" once the last good reading is older than DEGRADED_AFTER_MS.
//  - introductions: the directory signs `{ introId, workshop, reseller, issuedAt, expiresAt, workshopAccepted? }` (the origins of the two shops, the figures the workshop accepted at
//    that time). A pairing is "introduced" when it was created inside an introduction's life and its other shop is the one the introduction names. This is decided HERE,
//    from what the shop already knows of its pairing: nothing is added to the messages between shops, and a pairing made by a direct link is never introduced.
//  - the directory's paths follow the V0-4b contract (all answers are JSON; the rule and the introductions are checked by signature, so the transport proves nothing):
//      GET  <url>/dir/v1/info            → { supported: [1], transportKey, policyKey }   pinned only if their hash is the fingerprint of the registration link
//      GET  <url>/dir/v1/policy?after=n  → { latest, docs: [ { body, digest, sig } … ] }  every version after n, oldest first (a `doc` is read as a `body`)
//      POST <url>/dir/v1/intro.check     → { found, intro? }  the workshop asks, with a signed envelope (domain `curiosa:shop:dir:msg:v1`), about one shop that asked to pair
//      POST <url>/dir/v1/intro.bind      → { boundAt }        each side, once the pairing is paired
//      POST <url>/dir/v1/declare         → { month, rev, state }  the shop's signed monthly declaration
//  GAPS with the contract (see the report of the lot): the document of the rule and of the declaration keep this shop's own field names; `register` and `intro.request` are not sent;
//  the answers of the directory are not wrapped in a signed envelope (the rule and the introduction carry their own signature).
// Limits: the directory's address is checked as text (https, public name, no port) but its DNS answer is not looked at here, the core's network client applies its own limits.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Net = await import(`./net.mjs${v}`);
const P = await import(`./feepolicy.mjs${v}`);
const S = await import(`./feestore.mjs${v}`);

export const DAY_MS = 24 * 3_600_000;
/** After this long without a good reading of the rule the card says "degraded" (a few days: the last signed version keeps applying meanwhile). */
export const DEGRADED_AFTER_MS = 4 * DAY_MS;
/** A reading that failed is tried again after this long (not on every pass of the task). */
export const RETRY_MS = 3_600_000;
export const INTRO_DOMAIN = "curiosa:shop:dir:intro:v1";
const REQUEST = { method: "GET", timeoutMs: 8000, maxBytes: 512 * 1024, retry: 0 };
/** The longest presentation kept (the directory takes up to a few hundred characters). */
export const PRESENTATION_MAX = 256;
export const MSG_DOMAIN = "curiosa:shop:dir:msg:v1";
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const pad = (n) => String(n).padStart(6, "0");

/** The directory this shop registered with, or null. A shop with none configured gets null and does nothing more. */
export async function configOf(ctx) {
  const c = await S.read(ctx, "feeConfig", "directory");
  return isObj(c) && typeof c.url === "string" && typeof c.key === "string" ? c : null;
}
export const configured = async (ctx) => (await configOf(ctx)) !== null;

/** The signed versions held, oldest first ({ doc, sig, fingerprint, receivedAt }). */
export async function held(ctx) {
  return (await S.all(ctx, "feePolicies")).sort((a, b) => a.doc.version - b.doc.version);
}
/** What this workshop accepted ({ version, rateBp, thresholdCents, currency, at }) or null. */
export async function acceptedOf(ctx) {
  const a = await S.read(ctx, "feeConfig", "accepted");
  return P.acceptedOk(a) ? a : null;
}

/** Take a list of signed versions (oldest first) into the chain. Never throws. → { added, refused: reason | null } (stops at the first refusal; a repeat is not a refusal) */
async function take(ctx, key, versions, now) {
  let added = 0;
  const have = await held(ctx);
  for (const s of Array.isArray(versions) ? versions.slice(0, 64) : []) {
    const r = P.acceptPolicy(have, s, key);
    if (!r.ok) return { added, refused: r.reason };
    if (!r.add) continue;
    const v = P.verifyPolicy(s, key);
    const row = { doc: v.doc, sig: s.sig, fingerprint: v.fingerprint, receivedAt: now };
    const w = await S.create(ctx, "feePolicies", pad(v.doc.version), row);
    if (!w.ok) return { added, refused: "core" };
    have.push(row);
    added += w.created ? 1 : 0;
  }
  return { added, refused: null };
}
/** A version as the directory serves it (`body` in the contract, `doc` here) → { doc, sig }. */
const signedOf = (x) => (isObj(x) && typeof x.sig === "string" ? { doc: x.doc ?? x.body, sig: x.sig } : x);
async function readPolicy(ctx, url, since) {
  const o = Net.checkPeerAddress(url);
  if (!o.ok) return { ok: false, reason: "address" };
  const r = await ctx.api.net.request({ ...REQUEST, url: `${o.origin}/dir/v1/policy?after=${Math.max(0, Math.trunc(since))}` });
  const list = r?.json?.docs ?? r?.json?.versions;
  if (!r?.ok || Math.floor(r.status / 100) !== 2 || !Array.isArray(list)) return { ok: false, reason: "network" };
  return { ok: true, versions: list.map(signedOf) };
}
/** The registration link: `https://<name>/dir/v1#<64 hex>` (the fingerprint of the keys, handed over outside the network). → { url, fp } or null */
export function parseLink(text) {
  let u;
  try { u = new URL(String(text ?? "").trim()); } catch { return null; }
  const fp = u.hash.replace(/^#(fp=)?/, "");
  const o = Net.checkPeerAddress(`${u.origin}/`);
  return o.ok && u.pathname.replace(/\/+$/, "") === "/dir/v1" && /^[0-9a-f]{64}$/.test(fp) ? { url: o.origin, fp } : null;
}
/**
 * Read what a registration link points to: the keys (their hash must be the fingerprint of the link) and the whole rule. Nothing is written.
 * → { ok: true, url, key (the rule's), transportKey, versions, newest } | { ok: false, reason: "link" | "address" | "network" | "fingerprint" | "no_rule" | "signature" | "chain" | ... }
 */
export async function inspect(ctx, link) {
  const l = parseLink(link);
  if (!l) return { ok: false, reason: "link" };
  const r = await ctx.api.net.request({ ...REQUEST, url: `${l.url}/dir/v1/info` });
  const j = r?.json;
  if (!r?.ok || Math.floor(r.status / 100) !== 2 || !isObj(j) || !Array.isArray(j.supported) || !j.supported.includes(1) || typeof j.policyKey !== "string" || typeof j.transportKey !== "string") return { ok: false, reason: "network" };
  if (Net.digestOf({ transportKey: j.transportKey, policyKey: j.policyKey }) !== l.fp) return { ok: false, reason: "fingerprint" };
  const p = await readPolicy(ctx, l.url, 0);
  if (!p.ok) return p;
  if (p.versions.length === 0) return { ok: false, reason: "no_rule" };
  let chain = [];
  for (const s of p.versions) { const a = P.acceptPolicy(chain, s, j.policyKey); if (!a.ok) return { ok: false, reason: a.reason }; if (a.add) chain = [...chain, P.verifyPolicy(s, j.policyKey)]; }
  if (chain[0]?.doc.version !== 1) return { ok: false, reason: "no_rule" };
  return { ok: true, url: l.url, key: j.policyKey, transportKey: j.transportKey, versions: p.versions, newest: chain[chain.length - 1].doc };
}

/**
 * Register with a directory: `url` (its address), `key` (its public key, PINNED from now on), `id` (this shop's name at the directory).
 * The rule is read first; with no valid version nothing is configured. → { ok: true, version } | { ok: false, reason: "core" | "address" | "network" | "no_rule" | "signature" | "chain" | ... }
 */
export async function register(ctx, { url, key, id, transportKey = null, presentation = "" }, now = Date.now()) {
  if (!S.supported(ctx)) return { ok: false, reason: "core" };
  if (typeof key !== "string" || !key || typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(id)) return { ok: false, reason: "malformed" };
  const r = await readPolicy(ctx, url, 0);
  if (!r.ok) return r;
  if (r.versions.length === 0) return { ok: false, reason: "no_rule" };
  // read into a copy first: nothing is kept unless the whole chain verifies
  let chain = [];
  for (const s of r.versions) { const a = P.acceptPolicy(chain, s, key); if (!a.ok) return { ok: false, reason: a.reason }; if (a.add) chain = [...chain, P.verifyPolicy(s, key)]; }
  if (chain.length === 0 || chain[0].doc.version !== 1) return { ok: false, reason: "no_rule" };
  const t = await take(ctx, key, r.versions, now);   // the versions are kept first: a registration without a rule never exists
  if (t.refused) return { ok: false, reason: t.refused };
  const made = await S.create(ctx, "feeConfig", "directory", { url: Net.checkPeerAddress(url).origin, key, transportKey: transportKey ?? key, id, presentation: String(presentation).slice(0, PRESENTATION_MAX), joinedAt: now, lastOkAt: now, lastTryAt: now });
  if (!made.ok) return made;
  return made.created ? { ok: true, version: chain[chain.length - 1].doc.version } : { ok: false, reason: "already" };
}

/** The workshop agrees to the base of one version it holds (its rate and its threshold become the bounds of what it owes). → { ok: true } | { ok: false, reason } */
export async function accept(ctx, version, now = Date.now()) {
  const row = await S.read(ctx, "feePolicies", pad(version));
  if (!row) return { ok: false, reason: "unknown" };
  const a = P.acceptedOf(row.doc, now);
  const r = await S.upsert(ctx, "feeConfig", "accepted", (cur) => (cur && cur.version >= a.version ? (cur.version === a.version ? null : cur) : a));
  return r.ok ? { ok: true } : r;
}

/**
 * Read the rule again. At most once a day (`force`: before a statement), and at most once an hour after a failure. Never throws, never changes anything when the answer is bad.
 * → { ok: true, skipped?: true, added } | { ok: false, reason }  (reason "off" when no directory is configured: no call is made)
 */
export async function refresh(ctx, now = Date.now(), { force = false } = {}) {
  const c = await configOf(ctx);
  if (!c) return { ok: false, reason: "off" };
  if (!force && now - Number(c.lastOkAt) < DAY_MS) return { ok: true, skipped: true, added: 0 };
  if (!force && now - Number(c.lastTryAt) < RETRY_MS) return { ok: true, skipped: true, added: 0 };
  const have = await held(ctx);
  const mark = (extra) => S.patch(ctx, "feeConfig", "directory", (cur) => ({ ...cur, lastTryAt: now, ...extra }));
  let r;
  try { r = await readPolicy(ctx, c.url, P.newest(have)?.version ?? 0); } catch { r = { ok: false, reason: "network" }; }
  if (!r.ok) { await mark({}); return r; }
  const t = await take(ctx, c.key, r.versions, now);
  await mark(t.refused ? {} : { lastOkAt: now });
  return t.refused ? { ok: false, reason: t.refused } : { ok: true, added: t.added };
}

/**
 * The state of the directory for a card: "off" (nothing configured: show nothing), "configured", "degraded" (the rule was not checked for too long: `since` = the last good reading),
 * "toAccept" is NOT a state of the connection but a fact about the newest version (`harder`: it is harder than what was accepted; the rule never goes beyond what was accepted).
 */
export async function health(ctx, now = Date.now()) {
  const c = await configOf(ctx);
  if (!c) return { state: "off" };
  const docs = await held(ctx);
  const newest = P.newest(docs);
  const accepted = await acceptedOf(ctx);
  const harder = newest && accepted ? P.compareToAccepted(newest, accepted) === "harder" : false;   // nothing accepted yet: nothing is owed, so nothing waits for an agreement
  const degraded = now - Number(c.lastOkAt) > DEGRADED_AFTER_MS;
  return { state: degraded ? "degraded" : "configured", since: Number(c.lastOkAt), version: newest?.version ?? 0, accepted: Boolean(accepted), harder, notice: harder ? newest.notice : "" };
}

// ── Introductions ──────────────────────────────────────────────────────────────────────────────────────────
const originOf = (u) => { const o = Net.checkPeerAddress(String(u ?? "").split("/m/")[0]); return o.ok ? o.origin : null; };
/** The introduction document read with bounds, or null. */
export function introOf(d) {
  if (!isObj(d) || Object.keys(d).some((k) => !["introId", "workshop", "reseller", "issuedAt", "expiresAt", "workshopAccepted"].includes(k))) return null;
  const side = (s) => (isObj(s) && Object.keys(s).every((k) => ["id", "url"].includes(k)) && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(String(s.id)) && originOf(s.url) ? { id: s.id, url: originOf(s.url) } : null);
  const w = side(d.workshop), r = side(d.reseller);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/.test(String(d.introId)) || !w || !r || !Number.isSafeInteger(d.issuedAt) || !Number.isSafeInteger(d.expiresAt) || d.expiresAt <= d.issuedAt) return null;
  const out = { introId: d.introId, workshop: w, reseller: r, issuedAt: d.issuedAt, expiresAt: d.expiresAt };
  if (d.workshopAccepted !== undefined) { if (!P.acceptedOk(d.workshopAccepted) || !Number.isSafeInteger(d.workshopAccepted.at)) return null; out.workshopAccepted = d.workshopAccepted; }
  return out;
}
export const introText = (doc) => `${INTRO_DOMAIN}|${Net.digestOf(doc)}`;
/** Sign an introduction (the directory's side: for tests and for the contract of the central service). */
export function signIntro(doc, privateKey) { const d = introOf(doc); if (!d) throw new TypeError("signIntro: not a valid introduction"); return { doc: d, sig: Net.sign(privateKey, introText(d)) }; }
/** Keep a signed introduction (checked against the pinned key; the same one again is harmless). → { ok: true, created } | { ok: false, reason } */
export async function keepIntro(ctx, signed, now = Date.now()) {
  const c = await configOf(ctx);
  if (!c) return { ok: false, reason: "off" };
  const doc = isObj(signed) ? introOf(signed.doc) : null;
  if (!doc || typeof signed.sig !== "string") return { ok: false, reason: "malformed" };
  if (!Net.verifySignature(c.transportKey ?? c.key, introText(doc), signed.sig)) return { ok: false, reason: "signature" };
  return S.create(ctx, "feeIntros", doc.introId, { doc, sig: signed.sig, receivedAt: now });
}
/**
 * Is this pairing the child of an introduction? `p` = the pairing record (its role, the other shop's address, when it was made). The answer is written once on the pairing
 * (`feeBindings`, key = pairing id) and never changes; nothing is written for a pairing that no introduction explains. A pairing made by a direct link is never bound.
 * → { introduced: false } | { introduced: true, introId, workshop: boolean }
 */
/** The introduction (a kept one) that explains this pairing, or null. Reads only. A pairing is matched by the other shop's name at the directory (the hash of its key) or its address. */
async function findIntro(ctx, p, c) {
  const mine = p.role === "supplier", peer = originOf(p.peerUrl), created = Number(p.createdAt);
  if (!Number.isSafeInteger(created)) return null;
  const sid = typeof p.peerKey === "string" && p.peerKey ? (await pairing()).keyHashOf(p.peerKey) : null;
  for (const row of await S.all(ctx, "feeIntros")) {
    const d = row.doc, other = mine ? d.reseller : d.workshop, self = mine ? d.workshop : d.reseller;
    if ((other.url === peer || other.id === sid) && self.id === c.id && created >= d.issuedAt && created <= d.expiresAt) return d;
  }
  return null;
}
/** Does an introduction explain a pairing that is not made yet (the page that shows the rule BEFORE the pairing)? Reads only, writes nothing. `p` = { role, peerUrl, peerKey?, createdAt }. */
export async function peekIntro(ctx, p) {
  const c = await configOf(ctx);
  return c && isObj(p) ? findIntro(ctx, p, c) : null;
}
export async function bindingOf(ctx, p) {
  const c = await configOf(ctx);
  if (!c || !isObj(p) || typeof p.id !== "string") return { introduced: false };
  const had = await S.read(ctx, "feeBindings", p.id);
  if (had) return { introduced: true, introId: had.introId, workshop: had.workshop === true };
  const d = await findIntro(ctx, p, c);
  if (!d) return { introduced: false };
  const mine = p.role === "supplier";
  const w = await S.create(ctx, "feeBindings", p.id, { introId: d.introId, workshop: mine, at: Number(p.createdAt) });
  return w.ok ? { introduced: true, introId: d.introId, workshop: mine } : { introduced: false };
}

// ── Asking the directory (signed messages, contract domain) ─────────────────────────────────────────────────
const pairing = () => import(`./pairing.mjs${v}`);
/** A signed message to the directory: the envelope of net.mjs, signed under the directory's own domain (a network signature never counts here, nor the other way round). */
function envelope({ op, from, body, privateKey, now }) {
  const e = { v: Net.VERSION, op, id: Net.newMessageId(), from, to: "directory", ts: now, nonce: Net.newNonce(), digest: Net.digestOf(body), body };
  return { ...e, sig: Net.sign(privateKey, `${MSG_DOMAIN}|${e.v}|${e.op}|${e.id}|${e.from}|${e.to}|${e.ts}|${e.nonce}|${e.digest}`) };
}
/** The text a message is signed over, for whoever checks it (the directory's side; tests). */
export const messageText = (e) => `${MSG_DOMAIN}|${e.v}|${e.op}|${e.id}|${e.from}|${e.to}|${e.ts}|${e.nonce}|${e.digest}`;
/** POST one signed message to the directory. → { ok: true, json } | { ok: false, reason } (never throws) */
export async function ask(ctx, op, body, now = Date.now()) {
  const c = await configOf(ctx);
  if (!c) return { ok: false, reason: "off" };
  const key = await (await pairing()).myKey(ctx);
  if (!key.ok) return { ok: false, reason: "key" };
  const o = Net.checkPeerAddress(c.url);
  if (!o.ok) return { ok: false, reason: "address" };
  try {
    const r = await ctx.api.net.request({ ...REQUEST, method: "POST", maxBytes: 64 * 1024, url: `${o.origin}/dir/v1/${op}`, body: envelope({ op, from: c.id, body, privateKey: key.privateKey, now }) });
    return r?.ok && Math.floor(r.status / 100) === 2 && isObj(r.json) ? { ok: true, json: r.json } : { ok: false, reason: "network" };
  } catch { return { ok: false, reason: "network" }; }
}
/**
 * Ask the directory about the pairings that are paired and not bound yet (the workshop asks `intro.check` about the shop that asked to pair) and tell it, once, that a
 * bound pairing is bound (`intro.bind`, each side). Safe to repeat; nothing happens without a directory. → { checked, bound }
 */
export async function introSync(ctx, now = Date.now()) {
  const c = await configOf(ctx);
  if (!c) return { checked: 0, bound: 0 };
  const Pair = await pairing();
  let checked = 0, bound = 0;
  for (const p of await Pair.listPairings(ctx)) {
    if (p.state !== "paired") continue;
    let b = await S.read(ctx, "feeBindings", p.id);
    if (!b && p.role === "supplier" && typeof p.peerKey === "string") {
      checked++;
      const r = await ask(ctx, "intro.check", { client: Pair.keyHashOf(p.peerKey) }, now);
      if (r.ok && r.json.found === true && isObj(r.json.intro)) await keepIntro(ctx, r.json.intro, now);
      if ((await bindingOf(ctx, p)).introduced) b = await S.read(ctx, "feeBindings", p.id);
    }
    if (b && !b.bindSent) {
      const r = await ask(ctx, "intro.bind", { introId: b.introId }, now);
      if (r.ok) { await S.patch(ctx, "feeBindings", p.id, (cur) => (cur.bindSent ? null : { ...cur, bindSent: now })); bound++; }
    }
  }
  return { checked, bound };
}

/** The figures the workshop accepted, as the introduction states them (what the shop that sells can know of them). */
export async function introAccepted(ctx, introId) {
  const row = await S.read(ctx, "feeIntros", introId);
  return row?.doc?.workshopAccepted ?? null;
}
