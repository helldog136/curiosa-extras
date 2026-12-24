// Shop (beta): pairing of two shops and the kill switches (modules/shop/pairing.mjs, netroutes.mjs, netaddr.mjs).
// Two (or three) simulated shops, each a fake context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes.
// No real network: names are resolved by a fake resolver. Every shop name is invented. Mutation checks at the end: three copies of pairing.mjs with one check
// removed each (the commitment, the approval, "never suspend on an unauthenticated failure"): each must make its test fail.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { SELLER } from "./helpers/shopOpen.mjs";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const Net = await import("../modules/shop/net.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const Guard = await import("../modules/shop/promoguard.mjs");
const State = await import("../modules/shop/state.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const Admin = await import("../modules/shop/admin.mjs");
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL("module.json", SHOP_DIR), "utf8"));
const EN = JSON.parse(fs.readFileSync(new URL("locales/en.json", SHOP_DIR), "utf8"));
const DAY = 24 * 3_600_000;

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6, "soleil.example.test": "93.184.215.15", "nuage.example.test": "93.184.215.16" };
Addr.hooks.resolve = fakeResolver(HOSTS);

let n = 0;
/** One shop: a fake context on an in-memory store, with a seller name, optionally the workshop terms. */
function shop(name, host, { supplier = false, settings = { singleServer: true }, ip } = {}) {
  const key = `pair${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", settings, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: EN });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  ctx.can = () => true;
  return { name, ctx, key, host, base: `https://${host}/m/${key}`, ip: ip ?? HOSTS[host] ?? "93.184.215.99" };
}
/**
 * Link shops by a fake network: a request to `https://<host>/m/<key>/<route>` calls that shop's route. `wire.tap(info)` may change the payload in flight
 * (a man in the middle) or return null to drop it; `wire.sent` keeps every payload that left a shop, `wire.down` makes hosts unreachable.
 */
function link(shops, routes = ROUTES) {
  const wire = { sent: [], down: new Set(), tap: null, calls: 0 };
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        wire.calls++;
        const u = new URL(url);
        const target = byHost.get(u.host);
        if (!target || wire.down.has(u.host)) return { ok: false, error: "network" };
        let payload = body === undefined ? undefined : structuredClone(body);
        if (wire.tap) { payload = await wire.tap({ from: s, to: target, route: u.pathname, payload }); if (payload === null) return { ok: false, error: "network" }; }
        wire.sent.push({ from: s.name, to: target.name, route: u.pathname, payload });
        const prefix = `/m/${target.key}/`;
        const fn = u.pathname.startsWith(prefix) ? routes[u.pathname.slice(prefix.length)] : null;
        if (!fn) return { ok: true, status: 404, headers: {}, json: { ok: false }, shared: false };
        const req = new Request(url, { method, body: payload === undefined ? undefined : JSON.stringify(payload), headers: { "content-type": "application/json", "x-forwarded-for": s.ip } });
        const res = await fn(req, target.ctx);
        const text = await res.text();
        let json;
        try { json = JSON.parse(text); } catch { json = undefined; }
        return { ok: true, status: res.status, headers: Object.fromEntries(res.headers), ...(json === undefined ? { text } : { json }), shared: false };
      },
    };
  }
  return wire;
}
/** A raw request to a shop's route, from a chosen source address (an attacker who is not a paired shop). */
async function raw(target, route, payload, ip = "203.0.113.200", { method = "POST", headers = {}, routes = ROUTES } = {}) {
  const body = payload === undefined ? undefined : typeof payload === "string" ? payload : JSON.stringify(payload);
  const res = await routes[route](new Request(`${target.base}/${route}`, { method, body, headers: { "content-type": "application/json", "x-forwarded-for": ip, ...headers } }), target.ctx);
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}
const pairingsOf = (s) => Pair.listPairings(s.ctx);
const one = async (s, id) => Pair.getPairing(s.ctx, id);

/** The three steps, with the approval. → { s: id on the workshop, c: id on the shop, control } */
async function pairUp(S, C, P = Pair) {
  const inv = await P.createInvite(S.ctx);
  assert.equal(inv.ok, true, `invite: ${inv.reason}`);
  const pre = await P.previewInvite(C.ctx, inv.link);
  assert.equal(pre.ok, true, `preview: ${pre.reason}`);
  const req = await P.requestPairing(C.ctx, inv.link, { termsVersion: pre.termsVersion });
  assert.equal(req.ok, true, `request: ${req.reason}`);
  const pending = (await P.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  const ap = await P.approvePairing(S.ctx, pending.id, { control: req.control });
  assert.equal(ap.ok, true);
  return { s: pending.id, c: req.pairing, control: req.control, link: inv.link };
}
const ping = (from, id) => one(from, id).then((p) => Pair.sendSigned(from.ctx, p, "pair", "pair.ping", {}));

// ── The three steps ───────────────────────────────────────────────────────────────────────────────────────────
test("happy path: invite, read the terms, request, approve: both sides paired with the same control number", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const inv = await Pair.createInvite(S.ctx);
  assert.equal(inv.ok, true);
  assert.match(inv.code, /^[A-Z]{3}-[2-9A-HJKMNP-Z]{4}$/);
  assert.equal(inv.link, `${S.base}/net/terms#${inv.code}`);
  // step 2: the shop reads the terms BEFORE it asks anything
  const pre = await Pair.previewInvite(C.ctx, inv.link);
  assert.equal(pre.ok, true);
  assert.equal(pre.name, "etoile_nord");
  assert.equal(pre.termsVersion, 1);
  assert.deepEqual(pre.modes, ["invoice"]);
  assert.equal(pre.terms.delayDays, 7);
  assert.equal((await pairingsOf(C)).length, 0, "reading the terms stores nothing");
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true);
  assert.match(req.control, /^\d{6}$/);
  const [sp] = await pairingsOf(S), [cp] = await pairingsOf(C);
  assert.equal(sp.state, "pending", "on the workshop: waits for a person");
  assert.equal(cp.state, "pending");
  assert.equal(sp.control, req.control, "the same six digits on both sides");
  assert.equal(sp.peerId, cp.id);
  assert.equal(cp.peerId, sp.id);
  assert.equal(sp.peerUrl, C.base, "addresses pinned");
  assert.equal(cp.peerUrl, S.base);
  assert.equal(sp.peerName, "lune_douce");
  assert.equal(cp.peerName, "etoile_nord");
  assert.equal(sp.role, "supplier");
  assert.equal(cp.role, "client");
  assert.equal(sp.termsVersionAccepted, 1);
  assert.equal(cp.settlementMode, "invoice");
  assert.match(sp.id, /^[a-z2-7]{16}$/);
  // nothing goes through before the approval
  assert.equal((await ping(C, cp.id)).ok, false);
  // step 3
  const ap = await Pair.approvePairing(S.ctx, sp.id, { control: req.control });
  assert.deepEqual(ap, { ok: true, told: true });
  assert.equal((await one(S, sp.id)).state, "paired");
  assert.equal((await one(C, cp.id)).state, "paired", "the shop learns it from the signed approval");
  assert.equal((await ping(C, cp.id)).ok, true);
  assert.equal((await ping(S, sp.id)).ok, true);
  // the invite is used
  const [i] = await Pair.listInvites(S.ctx);
  assert.ok(i.usedAt);
  // the journal holds ids only
  assert.deepEqual(S.ctx.dumpLog().map((l) => l.action), ["shop.net.invited", "shop.net.requested", "shop.net.paired"]);
  assert.deepEqual(C.ctx.dumpLog().map((l) => l.action), ["shop.net.requested", "shop.net.paired"]);
});

