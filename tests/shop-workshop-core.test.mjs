// T-088 lot T2, on the REAL core (its registry, its instances, its uninstaller and its service dispatch, src/core/modules/dependencies.ts), not on a fake:
//  1. The caller identity (core 0.48.0) reaches the methods of `shop.network` (network.mjs): an instance of shop-custom-items is served; any other module
//     instance is refused by EVERY method. The provider here is a test module that offers network.mjs as it is: the shop's manifest does not offer it yet
//     (see the T2 report: an existing test pins the shop's offered services).
//  2. The shop requiring `shop.workshop` as OPTIONAL (its manifest here carries that line, which the repository's manifest does not have yet): without a provider the core answers `unavailable` and the switch gives the fixed answer « closed »; with a
//     provider it answers through it; after the provider is UNINSTALLED, keeping its data or erasing everything, the fixed answer again. No console line.
// The test modules are written in the core's modules folder of this test only; « shop-custom-items » here is a stand-in with the real id, not the module.
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { coreHelper } from "./helpers/core.mjs";

const { useTestDb } = await coreHelper("db.mjs");
const db = await useTestDb();
const { uninstallModule } = await import("@/core/modules/installer");
const R = await import("@/core/modules/registry");
const Dep = await import("@/core/modules/dependencies");
const { createInstance } = await import("@/core/instanceService");
const Wk = await import("../modules/shop/workshop.mjs");
const N = await import("../modules/shop/network.mjs");

const repoModule = (id) => fileURLToPath(new URL(`../modules/${id}`, import.meta.url));
const NETWORK = pathToFileURL(fileURLToPath(new URL("../modules/shop/network.mjs", import.meta.url))).href;
const name = (id) => ({ en: `Test ${id}`, fr: `Test ${id}` });
const base = (id, extra = {}) => ({ apiVersion: 2, id, name: name(id), version: "1.0.0", author: "Test", license: "Curiosa License 1.0", instances: "single", icon: "🧪", description: name(id), main: "index.mjs", permissions: [], settings: [], ...extra });

beforeEach(() => db.reset());
after(() => db.close());

/** Write a test module in the core's modules folder and register it (enabled), like the installer leaves it. */
async function testModule(id, manifest, indexSource) {
  const dir = R.moduleDir(id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "module.json"), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, "index.mjs"), indexSource);
  await db.prisma.module.create({ data: { id, source: "git", version: manifest.version } });
  R.forgetModule?.(id);
}
/** A module of this repository, copied as it is; `manifest(m)` may add to its manifest (here: the optional need the next step of T2 declares). */
async function fromRepo(id, manifest = (m) => m) {
  const dest = R.moduleDir(id);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(repoModule(id), dest, { recursive: true });
  const m = manifest(JSON.parse(fs.readFileSync(path.join(repoModule(id), "module.json"), "utf8")));
  fs.writeFileSync(path.join(dest, "module.json"), JSON.stringify(m, null, 2));
  const { version } = m;
  await db.prisma.module.create({ data: { id, source: "git", version } });
  R.forgetModule?.(id);
}
async function instanceOf(id, nickname) {
  const made = await createInstance(db.prisma, { manifest: (await R.getModule(id)).manifest, nickname, names: { fr: nickname, en: nickname } });
  return (await R.getActiveInstances()).find((a) => a.instance.id === made.id);
}
/** The stand-in provider of shop.workshop, with the real id of the future module. */
const WORKSHOP_INDEX = `export default { services: { "shop.workshop": {
  handle: (ctx, args) => ({ ok: true, body: { probe: true, op: args?.op, pairing: args?.pairing?.id ?? null } }),
  terms: () => null,
  counts: () => ({ toMake: 3, toValidate: 1 }),
  availability: () => ({ state: "unknown" }),
}, "test.ping": { ping: () => true } } };\n`;
const quiet = async (fn) => {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  try { return { out: await fn(), lines }; } finally { Object.assign(console, keep); }
};

test("real core: the caller identity reaches shop.network; shop-custom-items is served, another module is refused by EVERY method", async () => {
  await testModule("net-host", base("net-host", { offers: [{ service: "shop.network", version: 1 }] }), `import * as N from ${JSON.stringify(NETWORK)};\nexport default { services: { "shop.network": N.service } };\n`);
  await testModule("shop-custom-items", base("shop-custom-items", { requires: [{ service: "shop.network", min: 1, optional: true }] }), "export default {};\n");
  await testModule("other-module", base("other-module", { requires: [{ service: "shop.network", min: 1, optional: true }] }), "export default {};\n");
  await instanceOf("net-host", "net-host");
  const ci = await instanceOf("shop-custom-items", "atelier");
  const other = await instanceOf("other-module", "autre");
  // the module that may call it: served (two methods that need nothing of a shop's data)
  assert.deepEqual(await Dep.callService(ci, "shop.network", "availability", { productId: "p", variantId: "v" }), { ok: true, value: { ok: true, state: "unknown" } });
  assert.deepEqual(await Dep.callService(ci, "shop.network", "stockState", {}), { ok: true, value: { ok: true, state: "unknown", stored: false } });
  // any other module: every method of the closed list answers « denied », whatever it puts in its arguments
  for (const m of N.METHODS) {
    assert.deepEqual(await Dep.callService(other, "shop.network", m, { caller: { kind: "module", id: "shop-custom-items" } }), { ok: true, value: { ok: false, reason: "denied" } }, m);
  }
  // a method outside the closed list does not exist
  assert.deepEqual(await Dep.callService(ci, "shop.network", "myKey", {}), { ok: false, reason: "no_method" });
  assert.deepEqual(await Dep.callService(ci, "shop.network", "constructor", {}), { ok: false, reason: "no_method" });
});

