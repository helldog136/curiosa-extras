// T-088 lot T2b, on the REAL core (its registry, its instances, its uninstaller, its dependency plan and its service dispatch), not on a fake.
// The shop's manifest is the repository's, as it is (offers `shop.network` v1, requires `shop.workshop` as optional); « shop-custom-items » is a stand-in with
// the real id that requires `shop.network` (a hard need) and offers `shop.workshop`, as the future module will.
//  1. The pair of needs is not a cycle for the install plan: installing shop-custom-items installs (or sets up) the shop FIRST; installing the shop pulls nothing.
//     The bulk update order is written as the core computes it (it counts optional needs too, see the last test).
//  2. The call of `shop.network` by the real id is served by the shop's real code (index.mjs → network.mjs); by any other module, refused.
//  3. `shop.workshop` absent, then uninstalled (keep data, erase everything): the fixed answer « closed », never an error, with the shop's real manifest.
// Every name is invented.
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { coreHelper } from "./helpers/core.mjs";
import { serviceList } from "../scripts/rules.mjs";

const { useTestDb } = await coreHelper("db.mjs");
const db = await useTestDb();
const { uninstallModule } = await import("@/core/modules/installer");
const R = await import("@/core/modules/registry");
const Dep = await import("@/core/modules/dependencies");
const Plan = await import("@/core/modules/dependencyPlan");
const Bulk = await import("@/core/modules/bulkUpdate");
const SV = await import("@/core/modules/serviceVersions");
const { createInstance } = await import("@/core/instanceService");
const Wk = await import("../modules/shop/workshop.mjs");
const N = await import("../modules/shop/network.mjs");

const repoModule = (id) => fileURLToPath(new URL(`../modules/${id}`, import.meta.url));
const SHOP = JSON.parse(fs.readFileSync(path.join(repoModule("shop"), "module.json"), "utf8"));
const name = (id) => ({ en: `Test ${id}`, fr: `Test ${id}` });
const base = (id, extra = {}) => ({ apiVersion: 2, id, name: name(id), version: "1.0.0", author: "Test", license: "Curiosa License 1.0", instances: "single", icon: "🧪", description: name(id), main: "index.mjs", permissions: [], settings: [], ...extra });
/** The stand-in of the future module: a hard need of shop.network, the offer of shop.workshop; its `probe` service calls shop.network from its own instance. */
const CUSTOM = base("shop-custom-items", { requires: [{ service: "shop.network", min: 1 }], offers: [{ service: "shop.workshop", version: 1 }, { service: "test.probe", version: 1 }] });
const CUSTOM_INDEX = `export default { services: { "shop.workshop": {
  handle: (ctx, args) => ({ ok: true, body: { probe: true, op: args?.op } }),
  terms: () => null,
  counts: () => ({ toMake: 2, toValidate: 1 }),
  availability: () => ({ state: "unknown" }),
}, "test.probe": { ping: () => true } } };\n`;
/** Another module that requires shop.network too (it must be refused by every method). */
const OTHER = base("shop-other", { requires: [{ service: "shop.network", min: 1 }] });

beforeEach(() => db.reset());
after(() => db.close());

async function testModule(id, manifest, indexSource) {
  const dir = R.moduleDir(id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "module.json"), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, "index.mjs"), indexSource);
  await db.prisma.module.create({ data: { id, source: "git", version: manifest.version } });
  R.forgetModule?.(id);
}
/** The shop of this repository, copied as it is: its manifest is NOT changed. */
async function realShop() {
  const dest = R.moduleDir("shop");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(repoModule("shop"), dest, { recursive: true });
  await db.prisma.module.create({ data: { id: "shop", source: "git", version: SHOP.version } });
  R.forgetModule?.("shop");
}
async function instanceOf(id, nickname) {
  const made = await createInstance(db.prisma, { manifest: (await R.getModule(id)).manifest, nickname, names: { fr: nickname, en: nickname } });
  return (await R.getActiveInstances()).find((a) => a.instance.id === made.id);
}
const quiet = async (fn) => {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  try { return { out: await fn(), lines }; } finally { Object.assign(console, keep); }
};
/** A catalogue entry of the shop as build-index writes it (scripts/rules.mjs serviceList); `channel` "stable" (SUPPOSÉ: the shop is not yet published today, and a beta is never pulled by a cascade). */
const obj = (x) => (typeof x === "string" ? { service: x } : x);   // the index writes a plain service as a string, as the core reads it
const shopEntry = () => {
  const e = { version: SHOP.version, offers: serviceList(SHOP.offers, "version"), needs: serviceList(SHOP.requires, "min") };
  return { id: "shop", name: name("shop"), description: name("shop"), version: e.version, kind: "recognized", compatible: true, origin: "official", channel: "stable", offers: SV.normalizeOffers(e.offers.map(obj)), needs: SV.normalizeNeeds(e.needs.map(obj)) };
};