test("the admin actions need the right network.pair (Administration only, sensitive, no tool for an assistant)", async () => {
  const right = manifest.rights.find((r) => r.id === "network.pair");
  assert.equal(right.sensitive, true);
  assert.deepEqual(right.default, { admin: true, editor: false });
  assert.ok(!("mcp" in manifest), "no tool for an AI assistant in the shop");
  assert.ok(manifest.permissions.includes("secrets"));
  for (const name of ["netInvite", "netPreview", "netJoin", "netApprove", "netEnd", "netSuspend", "netReconfirm", "netRevokeKey"]) {
    assert.equal(Admin.adminActions[name].right, "network.pair", name);
  }
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true });
  S.ctx.can = (r) => r !== "network.pair";
  assert.deepEqual(await Admin.adminActions.netInvite.run(S.ctx, {}), { error: EN.noRightNetwork });
  assert.equal((await Pair.listInvites(S.ctx)).length, 0);
  S.ctx.can = () => true;
  const r = await Admin.adminActions.netInvite.run(S.ctx, {});
  assert.equal(r.ok, EN.netInviteReady);
  assert.match(r.redirect, /^\?tab=pairings&invite=[a-z2-7]{16}$/, "the code is not in the address: only the invite's random id");
});

test("a link copied by a third shop gives nothing without the workshop's approval of THAT request", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test"), X = shop("soleil_doux", "soleil.example.test");
  link([S, C, X]);
  const inv = await Pair.createInvite(S.ctx);
  const third = await Pair.requestPairing(X.ctx, inv.link, { termsVersion: 1 });
  assert.equal(third.ok, true, "the third shop holds the code: its request is accepted as a REQUEST");
  const [sp] = await pairingsOf(S);
  assert.equal(sp.state, "pending");
  assert.equal(sp.peerName, "soleil_doux", "the screen will show who asks");
  assert.equal(sp.peerUrl, X.base, "and from which address");
  assert.equal((await ping(X, third.pairing)).ok, false, "pending: no message passes");
  // the link is used once: the legitimate shop is refused and must ask for a new invite
  assert.equal((await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 })).ok, false);
  // approving with another number (a stale screen, another request) is refused
  assert.deepEqual(await Pair.approvePairing(S.ctx, sp.id, { control: "000000" === sp.control ? "000001" : "000000" }), { ok: false, reason: "control" });
  assert.equal((await one(S, sp.id)).state, "pending");
  // the workshop refuses it: ended on both sides
  assert.equal((await Pair.endPairing(S.ctx, sp.id)).told, true);
  assert.equal((await one(S, sp.id)).state, "ended");
  assert.equal((await one(X, third.pairing)).state, "ended");
  assert.equal((await Pair.approvePairing(S.ctx, sp.id, { control: sp.control })).ok, false, "an ended request cannot be approved");
});

test("wrong, expired and reused codes are refused; at most 10 open invites", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const inv = await Pair.createInvite(S.ctx);
  const wrong = inv.code.slice(0, -1) + (inv.code.endsWith("2") ? "3" : "2");
  const r1 = await Pair.requestPairing(C.ctx, inv.link.replace(/#.*$/, `#${wrong}`), { termsVersion: 1 });
  assert.deepEqual(r1, { ok: false, reason: "peer" });
  assert.equal((await pairingsOf(S)).length, 0, "a wrong code creates nothing");
  assert.equal((await pairingsOf(C)).length, 0);
  // expired: an invite made 2 days ago (an invite lasts 24 hours)
  assert.equal(Pair.INVITE_TTL_MS, DAY);
  const oldCode = Net.shortCode();
  S.ctx.api.store.seed([{ collection: "invites", key: "oldinviteaaaaaaa", data: { id: "oldinviteaaaaaaa", codeSeal: Net.hashCode(oldCode), expiresAt: Date.now() - DAY, usedAt: null, createdAt: Date.now() - 2 * DAY } }]);
  assert.equal((await Pair.requestPairing(C.ctx, `${S.base}/net/terms#${oldCode}`, { termsVersion: 1 })).ok, false);
  // reused
  assert.equal((await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 })).ok, true);
  const D = shop("nuage_clair", "nuage.example.test");
  link([S, C, D]);
  assert.equal((await Pair.requestPairing(D.ctx, inv.link, { termsVersion: 1 })).ok, false, "used once");
  // a changed terms version: read again
  const inv2 = await Pair.createInvite(S.ctx);
  assert.deepEqual(await Pair.requestPairing(D.ctx, inv2.link, { termsVersion: 2 }), { ok: false, reason: "terms_changed" });
  // 10 open at most (1 open now: inv2)
  for (let i = 0; i < 9; i++) assert.equal((await Pair.createInvite(S.ctx)).ok, true);
  assert.deepEqual(await Pair.createInvite(S.ctx), { ok: false, reason: "too_many" });
  // the code is never in the store, the journal, or the link the shop sends on the wire
  const everything = JSON.stringify(S.ctx.api.store.dump()) + JSON.stringify(S.ctx.dumpLog());
  assert.ok(!everything.includes(inv.code) && !everything.includes(inv2.code));
});

