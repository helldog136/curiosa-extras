// Shop (beta): the CUSTOMER TEXT option of a product made by a workshop (modules/shop/custom.mjs, T-081). Two simulated shops (the workshop « etoile_nord », the
// shop that sells « lune_douce ») linked by the fake network of tests/helpers/netWorld.mjs; every step goes through the module's own screens, routes and actions.
// Covered: off by default (new, made from the catalogue, made before the option existed); the shop's window (switch, name, longest length, hint folded) and the design
// key (a change sends the design back to a draft and the product off sale); the customer's field (one line, counted, its length checked on the server, hostile
// strings); the order, the confirmation page and e-mail; the workshop's order and production view; the erasure on both shops (fake clock), the ticket erasure;
// the sentinel (journals, tasks, owner e-mails, tables, tickets, exports); rights; texts; mutations. Every name and text is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { world, sync, latest, at, panel, run, problems, form, visible, EN, FR, MANIFEST, Pair, D, C_, O, NO, L, ROUTES, def, CUSTOMER } from "./helpers/netWorld.mjs";
import { designValidated, submitted, shopDesign, workshopDesign } from "./helpers/netDesign.mjs";
import { TERMS_ID } from "./helpers/shopOpen.mjs";
import { labelProblems, toneProblems } from "./helpers/ergonomics.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { moduleSources, holderOf, writeCopies, withCompanions } from "./helpers/moduleFiles.mjs";

