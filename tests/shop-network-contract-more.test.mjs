// T-088 lot T4-1: the methods the contract `shop.network` v1 gains before the workshop part leaves the shop (network.mjs, methods in host.mjs).
// For each one: its closed input and output, read or write (`readOnly` in the manifest for the reads), the refusal of every caller that is not an instance of
// shop-custom-items (each kind of caller, and a caller written in the arguments), and its own failures. No answer ever holds a key, a nonce, a signature or
// the full address of the other shop. Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, buy, sync, latest, shop, art, secretsOf, MANIFEST, NO, D, Pair, L } from "./helpers/netWorld.mjs";

const H = await import("../modules/shop/host.mjs");
const N = await import("../modules/shop/network.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const Cat = await import("../modules/shop/netcatalog.mjs");

const ALLOWED = Object.freeze({ kind: "module", id: "shop-custom-items", instance: "atelier", instanceId: "id-atelier" });
/** Every kind of caller that must be refused: none (an older core), a plain string, the core, the shop itself, another module of the family, look-alikes, a person. */
const OTHERS = [
  undefined, null, "shop-custom-items", { kind: "core" }, { kind: "core", id: "shop-custom-items" },
  { kind: "module", id: "shop", instance: "shop", instanceId: "id-shop" },
  { kind: "module", id: "shop-settle-invoice", instance: "inv", instanceId: "id-inv" },
  { kind: "module", id: "shop-custom-items-copy", instance: "x", instanceId: "id-x" },
  { kind: "module", id: "Shop-Custom-Items", instance: "x", instanceId: "id-x" },
  { kind: "module", id: "", instance: "x", instanceId: "id-x" },
  { kind: "person", id: "shop-custom-items" },
];
const READS = ["pairingList", "ticketRef", "offerCandidates"];
const call = (w, m, args) => N.service[m](w.S.ctx, args, ALLOWED);
const dumpAll = async (ctx) => JSON.stringify(ctx.api.store.dump()) + JSON.stringify(ctx.calls.log);
/** The design the world validated, on the workshop: its id and pairing. */
const workshopDesign = async (w) => (await ND.listDesigns(w.S.ctx)).find((d) => d.role === "workshop");

/** Refused for every other caller, nothing read into an answer, nothing written, no outgoing call. */
async function refusedForOthers(w, m, args) {
  const before = await dumpAll(w.S.ctx);
  const counts = () => [w.S.ctx.calls.services.length, w.S.ctx.calls.files.length, w.net.sent.length];
  const c0 = counts();
  for (const caller of OTHERS) assert.deepEqual(await N.service[m](w.S.ctx, args, caller), N.DENIED, `${m} for ${JSON.stringify(caller)}`);
  assert.deepEqual(await N.service[m](w.S.ctx, { ...args, caller: ALLOWED }, { kind: "module", id: "shop" }), N.DENIED, `${m}: a caller written in the arguments is only data`);
  await NO.settle();
  assert.equal(await dumpAll(w.S.ctx), before, `${m}: a refused call changed nothing`);
  assert.deepEqual(counts(), c0, `${m}: a refused call reached nothing`);
}
/** No sealed secret of the shop and no full address of the other shop in `x`. */
async function nothingSecret(w, x) {
  const seen = JSON.stringify(x);
  for (const k of await secretsOf(w.S.ctx)) assert.ok(!seen.includes(k), "no sealed secret");
  for (const p of await Pair.listPairings(w.S.ctx)) for (const secret of [p.peerKey, p.peerUrl, p.myNonce, p.peerNonce, p.peerCommit].filter(Boolean)) assert.ok(!seen.includes(secret), "no key, nonce or full address of the other shop");
}

// ── Read methods ─────────────────────────────────────────────────────────────────────────────────────────────
test("T4-1 reads: pairingList, ticketRef and offerCandidates are in the closed list and listed `readOnly` in the manifest", () => {
  for (const m of READS) {
    assert.ok(N.METHODS.includes(m) && typeof N.service[m] === "function" && N.service[m].length === 3, m);
    assert.ok(MANIFEST.offers.find((o) => o.service === "shop.network").readOnly.includes(m), `${m} is readOnly`);
  }
});

test("T4-1 pairingList: the workshop pairings, by id, the other shop's name and the host of its address; no key, no path, no full address", async () => {
  const w = await world();
  const r = await call(w, "pairingList", {});
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r), ["ok", "items"]);
  assert.deepEqual(r.items, [{ id: w.s, peerName: "lune_douce", host: "lune.example.test" }]);
  await nothingSecret(w, r);
  // the shop that sells has no workshop pairing: an empty list (its client pairing is not listed)
  assert.deepEqual(await N.service.pairingList(w.C.ctx, {}, ALLOWED), { ok: true, items: [] });
  // any argument is ignored
  assert.deepEqual(await call(w, "pairingList", { role: "client", all: true }), r);
  await refusedForOthers(w, "pairingList", {});
});

