// Online payment through SumUp: the shop (any module offering "payment.provider"), the SumUp module, and a FAKE SumUp that follows SumUp's developer pages (tests/helpers/fakeSumup.mjs).
// Proves OUR side of the contract: amounts, replays, forged calls, late payments, the fallback without notifications, the trial mode. It does NOT prove that SumUp accepts our calls.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeSumup, FAKE_KEY, FAKE_MERCHANT } from "./helpers/fakeSumup.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { parseManifest } from "@/core/modules/manifest";

const kit = await import(pathToFileURL(path.join(process.env.CURIOSA_DIR ?? process.cwd(), "testsupport/index.mjs")).href);
const { withFakeFetch } = kit;
const SUM_PERMISSIONS = JSON.parse(fs.readFileSync(new URL("../modules/payment-sumup/module.json", import.meta.url), "utf8")).permissions;
const SHOP = new URL("../modules/shop", import.meta.url).pathname, SUM = new URL("../modules/payment-sumup", import.meta.url).pathname;
const readJson = (d, p) => JSON.parse(fs.readFileSync(`${d}/${p}`, "utf8"));
const shopDef = (await import("../modules/shop/index.mjs")).default;
const sumDef = (await import("../modules/payment-sumup/index.mjs")).default;
const Svc = await import("../modules/payment-sumup/service.mjs");
const SL = await import("../modules/payment-sumup/lib.mjs");
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const P = await import("../modules/shop/payments.mjs");
const R = await import("../modules/shop/refunds.mjs");
const L = await import("../modules/shop/lib.mjs");

