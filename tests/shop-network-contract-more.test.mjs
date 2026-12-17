// T-088 lot T4-1: the methods the contract `shop.network` v1 gains before the workshop part leaves the shop (network.mjs, methods in host.mjs).
// For each one: its closed input and output, read or write (`readOnly` in the manifest for the reads), the refusal of every caller that is not an instance of
// shop-custom-items (each kind of caller, and a caller written in the arguments), and its own failures. No answer ever holds a key, a nonce, a signature or
// the full address of the other shop. Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, secretsOf, MANIFEST, NO, D, Pair } from "./helpers/netWorld.mjs";

const H = await import("../modules/shop/host.mjs");
const N = await import("../modules/shop/network.mjs");
const ND = await import("../modules/shop/netdesign.mjs");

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