test("the repository's shop manifest: offers shop.network v1 (read methods readOnly), requires shop.workshop as optional only", () => {
  assert.deepEqual(SHOP.offers.find((o) => o.service === "shop.network"), { service: "shop.network", version: 1, readOnly: ["offerList", "offerRead", "pairingRead", "shipping", "shopState", "settings", "availability", "exportWorkshopData", "pairingList", "ticketRef", "offerCandidates"], callerRights: ["offerWrite"] });
  for (const m of SHOP.offers.find((o) => o.service === "shop.network").readOnly) assert.ok(N.METHODS.includes(m), m);
  assert.deepEqual(SHOP.requires.find((r) => r.service === "shop.workshop"), { service: "shop.workshop", min: 1, optional: true });
  assert.deepEqual(SV.hardNeeds(SHOP.requires), [], "the shop has no hard need: nothing is ever installed for it");
});

test("real core, install plan: shop + shop-custom-items make no cycle; the shop comes first, and installing the shop alone pulls nothing", async () => {
  // shop-custom-items from nothing, with the shop only in the catalogue: one step, install the shop; no problem (no cycle)
  let plan = await Plan.planDependencies("shop-custom-items", SV.hardNeeds(CUSTOM.requires), { catalogue: [shopEntry()] });
  assert.deepEqual(plan, { steps: [{ id: "shop", action: "install", services: ["shop.network"] }], problems: [] });
  // the shop installed without an instance: it is set up first
  await realShop();
  plan = await Plan.planDependencies("shop-custom-items", SV.hardNeeds(CUSTOM.requires), { catalogue: [] });
  assert.deepEqual(plan, { steps: [{ id: "shop", action: "setup", services: ["shop.network"] }], problems: [] });
  // the shop has an instance: it is present, nothing to do before shop-custom-items
  await instanceOf("shop", "boutique");
  plan = await Plan.planDependencies("shop-custom-items", SV.hardNeeds(CUSTOM.requires), { catalogue: [] });
  assert.deepEqual(plan, { steps: [{ id: "shop", action: "present", services: ["shop.network"] }], problems: [] });
  // the shop's own plan, shop-custom-items in the catalogue: its optional need installs nothing
  const customEntry = { id: "shop-custom-items", name: name("x"), description: name("x"), kind: "recognized", compatible: true, origin: "official", channel: "stable", offers: SV.normalizeOffers(CUSTOM.offers), needs: SV.normalizeNeeds(CUSTOM.requires) };
  assert.deepEqual(await Plan.planDependencies("shop", SV.hardNeeds(SHOP.requires), { catalogue: [customEntry] }), { steps: [], problems: [] });
  assert.deepEqual(await Plan.planDependencies("shop", SV.normalizeNeeds(SHOP.requires), { catalogue: [customEntry] }), { steps: [], problems: [] }, "even given all its needs, optional ones are skipped");
});

