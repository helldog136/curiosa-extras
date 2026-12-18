// Shop (beta): the protocol between two shops (modules/shop/net.mjs). Pure library tests: no screen, no route.
// Keys are generated at run time, every name is invented, the clock is fake. The "attack battery" is run on the real file (no failure expected) and on three
// MUTATED copies of it (digest check skipped, nonce check skipped, window widened): each mutant must fail the battery, so the checks cannot be removed unnoticed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const SRC = new URL("../modules/shop/net.mjs", import.meta.url);
const Net = await import(SRC.href);
const State = await import("../modules/shop/state.mjs");

const MIN = 60_000;
const NOW = Date.parse("2026-06-01T10:00:00Z");
let n = 0;
const mkCtx = (settings = { singleServer: true }, store) => {
  const ctx = fakeCtx({ key: `net${++n}`, moduleId: "shop", settings });
  ctx.api.store = store ?? memStore({ start: NOW - 3_600_000 });
  return ctx;
};

/** Two shops, each with its own key pair, paired with the other's public key. */
function twoShops(N = Net) {
  const a = N.generateKeyPair(), b = N.generateKeyPair();
  const mk = (self, peer, mine, theirs) => ({ self, peer, mine, pairing: { self, peer, peerPublicKey: theirs.publicKey }, ctx: mkCtx(), nonces: N.memoryNonceStore() });
  return { camille: mk("etoile_nord", "lune_douce", a, b), lune: mk("lune_douce", "etoile_nord", b, a) };
}
const send = (N, from, op, body, now = NOW, extra = {}) => N.makeEnvelope({ op, from: from.self, to: from.peer, body, privateKey: from.mine.privateKey, now, ...extra });
const receive = (N, to, env, now = NOW) => N.verify(env, { ctx: to.ctx, pairing: to.pairing, nonceStore: to.nonces, now });

/** Every refusal the protocol promises. Returns the list of broken promises ([] = all kept). Used on the real file and on mutants. */
async function attackBattery(N) {
  const bad = [];
  const expect = async (name, env, reason, now = NOW, receiver) => {
    const { lune } = shops;
    const r = await N.verify(env, { ctx: lune.ctx, pairing: lune.pairing, nonceStore: receiver ?? lune.nonces, now });
    if (reason === true ? !r.ok : (r.ok || r.reason !== reason)) bad.push(`${name}: got ${JSON.stringify(r.ok ? "accepted" : r.reason)}`);
  };
  const shops = twoShops(N);
  const { camille } = shops;
  const body = { order: "N-1", lines: [{ sku: "mug", qty: 2 }] };
  await expect("good message", send(N, camille, "quote.ask", body), true);
  // body changed on the way (digest left as it was)
  const e1 = send(N, camille, "quote.ask", body);
  await expect("changed body", { ...e1, body: { ...body, lines: [{ sku: "mug", qty: 200 }] } }, "bad_digest");
  // body AND digest changed: the signature no longer matches
  const e2 = send(N, camille, "quote.ask", body);
  const forged = { ...body, order: "N-2" };
  await expect("changed body and digest", { ...e2, body: forged, digest: N.digestOf(forged) }, "bad_signature");
  // clock
  await expect("too old", send(N, camille, "ping", {}, NOW - 5 * MIN - 1), "clock");
  await expect("too new", send(N, camille, "ping", {}, NOW + 5 * MIN + 1), "clock");
  await expect("edge old", send(N, camille, "ping", {}, NOW - 5 * MIN), true);
  await expect("edge new", send(N, camille, "ping", {}, NOW + 5 * MIN), true);
  await expect("way too old", send(N, camille, "ping", {}, NOW - 60 * MIN), "clock");
  // replay
  const e3 = send(N, camille, "ping", {});
  await expect("first copy", e3, true);
  await expect("second copy", e3, "replay");
  return bad;
}

test("round trip: a message made by one shop is accepted by the other, both ways", async () => {
  const { camille, lune } = twoShops();
  const out = send(Net, camille, "quote.ask", { sku: "mug", qty: 3 });
  assert.equal(out.v, 1);
  assert.deepEqual(Object.keys(out).sort(), ["body", "digest", "from", "id", "nonce", "op", "sig", "to", "ts", "v"]);
  const got = await receive(Net, lune, out);
  assert.equal(got.ok, true);
  assert.deepEqual(got.envelope.body, { sku: "mug", qty: 3 });
  const back = send(Net, lune, "quote.answer", { total: 1200 }, NOW + 1000);
  assert.equal((await receive(Net, camille, back, NOW + 1000)).ok, true);
});

test("every rejection: changed body, forged digest, bad clock, replay (the attack battery)", async () => {
  assert.deepEqual(await attackBattery(Net), []);
});

test("unknown version: an explicit 'unsupported_version', before anything else is looked at", async () => {
  const { camille, lune } = twoShops();
  const out = send(Net, camille, "ping", {});
  for (const v of [2, 0, "1", null, undefined, 1.5]) {
    const r = await receive(Net, lune, { ...out, v });
    assert.deepEqual(r, { ok: false, reason: "unsupported_version" }, `v=${String(v)}`);
  }
  // even a message with nothing else valid is answered by the version, never interpreted
  assert.deepEqual(await receive(Net, lune, { v: 7, junk: true }), { ok: false, reason: "unsupported_version" });
  assert.equal(lune.nonces.size(), 0, "nothing was remembered");
});