let n = 0;
/** A shop and a SumUp module wired together as the core wires them (service calls in both directions), over one fake SumUp. */
async function wired(opts) {
  const id = ++n;
  const methods = {};
  const serviceInstances = { "payment.provider": [{ instance: `sumup${id}`, name: "SumUp", methods }] };
  const shopEn = readJson(SHOP, "locales/en.json"), sumEn = readJson(SUM, "locales/en.json");
  const { siteUrl = "https://example.test", key = FAKE_KEY, merchant = FAKE_MERCHANT, live = true, noProvider = false } = opts ?? {};
  const shop = fakeCtx({ key: `shop${id}`, basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: shopEn, settings: {}, siteUrl, serviceInstances: noProvider ? {} : serviceInstances });
  const secrets = {}; if (key) secrets.sumupAccess = key; if (merchant) secrets.sumupMerchant = merchant;
  const sum = fakeCtx({ key: `sumup${id}`, basePath: null, moduleId: "payment-sumup", locale: "en", defaultLocale: "en", locales: ["en"], messages: sumEn, permissions: SUM_PERMISSIONS, secrets, siteUrl,
    services: { "payment.consumer": { notify: (args) => shopDef.services["payment.consumer"].notify(shop, args) } } });
  for (const c of [shop, sum]) { c.api.store = memStore({ start: Date.now() - 3_600_000 }); c.can = () => true; }
  openShop(shop, { payment: noProvider, ...(noProvider ? {} : { choose: `id-sumup${id}` }) });   // the seller chose this module (nothing is chosen for them)
  if (live) await Svc.setLive(sum, true);
  Object.assign(methods, { describe: () => Svc.describe(sum), createCheckout: (a) => Svc.createCheckout(sum, a), getStatus: (a) => Svc.getStatus(sum, a), refund: (a) => Svc.refund(sum, a) });
  return { shop, sum };
}
const good = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID };
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "3", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const hook = (sum) => (request) => sumDef.routes.webhook(request, sum);
async function buy(shop, p, form = good) {
  const c = await C.addToCart(shop, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const provider = await P.chosenProvider(shop);
  const r = await O.checkout(shop, c.token, form, Date.now(), { holdMs: P.holdFor(shop, provider) });
  assert.equal(r.ok, true, JSON.stringify(r));
  const pay = provider ? await P.startPayment(shop, r.order, r.token, provider) : null;
  return { token: r.token, orderId: r.orderId, pay };
}
const reload = (shop, id) => D.getOrder(shop, id);
const refOf = async (shop, id) => (await reload(shop, id)).payment.providerRef;
const args = { idempotencyKey: "o1:1", amount: 1250, currency: "EUR", description: "N-261210-1234", returnUrl: "https://example.test/shop/track/abc", metadata: { orderId: "o1" }, locale: "fr" };
const wait = () => new Promise((r) => setTimeout(r, L.LIMITS.notifyMinGapMs + 50));

// ── Manifest, texts, modularity ─────────────────────────────────────────────────────────────────────────────────
test("manifest is valid, FR and EN match, the offer is payment.provider v1, and neither module knows the other by name", () => {
  const m = readJson(SUM, "module.json");
  assert.equal(m.id, "payment-sumup"); assert.ok(parseManifest(m));
  assert.equal(m.minCore, readJson(new URL("../modules/payment-mollie", import.meta.url).pathname, "module.json").minCore);
  assert.deepEqual(Object.keys(readJson(SUM, "locales/en.json")).sort(), Object.keys(readJson(SUM, "locales/fr.json")).sort());
  assert.deepEqual(m.offers, [{ service: "payment.provider", version: 1, each: true }]);
  assert.deepEqual(m.requires, [{ service: "payment.consumer", min: 1, optional: true }], "a provider never forces the shop to be installed");
  const code = (d) => fs.readdirSync(d).filter((f) => f.endsWith(".mjs")).map((f) => fs.readFileSync(`${d}/${f}`, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")).join("\n");
  assert.doesNotMatch(code(SHOP), /sumup/i, "the shop knows no provider by name");
  assert.doesNotMatch(code(SUM), /modules\/shop|from "\.\.\/shop|import\(["'`]\.\.\//, "the provider imports nothing from the shop");
  assert.doesNotMatch(JSON.stringify([m, readJson(SUM, "locales/en.json")]), /\blegal\b|lawyer|\bVAT\b|invoice/i, "no legal text, no business");
});

// ── The provider on its own ─────────────────────────────────────────────────────────────────────────────────────
test("describe: ready only with both codes AND Real payments chosen; no code is ever in the answer", async () => {
  const mk = (secrets, siteUrl = "https://shop.example.org") => fakeCtx({ key: "m", moduleId: "payment-sumup", permissions: SUM_PERMISSIONS, secrets, siteUrl, locale: "en", messages: readJson(SUM, "locales/en.json") });
  const withStore = (c) => { c.api.store = memStore(); return c; };
  assert.deepEqual((await Svc.describe(withStore(mk({})))).problems, ["no_key", "no_merchant"]);
  assert.deepEqual((await Svc.describe(withStore(mk({ sumupAccess: "has space in it", sumupMerchant: "MCAMILLE1" })))).problems, ["bad_key"]);
  assert.deepEqual((await Svc.describe(withStore(mk({ sumupAccess: FAKE_KEY, sumupMerchant: "no good!" })))).problems, ["bad_merchant"]);
  const c = withStore(mk({ sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT }));
  const off = await Svc.describe(c);
  assert.equal(off.ready, false); assert.deepEqual(off.problems, ["not_live"], "trial mode is the default: nothing is ready");
  await Svc.setLive(c, true);
  const on = await Svc.describe(c);
  assert.equal(on.ready, true); assert.equal(on.mode, "live"); assert.equal(on.name, "SumUp"); assert.equal(on.publicSite, true); assert.equal(on.refunds, false);
  await Svc.setLive(c, false);
  assert.equal((await Svc.describe(c)).ready, false, "back to trial: off again");
  const unreadable = fakeCtx({ key: "m", moduleId: "payment-sumup", permissions: SUM_PERMISSIONS, secrets: { sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT }, secretsUnreadable: ["sumupAccess"], siteUrl: "https://shop.example.org", locale: "en", messages: {} });
  unreadable.api.store = memStore();
  assert.deepEqual((await Svc.describe(unreadable)).problems, ["no_key"], "a code sealed by another server counts as not configured");
  assert.doesNotMatch(JSON.stringify(on), /Ab3dE5|MCAMILLE/);
});
test("trial mode creates no payment: nothing reaches SumUp and the shop never picks the module", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired({ live: false });
    assert.deepEqual(await Svc.createCheckout(sum, args), { ok: false, reason: "not_ready" });
    assert.equal(fs_.calls.length, 0, "no call at all");
    assert.equal(await P.chosenProvider(shop), null, "the shop sees no payment module ready");
    await Svc.setLive(sum, true);
    assert.equal((await Svc.createCheckout(sum, args)).ok, true);
  });
});
test("createCheckout: decimal amount, euros only, reference, codes in place, notification address only when public, the same request twice makes one checkout", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    const [a, b] = await Promise.all([Svc.createCheckout(sum, args), Svc.createCheckout(sum, args)]);
    assert.equal(a.ok, true); assert.equal(a.providerRef, b.providerRef);
    assert.equal(fs_.count("POST", "/v0.1/checkouts"), 1, "one checkout, not two");
    const sent = fs_.calls.find((c) => c.method === "POST").body;
    assert.equal(sent.amount, 12.5); assert.equal(sent.currency, "EUR"); assert.equal(sent.checkout_reference, "o1:1"); assert.equal(sent.merchant_code, FAKE_MERCHANT);
    assert.equal(sent.return_url, `https://example.test/m/${sum.instance.key}/webhook`); assert.equal(sent.redirect_url, args.returnUrl); assert.deepEqual(sent.hosted_checkout, { enabled: true });
    assert.match(a.checkoutUrl, /^https:\/\/checkout\.sumup\.com\//);
    assert.equal(SL.toAmount(1999), 19.99); assert.equal(SL.toAmount(5), 0.05); assert.equal(SL.fromAmount(19.99), 1999); assert.equal(SL.fromAmount(0.1 + 0.2), 30); assert.equal(SL.fromAmount(12.345), null); assert.equal(SL.fromAmount("12"), null);
    const priv = await wired({ siteUrl: "http://localhost:3000" });
    assert.equal((await Svc.createCheckout(priv.sum, { ...args, idempotencyKey: "o2:1" })).ok, true);
    assert.equal(fs_.calls.filter((x) => x.method === "POST").at(-1).body.return_url, undefined, "no public address: none is sent, the shop polls");
    const long = await Svc.createCheckout(sum, { ...args, idempotencyKey: "x".repeat(100) + ":é" });
    assert.equal(long.ok, true); assert.ok(fs_.calls.filter((x) => x.method === "POST").at(-1).body.checkout_reference.length <= 64, "a long request key is shortened to fit");
  });
});
test("createCheckout refuses nonsense before any call (any currency but EUR included), and answers plainly when SumUp refuses or is down", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    const ok = { idempotencyKey: "k", amount: 100, currency: "EUR", description: "x", returnUrl: "https://example.test/" };
    for (const [over, reason] of [[{ amount: 0 }, "amount"], [{ amount: 1.5 }, "amount"], [{ amount: 10_000_001 }, "amount"], [{ currency: "euro" }, "currency"], [{ currency: "USD" }, "currency"], [{ currency: "GBP" }, "currency"], [{ idempotencyKey: "" }, "invalid"], [{ returnUrl: "javascript:alert(1)" }, "invalid"]]) {
      assert.equal((await Svc.createCheckout(sum, { ...ok, ...over })).reason, reason, JSON.stringify(over));
    }
    assert.equal(fs_.calls.length, 0, "nothing reached SumUp");
    fs_.flags.down = true;
    assert.deepEqual(await Svc.createCheckout(sum, ok), { ok: false, reason: "unavailable" });
    fs_.flags.down = false; fs_.flags.rateLimited = true;
    assert.equal((await Svc.createCheckout(sum, { ...ok, idempotencyKey: "k2" })).ok, false);
    fs_.flags.rateLimited = false;
    const wrong = await wired({ key: "demo-access-" + "Qw1eR2tY3uI4oP5aS6dF7gH8jK9l" });
    assert.equal((await Svc.createCheckout(wrong.sum, { ...ok, idempotencyKey: "k3" })).reason, "rejected_key");
    const wrongMerchant = await wired({ merchant: "MOTHER9" });
    assert.equal((await Svc.createCheckout(wrongMerchant.sum, { ...ok, idempotencyKey: "k4" })).reason, "rejected_key");
  });
});
test("409 DUPLICATED_CHECKOUT is « already created »: the existing checkout is taken; when it cannot be found the answer is plain, never a second payment", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    const first = await Svc.createCheckout(sum, args);
    // the module's own memory is lost (restore, another server): SumUp still knows the reference
    sum.api.store = memStore(); await Svc.setLive(sum, true);
    const again = await Svc.createCheckout(sum, args);
    assert.equal(again.ok, true); assert.equal(again.providerRef, first.providerRef, "the one that exists");
    assert.equal(fs_.checkouts.size, 1);
    sum.api.store = memStore(); await Svc.setLive(sum, true);
    fs_.flags.noList = true;
    assert.deepEqual(await Svc.createCheckout(sum, args), { ok: false, reason: "unavailable" });
    assert.equal(fs_.checkouts.size, 1, "still one checkout");
  });
});
test("getStatus maps SumUp's statuses, reads an unknown one as « open », never guesses an amount, and tells unknown from unavailable", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    let i = 0;
    const mk = async () => (await Svc.createCheckout(sum, { idempotencyKey: `k${++i}`, amount: 1250, currency: "EUR", description: "x", returnUrl: "https://example.test/" })).providerRef;
    for (const [act, state] of [["open", "open"], ["pay", "paid"], ["fail", "failed"], ["expire", "expired"]]) {
      const ref = await mk();
      if (act !== "open") fs_[act](ref);
      const s = await Svc.getStatus(sum, { providerRef: ref });
      assert.equal(s.ok, true, act); assert.equal(s.state, state, act); assert.equal(s.amount, 1250); assert.equal(s.currency, "EUR"); assert.equal(s.refunded, 0);
      if (state === "paid") assert.ok(s.paidAt); else assert.equal(s.paidAt, null);
    }
    const odd = await mk();
    fs_.raw(odd, "SOMETHING_NEW");
    assert.equal((await Svc.getStatus(sum, { providerRef: odd })).state, "open", "an unknown status is the careful one: unpaid, read again later");
    fs_.checkouts.get(odd).amount = "12,50";
    assert.equal((await Svc.getStatus(sum, { providerRef: odd })).ok, false, "an amount we cannot read is never turned into a guess");
    assert.equal((await Svc.getStatus(sum, { providerRef: "00000000-0000-0000-0000-000000000000" })).reason, "unknown");
    assert.equal((await Svc.getStatus(sum, { providerRef: "../x" })).reason, "invalid");
    fs_.flags.down = true;
    assert.equal((await Svc.getStatus(sum, { providerRef: odd })).reason, "unavailable");
  });
});
test("a code is never logged, never in an answer, never in a body or an address: it only travels in the Authorization header", async () => {
  const fs_ = fakeSumup();
  const logged = [], saved = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of Object.keys(saved)) console[k] = (...a) => logged.push(a.map(String).join(" "));
  try {
    await withFakeFetch(fs_.routes, async () => {
      const { sum, shop } = await wired();
      const out = [await Svc.createCheckout(sum, args), await Svc.describe(sum)];
      fs_.pay(out[0].providerRef);
      out.push(await Svc.getStatus(sum, { providerRef: out[0].providerRef }), await Svc.refund(sum, { providerRef: out[0].providerRef, amount: 100, currency: "EUR", idempotencyKey: "r" }));
      fs_.flags.down = true; out.push(await Svc.getStatus(sum, { providerRef: out[0].providerRef })); fs_.flags.rateLimited = true; fs_.flags.down = false;
      out.push(await Svc.createCheckout(sum, { ...args, idempotencyKey: "z:1" }));
      out.push(JSON.stringify(await sumDef.adminPanel(sum, { query: { edit: "codes" } })));
      for (const c of fs_.calls) { assert.doesNotMatch(JSON.stringify(c.body) + c.url, /Ab3dE5/); assert.equal(c.auth, `Bearer ${FAKE_KEY}`); }
      assert.doesNotMatch(JSON.stringify(out), /Ab3dE5/);
      assert.doesNotMatch(JSON.stringify(sum.calls ?? {}), /Ab3dE5gH7j.*Ab3dE5gH7j/);
      void shop;
    });
  } finally { Object.assign(console, saved); }
  assert.doesNotMatch(logged.join("\n"), /Ab3dE5/, "not in any log line");
});
test("refund is not supported: a clear refusal that the shop treats as « refused » and leaves no stuck journal line", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const b = await buy(shop, await product(shop));
    const ref = await refOf(shop, b.orderId);
    fs_.pay(ref); await fs_.deliver(ref, hook(sum));
    assert.equal((await reload(shop, b.orderId)).state, "paid");
    assert.deepEqual(await Svc.refund(sum, { providerRef: ref, amount: 500, currency: "EUR", idempotencyKey: "rf1" }), { ok: false, reason: "rejected", detail: "not_supported" });
    const r = await R.refund(shop, b.orderId, { n: 1, amount: 500, reason: "customer_request" });
    assert.deepEqual([r.ok, r.reason], [false, "live"], "real payments: the shop refuses before calling the module, the person refunds in SumUp");
    const o = await reload(shop, b.orderId);
    assert.deepEqual(R.refundsOf(o), [], "the line was dropped: nothing waits for an answer that never comes");
    assert.equal(R.requestedLine(o), null);
    const again = await R.refund(shop, b.orderId, { n: 1, amount: 500, reason: "customer_request" });
    assert.equal(again.reason, "live", "and nothing is left waiting");
    assert.equal(fs_.calls.filter((c) => c.method !== "GET" && c.method !== "POST").length, 0);
  });
});