test("real core: shop.network by the real id is served by the shop's real code; by another module, refused by every method", async () => {
  await realShop();
  const shop = await instanceOf("shop", "boutique");
  await testModule("shop-custom-items", CUSTOM, CUSTOM_INDEX);
  const custom = await instanceOf("shop-custom-items", "atelier");
  await testModule("shop-other", OTHER, "export default {};\n");
  const other = await instanceOf("shop-other", "autre");
  assert.ok(shop && custom && other);
  const { out, lines } = await quiet(async () => ({
    settings: await Dep.callService(custom, "shop.network", "settings", {}),
    availability: await Dep.callService(custom, "shop.network", "availability", { productId: "p1", variantId: "v1" }),
    offers: await Dep.callService(custom, "shop.network", "offerList", {}),
    refused: await Promise.all(N.METHODS.map((m) => Dep.callService(other, "shop.network", m, {}))),
  }));
  assert.equal(out.settings.ok, true, JSON.stringify(out.settings));
  assert.deepEqual(Object.keys(out.settings.value), ["ok", "singleServer", "retentionDays", "currency", "notifyOwner"]);
  assert.equal(out.settings.value.ok, true);
  assert.deepEqual(out.availability, { ok: true, value: { ok: true, state: "unknown" } });
  assert.deepEqual(out.offers, { ok: true, value: { ok: true, items: [] } });
  for (const [i, r] of out.refused.entries()) assert.deepEqual(r, { ok: true, value: N.DENIED }, N.METHODS[i]);
  assert.deepEqual(lines, []);
});

test("real core, the shop's real manifest: shop.workshop absent, installed, uninstalled (keep data, erase everything): the fixed answer « closed », never an error", async () => {
  await realShop();
  const shop = await instanceOf("shop", "boutique");
  const ctx = { api: { services: { call: (s, m, a) => Dep.callService(shop, s, m, a) } } };
  const p = { id: "abcdefghijklmnop", role: "supplier", state: "paired", peerId: "ponmlkjihgfedcba", peerName: "lune_douce", settlementMode: "invoice", termsVersionAccepted: 1 };
  const ask = async () => quiet(async () => ({ direct: await Dep.callService(shop, "shop.workshop", "handle", { op: "order", pairing: { id: p.id } }), handle: await Wk.handle(ctx, p, { op: "order", body: {} }, 1), toMake: await Wk.count(ctx, "toMake") }));
  const CLOSED = { direct: { ok: false, reason: "unavailable" }, handle: Wk.NOT_A_WORKSHOP, toMake: 0 };
  Wk.hooks.internal = false;
  try {
    let r = await ask();
    assert.deepEqual(r.out, CLOSED, "never installed: « unavailable », the shop answers « closed »");
    assert.deepEqual(r.lines, []);
    await testModule("shop-custom-items", CUSTOM, CUSTOM_INDEX);
    await instanceOf("shop-custom-items", "atelier");
    r = await ask();
    assert.deepEqual([r.out.handle, r.out.toMake], [{ ok: true, body: { probe: true, op: "order" } }, 0], "the counts are not in the contract (T4-1)");
    assert.equal((await uninstallModule("shop-custom-items", { keepData: true })).ok, true);
    r = await ask();
    assert.deepEqual(r.out, CLOSED, "uninstalled, data kept");
    assert.deepEqual(r.lines, []);
    await testModule("shop-custom-items", CUSTOM, CUSTOM_INDEX);
    await instanceOf("shop-custom-items", "atelier2");
    assert.equal((await ask()).out.handle.ok, true);
    assert.equal((await uninstallModule("shop-custom-items", { keepData: false })).ok, true);
    r = await ask();
    assert.deepEqual(r.out, CLOSED, "uninstalled, everything erased");
    assert.deepEqual(r.lines, []);
  } finally { Wk.hooks.internal = true; }
});

test("real core, bulk update order: it counts optional needs too, so shop and shop-custom-items form a cycle there and keep the order they are given", () => {
  // orderForUpdate (bulkUpdate.ts): an edge p → c when c needs, hard OR optional, a service p offers. The shop's optional need of shop.workshop closes the loop.
  const links = (m) => ({ id: m.id, offers: SV.normalizeOffers(m.offers), needs: SV.normalizeNeeds(m.requires) });
  assert.deepEqual(Bulk.orderForUpdate([links(SHOP), links(CUSTOM)]), ["shop", "shop-custom-items"]);
  assert.deepEqual(Bulk.orderForUpdate([links(CUSTOM), links(SHOP)]), ["shop-custom-items", "shop"], "a cycle for the bulk update: the given order is kept (not « shop first »)");
  // without the optional need, the shop would always come first
  assert.deepEqual(Bulk.orderForUpdate([links(CUSTOM), { ...links(SHOP), needs: SV.hardNeeds(SHOP.requires) }]), ["shop", "shop-custom-items"]);
});