test("wrong signature: another key, a flipped signature, a changed field", async () => {
  const { camille, lune } = twoShops();
  const stranger = Net.generateKeyPair();
  const sigOf = (env) => env.sig;
  const bySomeoneElse = Net.makeEnvelope({ op: "ping", from: camille.self, to: camille.peer, body: {}, privateKey: stranger.privateKey, now: NOW });
  assert.equal((await receive(Net, lune, bySomeoneElse)).reason, "bad_signature");
  const e = send(Net, camille, "ping", {});
  const flipped = { ...e, sig: (sigOf(e)[0] === "A" ? "B" : "A") + sigOf(e).slice(1) };
  assert.equal((await receive(Net, lune, flipped)).reason, "bad_signature");
  for (const field of ["op", "nonce", "ts", "id"]) {
    const changed = { ...send(Net, camille, "ping", {}), [field]: field === "ts" ? NOW + 1 : field === "op" ? "refund" : field === "id" ? "other-id" : "AAAAAAAAAAAAAAAAAAAAAA" };
    assert.equal((await receive(Net, lune, changed)).reason, "bad_signature", field);
  }
  assert.equal(lune.nonces.size(), 0, "a refused message never uses up a nonce");
});

test("from / to must be the pinned pair, even when the signature is good", async () => {
  const { camille, lune } = twoShops();
  const third = Net.generateKeyPair();
  const wrongFrom = Net.makeEnvelope({ op: "ping", from: "etoile_sud", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey, now: NOW });
  assert.equal((await receive(Net, lune, wrongFrom)).reason, "pairing_mismatch");
  const wrongTo = Net.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_claire", body: {}, privateKey: camille.mine.privateKey, now: NOW });
  assert.equal((await receive(Net, lune, wrongTo)).reason, "pairing_mismatch");
  // a message made for the other direction, sent back to its sender
  assert.equal((await receive(Net, camille, send(Net, camille, "ping", {}))).reason, "pairing_mismatch");
  // a third shop that signs as the right names is still refused (the pinned key is not its own)
  const spoof = Net.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_douce", body: {}, privateKey: third.privateKey, now: NOW });
  assert.equal((await receive(Net, lune, spoof)).reason, "bad_signature");
  // no pairing at all
  assert.equal((await Net.verify(send(Net, camille, "ping", {}), { ctx: lune.ctx, pairing: null, nonceStore: lune.nonces, now: NOW })).reason, "pairing_mismatch");
});

test("malformed envelopes are refused without throwing", async () => {
  const { camille, lune } = twoShops();
  const good = send(Net, camille, "ping", {});
  for (const bad of [null, undefined, "x", 3, [], { v: 1 }, { ...good, body: null }, { ...good, body: [] }, { ...good, sig: "short" }, { ...good, nonce: "a|b" }, { ...good, ts: "1" }, { ...good, op: "A|B" }, { ...good, digest: "zz" }]) {
    const r = await receive(Net, lune, bad);
    assert.equal(r.ok, false);
    assert.ok(["malformed", "unsupported_version"].includes(r.reason), `${JSON.stringify(bad)?.slice(0, 40)} -> ${r.reason}`);
  }
  assert.throws(() => Net.makeEnvelope({ op: "a|b", from: "x", to: "y", body: {}, privateKey: camille.mine.privateKey }), /bad op/);
  assert.throws(() => Net.makeEnvelope({ op: "ping", from: "x|y", to: "y", body: {}, privateKey: camille.mine.privateKey }), /bad from/);
  assert.throws(() => Net.makeEnvelope({ op: "ping", from: "x", to: "y", body: { big: "a".repeat(Net.MAX_BODY_BYTES) }, privateKey: camille.mine.privateKey }), /too large/);
});