// ── Bancontact ──────────────────────────────────────────────────────────────────────────────────────────────────
test("Bancontact: only for a Belgian customer, with first name, last name and country and nothing else; any surprise keeps the hosted page", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    const customer = { firstName: "Camille", lastName: "Etoile", country: "be", email: "camille@example.org", phone: "0000", address: "1 Example street" };
    const be = await Svc.createCheckout(sum, { ...args, idempotencyKey: "b1:1", customer });
    assert.equal(be.ok, true); assert.match(be.checkoutUrl, /^https:\/\/bank\.example\.test\/bancontact\//);
    const put = fs_.calls.find((c) => c.method === "PUT");
    assert.deepEqual(put.body, { payment_type: "bancontact", personal_details: { first_name: "Camille", last_name: "Etoile", country: "BE" } }, "first name, last name, country: nothing else leaves");
    assert.doesNotMatch(JSON.stringify(fs_.calls.map((c) => c.body)), /camille@example|0000|Example street/);
    const puts = () => fs_.calls.filter((c) => c.method === "PUT").length;
    for (const [i, c] of [[1, { firstName: "Camille", lastName: "Etoile", country: "FR" }], [2, { firstName: "Camille", lastName: "Etoile", country: "NL" }], [3, { firstName: "Camille", country: "BE" }], [4, null], [5, "BE"]]) {
      const before = puts(), r = await Svc.createCheckout(sum, { ...args, idempotencyKey: `n${i}:1`, customer: c });
      assert.equal(r.ok, true); assert.match(r.checkoutUrl, /^https:\/\/checkout\.sumup\.com\//, "the hosted page for everyone else"); assert.equal(puts(), before, `no Bancontact call for ${JSON.stringify(c)}`);
    }
    const bad = { firstName: "Camille", lastName: "Etoile", country: "BE" };
    fs_.flags.nextStep = "post";
    assert.match((await Svc.createCheckout(sum, { ...args, idempotencyKey: "s1:1", customer: bad })).checkoutUrl, /^https:\/\/checkout\.sumup\.com\//, "a form to post would need a script: not done, the hosted page stays");
    fs_.flags.nextStep = "none";
    assert.match((await Svc.createCheckout(sum, { ...args, idempotencyKey: "s2:1", customer: bad })).checkoutUrl, /^https:\/\/checkout\.sumup\.com\//);
    fs_.flags.processStatus = 500;
    const down = await Svc.createCheckout(sum, { ...args, idempotencyKey: "s3:1", customer: bad });
    assert.equal(down.ok, true); assert.match(down.checkoutUrl, /^https:\/\/checkout\.sumup\.com\//, "Bancontact failing never breaks the payment");
  });
});

// ── The notification address ────────────────────────────────────────────────────────────────────────────────────
test("notification address: POST JSON only, an empty 2xx answer, 400 for rubbish, other events ignored, 503 only when the real state could not be read", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const route = hook(sum), post = (body) => route(new Request("https://x.test/m/m/webhook", { method: "POST", body }));
    assert.equal((await route(new Request("https://x.test/m/m/webhook"))).status, 405);
    assert.equal((await post("id=nope")).status, 400); assert.equal((await post("[1]")).status, 400); assert.equal((await post(JSON.stringify({ id: "../../x" }))).status, 400);
    assert.equal((await post("x".repeat(5000))).status, 413);
    const res = await fs_.deliver("00000000-0000-0000-0000-000000000000", route);
    assert.equal(res.status, 200); assert.equal(await res.text(), "", "SumUp expects a 2xx with an empty body, even for an id we do not know");
    assert.equal((await fs_.deliver("abcdef-123456", route, { event: "SOMETHING_ELSE" })).status, 200);
    const lone = await wired({ noProvider: true });
    lone.sum.api.services.call = async () => ({ ok: false, reason: "unavailable" });
    assert.equal((await fs_.deliver("abcdef-123456", hook(lone.sum))).status, 200, "no shop installed: nothing to do, no reason for SumUp to retry");
    const b = await buy(shop, await product(shop));
    const ref = await refOf(shop, b.orderId);
    fs_.pay(ref); fs_.flags.down = true;
    assert.equal((await fs_.deliver(ref, route, { retries: 1 })).status, 503, "state unreadable: ask SumUp to try again");
    fs_.flags.down = false; await wait();
    const done = await fs_.deliver(ref, route);
    assert.equal(done.status, 200); assert.equal(await done.text(), "");
    assert.equal((await reload(shop, b.orderId)).state, "paid");
  });
});
test("online order: held 30 minutes, the notification marks it paid once, a duplicate or out-of-order notification changes nothing", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const p = await product(shop, { onHand: "1" });
    const b = await buy(shop, p);
    assert.equal(b.pay.ok, true); assert.match(b.pay.url, /^https:\/\/checkout\.sumup\.com\//);
    const o = await reload(shop, b.orderId);
    assert.equal(o.state, "awaiting_payment"); assert.equal(o.payment.state, "open"); assert.equal(o.payment.mode, "live"); assert.equal(o.payment.providerName, "SumUp");
    assert.equal((await fs_.deliver(o.payment.providerRef, hook(sum))).status, 200);
    assert.equal((await reload(shop, b.orderId)).state, "awaiting_payment", "a notification alone proves nothing: SumUp still says PENDING");
    fs_.pay(o.payment.providerRef); await wait();
    await fs_.deliver(o.payment.providerRef, hook(sum));
    assert.equal((await reload(shop, b.orderId)).state, "paid");
    // a late, repeated notification (SumUp retries) and a notification that arrives "before" the state changed: the state is always read back
    await wait(); await fs_.deliver(o.payment.providerRef, hook(sum)); await fs_.deliver(o.payment.providerRef, hook(sum));
    assert.equal((await reload(shop, b.orderId)).history.filter((h) => h.s === "paid").length, 1, "replayed notifications: still one payment");
    assert.equal(fs_.count("GET", `/v0.1/checkouts/${o.payment.providerRef}`) >= 2, true, "the state was asked back each time");
  });
});
test("a forged notification cannot mark anything paid, and floods cost little", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const b = await buy(shop, await product(shop));
    const ref = await refOf(shop, b.orderId);
    const before = fs_.count("GET", `/v0.1/checkouts/${ref}`);
    for (let i = 0; i < 30; i++) await fs_.deliver(ref, hook(sum), { retries: 1 });
    assert.equal((await reload(shop, b.orderId)).state, "awaiting_payment");
    assert.ok(fs_.count("GET", `/v0.1/checkouts/${ref}`) - before <= 2, "thirty calls in a row made at most a couple of reads");
  });
});
test("without public notifications (private site) the scheduled pass finds the payment, and does not ask again too soon", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop } = await wired({ siteUrl: "http://localhost:3000" });
    const b = await buy(shop, await product(shop));
    assert.equal(fs_.calls.find((c) => c.method === "POST").body.return_url, undefined);
    const ref = await refOf(shop, b.orderId);
    assert.equal(await P.pollOpenPayments(shop, Date.now()), 0, "just checked: no need to ask again");
    fs_.pay(ref);
    const later = Date.now() + 3 * 60_000;
    assert.equal(await P.pollOpenPayments(shop, later), 1);
    assert.equal((await reload(shop, b.orderId)).state, "paid");
    assert.equal(await P.pollOpenPayments(shop, later + 3 * 60_000), 0, "a paid order is no longer polled");
  });
});
test("a failed payment leaves the order waiting; the next attempt is a new checkout (new reference) and can be paid", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const b = await buy(shop, await product(shop, { onHand: "2" }));
    const first = await refOf(shop, b.orderId);
    fs_.fail(first); await fs_.deliver(first, hook(sum));
    let o = await reload(shop, b.orderId);
    assert.equal(o.state, "awaiting_payment"); assert.equal(o.payment.state, "failed");
    const res = await shopDef.routes.pay(new Request("https://x.test/m/s/pay", { method: "POST", body: new URLSearchParams({ t: b.token }), headers: { "x-forwarded-for": "203.0.113.9" } }), shop);
    assert.equal(res.status, 303);
    o = await reload(shop, b.orderId);
    assert.notEqual(o.payment.providerRef, first); assert.equal(o.payment.attempts.length, 2);
    assert.deepEqual([...fs_.checkouts.values()].map((c) => c.checkout_reference.split(":")[1]), ["1", "2"], "order id and attempt number");
    fs_.pay(o.payment.providerRef); await wait();
    await fs_.deliver(o.payment.providerRef, hook(sum));
    assert.equal((await reload(shop, b.orderId)).state, "paid");
  });
});
test("an expired checkout ends the wait and the order is released", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop, sum } = await wired();
    const b = await buy(shop, await product(shop));
    const ref = await refOf(shop, b.orderId);
    fs_.expire(ref); await fs_.deliver(ref, hook(sum));
    assert.equal((await reload(shop, b.orderId)).payment.state, "expired");
  });
});

