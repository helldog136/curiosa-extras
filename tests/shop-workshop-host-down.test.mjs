// T-088 lot T4-2: `host` is replaceable, and a host that does not answer gives a CLEAN refusal, never an exception, at every place a workshop file calls it.
// The workshop files are copied, unchanged, into a folder of their own with workshop.lib.mjs and a stand-in `host.mjs` (what lot T4 does with a client of the
// service shop.network). Only settlement.mjs is read from the shop (it moves with them in lot T4). The stand-in passes every call to the shop's real host,
// except the ones a test makes fail with the answer of the core: « unavailable », « failed » or « denied ».
//  1. Per call site: every `host.<method>(` of the workshop files is listed here with the test that makes it fail (a new call site without a test fails).
//  2. Everything down, for each of the three answers: each entry point refuses cleanly and changes nothing it should not.
//  3. Per method: only that method down (and, for a method called twice, its second call), at each place it is called.
// Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { world, buy, sync, latest, shop, run as runShop, NO, EN } from "./helpers/netWorld.mjs";
import { makeTempDir } from "./helpers/tmp.mjs";

const SHOP = fileURLToPath(new URL("../modules/shop/", import.meta.url));
const H = await import("../modules/shop/host.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const Pair = await import("../modules/shop/pairing.mjs");

/** The files lot T4 moves, and the tools file (the same list as shop-workshop-imports.test.mjs). */
const FILES = ["netcatalog.workshop.mjs", "netorder.workshop.mjs", "netdesign.workshop.mjs", "netorderadmin.workshop.mjs", "designadmin.workshop.mjs", "supplieradmin.mjs", "workshop.internal.mjs", "workshop.lib.mjs"];
const REASONS = ["unavailable", "failed", "denied"];

// ── The copies and the stand-in host ─────────────────────────────────────────────────────────────────────────
const STATE = (globalThis[Symbol.for("t42.host")] = { plan: {}, all: false, reason: "unavailable", calls: [] });
const dir = makeTempDir("t42-host-down-");
for (const f of FILES) {
  const text = fs.readFileSync(path.join(SHOP, f), "utf8").replaceAll("import(`./settlement.mjs${v}`)", `import(${JSON.stringify(pathToFileURL(path.join(SHOP, "settlement.mjs")).href)})`);
  fs.writeFileSync(path.join(dir, f), text);
}
fs.writeFileSync(path.join(dir, "host.mjs"), `
const real = (await import(${JSON.stringify(pathToFileURL(path.join(SHOP, "host.mjs")).href)})).host;
const S = globalThis[Symbol.for("t42.host")];
const stepOf = (m) => (Array.isArray(S.plan[m]) && S.plan[m].length ? S.plan[m].shift() : S.all || S.plan[m] === "down" ? "down" : "up");
export const host = Object.freeze(Object.fromEntries(Object.keys(real).map((m) => [m, async (ctx, args) => {
  S.calls.push(m);
  const step = stepOf(m);
  if (step === "down") return { ok: false, reason: S.reason };
  const r = await real[m](ctx, args);
  return typeof step === "function" ? step(r) : r;
}])));
`);
const X = {};
for (const [k, f] of [["cat", "netcatalog.workshop.mjs"], ["no", "netorder.workshop.mjs"], ["nd", "netdesign.workshop.mjs"], ["noa", "netorderadmin.workshop.mjs"], ["da", "designadmin.workshop.mjs"], ["sa", "supplieradmin.mjs"], ["wi", "workshop.internal.mjs"]]) X[k] = await import(pathToFileURL(path.join(dir, f)).href);

/** Run `fn` with the host as said: `all` (every method down), `plan` (per method: "down", or a list of steps per call: "up", "down", or a function of the real answer). */
async function withHost({ all = false, plan = {}, reason = "unavailable" } = {}, fn) {
  Object.assign(STATE, { all, reason, calls: [], plan: Object.fromEntries(Object.entries(plan).map(([m, p]) => [m, Array.isArray(p) ? [...p] : p])) });
  try { return await fn(); } finally { Object.assign(STATE, { all: false, plan: {}, reason: "unavailable" }); await NO.settle(); }
}
const view = async (w) => H.pairingView(await Pair.getPairing(w.S.ctx, w.s));
const rowOf = async (ctx, id) => (await ctx.api.store.get(id))?.data;
const count = (ctx, c) => ctx.api.store.dump(c).length;
const fail = (key) => ({ error: EN[key] });
/** The messages the shop that sells would send to `route`, kept here instead (they never reach the workshop). → [envelope] */
async function captured(w, route, fn) {
  const real = w.C.ctx.api.net.request, got = [];
  w.C.ctx.api.net.request = async (o) => { if (new URL(o.url).pathname.endsWith(`/net/${route}`)) { got.push(o.body); return { ok: false, error: "network" }; } return real(o); };
  try { await fn(); } finally { w.C.ctx.api.net.request = real; }
  return got;
}
/** A world with ONE order that arrived at the workshop (state « requested »), through the shop's own code. */
async function withOrder() { const w = await world(); await buy(w); await sync(w); return { w, x: await latest(w.S, "workshop") }; }
/** A world with one order message for the workshop that the workshop has not read yet. → { w, env } */
async function orderMessage() {
  const w = await world();
  const [env] = await captured(w, "order", async () => { await buy(w); await NO.settle(); await NO.flush(w.C.ctx); await NO.settle(); });
  assert.equal(env?.op, "order");
  return { w, env: { op: "order", body: env.body } };
}
/** A world where the shop that sells sent its design again (a new placement): the message, not read by the workshop. → { w, body } */
async function designMessage() {
  const w = await world();
  assert.ok((await runShop(w.C, "designPlace", { id: w.cid, position: "left", size: "small" })).ok);
  const [env] = await captured(w, "design", async () => { assert.ok((await runShop(w.C, "designSubmit", { id: w.cid, note: "Logo on the left" })).ok); await NO.settle(); await NO.flush(w.C.ctx); await NO.settle(); });
  assert.equal(env?.op, "design.submit");
  return { w, body: env.body };
}
/** A world with a design WAITING for the workshop's answer. → { w, d } */
async function pendingDesign() {
  const w = await world();
  assert.ok((await runShop(w.C, "designPlace", { id: w.cid, position: "left", size: "small" })).ok);
  assert.ok((await runShop(w.C, "designSubmit", { id: w.cid, note: "Logo on the left" })).ok);
  await sync(w);
  const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop" && y.state === "pending");
  assert.ok(d);
  return { w, d };
}
const UNAVAILABLE = { ok: false, code: "unavailable" };

// ── The call sites: every `host.<method>(` of the workshop files, and the scenario below that makes it fail ─────
const SITES = {
  "netcatalog.workshop.mjs": { offerList: ["catalog"], offerRead: ["quote"], quoteCount: ["quote"], shipping: ["quote"], settings: ["quote", "consumeQuote"], signQuote: ["quote"] },
  "netorder.workshop.mjs": { fetchArtwork: ["accept"], settings: ["order", "retention"], offerRead: ["order"], ticket: ["order"], notifyOwner: ["order"], send: ["move", "erase"], flush: ["move", "erase", "retention"], pairingRead: ["production", "accept"], ticketErase: ["erase"] },
  "netdesign.workshop.mjs": { offerRead: ["submit", "answer", "order"], ticket: ["submit"], notifyOwner: ["submit"], send: ["answer"], flush: ["answer"] },
  "netorderadmin.workshop.mjs": { pairingRead: ["screens"], pairingList: ["screens"] },
  "designadmin.workshop.mjs": { pairingList: ["designScreens"], offerRead: ["designScreens"], ticketRef: ["designScreens"] },
  "supplieradmin.mjs": { offerRead: ["workshopScreens"], offerWrite: ["workshopScreens"], shopState: ["workshopScreens"], pairingList: ["workshopScreens"], offerList: ["workshopScreens"], offerCandidates: ["workshopScreens", "workshopScreens"] },
  "workshop.internal.mjs": {},
};
const SCENARIOS = new Set(["catalog", "quote", "consumeQuote", "accept", "order", "retention", "move", "erase", "production", "submit", "answer", "screens", "designScreens", "workshopScreens"]);

test("T4-2 call sites: every place a workshop file calls the host is listed with the test that makes it fail; the methods it never calls are the three said", () => {
  const used = new Set();
  for (const f of FILES.filter((x) => x !== "workshop.lib.mjs")) {
    const text = fs.readFileSync(path.join(SHOP, f), "utf8");
    const counts = {};
    for (const m of text.matchAll(/\bhost\.(\w+)\(/g)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
    assert.deepEqual(counts, Object.fromEntries(Object.entries(SITES[f]).map(([m, s]) => [m, s.length])), `${f}: the call sites of the host`);
    for (const [m, list] of Object.entries(SITES[f])) { used.add(m); for (const s of list) assert.ok(SCENARIOS.has(s), s); }
  }
  assert.deepEqual(H.METHODS.filter((m) => !used.has(m)).sort(), ["availability", "exportWorkshopData", "stockState"]);
  assert.ok(fs.readFileSync(path.join(dir, "netorder.workshop.mjs"), "utf8").includes("./host.mjs"), "the copies read the stand-in host");
});

// ── 2. Everything down, for each answer of the core ──────────────────────────────────────────────────────────
for (const reason of REASONS) {
  test(`T4-2 host down (« ${reason} »): every entry point of the workshop refuses cleanly, nothing changes`, async () => {
    const down = (fn) => withHost({ all: true, reason }, fn);
    // the signed messages: the fixed answer « unavailable », nothing kept
    {
      const w = await world();
      const p = await view(w);
      const quotes = count(w.S.ctx, "netQuotes");
      assert.deepEqual(await down(async () => X.cat.onCatalog(w.S.ctx, p, { op: "catalog.list", body: { cursor: 0 } })), UNAVAILABLE);
      assert.deepEqual(await down(async () => X.cat.onQuote(w.S.ctx, p, { op: "quote.ask", body: { productId: w.steps.pid, variantId: "v1" } })), UNAVAILABLE);
      assert.deepEqual(await down(async () => X.wi.provider.handle(w.S.ctx, { op: "catalog.list", pairing: p, body: { cursor: 0 } })), UNAVAILABLE, "through the internal provider");
      assert.equal(count(w.S.ctx, "netQuotes"), quotes, "no quote kept");
      // the screens are drawn without what the host would give; the actions say the shop does not answer
      const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop");
      const section = await down(async () => X.da.workshopSection(w.S.ctx));
      assert.ok(Array.isArray(section) && section.length === 2, "the section of designs, without the other shop's name");
      const page = await down(async () => X.da.workshopPage(w.S.ctx, d._row));
      assert.ok(Array.isArray(page) && page.some((b) => b.type === "heading"), "the page of a design");
      assert.ok(!page.some((b) => b.type === "links" && b.items.some((i) => String(i.href).startsWith("?ticket="))), "no link to the messages");
      assert.deepEqual(await down(async () => X.sa.productDialog(w.S.ctx, w.steps.pid)), [{ type: "banner", tone: "warning", text: EN.notFound }]);
      assert.deepEqual(await down(async () => X.sa.actions.saveSupplierProduct(w.S.ctx, { id: w.steps.pid, offered: "on", zone: "10, 10, 80, 80" })), fail("saveFailed"));
      const bare = shop("camille", "camille.example.test", { workshop: true });
      const blocks = await down(async () => X.sa.workshopBlocks(bare.ctx, { workshop: "1" }));
      assert.equal(blocks.find((b) => b.action === "saveWorkshop").fields.find((f) => f.name === "vatStatus").value, "", "no VAT answer read: none chosen");
    }
    // an order message: « unavailable », no order kept, the quote not used
    {
      const { w, env } = await orderMessage();
      const p = await view(w);
      const before = count(w.S.ctx, "netOrders"), used = w.S.ctx.api.store.dump("netQuotes").filter((r) => r.data.usedAt).length;
      assert.deepEqual(await down(async () => X.no.onOrder(w.S.ctx, p, env, Date.now())), UNAVAILABLE);
      assert.equal(count(w.S.ctx, "netOrders"), before);
      assert.equal(w.S.ctx.api.store.dump("netQuotes").filter((r) => r.data.usedAt).length, used);
    }
    // a design message: « unavailable », nothing kept
    {
      const { w, body } = await designMessage();
      const designs = JSON.stringify(w.S.ctx.api.store.dump("designs"));
      assert.deepEqual(await down(async () => X.nd.onSubmit(w.S.ctx, await view(w), body, Date.now())), UNAVAILABLE);
      assert.equal(JSON.stringify(w.S.ctx.api.store.dump("designs")), designs);
    }
    // the person's actions on an order: refused, the order as it was
    {
      const { w, x } = await withOrder();
      const row = JSON.stringify(await rowOf(w.S.ctx, x._row));
      assert.deepEqual(await down(async () => X.no.accept(w.S.ctx, x)), { ok: false, reason: "unavailable" });
      assert.deepEqual(await down(async () => X.no.refuse(w.S.ctx, x, { reason: "capacity", ideas: "A smaller size" })), { ok: false, reason: "unavailable" });
      for (const name of ["netOrderAccept", "netOrderRefuse"]) assert.deepEqual(await down(async () => X.noa.actions[name](w.S.ctx, { id: x._row, reason: "capacity", ideas: "A smaller size" })), fail("netErrShopDown"), name);
      assert.equal(JSON.stringify(await rowOf(w.S.ctx, x._row)), row, "nothing changed");
      assert.deepEqual(await down(async () => X.no.runRetention(w.S.ctx)), { erased: 0 });
      assert.deepEqual(await down(async () => X.wi.provider.retention(w.S.ctx, {})), { ok: true });
      // accepted: shipped and delivered refused
      assert.equal((await X.no.accept(w.S.ctx, x)).ok, true, "accepted with the host up");
      const y = await latest(w.S, "workshop");
      const accepted = JSON.stringify(await rowOf(w.S.ctx, y._row));
      for (const name of ["netOrderShip", "netOrderDeliver"]) assert.deepEqual(await down(async () => X.noa.actions[name](w.S.ctx, { id: y._row, tracking: "TRK-1" })), fail("netErrShopDown"), name);
      assert.equal(JSON.stringify(await rowOf(w.S.ctx, y._row)), accepted, "still accepted, nothing sent");
      // an erasure asked by the shop that sold: the details go (never undone), the answer is given, nothing throws
      const r = await down(async () => X.no.onEraseRequest(w.S.ctx, H.pairingView(await Pair.getPairing(w.S.ctx, w.s)), { op: "erase.request", body: { netOrderId: y.id } }, Date.now()));
      assert.deepEqual(r, { ok: true, body: { netOrderId: y.id, erased: true } });
    }
    // the person's answer to a design: refused, the design still waits
    {
      const { w, d } = await pendingDesign();
      const row = JSON.stringify(await rowOf(w.S.ctx, d._row));
      assert.deepEqual(await down(async () => X.nd.answer(w.S.ctx, d, { result: "validated" })), { ok: false, reason: "unavailable" });
      assert.deepEqual(await down(async () => X.nd.answer(w.S.ctx, d, { result: "refused", reason: "capacity", ideas: "Another size" })), { ok: false, reason: "unavailable" });
      assert.deepEqual(await down(async () => X.nd.actions.designAnswer(w.S.ctx, { id: d._row, result: "validated" })), fail("netErrShopDown"));
      assert.equal(JSON.stringify(await rowOf(w.S.ctx, d._row)), row);
    }
  });
}

// ── 3. One method down, at each place it is called ───────────────────────────────────────────────────────────
test("T4-2 one method down — catalogue and quotes (netcatalog.workshop.mjs): offerList, offerRead, quoteCount, shipping, settings, signQuote", async () => {
  const w = await world();
  const p = await view(w);
  assert.deepEqual(await withHost({ plan: { offerList: "down" } }, async () => X.cat.onCatalog(w.S.ctx, p, { op: "catalog.list", body: { cursor: 0 } })), UNAVAILABLE);
  assert.equal((await withHost({}, async () => X.cat.onCatalog(w.S.ctx, p, { op: "catalog.list", body: { cursor: 0 } }))).ok, true, "up: the page");
  const ask = { op: "quote.ask", body: { productId: w.steps.pid, variantId: "v1" } };
  for (const m of ["offerRead", "quoteCount", "shipping", "settings", "signQuote"]) {
    const quotes = count(w.S.ctx, "netQuotes");
    assert.deepEqual(await withHost({ plan: { [m]: "down" } }, async () => X.cat.onQuote(w.S.ctx, p, ask)), UNAVAILABLE, m);
    assert.equal(count(w.S.ctx, "netQuotes"), quotes, `${m}: no quote kept`);
  }
  const q = await withHost({}, async () => X.cat.onQuote(w.S.ctx, p, ask));
  assert.equal(q.ok, true, "up: a signed quote");
  const { sig, ...quote } = q.body.quote;
  assert.deepEqual(await withHost({ plan: { settings: "down" } }, async () => X.cat.consumeQuote(w.S.ctx, p.id, quote)), { ok: false, reason: "unavailable" });
  assert.equal(w.S.ctx.api.store.dump("netQuotes").find((r) => r.key === quote.quoteId)?.data.usedAt ?? null, null, "the quote is not used");
  assert.equal((await withHost({}, async () => X.cat.consumeQuote(w.S.ctx, p.id, quote, Date.now(), { mark: false }))).ok, true, "up: the same quote holds");
});

test("T4-2 one method down — an order arrives (netorder.workshop.mjs onOrder, netdesign.workshop.mjs designFor, netcatalog.workshop.mjs consumeQuote)", async () => {
  // each call before the order is kept: « unavailable », nothing kept; settings is asked three times (the currency, the quote read, the quote used),
  // offerRead twice (the product, the design's print zone)
  for (const plan of [{ settings: ["down"] }, { settings: ["up", "down"] }, { settings: ["up", "up", "down"] }, { offerRead: ["down"] }, { offerRead: ["up", "down"] }]) {
    const { w, env } = await orderMessage();
    const before = count(w.S.ctx, "netOrders");
    assert.deepEqual(await withHost({ plan }, async () => X.no.onOrder(w.S.ctx, await view(w), env, Date.now())), UNAVAILABLE, JSON.stringify(plan));
    assert.equal(count(w.S.ctx, "netOrders"), before, `${JSON.stringify(plan)}: no order kept`);
    assert.ok(!w.S.ctx.api.store.dump("netQuotes").some((r) => r.data.usedAt), `${JSON.stringify(plan)}: the quote is not used`);
    assert.ok(!JSON.stringify(w.S.ctx.calls.log).includes("refused_design"), "never read as a design that changed");
  }
  // after the order is kept: the ticket and the e-mail to the owner are left out, the order is taken
  for (const m of ["ticket", "notifyOwner"]) {
    const { w, env } = await orderMessage();
    const r = await withHost({ plan: { [m]: "down" } }, async () => X.no.onOrder(w.S.ctx, await view(w), env, Date.now()));
    assert.deepEqual([r.ok, r.body?.state], [true, "requested"], m);
  }
});

test("T4-2 one method down — accept, refuse, ship, deliver (netorder.workshop.mjs move, settleReady, designState, artworkAgain, production)", async () => {
  // accept: the pairing, the design's print zone, the visual, the message: each refused, the order as it was; the outbox pass: the order is accepted
  for (const [plan, reason] of [[{ pairingRead: "down" }, "unavailable"], [{ offerRead: "down" }, "unavailable"], [{ fetchArtwork: "down" }, "artwork"], [{ send: "down" }, "unavailable"]]) {
    const { w, x } = await withOrder();
    const row = JSON.stringify(await rowOf(w.S.ctx, x._row));
    assert.deepEqual(await withHost({ plan }, async () => X.no.accept(w.S.ctx, x)), { ok: false, reason }, JSON.stringify(plan));
    assert.equal(JSON.stringify(await rowOf(w.S.ctx, x._row)), row, `${JSON.stringify(plan)}: the order as it was`);
    assert.equal((await withHost({}, async () => X.no.accept(w.S.ctx, x))).ok, true, "then, the host up: accepted");
  }
  {
    const { w, x } = await withOrder();
    assert.equal((await withHost({ plan: { flush: "down" } }, async () => X.no.accept(w.S.ctx, x))).ok, true, "flush down: the message waits in the outbox");
    await sync(w);
    assert.equal((await latest(w.C, "client")).state, "accepted", "and leaves at the next pass");
  }
  // refuse: the message
  {
    const { w, x } = await withOrder();
    const row = JSON.stringify(await rowOf(w.S.ctx, x._row));
    assert.deepEqual(await withHost({ plan: { send: "down" } }, async () => X.no.refuse(w.S.ctx, x, { reason: "capacity", ideas: "A smaller size" })), { ok: false, reason: "unavailable" });
    assert.equal(JSON.stringify(await rowOf(w.S.ctx, x._row)), row);
  }
  // shipped, delivered: the message
  {
    const { w, x } = await withOrder();
    assert.equal((await X.no.accept(w.S.ctx, x)).ok, true);
    const y = await latest(w.S, "workshop");
    const row = JSON.stringify(await rowOf(w.S.ctx, y._row));
    assert.deepEqual(await withHost({ plan: { send: "down" } }, async () => X.no.ship(w.S.ctx, y, { tracking: "TRK-1" })), { ok: false, reason: "unavailable" });
    assert.deepEqual(await withHost({ plan: { send: "down" } }, async () => X.no.deliver(w.S.ctx, y)), { ok: false, reason: "unavailable" });
    assert.equal(JSON.stringify(await rowOf(w.S.ctx, y._row)), row);
  }
});

test("T4-2 one method down — an order accepted before its settlement opened: the pairing is read (production), and the screens say the shop does not answer", async () => {
  const { w, x } = await withOrder();
  const { _row, settlement, ...rest } = await X.no.getNetOrder(w.S.ctx, "workshop", x.pairing, x.id);
  await w.S.ctx.api.store.update(x._row, { ...rest, state: "accepted" });
  const y = await X.no.getNetOrder(w.S.ctx, "workshop", x.pairing, x.id);
  assert.equal(await withHost({ plan: { pairingRead: "down" } }, async () => X.no.productionAllowed(w.S.ctx, y)), false, "nothing is made while the pairing cannot be read");
  assert.equal(await withHost({ plan: { pairingRead: "down" } }, async () => X.no.productionOf(w.S.ctx, y)), "unavailable");
  assert.deepEqual(await withHost({ plan: { pairingRead: "down" } }, async () => X.no.ship(w.S.ctx, y)), { ok: false, reason: "unavailable" });
  assert.deepEqual(await withHost({ plan: { pairingRead: "down" } }, async () => X.noa.openDialog(w.S.ctx, y._row, new Map())), [{ type: "banner", tone: "warning", text: EN.netErrShopDown }]);
  assert.equal(await withHost({}, async () => X.no.productionAllowed(w.S.ctx, y)), true, "up: the way of settling « invoice » lets it be made");
});

test("T4-2 one method down — the reason a way of settling is not ready (netorderadmin.workshop.mjs blockedKey) reads the pairing a second time", async () => {
  const { w, x } = await withOrder();
  // the first read says a way of settling this workshop does not have (the order waits: « settle »), the second one does not answer
  const plan = { pairingRead: [(r) => ({ ...r, pairing: { ...r.pairing, settlementMode: "nothing" } }), "down"] };
  assert.deepEqual(await withHost({ plan }, async () => X.noa.actions.netOrderAccept(w.S.ctx, { id: x._row })), fail("netErrShopDown"));
  const plan2 = { pairingRead: [(r) => ({ ...r, pairing: { ...r.pairing, settlementMode: "nothing" } })] };
  assert.deepEqual(await withHost({ plan: plan2 }, async () => X.noa.actions.netOrderAccept(w.S.ctx, { id: x._row })), fail("netSettleBlocked"), "up: the reason in the person's words");
});

test("T4-2 one method down — the erasures (netorder.workshop.mjs eraseDelivery, runRetention): the details always go, nothing throws", async () => {
  for (const m of ["send", "ticketErase", "flush"]) {
    const { w, x } = await withOrder();
    const r = await withHost({ plan: { [m]: "down" } }, async () => X.no.onEraseRequest(w.S.ctx, H.pairingView(await Pair.getPairing(w.S.ctx, w.s)), { op: "erase.request", body: { netOrderId: x.id } }, Date.now()));
    assert.deepEqual(r, { ok: true, body: { netOrderId: x.id, erased: true } }, m);
    assert.equal((await X.no.getNetOrder(w.S.ctx, "workshop", x.pairing, x.id)).delivery.name, "", `${m}: the name is gone`);
  }
  for (const m of ["settings", "send", "ticketErase", "flush"]) {
    const { w, x } = await withOrder();
    const { _row, ...rest } = await X.no.getNetOrder(w.S.ctx, "workshop", x.pairing, x.id);
    await w.S.ctx.api.store.update(x._row, { ...rest, state: "refused", endedAt: Date.now() - 400 * 86_400_000 });
    const r = await withHost({ plan: { [m]: "down" } }, async () => X.no.runRetention(w.S.ctx));
    assert.deepEqual(r, { erased: m === "settings" ? 0 : 1 }, m);
  }
});

test("T4-2 one method down — a design arrives (netdesign.workshop.mjs onSubmit): offerRead, fetchArtwork; then ticket and notifyOwner are left out", async () => {
  for (const m of ["offerRead", "fetchArtwork"]) {
    const { w, body } = await designMessage();
    const designs = JSON.stringify(w.S.ctx.api.store.dump("designs"));
    assert.deepEqual(await withHost({ plan: { [m]: "down" } }, async () => X.nd.onSubmit(w.S.ctx, await view(w), body, Date.now())), UNAVAILABLE, m);
    assert.equal(JSON.stringify(w.S.ctx.api.store.dump("designs")), designs, `${m}: nothing kept`);
  }
  for (const m of ["ticket", "notifyOwner"]) {
    const { w, body } = await designMessage();
    const r = await withHost({ plan: { [m]: "down" } }, async () => X.nd.onSubmit(w.S.ctx, await view(w), body, Date.now()));
    assert.deepEqual([r.ok, r.body?.state], [true, "pending"], m);
  }
});

test("T4-2 one method down — the workshop answers a design (netdesign.workshop.mjs answer): offerRead, send refused and the design waits; flush: answered", async () => {
  for (const [m, values] of [["offerRead", { result: "validated" }], ["send", { result: "validated" }], ["send", { result: "change_requested", reason: "other", ideas: "Move it up" }]]) {
    const { w, d } = await pendingDesign();
    const row = JSON.stringify(await rowOf(w.S.ctx, d._row));
    assert.deepEqual(await withHost({ plan: { [m]: "down" } }, async () => X.nd.answer(w.S.ctx, d, values)), { ok: false, reason: "unavailable" }, m);
    assert.equal(JSON.stringify(await rowOf(w.S.ctx, d._row)), row, `${m}: the design still waits`);
    assert.equal((await withHost({}, async () => X.nd.answer(w.S.ctx, d, values))).ok, true, "then answered with the host up");
  }
  const { w, d } = await pendingDesign();
  assert.equal((await withHost({ plan: { flush: "down" } }, async () => X.nd.answer(w.S.ctx, d, { result: "validated" }))).ok, true);
});

test("T4-2 one method down — the workshop's screens (designadmin.workshop.mjs, supplieradmin.mjs): pairingList, offerRead, ticketRef, shopState, offerWrite", async () => {
  const w = await world();
  const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop");
  const up = await withHost({}, async () => X.da.workshopPage(w.S.ctx, d._row));
  for (const m of ["pairingList", "offerRead", "ticketRef"]) {
    const page = await withHost({ plan: { [m]: "down" } }, async () => X.da.workshopPage(w.S.ctx, d._row));
    assert.ok(Array.isArray(page) && page.length >= up.length - 1, `${m}: the page is drawn`);
  }
  assert.ok((await withHost({ plan: { pairingList: "down" } }, async () => X.da.workshopSection(w.S.ctx))).length === 2);
  assert.deepEqual(await withHost({ plan: { offerRead: "down" } }, async () => X.sa.productDialog(w.S.ctx, w.steps.pid)), [{ type: "banner", tone: "warning", text: EN.notFound }]);
  assert.equal((await withHost({}, async () => X.sa.productDialog(w.S.ctx, w.steps.pid)))[0].action, "saveSupplierProduct", "up: the window");
  assert.deepEqual(await withHost({ plan: { offerWrite: "down" } }, async () => X.sa.actions.saveSupplierProduct(w.S.ctx, { id: w.steps.pid, offered: "on", zone: "10, 10, 80, 80" })), fail("saveFailed"));
  const bare = shop("camille", "camille.example.test", { workshop: true });
  const vat = async (plan) => (await withHost({ plan }, async () => X.sa.workshopBlocks(bare.ctx, { workshop: "1" }))).find((b) => b.action === "saveWorkshop").fields.find((f) => f.name === "vatStatus").value;
  assert.equal(await vat({ shopState: "down" }), "");
  assert.equal(await vat({ shopState: [(r) => ({ ...r, vatStatus: "charged" })] }), "charged", "up: the shop's VAT answer");
});

test("T4-3 one method down — the tab Workshop (supplieradmin.mjs, netorderadmin.workshop.mjs): pairingList, offerList, offerCandidates; the tab is drawn, never an exception", async () => {
  const w = await world();
  const tab = (blocks) => blocks.filter((b) => b.tab === "workshop");
  const make = (blocks) => blocks.filter((b) => b.type === "table" && b.columns.includes(EN.netColOrder));
  const up = await withHost({}, async () => X.sa.workshopBlocks(w.S.ctx, {}));
  const offered = (blocks) => tab(blocks).some((b) => b.type === "heading" && b.text === EN.workshopOffersTitle);
  const addLink = (blocks) => blocks.some((b) => b.type === "links" && b.items.some((i) => i.href === "?tab=workshop&offer=1"));
  assert.ok(offered(up), "up: the products offered");
  assert.equal(make(up).length, 1, "up: the orders to make");
  // pairingList down and nothing to show yet: the pairing is not seen, so no empty table is drawn
  assert.deepEqual(make(await withHost({ plan: { pairingList: "down" } }, async () => X.sa.workshopBlocks(w.S.ctx, {}))), [], "pairingList down, no order: no table");
  await buy(w); await sync(w);
  // the shops' names are read through pairingList: down, the tables are drawn with an empty shop column
  const noNames = await withHost({ plan: { pairingList: "down" } }, async () => X.sa.workshopBlocks(w.S.ctx, {}));
  assert.equal(tab(noNames).length > 0 && make(noNames).length, 1, "pairingList down: the tab and its table are still drawn");
  assert.ok(make(noNames)[0].rows.every((r) => r[1] === ""), "no shop name read: the column stays empty");
  assert.equal((await withHost({ plan: { pairingList: "down" } }, async () => X.noa.ordersToMake(w.S.ctx))).filter((b) => b.type === "table").length, 1, "the orders to make alone: the table, no throw");
  // no pairing seen and no order: nothing is drawn (the host that does not answer says nothing)
  const bare = shop("camille", "camille.example.test", { workshop: true });
  const none = await withHost({ all: true, reason: "unavailable" }, async () => X.sa.workshopBlocks(bare.ctx, {}));
  assert.deepEqual(make(none), [], "host down, no order: no table");
  // the offer list: a host that does not answer gives no offered products and no way to add one; the card stays
  const noList = await withHost({ plan: { offerList: "down" } }, async () => X.sa.workshopBlocks(w.S.ctx, {}));
  assert.ok(noList.some((b) => b.type === "connection") && !offered(noList), "offerList down: the card, no table of products offered");
  const noCandidates = await withHost({ plan: { offerCandidates: "down" } }, async () => X.sa.workshopBlocks(w.S.ctx, {}));
  assert.ok(noCandidates.some((b) => b.type === "connection") && offered(noCandidates) && !addLink(noCandidates), "offerCandidates down: the products offered, no way to add one");
  assert.deepEqual(await withHost({ plan: { offerCandidates: "down" } }, async () => X.sa.offerPage(w.S.ctx)).then((b) => b.find((x) => x.type === "table").rows), [], "the page of the candidates: none read, none shown");
});

test("T4-2 suspended pairing (Colette N-T4-3): the visual is not read, nothing leaves, the order is not refused for a « changed » visual", async () => {
  const { w, x } = await withOrder();
  await Pair.suspendPairing(w.S.ctx, w.s, true);
  const p = await Pair.getPairing(w.S.ctx, w.s);
  assert.equal(p.state, "suspended");
  const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop" && y.id === x.designId);
  const sent = w.net.sent.length;
  assert.deepEqual(await H.host.fetchArtwork(w.S.ctx, { pairingId: w.s, path: d.artwork.path, token: x.artToken, expiresAt: x.artExpiresAt, now: Date.now() }), { ok: false, reason: "unavailable" });
  assert.equal(await X.no.artworkAgain(w.S.ctx, x), "unavailable");
  assert.equal(w.net.sent.filter((m) => m.url.includes("/net/artwork") || m.url.includes("/uploads/")).length, w.net.sent.slice(0, sent).filter((m) => m.url.includes("/net/artwork") || m.url.includes("/uploads/")).length, "no request for the visual");
  const r = await X.no.accept(w.S.ctx, x);
  assert.equal(r.ok, false);
  assert.notEqual(r.reason, "designFile", "never refused as a changed visual");
  assert.equal((await X.no.getNetOrder(w.S.ctx, "workshop", x.pairing, x.id)).state, "requested", "it still waits");
});