test("invites: no invite while the shop offers no terms or has no name", async () => {
  const S = shop("etoile_nord", "etoile.example.test");
  assert.deepEqual(await Pair.createInvite(S.ctx), { ok: false, reason: "not_offered" });
  const T = shop("etoile_nord", "etoile.example.test", { supplier: true });
  assert.equal((await raw({ ...T }, "net/terms", undefined, "203.0.113.5", { method: "GET" })).status, 404, "no key yet: no terms answered");
});

// ── Limits ────────────────────────────────────────────────────────────────────────────────────────────────────
test("limiter: refused requests are counted by source and for the whole shop, before any signature work", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true });
  await Pair.createInvite(S.ctx);
  const junk = (i) => ({ v: 1, op: "pair.commit", ts: Date.now(), nonce: `nonce${String(i).padStart(16, "0")}`, body: { client: {} }, mac: "0".repeat(64) });
  for (let i = 0; i < Guard.THRESHOLD.ip; i++) assert.equal((await raw(S, "net/pair", junk(i), "203.0.113.7")).status, 401);
  const blocked = await raw(S, "net/pair", junk(99), "203.0.113.7");
  assert.equal(blocked.status, 429, "this source is paused");
  assert.deepEqual(blocked.json, { ok: false, error: "rate" });
  assert.equal((await raw(S, "net/pair", junk(100), "203.0.113.8")).status, 401, "another source is not");
  // the whole shop: 200 refusals from many sources pause everyone (never for good: the first step is one hour)
  for (let i = 0; i < Guard.THRESHOLD.global; i++) await raw(S, "net/pair", junk(1000 + i), `198.51.${Math.floor(i / 4)}.${i % 4}`);
  const all = await raw(S, "net/pair", junk(5000), "203.0.113.9");
  assert.equal(all.status, 429);
  assert.ok(Number(all.headers.get("retry-after")) >= 3000, "Retry-After: about an hour");
  assert.ok(S.ctx.dumpLog().some((l) => l.action === "shop.net.limited" && l.data.scope === "global"));
});

test("unauthenticated failures NEVER suspend a pairing (anyone can write any `from`)", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c } = await pairUp(S, C);
  const stranger = Net.generateKeyPair();
  for (let i = 0; i < 30; i++) {
    const forged = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: true }, privateKey: stranger.privateKey });
    assert.equal((await raw(S, "net/suspend", forged, `192.0.2.${i}`)).status, 401);
    const unknownOp = Net.makeEnvelope({ op: "pair.whatever", from: c, to: s, body: {}, privateKey: stranger.privateKey });
    await raw(S, "net/pair", unknownOp, `192.0.2.${i}`);
  }
  assert.equal((await one(S, s)).state, "paired");
  assert.equal((await ping(C, c)).ok, true, "the real shop still talks");
});

test("authenticated abuse by the paired shop itself suspends the pairing, until a person checks again", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c, control } = await pairUp(S, C);
  const cp = await one(C, c);
  for (let i = 0; i < Pair.ABUSE_MAX; i++) await Pair.sendSigned(C.ctx, cp, "pair", "pair.whatever", { i });
  const sp = await one(S, s);
  assert.equal(sp.state, "suspended");
  assert.equal(sp.suspendedBy, "auto");
  assert.equal((await ping(C, c)).ok, false);
  assert.deepEqual(await Pair.reconfirmPairing(S.ctx, s, { control: "1" }), { ok: false, reason: "control" });
  assert.equal((await Pair.reconfirmPairing(S.ctx, s, { control })).state, "paired");
  assert.equal((await ping(C, c)).ok, true);
});

test("a paused source or a paused whole shop never stops a SIGNED message from the paired shop: suspend and revoke always pass", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c } = await pairUp(S, C);
  const junk = (i) => ({ v: 1, op: "pair.commit", ts: Date.now(), nonce: `nonce${String(i).padStart(16, "0")}`, body: { client: {} }, mac: "0".repeat(64) });
  for (let i = 0; i < Guard.THRESHOLD.global; i++) await raw(S, "net/pair", junk(i), `198.51.${Math.floor(i / 4)}.${i % 4}`);
  assert.equal((await raw(S, "net/pair", junk(9999), "203.0.113.9")).status, 429, "the whole shop is paused for unsigned messages");
  // a forged message (not signed by the pinned key) meets the pause
  const stranger = Net.generateKeyPair();
  const forged = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: true, seq: Date.now() }, privateKey: stranger.privateKey });
  assert.equal((await raw(S, "net/suspend", forged, "203.0.113.10")).status, 429);
  assert.equal((await one(S, s)).state, "paired");
  // the paired shop's signed messages pass: a suspension, its lifting, a ping, a revocation
  assert.equal((await Pair.suspendPairing(C.ctx, c, true)).told, true);
  assert.equal((await one(S, s)).suspendedBy, "peer");
  assert.equal((await Pair.suspendPairing(C.ctx, c, false)).told, true);
  assert.equal((await one(S, s)).state, "paired");
  assert.equal((await ping(C, c)).ok, true);
  assert.deepEqual(await Pair.revokeKey(C.ctx), { ok: true, count: 1, told: 1 });
  assert.equal((await one(S, s)).suspendedBy, "revoke");
});