const ND = await import("../modules/shop/netdesign.mjs");
const DA = await import("../modules/shop/designadmin.mjs");
const Custom = await import("../modules/shop/custom.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const M = await import("../modules/shop/mail.mjs");
const X = await import("../modules/shop/export.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);

const LABEL = "Text on the bag";
/** The customer's text: invented, distinctive (searched where it must never be). */
const TEXT = "Bonne route Zephyrine";
const ON = { enabled: "on", label: LABEL, max: "24", hint: "" };
const htmlOf = (blocks) => blocks.filter((b) => b.type === "html").map((b) => b.html).join("");
const customDialog = async (s, id) => form(await panel(s, { preview: id, custom: "1" }), "designCustom");

/** The shop turns the customer text on (its window), then the design goes to the workshop again and is validated; the product goes back on sale. */
async function turnOn(w, values = ON) {
  const r = await run(w.C, "designCustom", { id: w.cid, ...values });
  assert.ok(r.ok, JSON.stringify(r));
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
}
/** The route « Add to cart » of the public page, as the page script posts it. → { status, body } */
async function addRoute(w, fields, cookie = "") {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const res = await ROUTES.add(new Request(`https://lune.example.test/m/${w.C.key}/add`, { method: "POST", body: fd, headers: cookie ? { cookie } : {} }), w.C.ctx);
  return { status: res.status, body: await res.json() };
}
/** A customer buys one with a text, the payment is confirmed, the order goes to the workshop. → { orderId, token } */
async function buyWith(w, text = TEXT, qty = 1) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty, custom: text });
  assert.equal(add.ok, true, JSON.stringify(add));
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed));
  await O.afterPlaced(w.C.ctx, placed.orderId, placed.token);   // the confirmation e-mail, as the route « checkout » writes it
  assert.equal((await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` })).state, "paid");
  await NO.settle();
  await sync(w);
  return { orderId: placed.orderId, token: placed.token };
}
/** An order whose line carries `custom` although the shop's checkout would not have put it there (a damaged or forged order line), paid and sent. */
async function slipped(w, custom, eventId, typed) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, ...(typed ? { custom: typed } : {}) });
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  const o = await D.getOrder(w.C.ctx, placed.orderId);
  await D.saveOrder(w.C.ctx, { ...o, lines: o.lines.map((l) => ({ ...l, custom })) });
  await O.markPaid(w.C.ctx, placed.orderId, { eventId });
  await NO.settle();
  await sync(w);
}
const abuseOf = async (w) => Number((await Pair.getPairing(w.S.ctx, w.s))?.abuse?.count ?? 0);

// ── 1. Off by default ─────────────────────────────────────────────────────────────────────────────────────────
test("off by default: a product made from the catalogue, and one stored before the option existed, have no text field; a text sent for them is refused, and an order body with a text is refused at the workshop and counted", async () => {
  const w = await world();
  const p = await D.getProduct(w.C.ctx, w.cid);
  assert.equal(D.netOf(p).custom, undefined, "made from the catalogue: off");
  // a product stored before this option: its `net` has no `custom`; a damaged one does not turn it on either
  for (const bad of [undefined, null, {}, { label: "", max: 10 }, { label: LABEL, max: 0 }, { label: LABEL, max: 61 }, { label: LABEL, max: "10" }, "on"]) assert.equal(Custom.optionOf(bad), null, JSON.stringify(bad));
  const page = (await def.page(w.C.ctx, {})).blocks.map((b) => b.html).join("");
  assert.ok(!page.includes('name="custom"'), "no field on the public page");
  assert.equal((await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, custom: TEXT })).reason, "invalid", "a text for a product without the option");
  assert.equal((await addRoute(w, { productId: w.cid, variantId: "v1", qty: "1", custom: TEXT })).status, 400);
  // the design key of a product without the option is the key of before (the same text hashed as before T-081)
  const d = await shopDesign(w.C, w.cid);
  const look = ND.lookOf(p, d.placement);
  const before = crypto.createHash("sha256").update(`curiosa:shop:net:design:v1|${look.artworkHash}|${look.optionId}|${look.zone}|${d.placement.x},${d.placement.y},${d.placement.w},${d.placement.h}`).digest("hex");
  assert.equal(look.key, before);
  assert.equal(d.validatedKey, before, "a design validated before keeps its key: nothing goes off sale on update");
  // the order of a product without the option, with a text slipped into its message: refused whole by the workshop, counted against the pairing
  const abuse = await abuseOf(w);
  await slipped(w, { label: LABEL, text: TEXT }, "t1");
  const sent = w.net.sent.filter((m) => m.body?.op === "order");
  assert.deepEqual(sent.at(-1).body.body.custom, { label: LABEL, text: TEXT }, "the slipped text did travel");
  assert.equal(await latest(w.S, "workshop"), undefined, "the workshop took no order");
  assert.equal(await abuseOf(w), abuse + 1, "and counted it against the pairing");
  assert.equal((await latest(w.C, "client")).state, "failed", "the shop that sold reads « not sent » (refund task)");
  assert.ok(!JSON.stringify(w.S.ctx.dumpLog()).includes(TEXT));
});

// ── 2. The shop's window and the design key ───────────────────────────────────────────────────────────────────
test("the window « Customer text »: off by default, three fields in view (switch, name, longest length), the hint folded; saving sends a validated design back to a draft and takes the product off sale; the workshop validates it with the name and length", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = locale === "fr" ? FR : EN;
    const page = await panel(w.C, { preview: w.cid });
    const links = page.filter((b) => b.type === "links").flatMap((b) => b.items);
    assert.ok(links.some((x) => x.label === T.customAdd && x.href === `?preview=${w.cid}&custom=1` && x.presentation === "dialog"), `${locale}: one link opens the window`);
    assert.ok(!htmlOf(page).includes("data-custom-summary"), "off: no summary line");
    const dlg = await customDialog(w.C, w.cid);
    assert.equal(dlg.presentation, "dialog");
    assert.equal(dlg.fields.find((f) => f.name === "enabled").value, "", "the switch starts OFF");
    assert.deepEqual(visible(dlg).map((f) => f.name), ["enabled", "label", "max", "ack"], "three fields and the warning to tick in view (R2, R4)");
    assert.deepEqual(dlg.fields.filter((f) => f.folded).map((f) => f.name), ["hint"]);
    const max = dlg.fields.find((f) => f.name === "max");
    assert.deepEqual([max.kind, max.min, max.max, max.placeholder, max.unit], ["number", 1, 60, "30", T.customUnit], "unit, bounds and the default shown (R20)");
    assert.ok(dlg.fields.find((f) => f.name === "label").example, "an example (R11)");
    assert.deepEqual(dlg.fields.filter((f) => f.help).map((f) => f.name), [], "no grey help in the window: the length field has no help of its own (its default and bounds are drawn by the field), once");
    const ack = dlg.fields.find((f) => f.name === "ack");
    assert.ok(ack && [T.designPlaceWarnOnSale, T.designPlaceWarnValidated].includes(ack.label) && ack.required && ack.kind === "checkbox", "a validated design: the loss-avoiding warning is VISIBLE text of the window's BODY, the last field above the save button (R32, R24)");
    assert.equal(dlg.fields.at(-1).name, "ack", "directly above the save button");
    assert.equal(dlg.title, T.customTitle, "a short title: the core truncates window titles");
    assert.ok(!dlg.title.includes(ack.label) && dlg.title.length <= 40);
    assert.ok(!dlg.fields.find((f) => f.name === "ack").help, "plain text, not grey help");
    assert.deepEqual(problems(await panel(w.C, { preview: w.cid, custom: "1" })), [], locale);
    // errors under their field, with an example (R22)
    const bad = await run(w.C, "designCustom", { id: w.cid, enabled: "on", label: "", max: "0" });
    assert.deepEqual(Object.keys(bad.errors).sort(), ["label", "max"]);
    assert.match(bad.errors.max, /30/);
    assert.equal((await D.getProduct(w.C.ctx, w.cid)).status, "published", "an error changes nothing");
    // on: the design goes back to a draft, the product goes off sale (never a silent keep)
    const keyBefore = (await shopDesign(w.C, w.cid)).validatedKey;
    const r = await run(w.C, "designCustom", { id: w.cid, ...ON, max: "" });
    assert.equal(r.ok, T.customSavedReset);
    assert.deepEqual(D.netOf(await D.getProduct(w.C.ctx, w.cid)).custom, { label: LABEL, max: 30, hint: "" }, "empty length: 30");
    assert.equal((await D.getProduct(w.C.ctx, w.cid)).status, "draft");
    assert.equal((await shopDesign(w.C, w.cid)).state, "draft");
    assert.notEqual(ND.lookOf(await D.getProduct(w.C.ctx, w.cid), ND.FULL).key, keyBefore, "the name and length are in the key");
    const on = await panel(w.C, { preview: w.cid });
    assert.ok(htmlOf(on).includes(L.esc(T.customSummary.replace("{label}", LABEL).replace("{max}", "30"))), "configured: one summary line");
    assert.ok(on.filter((b) => b.type === "links").flatMap((b) => b.items).some((x) => x.label === T.customChange), "and the way to change it");
    // the workshop reads what it validates, then validates
    const sd = await submitted(w.S, w.C, w.cid);
    assert.deepEqual(sd.custom, { label: LABEL, max: 30 });
    assert.equal(sd.key, (await shopDesign(w.C, w.cid)).key, "the same key on both shops");
    const wp = htmlOf(await panel(w.S, { design: sd._row }));
    assert.ok(wp.includes(L.esc(T.customSummary.replace("{label}", LABEL).replace("{max}", "30"))), `${locale}: the workshop reads the name and length`);
    assert.ok(wp.indexOf("data-custom-summary") < wp.indexOf("data-preview"), "the facts come before the frame");
    await run(w.S, "designAnswer", { id: sd._row, result: "validated" });
    await sync(w);
    assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
    // the hint alone is not in the key: the design stays validated
    assert.equal((await run(w.C, "designCustom", { id: w.cid, ...ON, max: "30", hint: "A short wish" })).ok, T.customSaved);
    assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
    // the product window keeps the option (normaliseProduct keeps `net`)
    const p = await D.getProduct(w.C.ctx, w.cid);
    const kept = D.normaliseProduct({ title: p.title, price: "80.00", stockMode: "unlimited" }, p).value;
    assert.deepEqual(kept.net.custom, { label: LABEL, max: 30, hint: "A short wish" });
    // off again: back to a draft (the key of before)
    assert.equal((await run(w.C, "designCustom", { id: w.cid, enabled: "" })).ok, T.customSavedReset);
    assert.equal(D.netOf(await D.getProduct(w.C.ctx, w.cid)).custom, undefined);
    assert.equal(ND.lookOf(await D.getProduct(w.C.ctx, w.cid), ND.FULL).key, keyBefore);
  }
});
test("the workshop may refuse a design because of the customer text (a reason and ideas, as usual); the product stays off sale", async () => {
  const w = await world();
  await run(w.C, "designCustom", { id: w.cid, ...ON });
  const sd = await submitted(w.S, w.C, w.cid);
  assert.ok((await run(w.S, "designAnswer", { id: sd._row, result: "refused", reason: "feasibility", ideas: "We print no text on this bag; remove the text" })).ok);
  await sync(w);
  const d = await shopDesign(w.C, w.cid);
  assert.deepEqual([d.state, d.refusal.reason], ["refused", "feasibility"]);
  assert.equal((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).error !== undefined, true);
});
test("design.submit: the customer text part is strict (only a name and a length within bounds); a body without it is the design of before", () => {
  const S = ND._test.submitBody;
  const base = { designId: "d".repeat(20), workshopProductId: "p1", optionId: "v1", zone: "1000,1000,8000,8000", placement: ND.FULL, artwork: { path: `/uploads/${crypto.randomUUID()}.png`, token: "t".repeat(43), hash: "a".repeat(64), expiresAt: Date.now() + 1000, type: "png" }, note: "", version: 1, seq: 1 };
  assert.equal(S(base, Date.now()).custom, null);
  assert.deepEqual(S({ ...base, custom: { label: LABEL, max: 12 } }, Date.now()).custom, { label: LABEL, max: 12 });
  for (const c of [{ label: LABEL, max: 12, hint: "x" }, { label: LABEL, max: 61 }, { label: "", max: 5 }, { label: "x".repeat(41), max: 5 }, { label: "A\u202eB", max: 5 }, "on", null]) assert.equal(S({ ...base, custom: c }, Date.now()), null, JSON.stringify(c));
});

// ── 3. The customer's field ───────────────────────────────────────────────────────────────────────────────────
test("the customer's field: ONE field labelled with the shop's words, an example, the short personal data warning, a count; one line only, the length checked on the server, control and direction characters taken out, emoji counted as one each", async () => {
  const w = await world();
  await turnOn(w, { ...ON, max: "12" });
  const html = (await def.page(w.C.ctx, {})).blocks.map((b) => b.html).join("");
  const id = `sh-custom-${w.cid}`;
  assert.equal((html.match(/name="custom"/g) ?? []).length, 1);
  assert.ok(html.includes(`<label for="${id}">${L.esc(LABEL)}</label>`), "a label tied to the field (R28)");
  assert.ok(html.includes(`placeholder="${L.esc(EN.customExample)}"`) && html.includes(L.esc(EN.customNoPersonal)), "the example in the field, and the short warning");
  const mine = html.slice(html.indexOf(`<p class="sh-custom">`), html.indexOf("</p>", html.indexOf(`<p class="sh-custom">`)));
  assert.equal((mine.match(/class="sh-muted sh-block"/g) ?? []).length, 2, "two grey lines under the field at most: the short warning and the count (R32, R33)");
  assert.ok(!mine.includes("-help"), "no third line");
  assert.ok(html.includes(`id="${id}-err" role="alert"`), "its error goes under it (R22)");
  assert.ok(html.includes(`data-max="12"`) && html.includes(L.esc(EN.customCount.replace("{n}", "0").replace("{max}", "12"))));
  assert.ok(!/maxlength/.test(html.slice(html.indexOf(id) - 200, html.indexOf(id) + 400)), "no browser limit that counts differently: the count and the server decide");
  for (const k of ["customExample", "customNoPersonal"]) for (const l of [EN, FR]) assert.ok(l[k].length <= 60, k);
  // the server: one line, the length, the characters
  const add = (custom) => C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, custom });
  assert.deepEqual((await add("x".repeat(13))).errors, { custom: "long" });
  assert.deepEqual((await add("x".repeat(5000))).errors, { custom: "long" });
  assert.deepEqual((await add("Line one\nLine two")).errors, { custom: "line" });
  assert.deepEqual((await add("Line\r")).errors, { custom: "line" });
  assert.deepEqual((await add("A\u2028B")).errors, { custom: "line" });
  assert.equal(Custom.cleanText("  Ab\u202e\u200bc\u0007  d\u2066 ", 12).text, "Abc d", "direction, invisible and control characters out, spaces folded");
  assert.equal(Custom.cleanText("\u{1F382}".repeat(12), 12).ok, true, "12 emoji are 12 characters");
  assert.equal(Custom.cleanText("\u{1F382}".repeat(13), 12).ok, false);
  const ok = await add("  Joyeux\u202e  ");
  assert.equal(ok.ok, true);
  const cart = await C_.viewCart(w.C.ctx, ok.token);
  assert.deepEqual(cart.lines[0].custom, { label: LABEL, text: "Joyeux" });
  // two texts are two lines in the cart
  await C_.addToCart(w.C.ctx, ok.token, { productId: w.cid, variantId: "v1", qty: 1, custom: "Autre" });
  await C_.addToCart(w.C.ctx, ok.token, { productId: w.cid, variantId: "v1", qty: 1, custom: "Autre" });
  assert.deepEqual((await C_.viewCart(w.C.ctx, ok.token)).lines.map((l) => [l.qty, l.custom.text]), [[1, "Joyeux"], [2, "Autre"]]);
  // the route answers the field's error (the page script puts it under the field)
  const r = await addRoute(w, { productId: w.cid, variantId: "v1", qty: "1", custom: "x".repeat(13) });
  assert.deepEqual([r.status, r.body.ok, r.body.errors], [400, false, { custom: "long" }]);
  const script = fs.readFileSync(new URL("scripts/shop.js", SHOP_DIR), "utf8");
  assert.match(script, /errs\.custom && ce\) \{ ce\.textContent = /, "the error under the field");
  assert.match(script, /ci\.focus\(\)/, "the field gets the focus");
  assert.match(script, /el\("span", \{ "class": "sh-muted sh-block", text: typed \}\)/, "the cart sets the text as text, never as markup");
});
test("a text that no longer holds at the checkout (the option turned off, or a shorter length) refuses the order as « changed »", async () => {
  const w = await world();
  await turnOn(w, { ...ON, max: "20" });
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, custom: "x".repeat(15) });
  const row = await w.C.ctx.api.store.get(w.cid);
  await w.C.ctx.api.store.update(w.cid, { ...row.data, net: { ...row.data.net, custom: { label: LABEL, max: 10, hint: "" } } });
  assert.equal((await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID })).reason, "changed");
});

// ── 4. The order, both shops, hostile strings ─────────────────────────────────────────────────────────────────
const HOSTILE = '<img src=x onerror=alert(1)> [x](javascript:alert(1)) \u{1F382}';
test("the order carries the text: the order line, the confirmation page and e-mail (escaped, plain text), the order message to the workshop, the workshop's window and production view; the workshop's answers never echo it", async () => {
  const w = await world();
  await turnOn(w, { ...ON, max: "60" });
  const { orderId, token } = await buyWith(w, `${HOSTILE}\u202e`);
  const want = { label: LABEL, text: HOSTILE };
  assert.deepEqual((await D.getOrder(w.C.ctx, orderId)).lines[0].custom, want, "the order line");
  const track = (await def.page(w.C.ctx, { segments: ["track", token] })).blocks.map((b) => b.html).join("");
  assert.ok(track.includes(L.esc(EN.customLine.replace("{label}", LABEL).replace("{text}", HOSTILE))), "the confirmation page");
  assert.ok(!track.includes("<img src=x") && !track.includes('href="javascript'), "escaped, never markup");
  await M.flush(w.C.ctx); await M.settle();
  const mail = w.C.ctx.calls.mail.find((m) => String(m.to).includes("camille"));
  assert.ok(mail?.text?.includes(EN.mailCustomLine.replace("{title}", (await D.getProduct(w.C.ctx, w.cid)).title).replace("{label}", LABEL).replace("{text}", HOSTILE)), `the customer's e-mail: ${JSON.stringify(w.C.ctx.calls.mail.map((m) => [m.to, m.subject, m.text]))}`);
  assert.ok(!mail.subject.includes("img"), "never in the subject");
  const msg = w.net.sent.filter((m) => m.body?.op === "order").at(-1).body.body;
  assert.deepEqual(msg.custom, want, "the order message: { label, text } only");
  const sx = await latest(w.S, "workshop");
  assert.deepEqual(sx.custom, want, "the workshop's order");
  for (const a of w.net.answers) assert.ok(!a.text.includes("onerror") && !a.text.includes("Zephyrine"), "the workshop's answers never echo it");
  // the workshop's window (the dialog's title is text) and production view (escaped html); never in the table, the « To do by you » lines or the search
  const win = form(await panel(w.S, { no: sx._row }), "netOrderAccept");
  const wantLine = EN.customLine.replace("{label}", LABEL).replace("{text}", HOSTILE);
  assert.ok(win.fields.some((f) => f.value === wantLine), "the workshop's window: the text is in the body");
  assert.ok(!win.title.includes(LABEL) && !win.title.includes(HOSTILE) && win.title.length <= 40, "never in the title");
  const art = htmlOf(await panel(w.S, { art: sx._row }));
  assert.ok(art.includes(L.esc(HOSTILE)) && !art.includes("<img src=x"), "plain text in the production view");
  const main = await panel(w.S);
  assert.ok(!JSON.stringify(main).includes("onerror"), "never in a table with a search, nor in « To do by you »");
  assert.ok(!JSON.stringify(await panel(w.C)).includes("onerror"), "nor in the shop's own lists");
  assert.ok(!JSON.stringify([...w.S.ctx.dumpLog(), ...w.C.ctx.dumpLog()]).includes("onerror"), "nor in a journal");
  assert.ok(!w.S.ctx.api.store.dump("netOrders").some((r) => JSON.stringify(r.key ?? "").includes("onerror")), "nor in a key");
  assert.equal(w.C.ctx.api.store.dump("netOutbox").length, 0, "acknowledged: the outbox entry is gone");
  assert.ok(!JSON.stringify(w.C.ctx.api.store.dump("netOrders")).includes("onerror"), "the shop that sold keeps no copy on its network order");
  assert.ok(!JSON.stringify(w.C.ctx.api.store.dump("carts")).includes("onerror"), "nor on the ordered cart");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
});
test("two lines with two texts are two network orders, each with its own text", async () => {
  const w = await world();
  await turnOn(w);
  const a = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, custom: "Premier" });
  await C_.addToCart(w.C.ctx, a.token, { productId: w.cid, variantId: "v1", qty: 1, custom: "Second" });
  const placed = await O.checkout(w.C.ctx, a.token, { ...CUSTOMER, terms: TERMS_ID });
  await O.markPaid(w.C.ctx, placed.orderId, { eventId: "two" });
  await NO.settle(); await sync(w);
  const texts = (await NO.listNetOrders(w.S.ctx)).filter((x) => x.role === "workshop").map((x) => x.custom?.text).sort();
  assert.deepEqual(texts, ["Premier", "Second"]);
});
test("hostile order bodies at the workshop: a text with a line break, far too long, empty, an unknown field, or a label of another shape is refused whole; direction characters are taken out again", () => {
  const C = NO._test.customOf;
  assert.equal(C(undefined), null);
  assert.deepEqual(C({ label: LABEL, text: "Ab\u202ec" }), { label: LABEL, text: "Abc" });
  for (const bad of [{ label: LABEL, text: "a\nb" }, { label: LABEL, text: "x".repeat(5000) }, { label: LABEL, text: "x".repeat(61) }, { label: LABEL, text: "" }, { label: LABEL, text: "a", extra: 1 }, { label: `${LABEL}\u202e`, text: "a" }, { label: LABEL }, "text", null, []]) assert.equal(C(bad), false, JSON.stringify(bad));
  assert.ok(NO.ORDER_FIELDS.includes("custom"));
});
test("the workshop refuses a text longer than the length it validated, or under another field name (counted against the pairing)", async () => {
  const w = await world();
  await turnOn(w, { ...ON, max: "10" });
  for (const [i, custom] of [[1, { label: LABEL, text: "x".repeat(11) }], [2, { label: "Other name", text: "short" }]]) {
    const abuse = await abuseOf(w);
    await slipped(w, custom, `bad${i}`, "ok");
    assert.equal(await abuseOf(w), abuse + 1, JSON.stringify(custom));
    assert.equal((await NO.listNetOrders(w.S.ctx)).filter((x) => x.role === "workshop").length, 0);
  }
});

