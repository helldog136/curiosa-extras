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
//  - the directory contract (all answers are JSON; the rule and the introductions are checked by signature, so the transport proves nothing):
//      GET  <url>/policy?since=<n>  → { versions: [ { doc, sig } … ] }  every version after n, oldest first
//      GET  <url>/intros?since=<ms> → { intros: [ { doc, sig } … ] }     (asked with the shop's signed envelope in the body: POST, the directory's side is a later lot)
//      POST <url>/statement         → { ok: true }                       the shop's signed monthly declaration (fees lines: hashed ids, amounts, total)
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
export const INTRO_DOMAIN = "curiosa:shop:fees:intro:v1";
const REQUEST = { method: "GET", timeoutMs: 8000, maxBytes: 512 * 1024, retry: 0 };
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
async function readPolicy(ctx, url, since) {
  const o = Net.checkPeerAddress(url);
  if (!o.ok) return { ok: false, reason: "address" };
  const r = await ctx.api.net.request({ ...REQUEST, url: `${o.origin}/policy?since=${Math.max(0, Math.trunc(since))}` });
  if (!r?.ok || Math.floor(r.status / 100) !== 2 || !isObj(r.json) || !Array.isArray(r.json.versions)) return { ok: false, reason: "network" };
  return { ok: true, versions: r.json.versions };
}

/**
 * Register with a directory: `url` (its address), `key` (its public key, PINNED from now on), `id` (this shop's name at the directory).
 * The rule is read first; with no valid version nothing is configured. → { ok: true, version } | { ok: false, reason: "core" | "address" | "network" | "no_rule" | "signature" | "chain" | ... }
 */
export async function register(ctx, { url, key, id }, now = Date.now()) {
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
  const made = await S.create(ctx, "feeConfig", "directory", { url: Net.checkPeerAddress(url).origin, key, id, joinedAt: now, lastOkAt: now, lastTryAt: now });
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
  const harder = newest ? P.compareToAccepted(newest, accepted) === "harder" : false;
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
  if (!Net.verifySignature(c.key, introText(doc), signed.sig)) return { ok: false, reason: "signature" };
  return S.create(ctx, "feeIntros", doc.introId, { doc, sig: signed.sig, receivedAt: now });
}
/**
 * Is this pairing the child of an introduction? `p` = the pairing record (its role, the other shop's address, when it was made). The answer is written once on the pairing
 * (`feeBindings`, key = pairing id) and never changes; nothing is written for a pairing that no introduction explains. A pairing made by a direct link is never bound.
 * → { introduced: false } | { introduced: true, introId, workshop: boolean }
 */
export async function bindingOf(ctx, p) {
  if (!(await configured(ctx)) || !isObj(p) || typeof p.id !== "string") return { introduced: false };
  const had = await S.read(ctx, "feeBindings", p.id);
  if (had) return { introduced: true, introId: had.introId, workshop: had.workshop === true };
  const mine = p.role === "supplier", peer = originOf(p.peerUrl), created = Number(p.createdAt);
  if (!peer || !Number.isSafeInteger(created)) return { introduced: false };
  const c = await configOf(ctx);
  for (const row of await S.all(ctx, "feeIntros")) {
    const d = row.doc, other = mine ? d.reseller : d.workshop, self = mine ? d.workshop : d.reseller;
    if (other.url === peer && self.id === c.id && created >= d.issuedAt && created <= d.expiresAt) {
      const w = await S.create(ctx, "feeBindings", p.id, { introId: d.introId, workshop: mine, at: created });
      if (!w.ok) return { introduced: false };
      return { introduced: true, introId: d.introId, workshop: mine };
    }
  }
  return { introduced: false };
}
/** The figures the workshop accepted, as the introduction states them (what the shop that sells can know of them). */
export async function introAccepted(ctx, introId) {
  const row = await S.read(ctx, "feeIntros", introId);
  return row?.doc?.workshopAccepted ?? null;
}