test("a paired shop has its own limit of signed messages: above it the fixed answer 'limit', counted as abuse, nothing more stored; closing messages still pass", async () => {
  assert.equal(Pair.SIGNED_PER_HOUR, 120);
  // reserve N-2: an active workshop is not throttled by the ids it keeps; a hard ceiling stays
  assert.equal(Pair.MAX_STORED_IDS, Pair.IDS_PER_DAY * 7);
  assert.ok(Pair.MAX_STORED_IDS > 2000 && Pair.MAX_STORED_IDS <= Pair.MAX_STORED_IDS_CEILING);
  assert.equal(Pair.MAX_STORED_IDS_CEILING, 20_000);
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c } = await pairUp(S, C);
  for (let i = 0; i < Pair.SIGNED_PER_HOUR; i++) assert.equal((await ping(C, c)).ok, true, `ping ${i}`);
  const priv = (await Pair.myKey(C.ctx)).privateKey;
  const rows = () => S.ctx.api.store.dump("netMsgIds").length + S.ctx.api.store.dump("netNonces").length;
  const before = rows();
  const over = await raw(S, "net/pair", Net.makeEnvelope({ op: "pair.ping", from: c, to: s, body: {}, privateKey: priv }), C.ip);
  assert.equal(over.status, 429);
  assert.equal(over.text, JSON.stringify({ ok: false, error: "limit" }));
  for (let i = 1; i < Pair.ABUSE_MAX; i++) await raw(S, "net/pair", Net.makeEnvelope({ op: "pair.ping", from: c, to: s, body: { i }, privateKey: priv }), C.ip);
  assert.equal(rows(), before, "above the limit no id and no nonce is stored");
  const sp = await one(S, s);
  assert.equal(sp.state, "suspended");
  assert.equal(sp.suspendedBy, "auto", "ABUSE_MAX messages above the limit suspend the pairing");
  // stopping is still possible above the limit
  assert.equal((await Pair.suspendPairing(C.ctx, c, true)).told, true);
  assert.equal((await one(S, s)).holds.peer, true);
  // the cap on ids kept for one pairing
  const T = shop("etoile_nord", "etoile.example.test", { supplier: true }), D = shop("lune_douce", "lune.example.test");
  link([T, D]);
  const q = await pairUp(T, D);
  const tp = await one(T, q.s);
  const { _row, ...data } = tp;
  // 2500 ids kept this week (above the old cap of 2000): an active workshop still passes
  await T.ctx.api.store.update(_row, { ...data, traffic: { since: Date.now() - 2 * 3_600_000, count: 0, idDays: { [String(Math.floor(Date.now() / DAY))]: 2500 } } });
  assert.equal((await ping(D, q.c)).ok, true, "2500 ids kept: not throttled any more");
  await T.ctx.api.store.update(_row, { ...data, traffic: { since: Date.now() - 2 * 3_600_000, count: 0, idDays: { [String(Math.floor(Date.now() / DAY))]: Pair.MAX_STORED_IDS } } });
  assert.equal((await ping(D, q.c)).ok, false, "too many ids kept: refused");
  await T.ctx.api.store.update(_row, { ...data, traffic: { since: Date.now() - 2 * 3_600_000, count: 0, idDays: { [String(Math.floor((Date.now() - 8 * DAY) / DAY))]: Pair.MAX_STORED_IDS } } });
  assert.equal((await ping(D, q.c)).ok, true, "ids older than their life are not counted");
});

test("state messages carry a seq that only grows: an older lifting delivered after a newer suspension changes nothing", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  const wire = link([S, C]);
  const { s, c } = await pairUp(S, C);
  const priv = (await Pair.myKey(C.ctx)).privateKey;
  const t = Date.now();
  const lift = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: false, seq: t - 10 }, privateKey: priv });
  const hold = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: true, seq: t - 5 }, privateKey: priv });
  assert.equal((await raw(S, "net/suspend", hold, C.ip)).status, 200);
  assert.equal((await one(S, s)).suspendedBy, "peer");
  assert.equal((await raw(S, "net/suspend", lift, C.ip)).status, 401, "older than the suspension: refused");
  assert.equal((await one(S, s)).suspendedBy, "peer", "still suspended");
  // a seq far ahead is refused, so it can never block the later messages
  const far = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: false, seq: t + 10 * Net.WINDOW_MS }, privateKey: priv });
  assert.equal((await raw(S, "net/suspend", far, C.ip)).status, 401);
  assert.equal((await one(S, s)).inSeq, t - 5);
  assert.equal((await one(S, s)).state, "suspended");
  // a message without seq is refused
  const none = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: false }, privateKey: priv });
  assert.equal((await raw(S, "net/suspend", none, C.ip)).status, 401);
  // the shop's own lifting carries its next seq and applies
  await Pair.suspendPairing(C.ctx, c, false);
  assert.equal((await one(S, s)).state, "paired");
  for (const m of wire.sent.filter((x) => ["suspend", "pair.approve"].includes(x.payload?.op))) assert.ok(Number.isSafeInteger(m.payload.body.seq), m.payload.op);
  // a revocation is final: even a late one applies
  const lateRevoke = Net.makeEnvelope({ op: "revoke", from: c, to: s, body: { reason: "key", seq: 1 }, privateKey: priv });
  assert.equal((await raw(S, "net/revoke", lateRevoke, C.ip)).status, 200);
  assert.equal((await one(S, s)).suspendedBy, "revoke");
});

test("the store alone (a backup read without the site's secrets) can neither forge a pairing request nor compute a control number", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const inv = await Pair.createInvite(S.ctx);
  const dump = S.ctx.api.store.dump();
  assert.ok(!JSON.stringify(dump).includes(Net.hashCode(inv.code)), "the invite secret is never in the store");
  const [row] = S.ctx.api.store.dump("invites");
  assert.match(row.data.codeSeal, /^[0-9a-f]{64}$/);
  const forge = (secret) => {
    const m = { v: 1, op: "pair.commit", ts: Date.now(), nonce: Net.newNonce(), body: { client: { id: Pair.newPairingId(), url: C.base, name: "lune_douce", commit: Net.commitTo("k", "n") }, termsVersion: 1, settlementMode: "invoice" } };
    return { ...m, mac: Pair.macOf(secret, m) };
  };
  // every value the store holds is useless as the key of the HMAC
  const values = new Set();
  const walk = (x) => { if (typeof x === "string" && x.length >= 16) values.add(x); else if (x && typeof x === "object") for (const y of Object.values(x)) walk(y); };
  walk(dump);
  let i = 0;
  for (const v of values) assert.equal((await raw(S, "net/pair", forge(v), `203.0.113.${30 + i++}`)).status, 401, v.slice(0, 8));
  assert.ok(values.size >= 3, "the invite row, the key and the clock were tried");
  // only the holder of the code makes it (reference)
  assert.equal((await raw(S, "net/pair", forge(Net.hashCode(inv.code)), "203.0.113.250")).status, 200);
});