test("the 1.00 EUR payment is real: only in real mode, refused on the server without the box, created with it, texts in both languages", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { sum } = await wired();
    const en = readJson(SUM, "locales/en.json"), fr = readJson(SUM, "locales/fr.json");
    const form = async (c) => (await sumDef.adminPanel(c, { query: {} })).find((b) => b.type === "adminForm" && b.action === "testPayment");
    assert.equal((await form(sum)).submitLabel, "Make a real payment of 1.00 EUR");
    assert.equal(fr.testPayment, "Faire un vrai paiement de 1,00 €"); assert.equal(fr.testCreated, "Paiement réel de 1,00 € créé. Ouvrez-le ci-dessous.");
    assert.ok(en.confirmRealHelp.length <= 60 && fr.confirmRealHelp.length <= 60); assert.match(en.confirmRealHelp, /real/); assert.match(fr.confirmRealHelp, /réel/);
    const run = (v) => sumDef.adminActions.testPayment.run(sum, v);
    for (const v of [undefined, {}, { confirmReal: "" }, { go: "1" }]) assert.equal((await run(v)).errors.confirmReal, en.errConfirmReal);
    assert.equal(fs_.calls.length, 0, "nothing reaches SumUp without the box");
    const ok = await run({ confirmReal: "on" });
    assert.equal(ok.ok, "Real payment of 1.00 EUR created. Open it below."); assert.equal(fs_.count("POST", "/v0.1/checkouts"), 1);
    assert.equal(fs_.calls[0].body.amount, 1);
    await Svc.setLive(sum, false);
    assert.equal(await form(sum), undefined, "trial mode: no button");
    assert.equal((await run({ confirmReal: "on" })).error, en.testNotReady);
    assert.doesNotMatch(JSON.stringify([en, fr, readJson(SUM, "module.json")]), /test payment|paiements? de test|\bVAT\b/i, "no « test » left for a real payment");
  });
});