test("T4-1 ticketRef: the reference and the shop's link of a ticket of a workshop pairing (R25); nothing of the ticket; its failures", async () => {
  const w = await world();
  const d = await workshopDesign(w);
  const r = await call(w, "ticketRef", { kind: "design", pairingId: w.s, id: d.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Object.keys(r.ticket), ["ref", "href"]);
  assert.match(r.ticket.ref, /^[A-Za-z0-9_-]+$/);
  assert.equal(r.ticket.href, `/admin/instances/${w.S.ctx.instance.id}?ticket=${r.ticket.ref}`);
  assert.equal((await w.S.ctx.api.store.get(r.ticket.ref)).data.id, `g${d.id}`, "the reference is the row of that ticket");
  await nothingSecret(w, r);
  // no such ticket, or a pairing that is not one of this shop's workshop pairings: null
  assert.deepEqual(await call(w, "ticketRef", { kind: "order", pairingId: w.s, id: d.id }), { ok: true, ticket: null });
  assert.deepEqual(await call(w, "ticketRef", { kind: "design", pairingId: "zzzzzzzzzzzzzzzz", id: d.id }), { ok: true, ticket: null });
  assert.deepEqual(await N.service.ticketRef(w.C.ctx, { kind: "design", pairingId: w.c, id: d.id }, ALLOWED), { ok: true, ticket: null }, "the client pairing of the shop that sells: not a workshop ticket");
  // a closed input
  for (const a of [null, {}, { kind: "desk", pairingId: w.s, id: d.id }, { kind: "design", pairingId: w.s }, { kind: "design", id: d.id }, { kind: "design", pairingId: w.s, id: "" }, { kind: "design", pairingId: w.s, id: "x".repeat(101) }]) {
    assert.deepEqual(await call(w, "ticketRef", a), { ok: false, reason: "invalid" }, JSON.stringify(a));
  }
  await refusedForOthers(w, "ticketRef", { kind: "design", pairingId: w.s, id: d.id });
});

test("T4-1 offerCandidates: the products whose offer is not on, by id and title only; an offered product is not a candidate", async () => {
  const w = await world();
  assert.deepEqual(await call(w, "offerCandidates", {}), { ok: true, items: [] }, "the one product is offered");
  const plain = D.normaliseProduct({ title: "Mug", price: "9.00", stockMode: "unlimited", published: "on" });
  const mug = await w.S.ctx.api.store.add("products", plain.value);
  const r = await call(w, "offerCandidates", {});
  assert.deepEqual(r, { ok: true, items: [{ id: mug, title: "Mug" }] });
  // the offer turned off: the product is a candidate again, after the one made before it
  assert.equal((await call(w, "offerWrite", { productId: w.steps.pid, values: { offered: "", zone: "10, 10, 80, 80" } })).ok, true);
  assert.deepEqual((await call(w, "offerCandidates", {})).items.map((x) => x.id), [w.steps.pid, mug]);
  assert.deepEqual((await call(w, "offerList", {})).items, [], "and no longer offered");
  for (const it of (await call(w, "offerCandidates", {})).items) assert.deepEqual(Object.keys(it), ["id", "title"]);
  await refusedForOthers(w, "offerCandidates", {});
});

// ── Write methods ────────────────────────────────────────────────────────────────────────────────────────────
test("T4-1 writes: quoteCount and fetchArtwork are in the closed list and NOT `readOnly`; offerWrite is the one method listed in `callerRights`", () => {
  const offer = MANIFEST.offers.find((o) => o.service === "shop.network");
  for (const m of ["quoteCount", "fetchArtwork", "offerWrite"]) {
    assert.ok(N.METHODS.includes(m) && typeof N.service[m] === "function" && N.service[m].length === 3, m);
    assert.ok(!offer.readOnly.includes(m), `${m} writes or reaches outside: never readOnly`);
  }
  assert.deepEqual(offer.callerRights, ["offerWrite"]);
  assert.equal(H.OFFER_RIGHT, "supplier.manage", "the shop's own right of the window « For other shops »");
  assert.ok(MANIFEST.rights.some((r) => r.id === H.OFFER_RIGHT), "a right the shop already declares (no new right)");
});

test("T4-1 quoteCount: one more quote of the day on a workshop pairing, up to the limit of the day; then refused and nothing written; a new day starts again", async () => {
  const w = await world();
  const day = Math.floor(1_800_000_000_000 / L.DAY), now = day * L.DAY + 1000;
  const quotes = async () => (await Pair.getPairing(w.S.ctx, w.s)).quotes;
  for (let i = 1; i <= Cat.QUOTES_PER_DAY; i++) {
    assert.deepEqual(await call(w, "quoteCount", { pairingId: w.s, now }), { ok: true, allowed: true }, `quote ${i}`);
    assert.deepEqual(await quotes(), { day, count: i });
  }
  const full = JSON.stringify(w.S.ctx.api.store.dump());
  assert.deepEqual(await call(w, "quoteCount", { pairingId: w.s, now }), { ok: true, allowed: false });
  assert.equal(JSON.stringify(w.S.ctx.api.store.dump()), full, "above the limit: nothing written");
  // the next day: counted from one again; the row keeps only { day, count }
  assert.deepEqual(await call(w, "quoteCount", { pairingId: w.s, now: now + L.DAY }), { ok: true, allowed: true });
  assert.deepEqual(await quotes(), { day: day + 1, count: 1 });
  const { quotes: _q, _row, ...rest } = await Pair.getPairing(w.S.ctx, w.s);
  const { quotes: _q0, _row: _r0, ...before } = JSON.parse(full).find((r) => r.collection === "pairings" && r.data.id === w.s)?.data ?? {};
  assert.deepEqual(rest, before, "nothing else of the pairing row changed");
  // a pairing that is not one of this shop's workshop pairings, or unknown: refused, nothing written
  const c0 = JSON.stringify(w.C.ctx.api.store.dump("pairings"));
  assert.deepEqual(await N.service.quoteCount(w.C.ctx, { pairingId: w.c, now }, ALLOWED), { ok: false, reason: "pairing" });
  assert.equal(JSON.stringify(w.C.ctx.api.store.dump("pairings")), c0);
  assert.deepEqual(await call(w, "quoteCount", { pairingId: "zzzzzzzzzzzzzzzz", now }), { ok: false, reason: "pairing" });
  for (const a of [null, {}, { pairingId: "" }, { pairingId: 42 }, { pairingId: "x".repeat(101) }]) assert.deepEqual(await call(w, "quoteCount", a), { ok: false, reason: "invalid" }, JSON.stringify(a));
  await refusedForOthers(w, "quoteCount", { pairingId: w.s, now: now + 2 * L.DAY });
});

test("T4-1 quoteCount: the workshop's `quote.ask` counts through it, and answers « limit » once the day is full", async () => {
  const w = await world();
  const before = (await Pair.getPairing(w.S.ctx, w.s)).quotes?.count ?? 0;
  const q = await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1");
  assert.equal(q.ok, true, JSON.stringify(q));
  assert.equal((await Pair.getPairing(w.S.ctx, w.s)).quotes.count, before + 1, "one quote of the day counted on the pairing row");
  // the day filled through the method itself: the next ask is « limit »
  while ((await call(w, "quoteCount", { pairingId: w.s })).allowed) { /* fill the day */ }
  const full = await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1");
  assert.deepEqual([full.ok, full.code], [false, "limit"], JSON.stringify(full));
});

test("T4-1 fetchArtwork: the visual read at the pinned address with the order's token, the same result as the workshop side; the pinned address and the token never leave", async () => {
  const w = await world();
  await buy(w);
  await sync(w);
  const x = await latest(w.S, "workshop");
  const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop" && y.id === x.designId);
  const args = { pairingId: w.s, path: d.artwork.path, token: x.artToken, expiresAt: x.artExpiresAt, now: Date.now() };
  const reqs = [];
  const request = w.S.ctx.api.net.request;
  w.S.ctx.api.net.request = (o) => { reqs.push({ url: o.url, method: o.method, timeoutMs: o.timeoutMs, maxBytes: o.maxBytes, retry: o.retry }); return request(o); };
  const r = await call(w, "fetchArtwork", args);
  assert.deepEqual(Object.keys(r), ["ok", "artwork", "contentHash"]);
  assert.deepEqual(Object.keys(r.artwork), ["url", "type", "size", "checkedAt"]);
  assert.equal(r.contentHash, d.artwork.contentHash, "the very file the design was validated with");
  assert.equal(r.artwork.url, `https://lune.example.test${d.artwork.path}`);
  // the same limits as the workshop side: the token asked at the pinned address (4 KB, 8 s), then the file (8 MB, 15 s), no retry
  const peer = (await Pair.getPairing(w.S.ctx, w.s)).peerUrl;
  assert.deepEqual(reqs, [
    { url: `${peer}/net/artwork?t=${encodeURIComponent(x.artToken)}`, method: "GET", timeoutMs: 8000, maxBytes: 4096, retry: 0 },
    { url: r.artwork.url, method: "GET", timeoutMs: 15000, maxBytes: NO.ARTWORK_MAX_BYTES, retry: 0 },
  ]);
  const side = await NO.fetchArtwork(w.S.ctx, await Pair.getPairing(w.S.ctx, w.s), { path: args.path, token: args.token, expiresAt: args.expiresAt }, args.now);
  assert.deepEqual({ ok: r.ok, artwork: r.artwork, contentHash: r.contentHash }, { ok: side.ok, artwork: side.artwork, contentHash: side.contentHash }, "the same answer as the workshop side");
  assert.ok(!JSON.stringify(r).includes(peer) && !JSON.stringify(r).includes(x.artToken), "neither the pinned address of the routes nor the token");
  await nothingSecret(w, r);
  w.S.ctx.api.net.request = request;
  // the same refusals as the workshop side, before anything leaves: another folder or site, a token past its end or too far, then the token not answered
  const sent0 = w.net.sent.length;
  for (const bad of [{ path: "/files/x.png" }, { path: `https://autre.example.test${art()}` }, { path: `${d.artwork.path}?x=1` }, { expiresAt: args.now - 1 }, { expiresAt: args.now + NO.TOKEN_TTL_MS + 10 * L.MIN }]) {
    assert.deepEqual(await call(w, "fetchArtwork", { ...args, ...bad }), { ok: false, reason: "refused" }, JSON.stringify(bad));
  }
  assert.equal(w.net.sent.length, sent0, "nothing left the shop for a refused path or time");
  assert.deepEqual(await call(w, "fetchArtwork", { ...args, token: "b".repeat(43) }), { ok: false, reason: "refused" }, "a token the other shop does not answer");
  assert.deepEqual(await call(w, "fetchArtwork", { ...args, path: art() }), { ok: false, reason: "refused" }, "a file the token does not name");
  // the other shop's site does not answer, or the file is too large
  w.S.ctx.api.net.request = async () => ({ ok: false, error: "network" });
  assert.deepEqual(await call(w, "fetchArtwork", args), { ok: false, reason: "unavailable" });
  w.S.ctx.api.net.request = async (o) => (o.url.includes("/net/artwork") ? request(o) : { ok: false, error: "too_large" });
  assert.deepEqual(await call(w, "fetchArtwork", args), { ok: false, reason: "refused" }, "too large");
  w.S.ctx.api.net.request = request;
  // a pairing that is not one of this shop's workshop pairings
  assert.deepEqual(await call(w, "fetchArtwork", { ...args, pairingId: "zzzzzzzzzzzzzzzz" }), { ok: false, reason: "pairing" });
  assert.deepEqual(await N.service.fetchArtwork(w.C.ctx, { ...args, pairingId: w.c }, ALLOWED), { ok: false, reason: "pairing" });
  // a closed input
  for (const a of [null, {}, { ...args, pairingId: "" }, { ...args, path: 42 }, { ...args, token: "short" }, { ...args, token: undefined }, { ...args, expiresAt: "soon" }, { ...args, expiresAt: 1.5 }]) {
    assert.deepEqual(await call(w, "fetchArtwork", a), { ok: false, reason: "invalid" }, JSON.stringify(a));
  }
  await refusedForOthers(w, "fetchArtwork", args);
});

/** A workshop shop of its own, whose person just sent the files `uploads` (by "u1" unless said), with one product offered with the template `tpl`. */
async function workshopWith(uploads, tpl) {
  const S = shop("etoile_nord", "etoile.example.test", { workshop: true, uploads });
  const r = D.normaliseProduct({ title: "Tote", price: "13.37", stockMode: "unlimited", published: "on" });
  const pid = await S.ctx.api.store.add("products", r.value);
  if (tpl) {
    const row = await S.ctx.api.store.get(pid);
    assert.ok((await S.ctx.api.files.claim(tpl)).ok);
    await S.ctx.api.store.update(pid, { ...row.data, supplier: { offered: true, templateUrl: tpl, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "", care: "", manufacturer: "" } } });
  }
  return { S, pid, w: { S } };
}
test("T4-1 offerWrite with the person who clicked (asCaller + callerRights): a new template is kept for the shop with that person; without the right or without a person, refused « template »", async () => {
  const a = art(), b = art(), other = art();
  const tplOf = (src) => JSON.stringify([{ src }]);
  // the person holds the shop's right: the new file is claimed, the offer written, the old template released
  {
    const { S, pid, w } = await workshopWith([a, b], a);
    S.ctx.can = (right) => right === H.OFFER_RIGHT;
    const files0 = S.ctx.calls.files.length;
    const r = await call(w, "offerWrite", { productId: pid, values: { offered: "on", template: tplOf(b), zone: "10, 10, 80, 80" } });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.offer.supplier.templateUrl, b);
    assert.deepEqual(S.ctx.calls.files.slice(files0).map((f) => [f.op, f.url, f.result.ok]), [["claim", b, true], ["remove", a, true]]);
    assert.equal(await S.ctx.api.files.owns(b), true);
  }
  // the person does NOT hold the shop's right (a right of another module is worth nothing here): nothing claimed, refused, nothing written
  {
    const { S, pid, w } = await workshopWith([a, b], a);
    S.ctx.can = (right) => right === "manage";
    const before = JSON.stringify(S.ctx.api.store.dump()), files0 = S.ctx.calls.files.length;
    assert.deepEqual(await call(w, "offerWrite", { productId: pid, values: { offered: "on", template: tplOf(b), zone: "10, 10, 80, 80" } }), { ok: false, reason: "template" });
    assert.equal(JSON.stringify(S.ctx.api.store.dump()), before);
    assert.deepEqual(S.ctx.calls.files.slice(files0), [], "no claim without the right");
  }
  // a plain service call (no person: the core gives no ctx.can): refused, as before T4-1
  {
    const { S, pid, w } = await workshopWith([a, b], a);
    delete S.ctx.can;
    assert.deepEqual(await call(w, "offerWrite", { productId: pid, values: { offered: "on", template: tplOf(b), zone: "10, 10, 80, 80" } }), { ok: false, reason: "template" });
    assert.equal(await S.ctx.api.files.owns(b), false);
  }
  // the right, but a file another person sent: the core refuses the claim, the offer is not written
  {
    const { S, pid, w } = await workshopWith([a, { url: other, by: "u2" }], a);
    S.ctx.can = (right) => right === H.OFFER_RIGHT;
    assert.deepEqual(await call(w, "offerWrite", { productId: pid, values: { offered: "on", template: tplOf(other), zone: "10, 10, 80, 80" } }), { ok: false, reason: "template" });
    assert.equal((await S.ctx.api.store.get(pid)).data.supplier.templateUrl, a);
  }
  // the same template again: nothing to claim, written
  {
    const { S, pid, w } = await workshopWith([a], a);
    S.ctx.can = () => false;
    assert.equal((await call(w, "offerWrite", { productId: pid, values: { offered: "", template: tplOf(a), zone: "20, 20, 60, 60" } })).ok, true);
  }
  // refused for every other caller, even when the person holds the right
  {
    const { S, pid, w } = await workshopWith([a, b], a);
    S.ctx.can = () => true;
    w.net = { sent: [] };
    await refusedForOthers(w, "offerWrite", { productId: pid, values: { offered: "on", template: tplOf(b), zone: "10, 10, 80, 80" } });
  }
});