test("a message id is scoped by the sending pairing: one paired shop cannot take another's id", async () => {
  const ctx = shop("etoile_nord", "etoile.example.test").ctx;
  const a = Pair.messageStore(ctx, "aaaaaaaaaaaaaaaa"), b = Pair.messageStore(ctx, "bbbbbbbbbbbbbbbb");
  const d1 = "1".repeat(64), d2 = "2".repeat(64);
  assert.equal((await Net.claimMessage(a, "msg-1", d1, { ctx, scope: "aaaaaaaaaaaaaaaa" })).fresh, true);
  assert.equal((await Net.claimMessage(b, "msg-1", d2, { ctx, scope: "bbbbbbbbbbbbbbbb" })).fresh, true, "same id, other pairing: not a conflict");
  assert.equal((await Net.claimMessage(a, "msg-1", d2, { ctx, scope: "aaaaaaaaaaaaaaaa" })).reason, "id_conflict");
});

test("nonces and ids are kept in the database and expired rows are removed on write", async () => {
  const ctx = shop("etoile_nord", "etoile.example.test").ctx;
  const now = Date.now();
  ctx.api.store.seed(Array.from({ length: 5 }, (_, i) => ({ collection: "netNonces", key: `old${i}AAAAAAAAAAAAAAAA`, data: { expiresAt: now - 1000 } })));
  const st = Pair.nonceStore(ctx);
  assert.equal((await Net.claimNonce(ctx, st, "FRESHAAAAAAAAAAAAAAAAA", now)).ok, true);
  assert.deepEqual(ctx.api.store.dump("netNonces").map((r) => r.name ?? r.key), ["FRESHAAAAAAAAAAAAAAAAA"]);
  assert.equal((await Net.claimNonce(ctx, Pair.nonceStore(ctx), "FRESHAAAAAAAAAAAAAAAAA", now + 1)).reason, "replay", "a new store object reads the same database");
});

// ── Address safety ────────────────────────────────────────────────────────────────────────────────────────────
test("addresses: 20+ refused, by their text or by what their name resolves to", async () => {
  const resolver = fakeResolver({
    ...HOSTS, "loop.example.test": "127.0.0.1", "lan.example.test": "10.1.2.3", "home.example.test": "192.168.0.4", "meta.example.test": "169.254.169.254",
    "cgnat.example.test": "100.64.0.1", "v6loop.example.test": "::1", "v6ula.example.test": "fd00::1", "v6link.example.test": "fe80::1", "mapped.example.test": "::ffff:127.0.0.1",
    "zero.example.test": "0.0.0.0", "multi.example.test": "239.1.2.3", "mixed.example.test": [PUBLIC_V4, "10.0.0.1"], "nat64.example.test": "64:ff9b::a00:1",
    "doc.example.test": "192.0.2.10", "bench.example.test": "198.18.0.1", "broken.example.test": new Error("SERVFAIL"),
  });
  Addr.hooks.resolve = resolver;
  try {
    const textRefused = ["http://etoile.example.test/m/shop", "https://etoile.example.test:8080/m/shop", "https://user:pass@etoile.example.test/m/shop", "https://127.0.0.1/m/shop",
      "https://[::1]/m/shop", "https://localhost/m/shop", "https://etoile.example.test/", "https://etoile.example.test/m/shop?x=1", "https://etoile.example.test/admin"];
    for (const a of textRefused) assert.equal((await Addr.checkPeer(a)).reason, "address", a);
    const dnsRefused = ["loop", "lan", "home", "meta", "cgnat", "v6loop", "v6ula", "v6link", "mapped", "zero", "multi", "mixed", "nat64", "doc", "bench"];
    for (const h of dnsRefused) assert.equal((await Addr.checkPeer(`https://${h}.example.test/m/shop`)).reason, "private", h);
    assert.equal((await Addr.checkPeer("https://broken.example.test/m/shop")).reason, "dns");
    assert.equal((await Addr.checkPeer("https://unknown.example.test/m/shop")).reason, "dns");
    assert.ok(textRefused.length + dnsRefused.length + 2 >= 20);
    assert.deepEqual(await Addr.checkPeer("https://Etoile.Example.test/m/shop/"), { ok: true, base: "https://etoile.example.test/m/shop" });
    for (const ip of ["93.184.215.14", "2a01:4f8:c0c:1::1", "8.8.8.8"]) assert.equal(Addr.isPrivateAddress(ip), false, ip);
    for (const ip of ["not-an-ip", "", "172.16.0.1", "172.31.255.255", "::", "2001:db8::1", "ff02::1"]) assert.equal(Addr.isPrivateAddress(ip), true, ip);
    // site-local, the old IPv4-compatible form (::/96), the 6to4 relay, AS112
    const special = { "site-local": "fec0::1", "site-local (end)": "feff:ffff::1", "compatible": "::a00:1", "compatible (dotted)": "::10.0.0.1", "compatible public": "::5db8:d70e",
      "zero groups": "0:0:0:0:0:0:a00:1", "6to4 relay": "192.88.99.1", "AS112 a": "192.31.196.1", "AS112 b": "192.175.48.6", "AS112 v6": "2620:4f:8000::1",
      "Teredo": "2001::1", "ORCHID": "2001:20::1", "documentation 3fff": "3fff:123::1", "mapped hex": "::ffff:5db8:d70e" };
    for (const [what, ip] of Object.entries(special)) assert.equal(Addr.isPrivateAddress(ip), true, `${what}: ${ip}`);
    for (const ip of ["192.88.98.1", "192.31.197.1", "192.175.49.1", "2620:4f:8001::1", "2001:4860::1", "::ffff:93.184.215.14", "fe7f::1"]) assert.equal(Addr.isPrivateAddress(ip), false, ip);
    const v6res = fakeResolver({ ...HOSTS, "site.example.test": "fec0::5", "compat.example.test": "::a00:1", "relay.example.test": "192.88.99.20", "as112.example.test": "192.175.48.1" });
    Addr.hooks.resolve = v6res;
    for (const h of ["site", "compat", "relay", "as112"]) assert.equal((await Addr.checkPeer(`https://${h}.example.test/m/shop`)).reason, "private", h);
  } finally { Addr.hooks.resolve = fakeResolver(HOSTS); }
});

