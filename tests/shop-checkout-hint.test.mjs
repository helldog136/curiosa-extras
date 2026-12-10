// Shop 0.3.2: the REAL cart script (modules/shop/scripts/shop.js) runs in a small fake browser, and its requests go to the REAL routes of the module.
// (a) With delivery zones, the order button is greyed until a country is chosen: one line under it says why, only then, tied to the button, in a live region
//     that is in the page before its text arrives (so it is read out).
// (c) The links to the legal pages point at the shop's own address (/shop/legal, /shop/terms): /m/<key>/ serves only the routes (cart, checkout…), never a page.
// Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop } from "./helpers/shopOpen.mjs";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const en = JSON.parse(fs.readFileSync(`${DIR}/locales/en.json`, "utf8")), fr = JSON.parse(fs.readFileSync(`${DIR}/locales/fr.json`, "utf8"));
const SCRIPT = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const Ship = await import("../modules/shop/shipping.mjs");

let n = 0;
function mk({ locale = "en" } = {}) {
  const ctx = fakeCtx({ key: `hint${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "fr" ? fr : en, settings: {}, site: { name: "Atelier", tagline: "", logo: null } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx);
  ctx.instance.id = `hintid${n}`;
  ctx.can = () => true;
  return ctx;
}
const zones = (ctx) => Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5", price_europe: "8", price_world: "" }).value);
const flat = (ctx) => Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "4" }).value);
async function product(ctx) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "9", published: "on" });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// ── A browser just big enough for the cart script ──────────────────────────────────────────────────────────────
class El {
  constructor(tag, doc) { this.tagName = tag.toUpperCase(); this.doc = doc; this.attrs = {}; this.children = []; this.parent = null; this.listeners = {}; this.disabled = false; this.selected = false; this.checked = false; this.open = false; this._text = ""; this.dataset = {}; this._v = ""; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  get id() { return this.attrs.id ?? ""; }
  get name() { return this.attrs.name ?? ""; }
  get className() { return this.attrs.class ?? ""; }
  set className(v) { this.attrs.class = String(v); }
  get value() { if (this.tagName === "SELECT") { const o = this.children.find((c) => c.selected) ?? this.children[0]; return o ? o.getAttribute("value") ?? "" : ""; } return this._v || (this.attrs.value ?? ""); }
  set value(v) { this._v = String(v); }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { for (const c of this.children) c.parent = null; this.children = []; this._text = String(v); if (this.attrs.id === "sh-why") this.doc.whyLog.push({ text: this._text, inPage: Boolean(this.doc.root && this.doc.root.contains(this)) }); }
  contains(x) { for (let y = x; y; y = y.parent) if (y === this) return true; return false; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  dispatch(t) { const ev = { type: t, target: this, preventDefault() {} }; for (let x = this; x; x = x.parent) for (const f of x.listeners[t] || []) f.call(x, ev); }
  focus() { this.doc.activeElement = this; }
  *all() { for (const c of this.children) { yield c; yield* c.all(); } }
  querySelector(sel) { const cls = sel.replace(/^\./, ""); for (const x of this.all()) if (x.className.split(/\s+/).includes(cls)) return x; return null; }
  get elements() { const out = {}; for (const x of this.all()) if (x.name) out[x.name] = x; return out; }
}
/** Runs the shop page's cart: the html of def.page gives the section and its data; every fetch of the script goes to def.routes with the visitor's cart cookie. */
async function browse(ctx, cookie) {
  const html = (await def.page(ctx, {})).blocks[0].html;
  const doc = { readyState: "complete", activeElement: null, documentElement: { lang: ctx.locale }, listeners: {}, addEventListener() {}, whyLog: [] };
  doc.createElement = (tag) => new El(tag, doc);
  const root = new El("section", doc);
  root.setAttribute("id", "shop-cart");
  doc.root = root;
  for (const [, k, val] of html.match(/<section id="shop-cart"[^>]*>/)[0].matchAll(/data-([a-z]+)="([^"]*)"/g)) root.dataset[k] = unesc(val);
  doc.getElementById = (id) => (id === "shop-cart" ? root : [...root.all()].find((x) => x.id === id) ?? null);
  const timers = [];
  const fetch = async (url) => {
    const u = new URL(url, "https://example.test"), route = u.pathname.split("/").pop();
    assert.equal(u.pathname, `/m/${ctx.instance.key}/${route}`, "the script calls the routes under /m/<key>/");
    return def.routes[route](new Request(u, { headers: { cookie } }), ctx);
  };
  vm.runInNewContext(SCRIPT, { document: doc, window: { addEventListener() {} }, setTimeout: (fn) => timers.push(fn), setInterval: () => 1, fetch, Intl, String, Math, JSON, Object, FormData });
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
  const tick = async () => { await settle(); while (timers.length) timers.shift()(); await settle(); };
  while (timers.length) timers.shift()();   // the page is awake: the script draws the cart (its own later timers wait for tick())
  await settle();
  const $ = (id) => doc.getElementById(id);
  const button = () => [...root.all()].find((x) => x.tagName === "BUTTON" && x.getAttribute("type") === "submit" && x.textContent === ctx.t("placeOrder"));
  const choose = async (code) => { const sel = $("sh-country"); for (const o of sel.children) o.selected = o.getAttribute("value") === code; sel.dispatch("change"); await settle(); };
  return { root, $, button, choose, html, tick, log: doc.whyLog };
}
async function cartCookie(ctx) {
  const p = await product(ctx);
  const f = new FormData(); f.set("productId", p.id); f.set("variantId", p.variants[0].id); f.set("qty", "1");
  const add = await def.routes.add(new Request(`https://example.test/m/${ctx.instance.key}/add`, { method: "POST", body: f, headers: { "x-forwarded-for": `192.0.2.${(n % 200) + 1}`, accept: "application/json" } }), ctx);
  assert.equal(add.status, 200);
  return `shop_cart=${/shop_cart=([a-z2-7]{32})/.exec(add.headers.get("set-cookie"))[1]}`;
}

test("(a) zones, no country chosen: the greyed button says why under it, tied to it, in a live region that is in the page before its text; the line goes away once a country is chosen", async () => {
  const ctx = mk();
  await zones(ctx);
  const b = await browse(ctx, await cartCookie(ctx));
  const why = b.$("sh-why");
  assert.equal(b.button().disabled, true, "nothing can be paid without a country");
  assert.ok(Boolean(why), "the live region is in the page");
  assert.equal(why.textContent, "", "drawn empty: a region inserted together with its text is not always read out");
  assert.equal(why.getAttribute("aria-live"), "polite"); assert.equal(why.getAttribute("role"), "status");
  assert.equal(b.button().getAttribute("aria-describedby"), "sh-why", "the screen reader reads it with the button");
  await b.tick();
  assert.equal(why.textContent, en.countryToContinue, "then the text arrives in it");
  assert.deepEqual(b.log.at(-1), { text: en.countryToContinue, inPage: true }, "the text was put into a region already in the page");
  assert.ok(b.button().parent.children.indexOf(why) > b.button().parent.children.indexOf(b.button()), "under the button");
  await b.choose("BE"); await b.tick();
  assert.equal(b.button().disabled, false, "a country is chosen: the button works");
  assert.ok(b.$("sh-why") === why, "the same region stays in the page, kept from one drawing to the next");
  assert.equal(why.textContent, "", "and nothing is said in it");
  assert.equal(b.button().getAttribute("aria-describedby"), null);
  await b.choose("");
  assert.equal(b.button().disabled, true); assert.ok(b.$("sh-why") === why, "the same region"); assert.equal(why.textContent, "", "back to no country: the region is back in the page first");
  await b.tick();
  assert.equal(why.textContent, en.countryToContinue, "then the line is back");
  assert.ok(b.log.every((x) => x.inPage || x.text === ""), "the text is never set while the region is out of the page");
});

test("(a) one price for everyone: no country is asked, the button works and nothing is said under it; the French page says it in French", async () => {
  const ctx = mk();
  await flat(ctx);
  const b = await browse(ctx, await cartCookie(ctx));
  assert.equal(b.$("sh-country"), null);
  assert.equal(b.button().disabled, false); assert.equal(b.$("sh-why"), null); assert.equal(b.button().getAttribute("aria-describedby"), null);
  const frCtx = mk({ locale: "fr" });
  await zones(frCtx);
  const f = await browse(frCtx, await cartCookie(frCtx));
  await f.tick();
  assert.equal(f.$("sh-why").textContent, fr.countryToContinue);
});

test("(a) the words: EN and FR, short, polite, no colon, no exclamation mark", () => {
  assert.equal(en.countryToContinue, "Choose a country to continue");
  assert.equal(fr.countryToContinue, "Choisissez un pays pour continuer");
  for (const l of [en, fr]) { assert.ok(l.countryToContinue.length <= 60); assert.doesNotMatch(l.countryToContinue, /[:!]/); }
});

test("(c) the legal links point at the shop's own pages (/shop/legal, /shop/terms), in the visitor's language; never at /m/<key>/, which serves only the routes", async () => {
  const ctx = mk();
  await zones(ctx);
  const b = await browse(ctx, await cartCookie(ctx));
  const read = [...b.root.all()].find((x) => x.tagName === "A" && x.textContent === en.readTerms);
  assert.equal(read.getAttribute("href"), "/shop/terms", "« Read the terms of sale » in the cart");
  const nav = [...b.html.matchAll(/<nav[^>]*>.*?<\/nav>/g)].at(-1)[0];
  assert.deepEqual([...nav.matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ["/shop/legal", "/shop/terms"], "the links under the shop");
  for (const seg of ["legal", "terms"]) {
    const page = await def.page(ctx, { segments: [seg] });
    assert.ok(!page.notFound, `the page itself answers at /shop/${seg}`);
    assert.doesNotMatch(page.blocks[0].html, /href="\/m\//, "no link to /m/ on a legal page");
    assert.match(page.blocks[0].html, /href="\/shop">/, "the way back to the shop");
  }
  assert.equal(def.routes.legal, undefined, "there is no route « legal »: /m/<key>/legal can only be a not-found");
  assert.equal(def.routes.terms, undefined);
  // A French visit on an English site: the same pages, with the language in front.
  const frCtx = mk({ locale: "fr" });
  await zones(frCtx);
  const f = await browse(frCtx, await cartCookie(frCtx));
  assert.equal([...f.root.all()].find((x) => x.tagName === "A" && x.textContent === fr.readTerms).getAttribute("href"), "/fr/shop/terms");
  assert.deepEqual([...[...f.html.matchAll(/<nav[^>]*>.*?<\/nav>/g)].at(-1)[0].matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ["/fr/shop/legal", "/fr/shop/terms"]);
  // The administration links the page itself, without a language (the person reads it in the site's language).
  const rows = (await def.adminPanel(ctx, { query: {} })).filter((x) => x.type === "table").flatMap((t) => t.rows).flatMap((r) => r).filter((c) => c && typeof c === "object" && c.href);
  for (const slug of ["legal", "terms"]) assert.ok(rows.some((c) => c.href === `/shop/${slug}`), slug);
  assert.ok(!rows.some((c) => String(c.href).startsWith("/m/")));
});