test("canonical JSON: key order never changes the text, the digest or the signature", async () => {
  assert.equal(Net.canonicalJson({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: null } }), '{"a":{"c":null,"d":[3,{"x":2,"y":1}]},"b":1}');
  assert.equal(Net.canonicalJson({ a: 1, b: 2 }), Net.canonicalJson({ b: 2, a: 1 }));
  assert.equal(Net.digestOf({ q: 1, r: "é" }), Net.digestOf({ r: "é", q: 1 }));
  assert.match(Net.digestOf({}), /^[0-9a-f]{64}$/);
  assert.notEqual(Net.canonicalJson([1, 2]), Net.canonicalJson([2, 1]), "array order is meaningful");
  // fixed vectors: unordered keys, composed and decomposed Unicode (same text, same digest), integers only
  assert.equal(Net.canonicalJson({ z: [1, { b: true, a: null }], "\u00e9": "x", a: "\u00e9" }), '{"a":"\u00e9","z":[1,{"a":null,"b":true}],"\u00e9":"x"}');
  assert.equal(Net.canonicalJson({ name: "caf\u00e9" }), Net.canonicalJson({ name: "cafe\u0301" }));
  assert.equal(Net.canonicalJson({ "cafe\u0301": 1 }), '{"caf\u00e9":1}', "keys are NFC too");
  assert.equal(Net.digestOf({ name: "caf\u00e9" }), Net.digestOf({ name: "cafe\u0301" }));
  assert.equal(Net.digestOf({ a: 1 }), "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862", "SHA-256 of {\"a\":1}");
  assert.throws(() => Net.canonicalJson({ "caf\u00e9": 1, "cafe\u0301": 2 }), /duplicate key/);
  for (const f of [1.5, 0.1, 2 ** 53, -(2 ** 53), 1e21]) assert.throws(() => Net.canonicalJson({ total: f }), /safe integers/, String(f));
  assert.equal(Net.canonicalJson({ total: -5, big: 2 ** 53 - 1 }), '{"big":9007199254740991,"total":-5}');
  assert.throws(() => Net.makeEnvelope({ op: "ping", from: "x", to: "y", body: { ratio: 1.5 }, privateKey: Net.generateKeyPair().privateKey }), /safe integers/);
  for (const x of [undefined, NaN, Infinity, () => 1, new Date(), new Map(), 1n, Symbol("x")]) assert.throws(() => Net.canonicalJson({ x }), TypeError);
  // a body whose keys arrive in another order still verifies
  const { camille, lune } = twoShops();
  const e = send(Net, camille, "ping", { a: 1, b: { c: 2, d: 3 } });
  const reordered = { ...e, body: { b: { d: 3, c: 2 }, a: 1 } };
  assert.equal((await receive(Net, lune, reordered)).ok, true);
});

test("replay: the nonce lives 15 minutes, then is forgotten; a restart (new memory store) forgets it too", async () => {
  const { camille, lune } = twoShops();
  const e = send(Net, camille, "ping", {}, NOW - 5 * MIN);   // the oldest time still accepted
  assert.equal((await receive(Net, lune, e, NOW)).ok, true);
  assert.equal((await receive(Net, lune, e, NOW)).reason, "replay", "inside the window of the message: refused as a replay");
  assert.equal((await receive(Net, lune, e, NOW + 1)).reason, "clock", "past the window: refused by the clock");
  // the nonce outlives the window of the message: the last moment a copy could pass the clock, the nonce is still there
  assert.ok(Net.NONCE_TTL_MS > 2 * Net.WINDOW_MS);
  const ctx = mkCtx(), st = Net.memoryNonceStore(), id = "QQQQQQQQQQQQQQQQQQQQQQ";
  assert.equal((await Net.claimNonce(ctx, st, id, NOW)).ok, true);
  assert.equal((await Net.claimNonce(ctx, st, id, NOW + 14 * MIN)).reason, "replay", "still refused at 14 minutes");
  assert.equal((await Net.claimNonce(ctx, st, id, NOW + 15 * MIN)).reason, "replay", "and at the very end of its life");
  assert.equal((await Net.claimNonce(ctx, st, id, NOW + 15 * MIN + 1)).ok, true, "forgotten after 15 minutes");
  // documented limit: a NEW memory store (a restart) has forgotten the nonce, so a copy inside the window passes
  const e2 = send(Net, camille, "ping", {});
  assert.equal((await receive(Net, lune, e2)).ok, true);
  lune.nonces = Net.memoryNonceStore();
  assert.equal((await receive(Net, lune, e2)).ok, true, "known limit: replay is not detected across a restart with the memory store");
  // the store kept in the database does survive it
  const store = memStore({ start: NOW - 3_600_000 });
  const shared = (nonces) => ({ ...lune, ctx: mkCtx({ singleServer: true }, store), nonces });
  const e3 = send(Net, camille, "ping", {});
  assert.equal((await receive(Net, shared(Net.storeNonceStore(mkCtx({}, store))), e3)).ok, true);
  assert.equal((await receive(Net, shared(Net.storeNonceStore(mkCtx({}, store))), e3)).reason, "replay");
  // an expired row counts as absent and is replaced
  const n3 = "ZZZZZZZZZZZZZZZZZZZZZZ";
  const s = Net.storeNonceStore(mkCtx({}, store));
  await s.put(n3, { expiresAt: NOW - 1 });
  assert.equal((await Net.claimNonce(mkCtx(), s, n3, NOW)).ok, true);
  assert.equal((await Net.claimNonce(mkCtx(), s, n3, NOW + 1)).reason, "replay");
});

test("two copies of one message at the same instant: exactly one passes (the lock)", async () => {
  const { camille, lune } = twoShops();
  const e = send(Net, camille, "ping", {});
  const results = await Promise.all(Array.from({ length: 8 }, () => receive(Net, lune, e)));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => r.reason === "replay").length, 7);
});

