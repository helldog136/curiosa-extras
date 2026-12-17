// T-088 lot T2: the switch of the workshop side (workshop.mjs) and the contract `shop.workshop` v1 the shop requires as OPTIONAL.
//  1. With the internal provider (until lot T4), the routes and the dashboard answer as before (the whole suite, and the byte-for-byte transcript, say so too).
//  2. WITHOUT a provider (shop-custom-items not installed: the core answers `unavailable`), every workshop message gets the FIXED answer « closed », `net/terms`
//     « not offered », the counts 0: never an error, never a journal line of error, never a console line, the pairing is not counted against, and the shop
//     still answers as a shop that sells. Also after a provider was there and went (uninstalled): the core has only these two states (installed / not).
//  3. A provider through the core: what it is given (no key, no address) and how its answer is read (fixed codes only).
// The provider through the core is simulated on the fake context (the core's test kit answers `unavailable` for a service nobody offers). Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { world, buy, sync, latest, ROUTES, def, NO, Pair } from "./helpers/netWorld.mjs";

const Cat = await import("../modules/shop/netcatalog.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const Wk = await import("../modules/shop/workshop.mjs");
const Internal = await import("../modules/shop/workshop.internal.mjs");

/** Run `fn` with the shop looking for its workshop through the core (as after lot T4), the console caught. → { out, lines } */
async function withoutInternal(fn) {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  Wk.hooks.internal = false;
  try { return { out: await fn(), lines }; } finally { Wk.hooks.internal = true; Object.assign(console, keep); }
}
/** The shop's services now include a provider of "shop.workshop" (as when shop-custom-items is installed). → unplug (uninstalled). */
function plugWorkshop(ctx, methods) {
  const svc = ctx.api.services, call = svc.call.bind(svc);
  let on = true;
  svc.call = async (service, method, args, opts) => {
    if (service !== Wk.SERVICE || !on) return call(service, method, args, opts);
    ctx.calls.services.push([service, method, args]);
    if (typeof methods[method] !== "function") return { ok: false, reason: "no_method" };
    try { return { ok: true, value: await methods[method](args) }; } catch { return { ok: false, reason: "failed" }; }
  };
  return () => { on = false; };
}
/** The internal provider behind the core's door: what shop-custom-items will be. Since T4-1 it takes the same arguments as through the core (no key, no address). */
const asService = (ctx) => ({
  handle: async (args) => Internal.provider.handle(ctx, args),
  terms: () => Internal.provider.terms(ctx),
  availability: () => Internal.provider.availability(),
});
const errorLines = (ctx, from) => ctx.calls.log.slice(from).filter((l) => l.level === "error" || /error|fail/i.test(l.action ?? ""));
const terms = (s) => ROUTES["net/terms"](new Request(`https://${s.host}/m/${s.key}/net/terms`, { headers: { "x-forwarded-for": "203.0.113.9" } }), s.ctx);

// ── The contract ──────────────────────────────────────────────────────────────────────────────────────────────
test("contract shop.workshop v1: its ops, its fixed refusals, its counts, and the fixed answer « this shop is not a workshop »", () => {
  assert.equal(Wk.SERVICE, "shop.workshop");
  assert.equal(Wk.VERSION, 1);
  assert.deepEqual([...Wk.OPS], ["catalog.list", "quote.ask", "order", "design.submit", "design.withdraw", "erase.request"]);
  assert.deepEqual([...Wk.CODES], ["refused", "closed", "unavailable", "limit", "design"]);
  assert.deepEqual([...Wk.COUNTS], ["toMake", "toValidate"]);
  assert.deepEqual(Wk.NOT_A_WORKSHOP, { ok: false, code: "closed" });
  assert.ok(Object.isFrozen(Wk.NOT_A_WORKSHOP) && Object.isFrozen(Wk.OPS));
  assert.deepEqual(Object.keys(Internal.provider), ["handle", "terms", "availability", "orderRef", "orderRefs", "designRef", "retention", "customErase", "answerDropped"]);
  assert.deepEqual(Object.keys(Internal.tasks), [...Wk.COUNTS], "the dashboard counts: inside the shop, not in the contract (T4-1)");
  assert.equal(Wk.hooks.internal, true, "until lot T4 the provider is inside the shop");
});

test("switch: the routes hand ONLY the workshop's ops to it; the ops of the shop that sells go where they went", async () => {
  const seen = [];
  const client = async (ctx, p, env) => { seen.push(env.op); return { ok: true, body: { client: true } }; };
  const h = Wk.split(client);
  const ctx = fakeCtx({ key: "shop" });
  for (const op of ["order.answer", "order.state", "order.settle", "erase.receipt", "design.answer"]) assert.deepEqual(await h(ctx, { role: "client" }, { op }), { ok: true, body: { client: true } });
  assert.deepEqual(seen, ["order.answer", "order.state", "order.settle", "erase.receipt", "design.answer"]);
  // a workshop op on a pairing where this shop is not the workshop: the broken rule of every handler, with or without a provider
  for (const op of Wk.OPS) assert.deepEqual(await h(ctx, { role: "client" }, { op, body: {} }), { ok: false, code: "refused", abuse: true }, op);
  assert.deepEqual(seen.length, 5, "never given to the shop that sells");
});

test("switch with the internal provider: the dashboard counts are the workshop's own", async () => {
  const w = await world();
  await buy(w);
  await sync(w);
  assert.equal(await def.dashboard.tasks["net-accept"](w.S.ctx), await NO.toMakeCount(w.S.ctx));
  assert.equal(await def.dashboard.tasks["net-accept"](w.S.ctx), 1, "one order to accept");
  assert.equal(await def.dashboard.tasks["net-designs"](w.S.ctx), await ND.toValidateCount(w.S.ctx));
  assert.equal(await Wk.count(w.S.ctx, "other"), 0);
  assert.deepEqual(await Wk.availability(w.S.ctx, { productId: w.steps.pid, variantId: "v1" }), { state: "unknown" });
});

// ── 2. Without a provider ─────────────────────────────────────────────────────────────────────────────────────
test("shop-custom-items NOT installed (the core answers `unavailable`): every workshop message gets the fixed answer « closed »; no error, no journal line of error, no console line", async () => {
  const w = await world();
  await buy(w);
  await sync(w);
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const log0 = w.S.ctx.calls.log.length, calls0 = w.S.ctx.calls.services.length;
  const { out, lines } = await withoutInternal(async () => {
    const direct = [];
    for (const op of Wk.OPS) direct.push(await Wk.handle(w.S.ctx, sp, { op, body: { anything: 1 } }));
    // through the real routes, signed by the paired shop
    const catalog = await Cat.fetchCatalog(w.C.ctx, w.c);
    const quote = await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1");
    const t = await terms(w.S);
    const counts = [await def.dashboard.tasks["net-accept"](w.S.ctx), await def.dashboard.tasks["net-designs"](w.S.ctx)];
    return { direct, catalog, quote, terms: { status: t.status, body: await t.json() }, counts };
  });
  for (const r of out.direct) assert.deepEqual(r, Wk.NOT_A_WORKSHOP);
  assert.deepEqual([out.catalog.ok, out.catalog.code], [false, "closed"], JSON.stringify(out.catalog));
  assert.deepEqual([out.quote.ok, out.quote.code], [false, "closed"], JSON.stringify(out.quote));
  assert.deepEqual(out.terms, { status: 404, body: { ok: false, error: "not_offered" } });
  assert.deepEqual(out.counts, [0, 0]);
  assert.deepEqual(lines, [], "nothing on the console");
  assert.deepEqual(errorLines(w.S.ctx, log0), [], "no journal line of error");
  assert.ok(w.S.ctx.calls.services.slice(calls0).every(([s]) => s === "shop.workshop" || s === "shop.settlement"), "the shop only asked the core for its workshop");
  // « closed » is not a broken rule: the pairing is not counted against, nor suspended
  const after = await Pair.getPairing(w.S.ctx, w.s);
  assert.deepEqual([after.state, after.abuse ?? null], [sp.state, sp.abuse ?? null]);
});

test("not installed: an order sent to this shop is answered « closed » and stays waiting at the shop that sells (never lost); the shop still sells", async () => {
  const w = await world();
  const { lines } = await withoutInternal(async () => {
    await buy(w);
    await sync(w);
  });
  assert.deepEqual(lines, []);
  assert.equal(await latest(w.S, "workshop"), undefined, "no order taken by a shop that is not a workshop");
  const sent = w.net.answers.filter((a) => a.url.endsWith("/net/order"));
  assert.ok(sent.length >= 1 && sent.every((a) => a.status === 503 && JSON.parse(a.text).error === "closed"), JSON.stringify(sent.map((a) => a.text)));
  const x = await latest(w.C, "client");
  assert.ok(x, "the order of the shop that sells is kept");
  const waiting = w.C.ctx.api.store.dump("netOutbox").filter((r) => r.data.netOrderId === x.id);
  assert.equal(waiting.length, 1, "it waits in the outbox, to be sent again");
  // the workshop comes back (installed): the same order goes through
  await sync(w);
  for (const r of w.C.ctx.api.store.dump("netOutbox")) await w.C.ctx.api.store.update(r.id, { ...r.data, nextAt: 0 });
  await sync(w);
  assert.equal((await latest(w.S, "workshop"))?.state, "requested", "taken as soon as there is a workshop again");
});

test("shop-custom-items installed, then UNINSTALLED: the shop answers through it, then the fixed answer again, without an error", async () => {
  const w = await world();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const unplug = plugWorkshop(w.S.ctx, asService(w.S.ctx));
  const log0 = w.S.ctx.calls.log.length;
  const { out, lines } = await withoutInternal(async () => {
    const r = {};
    r.installed = { catalog: await Cat.fetchCatalog(w.C.ctx, w.c), quote: await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1"), terms: (await terms(w.S)).status, net: await def.dashboard.tasks["net-designs"](w.S.ctx) };
    unplug();
    r.uninstalled = { catalog: await Cat.fetchCatalog(w.C.ctx, w.c), quote: await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1"), terms: (await terms(w.S)).status, direct: await Wk.handle(w.S.ctx, sp, { op: "order", body: {} }) };
    return r;
  });
  assert.equal(out.installed.catalog.ok, true, JSON.stringify(out.installed.catalog));
  assert.deepEqual(out.installed.catalog.items.map((x) => x.productId), [w.steps.pid]);
  assert.equal(out.installed.quote.ok, true, JSON.stringify(out.installed.quote));
  assert.equal(out.installed.terms, 200);
  assert.equal(out.installed.net, 0);
  assert.deepEqual([out.uninstalled.catalog.code, out.uninstalled.quote.code, out.uninstalled.terms], ["closed", "closed", 404]);
  assert.deepEqual(out.uninstalled.direct, Wk.NOT_A_WORKSHOP);
  assert.deepEqual(lines, []);
  assert.deepEqual(errorLines(w.S.ctx, log0), []);
});

test("not installed, at start: every task and every dashboard count of the shop runs without a provider, without an error or a console line", async () => {
  const w = await world();
  await buy(w);
  await sync(w);
  const { out, lines } = await withoutInternal(async () => {
    const counts = {};
    for (const [name, fn] of Object.entries(def.dashboard.tasks)) counts[name] = await fn(w.S.ctx);
    for (const [name, t] of Object.entries(def.tasks)) await t.run(w.S.ctx);
    await NO.settle();
    return counts;
  });
  assert.deepEqual([out["net-accept"], out["net-designs"]], [0, 0]);
  assert.ok(Object.values(out).every((n) => Number.isSafeInteger(n) && n >= 0));
  assert.deepEqual(lines, []);
});

// ── 3. A provider through the core ────────────────────────────────────────────────────────────────────────────
test("through the core: the provider is given the pairing's listed fields (no key, no address) and the body; its answer is read by fixed codes only", async () => {
  const w = await world();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const got = [];
  let answer = { ok: true, body: { fine: true } };
  plugWorkshop(w.S.ctx, {
    handle: (args) => { got.push(args); return typeof answer === "function" ? answer() : answer; },
    terms: () => ({ version: 3, terms: { ...sp.terms }, extra: "never" }),
    counts: () => ({ toMake: 2, toValidate: -1 }),
    availability: () => ({ state: "in_stock" }),
  });
  const { out, lines } = await withoutInternal(async () => {
    const r = [];
    r.push(await Wk.handle(w.S.ctx, sp, { op: "quote.ask", body: { productId: "p", variantId: "v" } }, 1234));
    for (const a of [{ ok: false, code: "limit", abuse: true }, { ok: false, code: "teapot" }, { ok: false, code: "closed", abuse: "yes" }, { ok: true, body: "text" }, null, "x", { ok: true }]) { answer = a; r.push(await Wk.handle(w.S.ctx, sp, { op: "order", body: {} })); }
    answer = () => { throw new Error("provider down"); };
    r.push(await Wk.handle(w.S.ctx, sp, { op: "order", body: {} }));
    return { r, toMake: await Wk.count(w.S.ctx, "toMake"), toValidate: await Wk.count(w.S.ctx, "toValidate"), avail: await Wk.availability(w.S.ctx, { productId: "p", variantId: "v" }) };
  });
  assert.deepEqual(got[0], { op: "quote.ask", pairing: { id: sp.id, role: "supplier", state: "paired", peerId: sp.peerId, peerName: sp.peerName ?? "", settlementMode: "invoice", termsVersionAccepted: Number(sp.termsVersionAccepted) || 0 }, body: { productId: "p", variantId: "v" }, now: 1234 });
  assert.ok(!JSON.stringify(got).includes(sp.peerKey) && !JSON.stringify(got).includes(sp.peerUrl), "no key, no address");
  assert.deepEqual(out.r, [
    { ok: true, body: { fine: true } },
    { ok: false, code: "limit", abuse: true },
    { ok: false, code: "refused" },
    { ok: false, code: "closed" },
    Wk.NOT_A_WORKSHOP, Wk.NOT_A_WORKSHOP, Wk.NOT_A_WORKSHOP, Wk.NOT_A_WORKSHOP,
    Wk.NOT_A_WORKSHOP,
  ]);
  assert.deepEqual([out.toMake, out.toValidate, out.avail], [0, 0, { state: "unknown" }], "the counts are not in the contract: never asked through the core (T4-1)");
  assert.ok(!w.S.ctx.calls.services.some(([, m]) => m === "counts"), "no call of « counts »");
  assert.deepEqual(lines, []);
});

test("through the core: the terms the provider gives are published by their schema, with the shop's own name and key hash; bad terms are « not offered »", async () => {
  const w = await world();
  const own = await (await terms(w.S)).json();
  const t = await Pair.workshopTerms(w.S.ctx);
  plugWorkshop(w.S.ctx, { terms: () => ({ version: t.version, terms: { ...t.terms, nested: { html: "<b>" }, sentence: "two words <b>" }, extra: "never" }) });
  const { out } = await withoutInternal(async () => ({ remote: await (await terms(w.S)).json(), answer: await Wk.termsAnswer(w.S.ctx) }));
  assert.deepEqual(out.remote, own, "the same public answer as with the internal provider");
  assert.ok(!/nested|sentence|never|<b>/.test(JSON.stringify(out.remote)), "read by the schema of the terms: anything else is dropped");
  for (const bad of [null, { version: 0, terms: t.terms }, { version: 2 }, { version: 2, terms: { ...t.terms, settlementModes: [] } }]) {
    const w2 = await world();
    plugWorkshop(w2.S.ctx, { terms: () => bad });
    const { out: o } = await withoutInternal(async () => (await terms(w2.S)).status);
    assert.equal(o, 404, JSON.stringify(bad));
  }
});