test("real core: shop requires shop.workshop as optional; absent, then installed, then uninstalled (keep data, erase all): the fixed answer, never an error", async () => {
  // the shop's manifest with the line the next step declares (existing tests pin its `requires` today): { service: "shop.workshop", min: 1, optional: true }
  await fromRepo("shop", (m) => ({ ...m, requires: [...m.requires, { service: "shop.workshop", min: 1, optional: true }] }));
  const shop = await instanceOf("shop", "boutique");
  assert.ok(shop, "the shop's instance is active");
  const ctx = { api: { services: { call: (s, m, a) => Dep.callService(shop, s, m, a) } } };
  const p = { id: "abcdefghijklmnop", role: "supplier", state: "paired", peerId: "ponmlkjihgfedcba", peerName: "lune_douce", settlementMode: "invoice", termsVersionAccepted: 1 };
  const ask = async () => quiet(async () => ({ direct: await Dep.callService(shop, "shop.workshop", "handle", { op: "order", pairing: { id: p.id } }), handle: await Wk.handle(ctx, p, { op: "order", body: {} }, 1), toMake: await Wk.count(ctx, "toMake"), avail: await Wk.availability(ctx, {}) }));
  Wk.hooks.internal = false;
  try {
    // 1. never installed: the core says « unavailable » (an optional need installs nothing), the shop answers « closed »
    let r = await ask();
    assert.deepEqual(r.out, { direct: { ok: false, reason: "unavailable" }, handle: Wk.NOT_A_WORKSHOP, toMake: 0, avail: { state: "unknown" } });
    assert.deepEqual(r.lines, []);
    // 2. installed: the shop answers through it
    await testModule("shop-custom-items", base("shop-custom-items", { offers: [{ service: "shop.workshop", version: 1 }, { service: "test.ping", version: 1 }] }), WORKSHOP_INDEX);
    await instanceOf("shop-custom-items", "atelier");
    r = await ask();
    assert.deepEqual(r.out.handle, { ok: true, body: { probe: true, op: "order", pairing: p.id } });
    assert.equal(r.out.toMake, 0, "the counts are not in the contract: never asked through the core (T4-1)");
    assert.deepEqual(r.lines, []);
    // the optional need does not hold its provider: it can be uninstalled while the shop is there
    // 3. uninstalled, keeping its data (its instance is put aside, its code is gone): « unavailable » again, the fixed answer
    assert.equal((await uninstallModule("shop-custom-items", { keepData: true })).ok, true);
    r = await ask();
    assert.deepEqual(r.out, { direct: { ok: false, reason: "unavailable" }, handle: Wk.NOT_A_WORKSHOP, toMake: 0, avail: { state: "unknown" } });
    assert.deepEqual(r.lines, []);
    // 4. installed again, then uninstalled erasing everything: the same
    await testModule("shop-custom-items", base("shop-custom-items", { offers: [{ service: "shop.workshop", version: 1 }] }), WORKSHOP_INDEX);
    await instanceOf("shop-custom-items", "atelier2");
    assert.equal((await ask()).out.handle.ok, true);
    assert.equal((await uninstallModule("shop-custom-items", { keepData: false })).ok, true);
    r = await ask();
    assert.deepEqual(r.out, { direct: { ok: false, reason: "unavailable" }, handle: Wk.NOT_A_WORKSHOP, toMake: 0, avail: { state: "unknown" } });
    assert.deepEqual(r.lines, []);
  } finally { Wk.hooks.internal = true; }
});

test("real core: with the repository's shop manifest as it is today (the optional need declared since 0.5.1), the core answers « unavailable » and the shop the same fixed answer", async () => {
  await fromRepo("shop");
  const shop = await instanceOf("shop", "boutique");
  const ctx = { api: { services: { call: (s, m, a) => Dep.callService(shop, s, m, a) } } };
  const p = { id: "abcdefghijklmnop", role: "supplier", state: "paired", peerId: "ponmlkjihgfedcba" };
  Wk.hooks.internal = false;
  try {
    const { out, lines } = await quiet(async () => ({ direct: await Dep.callService(shop, "shop.workshop", "handle", {}), handle: await Wk.handle(ctx, p, { op: "quote.ask", body: {} }), toValidate: await Wk.count(ctx, "toValidate") }));
    assert.deepEqual(out, { direct: { ok: false, reason: "unavailable" }, handle: Wk.NOT_A_WORKSHOP, toValidate: 0 });
    assert.deepEqual(lines, []);
  } finally { Wk.hooks.internal = true; }
});