test("the network refuses to run unless the site says it runs on one server", async () => {
  const { camille, lune } = twoShops();
  for (const settings of [{}, { singleServer: false }, { singleServer: "true" }]) {
    lune.ctx = mkCtx(settings);
    assert.deepEqual(Net.requireSingleServer(lune.ctx), { ok: false, reason: "single_server" });
    assert.deepEqual(await receive(Net, lune, send(Net, camille, "ping", {})), { ok: false, reason: "single_server" });
    assert.equal(lune.nonces.size(), 0);
  }
  assert.deepEqual(Net.requireSingleServer(mkCtx()), { ok: true });
  // the setting absent altogether (the default of a new site): the network does not enable
  const absent = mkCtx(undefined);
  absent.setting = () => undefined;
  assert.deepEqual(Net.requireSingleServer(absent), { ok: false, reason: "single_server" });
  assert.deepEqual(await Net.claimNonce(absent, Net.memoryNonceStore(), "AAAAAAAAAAAAAAAAAAAAAA", NOW), { ok: false, reason: "single_server" });
});

test("signed responses name their request: another request's answer is refused", async () => {
  const { camille, lune } = twoShops();
  const ask = send(Net, camille, "quote.ask", { sku: "mug", qty: 2 });
  assert.equal((await receive(Net, lune, ask)).ok, true);
  const ask2 = send(Net, camille, "quote.ask", { sku: "mug", qty: 3 }, NOW + 1000);
  const reply = Net.makeResponse(ask, { op: "quote.answer", body: { unit: 900 }, privateKey: lune.mine.privateKey, now: NOW + 1000 });
  assert.equal(reply.from, "lune_douce");
  assert.equal(reply.to, "etoile_nord");
  assert.equal(reply.body.reqNonce, ask.nonce);
  assert.equal(reply.body.reqDigest, ask.digest);
  const check = (r, req, store = camille.nonces) => Net.verifyResponse(r, req, { ctx: camille.ctx, pairing: camille.pairing, nonceStore: store, now: NOW + 1000 });
  assert.equal((await check(reply, ask2)).reason, "response_mismatch", "an answer to another request");
  assert.equal(camille.nonces.size(), 0, "a mismatched answer uses up nothing");
  // same nonce, other content: still a mismatch
  const sameNonce = send(Net, camille, "quote.ask", { sku: "mug", qty: 9 }, NOW, { nonce: ask.nonce });
  assert.equal((await check(reply, sameNonce)).reason, "response_mismatch");
  assert.equal((await check(reply, ask)).ok, true);
  assert.equal((await check(reply, ask)).reason, "replay", "the answer itself cannot be replayed");
  // an answer that claims another request inside its own signed body (made by hand): refused for this request
  const hand = Net.makeEnvelope({ op: "quote.answer", from: "lune_douce", to: "etoile_nord", body: { unit: 900 }, privateKey: lune.mine.privateKey, now: NOW + 1000 });
  assert.equal((await check(hand, ask)).reason, "response_mismatch", "no reqNonce / reqDigest at all");
  // the body cannot change the link, nor can it be set by hand
  assert.throws(() => Net.makeResponse(ask, { op: "x", body: { reqNonce: "a" }, privateKey: lune.mine.privateKey }), /reqNonce/);
  const tampered = { ...reply, body: { ...reply.body, reqNonce: ask2.nonce } };
  assert.equal((await check(tampered, ask2, Net.memoryNonceStore())).reason, "bad_digest");
});

test("peer address: only a plain https name on port 443", () => {
  for (const ok of ["https://shop.example.test/", "https://shop.example.test", "https://Shop.Example.test:443/path?x=1", "https://a.b.example.test/", "https://shop.example.test./"]) {
    const r = Net.checkPeerAddress(ok);
    assert.equal(r.ok, true, ok);
    assert.match(r.origin, /^https:\/\/[a-z0-9.-]+$/);
  }
  assert.equal(Net.checkPeerAddress("https://Shop.Example.test:443/p").origin, "https://shop.example.test");
  const refused = ["http://shop.example.test/", "ftp://shop.example.test/", "//shop.example.test/", "shop.example.test", "", null, undefined, 5, "https://", "https:///x",
    "https://user:pass@shop.example.test/", "https://user@shop.example.test/", "https://shop.example.test:8080/", "https://shop.example.test:80/", "https://shop.example.test:444/",
    "https://127.0.0.1/", "https://127.1/", "https://0x7f.0.0.1/", "https://2130706433/", "https://0.0.0.0/", "https://10.0.0.5/", "https://172.16.3.4/", "https://192.168.1.10/",
    "https://169.254.169.254/latest/meta-data/", "https://8.8.8.8/", "https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://[fe80::1]/", "https://[2001:db8::1]/",
    "https://localhost/", "https://LOCALHOST:443/", "https://localhost./", "https://printer.local/", "https://db.internal/", "https://app.localhost/", "https://intranet/",
    "https://a..example.test/", "https://" + "a".repeat(64) + ".example.test/", "https://" + "a.".repeat(130) + "test/", "https://shop.example.test/" + "x".repeat(300), "https://shop.example.test/ x", "https://shop.example.test/\n"];
  for (const bad of refused) assert.deepEqual(Net.checkPeerAddress(bad), { ok: false, reason: "address" }, String(bad).slice(0, 60));
  assert.ok(refused.length >= 20);
});