test("the address is checked at pin time AND before every request: a name moved to a private address is refused without any request", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  const wire = link([S, C]);
  const { c } = await pairUp(S, C);
  Addr.hooks.resolve = fakeResolver({ ...HOSTS, "etoile.example.test": "10.0.0.7" });
  try {
    const before = wire.calls;
    assert.deepEqual(await ping(C, c), { ok: false, reason: "private" });
    assert.equal(wire.calls, before, "nothing left the shop");
    // at pin time: a link to a name that resolves privately is refused before anything is sent
    const inv = `https://etoile.example.test/m/${S.key}/net/terms#ABC-2345`;
    assert.equal((await Pair.previewInvite(C.ctx, inv)).reason, "private");
    assert.equal(wire.calls, before);
    // and the workshop refuses to pin a shop whose address resolves privately (the asking shop only checks its own address by its text)
    Addr.hooks.resolve = fakeResolver({ ...HOSTS, "nuage.example.test": "192.168.1.1" });
    const D = shop("nuage_clair", "nuage.example.test");
    link([S, D]);
    const inv2 = await Pair.createInvite(S.ctx);
    const r = await Pair.requestPairing(D.ctx, inv2.link, { termsVersion: 1 });
    assert.equal(r.ok, false);
    assert.equal((await pairingsOf(S)).filter((p) => p.peerUrl === D.base).length, 0, "never pinned");
  } finally { Addr.hooks.resolve = fakeResolver(HOSTS); }
});

test("routes: size bounded before parsing, unknown version answered as such, fixed answers that never echo the request", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true });
  await Pair.createInvite(S.ctx);
  const big = "x".repeat(20 * 1024);   // not even JSON: refused for its size before any parsing
  assert.equal((await raw(S, "net/pair", big)).status, 413);
  assert.equal((await raw(S, "net/pair", "{}", "203.0.113.4", { headers: { "content-length": String(10 * 1024 * 1024) } })).status, 413);
  assert.equal((await raw(S, "net/pair", "not json")).status, 400);
  const v2 = await raw(S, "net/suspend", { v: 2, op: "suspend" });
  assert.equal(v2.status, 400);
  assert.equal(v2.json.error, "unsupported_version");
  assert.equal((await raw(S, "net/pair", undefined, "203.0.113.4", { method: "GET" })).status, 405);
  assert.equal((await raw(S, "net/terms", "{}", "203.0.113.4", { method: "POST" })).status, 405);
  const marker = "<img src=x onerror=alert(1)>MARKER-lune";
  const r = await raw(S, "net/pair", { v: 1, op: "pair.reveal", from: marker, to: marker, body: { marker } });
  assert.equal(r.status, 401);
  assert.equal(r.text, JSON.stringify({ ok: false, error: "refused" }));
  for (const route of ["net/pair", "net/suspend", "net/revoke"]) assert.ok(!(await raw(S, route, { v: 1, op: marker, body: { marker } }, "203.0.113.3")).text.includes("MARKER"));
});

// ── Kill switches ─────────────────────────────────────────────────────────────────────────────────────────────
test("suspension, both ways: told by a signed message, nothing passes until the one who suspended lifts it", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c } = await pairUp(S, C);
  assert.equal((await Pair.suspendPairing(S.ctx, s, true)).told, true);
  assert.equal((await one(S, s)).suspendedBy, "self");
  assert.equal((await one(C, c)).state, "suspended");
  assert.equal((await one(C, c)).suspendedBy, "peer");
  assert.equal((await ping(C, c)).reason, "closed", "refused before it leaves");
  assert.equal((await ping(S, s)).reason, "closed");
  // the other side cannot lift a suspension it did not set
  await Pair.suspendPairing(C.ctx, c, false);
  assert.equal((await one(C, c)).state, "suspended");
  // both suspend, one lifts: still suspended
  await Pair.suspendPairing(C.ctx, c, true);
  await Pair.suspendPairing(S.ctx, s, false);
  assert.equal((await one(S, s)).state, "suspended");
  assert.equal((await one(S, s)).suspendedBy, "peer");
  await Pair.suspendPairing(C.ctx, c, false);
  assert.equal((await one(S, s)).state, "paired");
  assert.equal((await one(C, c)).state, "paired");
  assert.equal((await ping(C, c)).ok, true);
  // a suspended pairing refuses an inbound message even when it is well signed (the sender's own state said open)
  await Pair.suspendPairing(S.ctx, s, true);
  const cp = await one(C, c);
  const forcedOpen = { ...cp, state: "paired", holds: {} };
  assert.equal((await Pair.sendSigned(C.ctx, forcedOpen, "pair", "pair.ping", {})).reason, "peer", "S answers closed");
});

test("kill switch: a paused shop refuses the whole network, in and out, but a suspension still passes", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c } = await pairUp(S, C);
  await State.setPaused(S.ctx, true);
  assert.equal((await ping(S, s)).reason, "closed");
  assert.equal((await ping(C, c)).reason, "peer", "S answers closed");
  assert.equal((await Pair.suspendPairing(C.ctx, c, true)).told, true, "stopping is always possible");
  assert.equal((await one(S, s)).state, "suspended");
  assert.equal((await Pair.createInvite(S.ctx)).ok, true, "the owner can still prepare an invite");
  const T = shop("nuage_clair", "nuage.example.test");
  link([S, C, T]);
  const inv = await Pair.createInvite(S.ctx);
  assert.equal((await Pair.requestPairing(T.ctx, inv.link, { termsVersion: 1 })).ok, false, "a paused workshop takes no request");
});

test("revoke: a leaked key suspends the pairing on both sides for good; a new key is made", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c, control } = await pairUp(S, C);
  const oldKey = (await Pair.myKey(C.ctx)).publicKey;
  const r = await Pair.revokeKey(C.ctx);
  assert.deepEqual(r, { ok: true, count: 1, told: 1 });
  assert.equal((await one(S, s)).state, "suspended");
  assert.equal((await one(S, s)).suspendedBy, "revoke");
  assert.equal((await one(C, c)).suspendedBy, "revoke");
  assert.notEqual((await Pair.myKey(C.ctx)).publicKey, oldKey);
  assert.deepEqual(await Pair.reconfirmPairing(S.ctx, s, { control }), { ok: false, reason: "final" });
  // a message signed with the old key is refused from now on (the shop forgot it)
  assert.equal((await ping(C, c)).reason, "closed");
  // pairing again works with the new key
  const again = await pairUp(S, C);
  assert.equal((await ping(C, again.c)).ok, true);
});

