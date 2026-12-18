// Shop (beta): the WORKSHOP side of pairing.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). pairing.mjs imports this file, re-exports it, and gives it its shared names (wire).
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Addr = await import(`./netaddr.mjs${v}`);
const State = await import(`./state.mjs${v}`);
const Workshop = await import(`./workshop.mjs${v}`);   // the workshop's terms: read through the contract shop.workshop only (T-088 T4-1)
let FLOW_TTL_MS, INSTANCE_SECRET, INVITE_TTL_MS, MAX_OPEN_INVITES, PID, cfg, change, getPairing, isObj, listInvites, log, macOf, myBase, myKey, newPairingId, no, nonceStore, safeTerms, sameHex, savePairing, sendSigned, shopName, sourceFailed, startNetwork, termsAnswerOf, touchClock;   // from pairing.mjs (wire)
export function wire(shared) { ({ FLOW_TTL_MS, INSTANCE_SECRET, INVITE_TTL_MS, MAX_OPEN_INVITES, PID, cfg, change, getPairing, isObj, listInvites, log, macOf, myBase, myKey, newPairingId, no, nonceStore, safeTerms, sameHex, savePairing, sendSigned, shopName, sourceFailed, startNetwork, termsAnswerOf, touchClock } = shared); }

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

const openInvites = async (ctx, now) => (await listInvites(ctx)).filter((i) => !i.usedAt && Number(i.expiresAt) > now);
/**
 * The workshop's terms, as written by the workshop part of the shop (config `supplier` and `supplierTerms`), or null while the shop does not offer them.
 * Read by the workshop part only (the provider of shop.workshop, workshop.internal.mjs `terms`; its own files): the shop reads them through workshop.mjs `terms`.
 */
export async function workshopTerms(ctx) {
  if ((await cfg(ctx, "supplier"))?.data?.enabled !== true) return null;
  const d = (await cfg(ctx, "supplierTerms"))?.data;
  if (!isObj(d) || d.schema !== 1 || !Number.isSafeInteger(d.version) || d.version < 1) return null;
  const terms = safeTerms(d);
  const modes = Array.isArray(terms?.settlementModes) ? terms.settlementModes : [];
  return terms && modes.length ? { version: d.version, terms, modes } : null;
}
/**
 * A new invite. Only for a shop that offers its terms, on one server. → { ok: true, code, link, expiresAt } | { ok: false, reason }
 * The code is returned ONCE (to be shown to the person); the store keeps its hash only. It is never written to the journal.
 */
export async function createInvite(ctx, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  await startNetwork(ctx, now);
  if (!(await Workshop.terms(ctx)) || !(await shopName(ctx))) return { ok: false, reason: "not_offered" };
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
/** The answer of the terms route: name, terms version, terms by schema, the hash of the key. Null while the shop offers no terms. */
export async function termsAnswer(ctx) {
  return termsAnswerOf(ctx, await Workshop.terms(ctx));
}

/** `pair.commit` (unsigned, HMAC of an open invite). `fp` = the source fingerprint, for the limit. */
export async function onCommit(ctx, msg, fp, now = Date.now()) {
  if (!isObj(msg.body) || typeof msg.mac !== "string" || !/^[0-9a-f]{64}$/.test(msg.mac) || !Number.isSafeInteger(msg.ts) || !/^[A-Za-z0-9_-]{16,64}$/.test(String(msg.nonce))) { await sourceFailed(ctx, fp, now); return no(); }
  if (Math.abs(now - msg.ts) > Net.WINDOW_MS) { await sourceFailed(ctx, fp, now); return no(); }
  if (await State.isPaused(ctx)) return no("closed");
  const terms = await Workshop.terms(ctx);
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

export { onReveal };