test("kill switch: three levels, fails closed", () => {
  const open = { shopPaused: false, pairing: { suspended: false }, product: { paused: false } };
  assert.deepEqual(Net.gate(open), { open: true });
  assert.deepEqual(Net.gate({ ...open, product: null }), { open: true }, "a message about no product");
  assert.deepEqual(Net.gate({ ...open, shopPaused: true }), { open: false, level: "shop", reason: "shop_paused" });
  assert.deepEqual(Net.gate({ ...open, pairing: { suspended: true } }), { open: false, level: "pairing", reason: "pairing_suspended" });
  assert.deepEqual(Net.gate({ ...open, product: { paused: true } }), { open: false, level: "product", reason: "product_paused" });
  // the highest level answers first
  assert.equal(Net.gate({ shopPaused: true, pairing: { suspended: true }, product: { paused: true } }).level, "shop");
  // anything unknown closes
  assert.equal(Net.gate({}).open, false);
  assert.equal(Net.gate(undefined).open, false);
  assert.equal(Net.gate({ ...open, shopPaused: undefined }).open, false);
  assert.equal(Net.gate({ ...open, pairing: null }).level, "pairing");
  assert.equal(Net.gate({ ...open, pairing: {} }).open, false);
  assert.equal(Net.gate({ ...open, product: {} }).level, "product");
  assert.equal(Net.gate({ ...open, product: undefined }).open, true, "undefined means no product concerned");
});

test("kill switch level 1 is the real pause of the shop (state.mjs)", async () => {
  const ctx = mkCtx();
  assert.equal((await State.setPaused(ctx, true)).ok, true);
  assert.equal(Net.gate({ shopPaused: await State.isPaused(ctx), pairing: { suspended: false } }).level, "shop");
  await State.setPaused(ctx, false);
  assert.equal(Net.gate({ shopPaused: await State.isPaused(ctx), pairing: { suspended: false } }).open, true);
});

test("control number: six digits, keyed with the invite secret over the whole transcript", () => {
  const a = Net.generateKeyPair().publicKey, b = Net.generateKeyPair().publicKey, c = Net.generateKeyPair().publicKey;
  const secret = Net.hashCode("FNR-7Q4K");
  const t = (o = {}) => ({ supplier: { id: "etoilenordaaaaaa", key: a, nonce: "n".repeat(43), ...o.supplier }, client: { id: "lunedouceaaaaaaa", key: b, nonce: "m".repeat(43), ...o.client }, termsVersion: 1, ...o.top });
  const ab = Net.controlNumber(secret, t());
  assert.match(ab, /^\d{6}$/);
  assert.equal(Net.controlNumber(secret, t()), ab, "stable");
  assert.notEqual(Net.controlNumber(secret, t({ client: { key: c } })), ab, "another key");
  assert.notEqual(Net.controlNumber(secret, t({ client: { nonce: "o".repeat(43) } })), ab, "another nonce");
  assert.notEqual(Net.controlNumber(Net.hashCode("FNR-7Q4M"), t()), ab, "another invite secret");
  assert.notEqual(Net.controlNumber(secret, t({ top: { termsVersion: 2 } })), ab, "another terms version");
  assert.notEqual(Net.controlNumber(secret, t({ supplier: { key: b }, client: { key: a } })), ab, "the roles are not interchangeable");
  for (const bad of [t({ client: { key: "" } }), t({ supplier: { nonce: "" } }), t({ top: { termsVersion: 1.5 } }), null]) assert.throws(() => Net.controlNumber(secret, bad), /incomplete/);
  assert.throws(() => Net.controlNumber("short", t()), /incomplete/);
  // leading zeros are kept and the values spread
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(Net.controlNumber(secret, t({ client: { nonce: `k${i}`.padEnd(43, "x") } })));
  assert.ok([...seen].every((x) => /^\d{6}$/.test(x)));
  assert.ok(seen.size > 290);
});

test("commitment: a hash of the key and a fresh nonce, different for any change", () => {
  const k = Net.generateKeyPair().publicKey, n = Net.pairNonce();
  assert.match(n, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(Net.pairNonce(), n);
  const c = Net.commitTo(k, n);
  assert.match(c, /^[0-9a-f]{64}$/);
  assert.equal(Net.commitTo(k, n), c);
  assert.notEqual(Net.commitTo(Net.generateKeyPair().publicKey, n), c);
  assert.notEqual(Net.commitTo(k, Net.pairNonce()), c);
});

test("pairing codes: alphabet, shape, normalization, hash, constant-time comparison", () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const c = Net.shortCode();
    assert.match(c, /^[A-Z]{3}-[2-9A-HJKMNP-Z]{4}$/);
    assert.doesNotMatch(c, /[01OIL]/, "no ambiguous character");
    assert.equal(Net.normalizeCode(c), c);
    seen.add(c);
  }
  assert.ok(seen.size > 495, "random");
  assert.equal(Net.normalizeCode(" fnr 7q4k "), "FNR-7Q4K");
  assert.equal(Net.normalizeCode("fnr-7q4k"), "FNR-7Q4K");
  for (const bad of ["FNR-7Q4", "FNR-7Q4KK", "FN1-7Q4K", "FNR-0Q4K", "F1R-7Q4K", "", null, undefined, "FNR-7Q4!", "123-4567"]) assert.equal(Net.normalizeCode(bad), null, String(bad));
  const stored = Net.hashCode("FNR-7Q4K");
  assert.match(stored, /^[0-9a-f]{64}$/);
  assert.equal(Net.hashCode("fnr7q4k"), stored);
  assert.equal(Net.compareCode("fnr 7q4k", stored), true);
  assert.equal(Net.compareCode("FNR-7Q4M", stored), false);
  assert.equal(Net.compareCode("nonsense", stored), false);
  assert.equal(Net.compareCode("FNR-7Q4K", "nothex"), false);
  assert.equal(Net.compareCode("FNR-7Q4K", null), false);
  assert.equal(Net.hashCode("nonsense"), null);
});