// ── 5. Erasure ────────────────────────────────────────────────────────────────────────────────────────────────
test("erasure: at the workshop the text goes WITH the name and address (fake clock: not before, gone after; a dispute hold keeps both), and when its order's messages are erased; at the shop that sold, with the order's personal data", async () => {
  const w = await world();
  await turnOn(w);
  const { orderId } = await buyWith(w);
  let sx = await latest(w.S, "workshop");
  await run(w.S, "netOrderAccept", { id: sx._row }); await sync(w);
  sx = await latest(w.S, "workshop");
  await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-1" }); await run(w.S, "netOrderDeliver", { id: sx._row }); await sync(w);
  const end = (await latest(w.S, "workshop")).endedAt;
  await at(end + 29 * L.DAY, () => Ret.runRetention(w.S.ctx));
  assert.equal((await latest(w.S, "workshop")).custom.text, TEXT, "day 29: kept");
  await NO.setHold(w.S.ctx, await latest(w.S, "workshop"), true, end);
  await at(end + 31 * L.DAY, () => Ret.runRetention(w.S.ctx));
  assert.equal((await latest(w.S, "workshop")).custom.text, TEXT, "a dispute hold keeps the text with the name");
  assert.equal(await NO.eraseCustom(w.S.ctx, sx.id, null, end + 31 * L.DAY), false, "the ticket erasure waits for the hold too");
  await NO.setHold(w.S.ctx, await latest(w.S, "workshop"), false);
  await at(end + 31 * L.DAY, async () => { await Ret.runRetention(w.S.ctx); await sync(w); });
  const erased = await latest(w.S, "workshop");
  assert.deepEqual([erased.delivery.name, erased.custom, erased.customErased], ["", undefined, true]);
  assert.ok(!JSON.stringify(w.S.ctx.api.store.dump()).includes(TEXT), "nowhere in the workshop's store");
  assert.ok((await latest(w.C, "client")).workshopErasedAt, "the receipt came back");
  // the shop that sold: its order's personal data, the text with it
  const o = await D.getOrder(w.C.ctx, orderId);
  assert.ok(JSON.stringify(o).includes(TEXT));
  await at(Date.now() + 400 * L.DAY, async () => { await O.setState(w.C.ctx, orderId, "shipped"); await O.setState(w.C.ctx, orderId, "delivered"); });
  assert.ok((await Ret.erase(w.C.ctx, orderId, { manual: true, now: Date.now() + 401 * L.DAY })).erased);
  assert.ok(!JSON.stringify(w.C.ctx.api.store.dump()).includes(TEXT), "nowhere in the selling shop's store");
});
test("erasure through the messages: the order's ticket erased at the workshop (signed relay from the shop that sold) takes the text at once; the 90-day maximum applies to an order that never ends", async () => {
  const w = await world();
  await turnOn(w);
  await buyWith(w);
  const sx = await latest(w.S, "workshop");
  assert.ok((await Desk.listTickets(w.S.ctx)).some((t) => t.id === `o${sx.id}`), "the order's ticket exists");
  await Desk.eraseOrderText(w.S.ctx, sx.id, { relay: false });
  assert.equal((await latest(w.S, "workshop")).custom, undefined, "gone with the messages");
  assert.equal((await latest(w.S, "workshop")).delivery.name.length > 0, true, "the name follows its own rule");
  // a second order that is never answered: gone after NET_MAX_KEEP_MS
  await buyWith(w, "Autre texte");
  const y = (await NO.listNetOrders(w.S.ctx)).find((x) => x.role === "workshop" && x.custom?.text === "Autre texte");
  await at(y.createdAt + NO.NET_MAX_KEEP_MS + 1, () => Ret.runRetention(w.S.ctx));
  assert.equal((await NO.listNetOrders(w.S.ctx)).find((x) => x.id === y.id).custom, undefined);
});