test("an approval that could not be delivered is sent again by the cleanup task", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  const wire = link([S, C]);
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  const [sp] = await pairingsOf(S);
  wire.down.add(C.host);
  assert.deepEqual(await Pair.approvePairing(S.ctx, sp.id, { control: req.control }), { ok: true, told: false });
  assert.equal((await one(C, req.pairing)).state, "pending");
  wire.down.clear();
  assert.equal((await Pair.cleanupNetwork(S.ctx)).told, 1);
  assert.equal((await one(C, req.pairing)).state, "paired");
  assert.equal((await Pair.cleanupNetwork(S.ctx)).told, 0, "once");
});

// ── Restore (B0 M13) ──────────────────────────────────────────────────────────────────────────────────────────
test("restore: a backup put back suspends every pairing 'to confirm again' and expires the open invites", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s, c, control } = await pairUp(S, C);
  const open = await Pair.createInvite(S.ctx);
  const snapshot = S.ctx.api.store.dump().map((r) => ({ id: r.id, collection: r.collection, data: r.data, key: r.key }));
  S.ctx.api.store.restore(snapshot);   // the core raises the store generation when data is replaced from outside
  assert.equal((await ping(C, c)).ok, false, "the workshop now refuses");
  const sp = await one(S, s);
  assert.equal(sp.state, "suspended");
  assert.equal(sp.suspendedBy, "restore");
  assert.ok(S.ctx.dumpLog().some((l) => l.action === "shop.net.restored" && l.data.count === 1));
  const C2 = shop("nuage_clair", "nuage.example.test");
  link([S, C, C2]);
  assert.equal((await Pair.requestPairing(C2.ctx, open.link, { termsVersion: 1 })).ok, false, "the open invite expired");
  // once the two people compared the number again
  assert.equal((await Pair.reconfirmPairing(S.ctx, s, { control })).state, "paired");
  assert.equal((await ping(C, c)).ok, true);
});

test("restore: a last network event later than now, or a store that went back while running, is detected too", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s } = await pairUp(S, C);
  const clock = S.ctx.api.store.dump("config").find((r) => r.key === "netClock");
  // (b) the clock: the stored last event is an hour in the future
  await S.ctx.api.store.update(clock.id, { ...clock.data, lastEventAt: Date.now() + 3_600_000 });
  assert.equal((await Pair.startNetwork(S.ctx)).restored, true);
  assert.equal((await one(S, s)).suspendedBy, "restore");
  // (c) the store went back while the process kept running (same generation)
  const T = shop("etoile_nord", "etoile.example.test", { supplier: true }), D = shop("lune_douce", "lune.example.test");
  link([T, D]);
  const p2 = await pairUp(T, D);
  const c2 = T.ctx.api.store.dump("config").find((r) => r.key === "netClock");
  await T.ctx.api.store.update(c2.id, { ...c2.data, lastEventAt: c2.data.lastEventAt - 60_000 });
  assert.equal((await Pair.startNetwork(T.ctx)).restored, true);
  assert.equal((await one(T, p2.s)).state, "suspended");
  // known limit: after a restart (the process forgot), a store set back WITHOUT a new generation is not detected
  const U = shop("etoile_nord", "etoile.example.test", { supplier: true }), E = shop("lune_douce", "lune.example.test");
  link([U, E]);
  const p3 = await pairUp(U, E);
  const c3 = U.ctx.api.store.dump("config").find((r) => r.key === "netClock");
  await U.ctx.api.store.update(c3.id, { ...c3.data, lastEventAt: c3.data.lastEventAt - 60_000 });
  Pair.forgetProcess(U.ctx);
  assert.equal((await Pair.startNetwork(U.ctx)).restored, false, "documented limit (README)");
  assert.equal((await one(U, p3.s)).state, "paired");
});

test("a private key that cannot be opened any more (restored on another server) suspends every pairing for good", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { s } = await pairUp(S, C);
  const real = S.ctx.api.secrets.state;
  S.ctx.api.secrets.state = async () => "unreadable";
  try {
    assert.equal((await ping(S, s)).reason, "key_lost");
  } finally { S.ctx.api.secrets.state = real; }
  assert.equal((await one(S, s)).suspendedBy, "keylost");
  assert.ok(S.ctx.dumpLog().some((l) => l.action === "shop.net.keylost"));
});

// ── One server ────────────────────────────────────────────────────────────────────────────────────────────────
test("the network refuses to enable unless the shop says it runs on one server", async () => {
  for (const settings of [{}, { singleServer: false }, { singleServer: "true" }]) {
    const S = shop("etoile_nord", "etoile.example.test", { supplier: true, settings }), C = shop("lune_douce", "lune.example.test", { settings });
    link([S, C]);
    assert.deepEqual(await Pair.createInvite(S.ctx), { ok: false, reason: "single_server" });
    assert.deepEqual(await Pair.requestPairing(C.ctx, `${S.base}/net/terms#ABC-2345`, { termsVersion: 1 }), { ok: false, reason: "single_server" });
    assert.equal((await raw(S, "net/pair", { v: 1, op: "pair.commit" })).status, 503);
    assert.equal((await raw(S, "net/terms", undefined, "203.0.113.1", { method: "GET" })).status, 503);
    assert.equal((await Admin.adminActions.netInvite.run(S.ctx, {})).error, EN.errNetSingleServer);
    assert.equal(S.ctx.api.store.dump("invites").length, 0);
  }
  // turned off after pairing: nothing goes out or in
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C]);
  const { c, s } = await pairUp(S, C);
  S.ctx.setting = () => false;
  assert.equal((await ping(S, s)).reason, "single_server");
  assert.equal((await ping(C, c)).reason, "peer");
});