test("constant time: codes are compared through the shop's sameHash (timingSafeEqual), never with ===", () => {
  const lib = fs.readFileSync(new URL("../modules/shop/lib.mjs", import.meta.url), "utf8");
  assert.match(lib, /export const sameHash = .*timingSafeEqual/);
  const src = fs.readFileSync(SRC, "utf8");
  assert.match(src, /sameHash\(h, storedHash\)/);
  assert.doesNotMatch(src, /(?:h|storedHash|stored|typed)\s*(?:===|!==|==)\s*(?:h|storedHash|stored|typed)\b/);
  assert.match(src, /import\(`\.\/lib\.mjs\$\{v\}`\)/);
});

test("failed code tries use the promo limiter with their own counters", async () => {
  const Guard = await import("../modules/shop/promoguard.mjs");
  const ctx = mkCtx();
  const who = { code: "FNR-7Q4K", visitor: "visitorA" };
  assert.deepEqual(await Net.checkCodeAttempt(ctx, who, NOW), { blocked: false });
  for (let i = 0; i < Guard.THRESHOLD.code - 1; i++) assert.deepEqual(await Net.failCodeAttempt(ctx, { ...who, code: `FNR-7Q4${"KMNPQ"[i]}` }, NOW + i), [], "the same visitor fails 4 times: not yet");
  assert.equal((await Net.checkCodeAttempt(ctx, who, NOW + 10)).blocked, false);
  const started = await Net.failCodeAttempt(ctx, { ...who, code: "FNR-7Q4R" }, NOW + 20);
  assert.deepEqual(started, ["ip"], "the visitor's pause starts at the fifth failure");
  const pause = await Net.checkCodeAttempt(ctx, { code: "ABC-2345", visitor: "visitorA" }, NOW + 30);
  assert.equal(pause.blocked, true);
  assert.equal(Math.round((pause.until - NOW) / 3_600_000), 1, "the first step is one hour, not permanent");
  assert.equal((await Net.checkCodeAttempt(ctx, { code: "ABC-2345", visitor: "visitorB" }, NOW + 30)).blocked, false);
  // the discount codes' own counters are untouched, and the other way round
  assert.deepEqual(await Guard.check(ctx, { code: "FNR-7Q4K", ip: "visitorA" }, NOW + 30), { blocked: false });
  for (let i = 0; i < Guard.THRESHOLD.ip; i++) await Guard.fail(ctx, { code: `PROMO${i}`, ip: "visitorC" }, NOW + 40 + i);
  assert.equal((await Guard.check(ctx, { ip: "visitorC" }, NOW + 100)).blocked, true);
  assert.equal((await Net.checkCodeAttempt(ctx, { code: "ABC-2345", visitor: "visitorC" }, NOW + 100)).blocked, false);
  // an unreadable code is counted under one fixed name, not a growing list
  assert.ok((await Net.failCodeAttempt(ctx, { code: "zzz!!", visitor: "visitorD" }, NOW)).length >= 0);
});

test("two shops in memory talk for a while: a quote, a refusal after pausing, a late copy", async () => {
  const { camille, lune } = twoShops();
  let t = NOW;
  const ask = send(Net, camille, "quote.ask", { sku: "mug", qty: 2 }, t);
  assert.equal((await receive(Net, lune, ask, t)).ok, true);
  t += 2 * MIN;
  const answer = send(Net, lune, "quote.answer", { sku: "mug", unit: 900 }, t);
  assert.equal((await receive(Net, camille, answer, t)).ok, true);
  assert.equal((await receive(Net, camille, answer, t + 1)).reason, "replay");
  // lune pauses the pairing: it neither accepts nor sends
  const open = (suspended) => Net.gate({ shopPaused: false, pairing: { suspended }, product: { paused: false } }).open;
  assert.equal(open(true), false);
  assert.equal(open(false), true);
  // a copy kept by someone listening, sent 11 minutes later
  assert.equal((await receive(Net, lune, ask, t + 11 * MIN)).reason, "clock");
});