test("end to end: the shop sends a Belgian customer's first name, last name and country, so Bancontact is tried; a customer of another country keeps the hosted page", async () => {
  const fs_ = fakeSumup();
  await withFakeFetch(fs_.routes, async () => {
    const { shop } = await wired();
    const Ship = await import("../modules/shop/shipping.mjs");
    await Ship.saveConfig(shop, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5", price_europe: "8", price_world: "" }).value);
    const p = await product(shop);
    const be = await buy(shop, p, { ...good, country: "BE" });
    assert.match(be.pay.url, /^https:\/\/bank\.example\.test\/bancontact\//, "Bancontact is tried for a customer in Belgium");
    assert.deepEqual(fs_.calls.find((c) => c.method === "PUT").body.personal_details, { first_name: "Camille", last_name: "Lune", country: "BE" });
    const puts = fs_.calls.filter((c) => c.method === "PUT").length;
    const frBuy = await buy(shop, p, { ...good, country: "FR" });
    assert.match(frBuy.pay.url, /^https:\/\/checkout\.sumup\.com\//, "France: the hosted page");
    assert.equal(fs_.calls.filter((c) => c.method === "PUT").length, puts);
    assert.doesNotMatch(JSON.stringify(fs_.calls.map((c) => c.body)), /camille@example|Example street/, "no e-mail address and no street leave the site");
  });
});