// ── What never leaves ─────────────────────────────────────────────────────────────────────────────────────────
test("no private key, code or address in the journal, the store (backup) or any message; the private key lives only in the sealed secrets", async () => {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  const wire = link([S, C]);
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  const [sp] = await pairingsOf(S);
  await Pair.approvePairing(S.ctx, sp.id, { control: req.control });
  await Pair.suspendPairing(S.ctx, sp.id, true);
  const sKey = await Pair.myKey(S.ctx), cKey = await Pair.myKey(C.ctx);
  const privates = [sKey.privateKey, cKey.privateKey];
  for (const x of [S, C]) {
    const store = JSON.stringify(x.ctx.api.store.dump()), journal = JSON.stringify(x.ctx.dumpLog());
    for (const p of privates) { assert.ok(!store.includes(p), "no private key in the store"); assert.ok(!journal.includes(p)); }
    assert.ok(!store.includes(inv.code) && !journal.includes(inv.code), "no code");
    for (const bad of [sKey.publicKey, cKey.publicKey, S.host, C.host, inv.code, req.control, Net.hashCode(inv.code)]) assert.ok(!journal.includes(bad), `journal: ${bad.slice(0, 12)}`);
    for (const line of x.ctx.dumpLog()) for (const k of Object.keys(line.data ?? {})) assert.ok(["pairing", "by", "count", "scope"].includes(k), k);
    assert.deepEqual((await x.ctx.api.secrets.names()).sort(), x === S ? ["netInstanceSecret", "netPrivateKey"] : ["netPrivateKey"]);
  }
  const onWire = JSON.stringify(wire.sent);
  for (const p of privates) assert.ok(!onWire.includes(p), "no private key on the wire");
  assert.ok(!onWire.includes(inv.code), "the code never travels: only an HMAC made with it");
  // the export of customer data never reads the network collections or the secrets
  const exp = fs.readFileSync(new URL("export.mjs", SHOP_DIR), "utf8");
  assert.doesNotMatch(exp, /pairings|invites|secrets|netKey/);
});

// ── Mutation checks ───────────────────────────────────────────────────────────────────────────────────────────
/** pairing.mjs with one change, plus a copy of netroutes.mjs that uses it. Neighbours are imported by absolute address (the same instances as the tests use). */
async function mutant(name, from, to) {
  const here = SHOP_DIR.pathname;
  const sources = moduleSources(SHOP_DIR, "pairing.mjs");
  const at = holderOf(sources, "pairing.mjs", from);
  let src = sources[at];
  assert.ok(src.includes(from), `mutation target for "${name}" not found: the test must follow the code`);
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("pair-mutant-");
  try {
    const pfile = writeCopies(sources, "pairing.mjs", here, dir, { outName: `pairing-${name}.mjs` });
    // netroutes.mjs (and its companion file, when it has one) import the mutant pairing
    const rfile = writeCopies(moduleSources(SHOP_DIR, "netroutes.mjs"), "netroutes.mjs", here, dir, { outName: `netroutes-${name}.mjs`, edit: (s) => s.replace("import(`./pairing.mjs${v}`)", `import(${JSON.stringify(pathToFileURL(pfile).href)})`) });
    const routes = (await import(pathToFileURL(rfile).href)).default;
    const P = await import(pathToFileURL(pfile).href);
    return { P, routes };
  } finally { removeTempDir(dir); }
}

/** A man in the middle swaps the key in the reveal for one it holds (signing the reveal itself). → the result of the request and of the workshop's pairing. */
async function swapAttack(P, routes) {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  const wire = link([S, C], routes);
  const evil = Net.generateKeyPair();
  wire.tap = ({ payload }) => {
    if (payload?.op !== "pair.reveal") return payload;
    const { sig, digest, ...rest } = payload;
    return Net.makeEnvelope({ op: rest.op, from: rest.from, to: rest.to, id: rest.id, body: { ...rest.body, key: evil.publicKey }, privateKey: evil.privateKey, now: rest.ts, nonce: rest.nonce });
  };
  const inv = await P.createInvite(S.ctx);
  const req = await P.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  const [sp] = await P.listPairings(S.ctx);
  return { req, sp, evil };
}
test("a key swapped after the commitment is refused, and the request ends", async () => {
  const { req, sp } = await swapAttack(Pair, ROUTES);
  assert.deepEqual(req, { ok: false, reason: "peer" });
  assert.equal(sp.state, "ended");
  assert.equal(sp.peerKey, null, "the swapped key was never pinned");
});
test("mutation: without the commitment check, a swapped key is pinned", async () => {
  const { P, routes } = await mutant("nocommit", "if (!sameHex(Net.commitTo(b.key, b.nonce), p.peerCommit)) {", "if (false) {");
  const { sp, evil } = await swapAttack(P, routes);
  assert.equal(sp.state, "pending", "the mutant accepts it: the real file does not (see the test above)");
  assert.equal(sp.peerKey, evil.publicKey);
});

async function thirdPartyPairs(P, routes) {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), X = shop("soleil_doux", "soleil.example.test");
  link([S, X], routes);
  const inv = await P.createInvite(S.ctx);
  const r = await P.requestPairing(X.ctx, inv.link, { termsVersion: 1 });
  const [sp] = await P.listPairings(S.ctx);
  return { r, sp };
}
test("without an approval the request stays pending (reference for the mutation below)", async () => {
  const { sp } = await thirdPartyPairs(Pair, ROUTES);
  assert.equal(sp.state, "pending");
});
test("mutation: without the approval step, a copied link pairs at once", async () => {
  const { P, routes } = await mutant("noapprove", `{ ...x, state: "pending", peerKey: b.key`, `{ ...x, state: "paired", peerKey: b.key`);
  const { sp } = await thirdPartyPairs(P, routes);
  assert.equal(sp.state, "paired", "the mutant pairs without anyone approving: the real file does not");
});

async function spoofedFailures(P, routes) {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test");
  link([S, C], routes);
  const { s, c } = await pairUp(S, C, P);
  const stranger = Net.generateKeyPair();
  for (let i = 0; i < P.ABUSE_MAX + 2; i++) {
    const forged = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: true }, privateKey: stranger.privateKey });
    await raw(S, "net/suspend", forged, `192.0.2.${i}`, { routes });
  }
  return (await P.getPairing(S.ctx, s)).state;
}
test("mutation: counting unauthenticated failures against the pairing lets a stranger suspend it", async () => {
  assert.equal(await spoofedFailures(Pair, ROUTES), "paired");
  const { P, routes } = await mutant("countspoof", "    return unverified(ctx, fp, now);   // a copy, a bad clock, a bad signature", "    await abused(ctx, p.id, now); return unverified(ctx, fp, now);   // a copy, a bad clock, a bad signature");
  assert.equal(await spoofedFailures(P, routes), "suspended", "the mutant lets a stranger suspend the pairing: the real file does not");
});