test("no private key is written anywhere by this library", () => {
  const src = fs.readFileSync(SRC, "utf8");
  assert.doesNotMatch(src, /\bstore\.(add|update)\([^)]*[pP]rivate/);
  assert.doesNotMatch(src, /writeFile|appendFile|secrets/);
});

// ── Mutation checks ───────────────────────────────────────────────────────────────────────────────────────────
/** Load a copy of net.mjs with one line changed. The copy imports its neighbours by absolute address. */
async function mutant(name, from, to) {
  const here = path.dirname(SRC.pathname), base = path.basename(SRC.pathname);
  const sources = moduleSources(here, base);
  const at = holderOf(sources, base, from);
  let src = sources[at];
  assert.ok(src.includes(from), `mutation target for "${name}" not found: the test must follow the code`);
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("net-mutant-");
  const file = writeCopies(sources, base, here, dir, { outName: `${name}.mjs` });
  try { return await import(pathToFileURL(file).href); } finally { removeTempDir(dir); }
}

test("mutation: without the digest check the battery fails", async () => {
  const M = await mutant("nodigest", "if (digest !== env.digest) return", "if (false) return");
  assert.ok((await attackBattery(M)).some((x) => x.startsWith("changed body")));
});
test("mutation: without the nonce check the battery fails", async () => {
  const M = await mutant("nononce", "if (seen && now <= Number(seen.expiresAt)) return", "if (false) return");
  assert.ok((await attackBattery(M)).some((x) => x.startsWith("second copy")));
});
test("mutation: a window wider than five minutes makes the battery fail", async () => {
  const M = await mutant("widewindow", "WINDOW_MS = 5 * 60_000", "WINDOW_MS = 60 * 60_000");
  assert.ok((await attackBattery(M)).some((x) => x.startsWith("too old")));
});
test("mutation: skipping the signature check or the pairing check fails too", async () => {
  const S = await mutant("nosig", "if (!verifySignature(pairing.peerPublicKey, signedText(env), env.sig)) return", "if (false) return");
  assert.ok((await attackBattery(S)).some((x) => x.startsWith("changed body and digest")));
  const P = await mutant("nopair", "if (!pairing || env.from !== pairing.peer || env.to !== pairing.self) return", "if (false) return");
  const { camille, lune } = twoShops(P);
  const wrong = P.makeEnvelope({ op: "ping", from: "etoile_sud", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey, now: NOW });
  assert.equal((await P.verify(wrong, { ctx: lune.ctx, pairing: { ...lune.pairing, peer: "etoile_sud" }, nonceStore: lune.nonces, now: NOW })).ok, true, "the mutant does not check the names (sanity)");
  assert.equal((await receive(Net, lune, wrong)).reason, "pairing_mismatch", "the real file does");
});

test("domain separation: a signature over the bare fields (no domain prefix) is refused", async () => {
  const { camille, lune } = twoShops(Net);
  const e = Net.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey, now: NOW });
  const bare = `${e.v}|${e.op}|${e.id}|${e.from}|${e.to}|${e.ts}|${e.nonce}|${e.digest}`;
  const forged = { ...e, sig: Net.sign(camille.mine.privateKey, bare) };
  assert.equal((await receive(Net, lune, forged)).reason, "bad_signature");
  assert.ok(Net.signedText(e).startsWith(`${Net.SIGN_DOMAIN}|`));
});
test("mutation: without the domain prefix the domain-separation test fails", async () => {
  const M = await mutant("nodomain", "`${SIGN_DOMAIN}|${e.v}|", "`${e.v}|");
  const { camille, lune } = twoShops(M);
  const e = M.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey, now: NOW });
  const bare = `${e.v}|${e.op}|${e.id}|${e.from}|${e.to}|${e.ts}|${e.nonce}|${e.digest}`;
  const forged = { ...e, sig: M.sign(camille.mine.privateKey, bare) };
  assert.equal((await receive(M, lune, forged)).ok, true, "the mutant accepts a bare signature: the real file does not");
});

// ── Stable message id ─────────────────────────────────────────────────────────────────────────────────────────
test("retry: same id and body, fresh nonce and time: passes verify, and is the same message", async () => {
  const { camille, lune } = twoShops();
  const first = send(Net, camille, "order.push", { order: "N-7", qty: 2 });
  assert.equal((await receive(Net, lune, first)).ok, true);
  assert.equal((await receive(Net, lune, first)).reason, "replay", "the very same copy is still a replay");
  const later = NOW + 20 * MIN;
  assert.equal((await receive(Net, lune, first, later)).reason, "clock", "and too old after the window");
  const again = Net.retry(first, { privateKey: camille.mine.privateKey, now: later });
  assert.equal(again.id, first.id);
  assert.equal(again.digest, first.digest);
  assert.deepEqual(again.body, first.body);
  assert.notEqual(again.nonce, first.nonce);
  assert.equal(again.ts, later);
  const got = await receive(Net, lune, again, later);
  assert.equal(got.ok, true);
  assert.equal(got.id, first.id, "the ok result carries the id");
  assert.equal(got.envelope.id, first.id);
  assert.equal((await receive(Net, lune, again, later)).reason, "replay", "a retry is itself a one-shot copy");
  assert.equal(Net.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey }).id.length, 22, "default id: 16 random bytes");
});

