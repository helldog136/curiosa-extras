// Shop (experimental, not published): the public cart and tracking page (A9b-2). Regular cart rows, a folded code field that shows it opens, a terms link that looks like a link,
// a way to reach the shop when a payment fails or the shop is closed (the address already on the legal pages, nothing invented), and a removal that takes only the clicks the visitor saw.
// All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, SELLER } from "./helpers/shopOpen.mjs";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const css = fs.readFileSync(`${DIR}/public.mjs`, "utf8"), script = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");

let n = 0;
function mk({ locale = "en", seller = true, legal = true } = {}) {
  const ctx = fakeCtx({ mailConfigured: true, key: `pb${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller, legal });
  ctx.instance.id = `pbid${n}`;
  ctx.can = () => true;
  return ctx;
}
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "5", published: "on", ...over });
  assert.ok(r.value, JSON.stringify(r.errors));
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const html = async (ctx, segments = []) => (await def.page(ctx, { segments })).blocks[0].html;
const rule = (selector) => new RegExp(`${selector.replace(/[.[\]()*+?^$|\\]/g, "\\$&")}\\{([^}]*)\\}`);
const place = async (ctx, p) => {
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const r = await O.checkout(ctx, c.token, { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: (await import("./helpers/shopOpen.mjs")).TERMS_ID }, Date.now(), { holdMs: 600_000 });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
};

test("#25 cart rows: every row (item, discount) has the same shape, label left, amount right, one action under it on a phone and beside it on a wide screen, 44 px", () => {
  assert.match(script, /function row\(label, amount, button\)/);
  assert.match(script, /ul\.appendChild\(row\(l\.qty/); assert.match(script, /ul\.appendChild\(row\(\(T\.promoLine/, "the discount is a row of the same list");
  assert.doesNotMatch(script, /sh-promo-line/);
  assert.match(css, rule(".sh-lines .sh-row"));
  assert.match(css, /\.sh-row \.sh-btn\{grid-column:1\/-1;justify-self:start\}/, "phone: the action sits under its row, always at the left");
  assert.match(css, /@media\(min-width:40rem\)\{\.sh-lines \.sh-row\{grid-template-columns:1fr 6\.5rem 11rem\}\.sh-row \.sh-btn\{grid-column:auto;justify-self:end\}\}/, "wide: fixed columns, so the amounts line up");
  assert.match(css, /\.sh-row \.sh-rp\{[^}]*text-align:right/);
  assert.match(css, /\.sh-btn\{min-height:44px/);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(script));
});

test("#26 the folded code field shows that it opens (an arrow that turns) and carries one visible label", () => {
  assert.match(css, /\.sh-promo summary\{[^}]*min-height:44px[^}]*border:1px solid var\(--v-line\)[^}]*list-style:none/);
  assert.match(css, /\.sh-promo summary::after\{content:"";[^}]*border-right:2px solid currentColor;border-bottom:2px solid currentColor;[^}]*rotate\(45deg\)/);
  assert.match(css, /\.sh-promo\[open\] summary::after\{[^}]*rotate\(-135deg\)/, "open: the arrow turns");
  assert.match(css, /\.sh-promo summary:focus-visible/);
  assert.doesNotMatch(script, /el\("label", \{ "for": "sh-promo"/, "no second visible label under the title");
  assert.match(script, /id: "sh-promo"[^)]*"aria-label": T\.promoLabel/, "the field keeps its accessible name");
});

test("#27 the terms link is underlined like a link, in the cart and in the legal links; the box label stays a 44 px target", () => {
  assert.match(css, /\.sh-link,\.sh-nav a\{text-decoration:underline/);
  assert.match(css, /\.sh-link\{[^}]*min-height:44px/); assert.match(css, /\.sh-check\{[^}]*min-height:44px/);
  assert.match(script, /"class": "sh-link", text: T\.readTerms/);
});

test("#30 a failed payment leaves a way to reach the shop besides trying again; nothing is shown when no address is known", async () => {
  for (const [locale, messages, word] of [["en", en, "Contact the shop at "], ["fr", fr, "Contactez la boutique à l'adresse "]]) {
    const ctx = mk({ locale });
    const p = await product(ctx);
    const r = await place(ctx, p);
    const o = await D.getOrder(ctx, r.orderId);
    o.payment = { providerId: "id-fake", providerRef: "tr_fake1x1", state: "failed", checkedAt: Date.now() }; await D.saveOrder(ctx, o);
    const track = (await html(ctx, ["track", r.token])).replaceAll("&#39;", "'");
    assert.ok(track.includes(messages.payFailed), locale);
    assert.ok(track.includes(`${word}<a class="sh-link" href="mailto:${SELLER.email}">${SELLER.email}</a>`), `${locale}: ${track.slice(track.indexOf("sh-contact") - 20, track.indexOf("sh-contact") + 200)}`);
    assert.ok(track.indexOf(messages.tryAgain) > 0 && track.indexOf(messages.tryAgain) < track.indexOf(`class="sh-contact"`), "after the button that tries again");
  }
  // The payment page that could not be opened says "contact the shop": the address is there too.
  const ctx = mk(); const p = await product(ctx); const r = await place(ctx, p);
  const o = await D.getOrder(ctx, r.orderId); o.history.push({ s: "payment_start_failed", at: new Date().toISOString(), by: "system" }); await D.saveOrder(ctx, o);
  assert.match(await html(ctx, ["track", r.token]), /mailto:contact@example\.org/);
  // The seller typed an address but the legal notice is not published: the address is not made public by the setup.
  const unpub = await D.getOrder(ctx, r.orderId); assert.ok(unpub);
  const row = await ctx.api.store.getByKey("config", "legal"); await ctx.api.store.update(row.id, { ...row.data, notice: null });
  assert.doesNotMatch(await html(ctx, ["track", r.token]), /class="sh-contact"|mailto:/, "notice not published: no address after a failed payment");
  // No address known: no line, no invented one.
  const bare = mk({ seller: false }); const q = await product(bare);
  const placed = await C.addToCart(bare, null, { productId: q.id, variantId: q.variants[0].id, qty: 1 }, Date.now());
  assert.equal(placed.ok, true);
  assert.doesNotMatch(await html(bare), /class="sh-contact"|mailto:/);
});

test("#31 a closed shop gives the address to write to and no invented reopening date", async () => {
  for (const [locale, messages, word] of [["en", en, "Contact the shop at"], ["fr", fr, "Contactez la boutique à l&#39;adresse"]]) {
    const ctx = mk({ locale });
    await product(ctx);
    assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
    const page = (await html(ctx)).split("</style>")[1];
    assert.ok(page.includes(messages.shopClosed.replace("'", "&#39;")), locale);
    assert.ok(page.includes(word) || page.includes(word.replace("&#39;", "'")), `${locale} ${page.slice(page.indexOf("sh-card"), page.indexOf("sh-card") + 400)}`);
    assert.ok(page.includes(`href="mailto:${SELLER.email}"`));
    assert.doesNotMatch(page, /reopen|rouvr|\d{4}|Plush fox|sh-add/i, "no date, no product, no form");
  }
  const unpublished = mk({ legal: false });   // set-up not finished: address typed, legal pages not published
  assert.doesNotMatch(await html(unpublished), /class="sh-contact"|mailto:/, "closed before the legal notice is published: no address");
  assert.match(await html(unpublished), /The shop is closed\./);
  const none = mk({ seller: false });
  assert.doesNotMatch(await html(none), /mailto:/, "no address known: the sentence alone");
});

test("the contact sentence: same variable in both languages, short, neutral, no word the person should not read", () => {
  assert.equal(en.contactLine, "Contact the shop at {email}"); assert.equal(fr.contactLine, "Contactez la boutique à l'adresse {email}");
  for (const s of [en.contactLine, fr.contactLine]) { assert.ok(s.split(/\s+/).length <= 20); assert.ok(!/[:!]/.test(s)); assert.match(s, /\{email\}/); }
});

test("N6 removing a line takes the clicks the visitor saw, not one made since (another tab)", async () => {
  const ctx = mk(); const p = await product(ctx);
  let token = null;
  for (let i = 0; i < 2; i++) token = (await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now())).token;
  const seen = (await C.viewCart(ctx, token)).lines[0];
  assert.deepEqual(seen.rids.length, 2); assert.equal(seen.rid, seen.rids[0]);
  await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());   // a third click, elsewhere, after the line was drawn
  assert.equal((await C.removeLine(ctx, token, seen.rid, Date.now(), seen.rids)).ok, true);
  const after = (await C.viewCart(ctx, token)).lines;
  assert.equal(after.length, 1); assert.equal(after[0].qty, 1, "the click made since stays in the cart");
  // Without the list (an older page), the whole item still goes.
  assert.equal((await C.removeLine(ctx, token, after[0].rid)).ok, true);
  assert.equal((await C.viewCart(ctx, token)).lines.length, 0);
  // The route reads the list the page sends.
  const f = new FormData(); f.set("rid", seen.rid); f.set("rids", seen.rids.join(","));
  assert.match(fs.readFileSync(`${DIR}/routes.mjs`, "utf8"), /get\("rids"\)/);
  assert.match(script, /rids: \(l\.rids \|\| \[l\.rid\]\)\.join\(","\)/);
});

test("an address with $& in it is written as typed in the contact line", async () => {
  const ctx = mk(); await product(ctx);
  const row = await ctx.api.store.getByKey("config", "seller"); await ctx.api.store.update(row.id, { ...row.data, email: "a$&b@example.org" });
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  const page = await html(ctx);
  assert.ok(page.includes(`href="mailto:a$&amp;b@example.org">a$&amp;b@example.org</a>`), page.slice(page.indexOf("class=\"sh-contact\"")));
});