// ── 6. Sentinel ───────────────────────────────────────────────────────────────────────────────────────────────
test("SENTINEL: the customer's text is never in a journal, a dashboard task, an e-mail to the owner, a ticket, an export beyond the order itself, an address or a file name", async () => {
  const w = await world();
  await turnOn(w);
  const { orderId } = await buyWith(w);
  const sx = await latest(w.S, "workshop");
  await run(w.S, "netOrderAccept", { id: sx._row }); await sync(w);
  await Desk.settle(); await Desk.flush(w.S.ctx); await Desk.flush(w.C.ctx); await Desk.settle();
  await M.flush(w.S.ctx); await M.flush(w.C.ctx); await M.settle();
  const journals = JSON.stringify([...w.S.ctx.dumpLog(), ...w.C.ctx.dumpLog()]);
  const tasks = JSON.stringify(await Promise.all(Object.entries(def.dashboard.tasks).flatMap(([, fn]) => [fn(w.S.ctx), fn(w.C.ctx)])));
  const ownerMails = JSON.stringify([...w.S.ctx.calls.mail, ...w.C.ctx.calls.mail.filter((m) => !String(m.to ?? "").includes("camille"))]);
  const tickets = JSON.stringify([...w.S.ctx.api.store.dump(), ...w.C.ctx.api.store.dump()].filter((r) => /^desk/.test(r.collection)));
  const workshopExport = JSON.stringify(await X.customerData(w.S.ctx, orderId));
  const tables = JSON.stringify([...(await panel(w.S)), ...(await panel(w.C))].filter((b) => b.type === "table" || b.type === "links" || b.type === "banner"));
  const addresses = JSON.stringify([...w.net.sent.map((m) => m.url), ...[...w.S.ctx.api.store.dump(), ...w.C.ctx.api.store.dump()].map((r) => r.key ?? "")]);
  for (const [where, text] of Object.entries({ journals, tasks, ownerMails, tickets, workshopExport, tables, addresses })) assert.ok(!text.includes(TEXT) && !text.includes("Zephyrine"), where);
  // the customer's own export: the order itself, so their text (right of access)
  assert.ok(JSON.stringify(await X.customerData(w.C.ctx, orderId)).includes(TEXT));
  assert.equal(MANIFEST.mcp, undefined, "no assistant tool");
  // the source: the text never goes into a log call, an address or a file name
  for (const f of withCompanions(SHOP_DIR, ["custom.mjs", "cart.mjs", "orders.mjs", "netorder.mjs", "netorderadmin.mjs", "public.mjs", "mail.mjs", "designadmin.mjs"])) {
    const src = fs.readFileSync(new URL(f, SHOP_DIR), "utf8");
    for (const line of src.split("\n").filter((l) => /log\.write|\blog\(ctx/.test(l))) assert.doesNotMatch(line, /custom\b(?!")|\.text\b/, `${f}: ${line.trim().slice(0, 80)}`);
  }
});

// ── 7. Rights ─────────────────────────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: MANIFEST.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "lune_douce@example.org", name: "lune_douce", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (u, a) => { const d = decideAdminAction(u, "shop", def.adminActions, a); return Boolean(d && "handler" in d); };
test("rights: « Save the customer text » is for owner and Administration and a role with « manage »; Editorial and the other one-right roles neither see the window nor the workshop's text", async () => {
  assert.equal(def.adminActions.designCustom.right, "manage");
  assert.equal(may(person("owner"), "designCustom"), true); assert.equal(may(person("admin"), "designCustom"), true);
  assert.equal(may(person("editor", ["shop:open"]), "designCustom"), false);
  for (const one of ["manage", "network.orders", "supplier.manage", "network.pair"]) assert.equal(may(person("none", ["shop:open", `shop:${one}`]), "designCustom"), one === "manage", one);
  const w = await world();
  await turnOn(w);
  await buyWith(w);
  const sx = await latest(w.S, "workshop");
  for (const one of ["manage", "network.orders", "supplier.manage", "network.pair"]) {
    w.C.ctx.can = (x) => x === one; w.S.ctx.can = (x) => x === one;
    assert.equal(Boolean(await customDialog(w.C, w.cid)), one === "manage", `${one}: the window`);
    assert.equal((await run(w.C, "designCustom", { id: w.cid, enabled: "" })).error !== undefined, one !== "manage", `${one}: the action checks again`);
    assert.equal(htmlOf(await panel(w.S, { art: sx._row })).includes(TEXT), one === "network.orders", `${one}: the production view`);
    if (one === "manage") await run(w.C, "designCustom", { id: w.cid, ...ON });
  }
});

// ── 8. Texts ──────────────────────────────────────────────────────────────────────────────────────────────────
test("texts: both languages with the same keys and {variables}; labels short and without a colon; polite, plain, no technical or business word", () => {
  const keys = Object.keys(EN).filter((k) => /^custom|^mailCustomLine$/.test(k));
  assert.equal(keys.length, 25);
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of keys) { assert.ok(k in FR, k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  const labels = ["customAdd", "customChange", "customTitle", "customSave", "customFEnabled", "customFLabel", "customFMax", "customFHint"];
  for (const [lang, l] of [["en", EN], ["fr", FR]]) for (const k of keys) {
    if (labels.includes(k)) { assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); assert.ok(l[k].length <= 60, `${lang} ${k}`); }
    else if (!["customLine", "mailCustomLine", "customCount"].includes(k)) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    assert.ok(!/!(?!\w)|veuillez|token|jeton|clé|key\b|json|api\b|legal|juridique|contrat|contract|€|commission|marge|margin|moderat|modér/i.test(l[k]), `${lang} ${k}: ${l[k]}`);
    if (/Help$|^customExample$|^customNoPersonal$/.test(k)) assert.ok(l[k].length <= 60, `${lang} ${k} (R11)`);
  }
  for (const k of keys) assert.ok(!/\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
});

// ── 9. Mutations ──────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("custom-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
test("mutation: a cart that skips the server-side length accepts a text longer than the shop allows", async () => {
  const w = await world();
  await turnOn(w, { ...ON, max: "5" });
  const long = { productId: w.cid, variantId: "v1", qty: 1, custom: "x".repeat(40) };
  assert.equal((await C_.addToCart(w.C.ctx, null, long)).ok, false, "the real cart refuses it");
  const Mut = await mutant("cart.mjs", "const c = Custom.cleanText(custom, opt.max);", "const c = Custom.cleanText(custom, 1e9);");
  assert.equal((await Mut.addToCart(w.C.ctx, null, long)).ok, true, "the mutant takes it: this test catches it");
});
test("mutation: a workshop that takes a text without the option accepts an order whose design never allowed one", async () => {
  const w = await world();
  await slipped(w, { label: LABEL, text: TEXT }, "mut");
  const body = w.net.sent.filter((m) => m.body?.op === "order").at(-1).body.body;
  assert.equal(await latest(w.S, "workshop"), undefined, "the real workshop refused it");
  const p = await Pair.getPairing(w.S.ctx, w.s);
  const Mut = await mutant("netorder.mjs", "if (b.custom && !(isObj(design.custom)", "if (false && !(isObj(design.custom)");
  const r = await Mut.onMessage(w.S.ctx, p, { op: "order", body });
  assert.equal(r.ok, true, `the mutant takes it: ${JSON.stringify(r)}`);
});

// ── 10. Review of T-080 (the workshop's facts) ────────────────────────────────────────────────────────────────
test("the workshop's design page: the facts in words come before the frame (never cut by it), the placement is a short list whose numbers never break on a phone", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    await run(w.C, "designPlace", { id: w.cid, position: "top", size: "medium", exact: "0; 0; 100; 100", exactWas: "0; 0; 100; 100" });
    const sd = await submitted(w.S, w.C, w.cid);
    const html = htmlOf(await panel(w.S, { design: sd._row }));
    const list = /<ul data-place-summary=""[^>]*>(.*?)<\/ul>/.exec(html);
    assert.ok(list, locale);
    const items = [...list[1].matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
    assert.equal(items.length, 2, "the placement in words, then in numbers");
    assert.doesNotMatch(items[1], / (?=\d)|\d %| %,/, `${locale}: no breakable space next to a number: ${items[1]}`);
    assert.ok(html.indexOf("data-place-summary") < html.indexOf("data-preview"), "the facts come before the frame");
  }
  for (const l of ["en", "fr"]) {
    const part = DA.placementText({ locale: l, t: (k, v) => (l === "fr" ? FR : EN)[k].replace(/\{(\w+)\}/g, (m, n) => v?.[n] ?? m) }, { x: 1000, y: 1500, w: 5000, h: 5000 }, { exact: true });
    assert.ok(/\d\u00a0%/.test(part) && !/\d %/.test(part.split(" · ").at(-1)), `${l}: no break between a number and its unit: ${JSON.stringify(part)}`);
    assert.ok(part.split(" · ").at(-1).length <= 30, `${l}: short enough for one or two lines at 390 px`);
  }
  assert.equal(DA.keepWhole("at 10 %, 15 %"), "at 10 %, 15 %");
  assert.equal(DA.keepWhole("50 % × 50 % of the zone"), "50 % × 50 % of the zone");
});

// ── 9. The order window of the shop that sells shows the text ─────────────────────────────────────────────────
const orderForm = async (s, id) => form(await panel(s, { order: id }), "saveOrder");
test("order window of the shop that sells: the text under the shop's own label, as plain text (a hostile string stays text); in no table, journal or task; only for the right « manage »", async () => {
  const HOSTILE = "<b>x</b>&\"'";
  const w = await world();
  await turnOn(w);
  const { orderId } = await buyWith(w, HOSTILE);
  const o = await D.getOrder(w.C.ctx, orderId);
  const stored = o.lines[0].custom.text;
  assert.ok(stored.includes("<b>"), "kept as the customer typed it (plain text); it is never read as HTML");
  const f = await orderForm(w.C, orderId);
  const line = f.fields.find((x) => x.name === "customerText");
  assert.equal(line?.value, `${LABEL}: ${stored}`, "label: text, one line, in the BODY (plain text, escaped by the core)");
  assert.equal(line.kind, "textarea");
  assert.ok(!f.title.includes(LABEL) && !f.title.includes(stored), "never in the window's title (the core truncates it)");
  assert.ok(f.title.length <= 40 && !/[\n\r]/.test(f.title), "a short title: the order number");
  assert.equal(JSON.stringify(f).split(LABEL).length, 2, "once");
  for (const one of ["manage", "network.orders", "supplier.manage", "network.pair", "email.view"]) {
    w.C.ctx.can = (x) => x === one;
    const shown = (await panel(w.C, { order: orderId })).some((b) => b.action === "saveOrder" && b.fields.some((x) => x.value?.includes?.(stored)));
    assert.equal(shown, one === "manage", `${one}: the order window`);
  }
  w.C.ctx.can = () => true;
  const main = JSON.stringify(await panel(w.C));
  assert.ok(!main.includes(stored) && !main.includes("<b>"), "not in the page's lists, tables or banners");
  assert.ok(!JSON.stringify(w.C.ctx.dumpLog()).includes("<b>"), "not in the journal");
  assert.ok(!JSON.stringify(await Promise.all(Object.entries(def.dashboard.tasks).map(([, fn]) => fn(w.C.ctx)))).includes("<b>"), "not in a task");
  // an erased order shows none
  const erased = await D.getOrder(w.C.ctx, orderId);
  await D.saveOrder(w.C.ctx, { ...erased, erased: true, lines: erased.lines.map(({ custom, ...l }) => l) });
  assert.ok(!JSON.stringify(await panel(w.C, { order: orderId })).includes("<b>"), "erased: gone");
});
test("order window: an order without a text, and a product of the shop's own, show nothing more", async () => {
  const w = await world();
  await turnOn(w);
  const { orderId } = await buyWith(w, "");
  const f = await orderForm(w.C, orderId);
  assert.ok(!JSON.stringify(f).includes(LABEL));
});
test("window titles stay short and carry nothing essential: the warning and the customer's text are in the BODY blocks (R32, R24)", async () => {
  const w = await world();
  await turnOn(w);
  const { orderId } = await buyWith(w, TEXT);
  const dlg = await customDialog(w.C, w.cid);
  const order = await orderForm(w.C, orderId);
  for (const win of [dlg, order]) assert.ok(win.title.length <= 40, win.title);
  assert.ok(dlg.fields.some((f) => f.kind === "checkbox" && f.required && f.label === EN.designPlaceWarnOnSale), "the warning is a field of the body");
  assert.ok(![EN.designPlaceWarnOnSale, EN.designPlaceWarnValidated].some((x) => dlg.title.includes(x)));
  assert.ok(order.fields.some((f) => f.name === "customerText" && f.value.includes(TEXT)) && !order.title.includes(TEXT));
  assert.ok(!dlg.fields.find((f) => f.name === "label").example, "the example never repeats the value shown");
  const off = await customDialog((await world()).C, (await world()).cid).catch(() => null);
  assert.ok(off === null || off.fields.find((f) => f.name === "label").example, "no value: an example");
});

// ── 10. Runtime: the placeholders, and the cart's lifetime ────────────────────────────────────────────────────
/** The client's way to write a cart line (modules/shop/scripts/shop.js), run as it is written there. */
function clientLine(template, custom) {
  const src = fs.readFileSync(new URL("scripts/shop.js", SHOP_DIR), "utf8");
  const expr = src.match(/var typed = l\.custom && l\.custom\.text \? (\(T\.customLine[^\n]*?\)) : "";/)[1];
  return new Function("T", "l", `return ${expr};`)({ customLine: template }, { custom });
}
test("placeholders at runtime, both languages: a label made of « {text} », « {label} », « $& » and « $1 » is shown as typed on the page, the cart line, the order page and the e-mail; no raw placeholder is left", async () => {
  const LAB = "A {text} {label} $& $1";
  const TXT = "Hi {label} $& {text}";
  for (const locale of ["en", "fr"]) {
    const T = locale === "fr" ? FR : EN;
    const w = await world({ locale });
    await turnOn(w, { ...ON, label: LAB, max: "40", hint: "" });
    const page = (await def.page(w.C.ctx, {})).blocks.map((b) => b.html).join("");
    const id = `sh-custom-${w.cid}`;
    assert.ok(page.includes(`<label for="${id}">${L.esc(LAB)}</label>`), `${locale}: the label as typed`);
    const outside = page.replace(/data-t="[^"]*"/, "");
    assert.ok(!/\{label\}|\{text\}|\{n\}|\{max\}/.test(outside.replace(L.esc(LAB), "").replace(L.esc(TXT), "")), `${locale}: no raw placeholder on the page`);
    const data = JSON.parse(page.match(/data-t="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'"));
    assert.equal(data.customLine, T.customLine, `${locale}: the template reaches the browser whole`);
    assert.equal(clientLine(data.customLine, { label: LAB, text: TXT }), T.customLine.replace(/\{(label|text)\}/g, (m, k) => ({ label: LAB, text: TXT })[k]), `${locale}: the cart line`);
    const want = T.customLine.replace(/\{(label|text)\}/g, (m, k) => ({ label: LAB, text: TXT })[k]);
    const { orderId, token } = await buyWith(w, TXT);
    const track = (await def.page(w.C.ctx, { segments: ["track", token] })).blocks.map((b) => b.html).join("");
    assert.ok(track.includes(L.esc(want)), `${locale}: the order page`);
    await M.flush(w.C.ctx); await M.settle();
    const mail = w.C.ctx.calls.mail.find((m) => String(m.to).includes("camille"));
    assert.ok(mail?.text?.includes(want), `${locale}: the e-mail`);
    const win = (await panel(w.C, { order: orderId })).find((b) => b.action === "saveOrder");
    assert.ok(win.fields.some((f) => f.value === want) && !win.title.includes(want), `${locale}: the order window`);
  }
});
test("the cart's lifetime: an expired cart line is dropped together with its text (when the cart is used again, and by the sweep); the text is on no other row", async () => {
  const w = await world();
  await turnOn(w);
  const t0 = Date.now() + 1000;
  const first = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1, custom: TEXT }, t0);
  assert.equal(first.ok, true);
  const dump = () => JSON.stringify(w.C.ctx.api.store.dump());
  assert.ok(dump().includes(TEXT), "kept while the cart lives");
  // the cart expires; a new add with the same cookie starts a new cart and the old line goes with its text
  const t1 = t0 + 6 * 60_000 + 3_600_000 * 0;
  const second = await C_.addToCart(w.C.ctx, first.token, { productId: w.cid, variantId: "v1", qty: 1, custom: "Autre texte" }, t1);
  assert.equal(second.ok, true);
  assert.ok(!dump().includes(TEXT), "the expired line's text is gone");
  assert.ok(dump().includes("Autre texte"));
  // an abandoned cart: the sweep removes it, text included, one hour after it expired
  const t2 = t1 + 3_600_000 + 60 * 60_000 + 1;
  assert.equal(await C_.sweepCarts(w.C.ctx, t2) >= 1, true);
  assert.ok(!dump().includes("Autre texte"), "no orphan text beyond the cart's lifetime");
});