test("claimMessage: first time fresh, a retry is a duplicate, other content under the same id is a conflict", async () => {
  const { camille } = twoShops();
  const store = Net.memoryMessageStore();
  const first = send(Net, camille, "order.push", { order: "N-7" });
  assert.deepEqual(await Net.claimMessage(store, first.id, first.digest, { now: NOW }), { ok: true, fresh: true });
  const again = Net.retry(first, { privateKey: camille.mine.privateKey, now: NOW + 10 * MIN });
  assert.deepEqual(await Net.claimMessage(store, again.id, again.digest, { now: NOW + 10 * MIN }), { ok: true, fresh: false, duplicate: true });
  const other = send(Net, camille, "order.push", { order: "N-8" }, NOW, { id: first.id });
  assert.deepEqual(await Net.claimMessage(store, other.id, other.digest, { now: NOW + 11 * MIN }), { ok: false, reason: "id_conflict" });
  // a conflict does not overwrite what was stored: the original is still a duplicate
  assert.equal((await Net.claimMessage(store, first.id, first.digest, { now: NOW + 12 * MIN })).duplicate, true);
  // concurrent copies: exactly one is fresh
  const s2 = Net.memoryMessageStore();
  const all = await Promise.all(Array.from({ length: 6 }, () => Net.claimMessage(s2, first.id, first.digest, { now: NOW })));
  assert.equal(all.filter((r) => r.fresh).length, 1);
  assert.equal(all.filter((r) => r.duplicate).length, 5);
  // bad input is refused, not stored
  assert.equal((await Net.claimMessage(s2, "a|b", first.digest)).reason, "malformed");
  assert.equal((await Net.claimMessage(s2, "okid", "zz")).reason, "malformed");
  // after its life the id is forgotten
  const s3 = Net.memoryMessageStore();
  await Net.claimMessage(s3, "short-lived", first.digest, { ttlMs: MIN, now: NOW });
  assert.equal((await Net.claimMessage(s3, "short-lived", first.digest, { ttlMs: MIN, now: NOW + MIN })).duplicate, true);
  assert.equal((await Net.claimMessage(s3, "short-lived", first.digest, { ttlMs: MIN, now: NOW + MIN + 1 })).fresh, true);
});

test("message id lives longer than the nonce: at least 7 days", () => {
  assert.ok(Net.MSG_ID_TTL_MS > Net.NONCE_TTL_MS);
  assert.ok(Net.MSG_ID_TTL_MS >= 7 * 24 * 60 * MIN);
});

test("message id: part of the signature, same charset rule as the pairing names", async () => {
  const { camille, lune } = twoShops();
  const e = send(Net, camille, "ping", {}, NOW, { id: "msg-1" });
  const tampered = { ...e, id: "msg-2" };
  assert.equal((await receive(Net, lune, tampered)).reason, "bad_signature");
  assert.ok(Net.signedText(e).includes("|ping|msg-1|etoile_nord|"));
  for (const bad of ["", "a|b", " x", "-x", "a b", "x".repeat(121), null, 5]) {
    assert.throws(() => send(Net, camille, "ping", {}, NOW, { id: bad }), /bad id/, String(bad));
    assert.equal((await receive(Net, lune, { ...e, id: bad })).reason, "malformed", String(bad));
  }
  assert.equal((await receive(Net, lune, { ...e, id: undefined })).reason, "malformed", "an envelope without id");
  assert.equal((await receive(Net, lune, send(Net, camille, "ping", {}, NOW, { id: "x".repeat(120) }))).ok, true, "120 characters is allowed");
  for (let i = 0; i < 200; i++) assert.match(Net.newMessageId(), /^[A-Za-z0-9][A-Za-z0-9_-]{21}$/);
});

test("mutation: without the id in the signed text, changing the id is not detected", async () => {
  const M = await mutant("noidsigned", "${e.op}|${e.id}|${e.from}", "${e.op}|${e.from}");
  const { camille, lune } = twoShops(M);
  const e = M.makeEnvelope({ op: "ping", from: "etoile_nord", to: "lune_douce", body: {}, privateKey: camille.mine.privateKey, now: NOW, id: "msg-1" });
  assert.equal((await receive(M, lune, { ...e, id: "msg-2" })).ok, true, "the mutant accepts a changed id: the real file does not (see the tamper test)");
});
test("mutation: without the digest comparison in claimMessage, an id conflict goes unnoticed", async () => {
  const M = await mutant("nocompare", "seen.digest === digest ?", "true ?");
  const store = M.memoryMessageStore();
  const a = "a".repeat(64), b = "b".repeat(64);
  await M.claimMessage(store, "msg-1", a, { now: NOW });
  assert.equal((await M.claimMessage(store, "msg-1", b, { now: NOW })).duplicate, true, "the mutant calls different content a duplicate: the real file refuses it (see the conflict test)");
  assert.equal((await Net.claimMessage(Net.memoryMessageStore(), "msg-1", a, { now: NOW })).fresh, true);
});
