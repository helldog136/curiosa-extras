// Shop (experimental, not published): the LEGAL task (A4). The seller's legal identity, the two public pages written from it ("Legal notice", "Terms of sale"; English and French; a draft
// template, editable and versioned), the acceptance of the terms at the checkout (refused on the server when missing; the order keeps the version and the time), the third step of the
// setup assistant, and the two notes left by the operations task (the e-mail box with no action, the 20-second cache). All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, SELLER, TERMS_ID, FAKE_PROVIDER } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, labelProblems, forbiddenWords, toneProblems } from "./helpers/ergonomics.mjs";
import { cellText } from "@/core/adminkit/table";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const St = await import("../modules/shop/state.mjs");
const Legal = await import("../modules/shop/legal.mjs");
const Ship = await import("../modules/shop/shipping.mjs");

let n = 0;
/** A shop context. `legal: false`: no page published; `seller: false`: no details; `provider`: a payment module that answers "ready" (the one the administration reads live). */
function mk({ rights = ["manage", "email.view", "setup"], locale = "en", mailConfigured = true, seller = true, legal = true, provider = true, store, settings = {} } = {}) {
  const methods = { describe: () => ({ ready: true, name: "Fake", mode: "test" }) };
  const ctx = fakeCtx({ mailConfigured, key: `lg${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings, site: { name: "Atelier", tagline: "", logo: null }, ...(provider ? { serviceInstances: { "payment.provider": [{ instance: "fake", name: "Fake", methods }] } } : {}) });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller: seller && !store, payment: false, legal: legal && !store, choose: provider ? FAKE_PROVIDER : null });   // the seller chose the fake payment module
  ctx.instance.id = `lid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  return ctx;
}
const blocksOf = (ctx, query = {}) => def.adminPanel(ctx, { query });
const tableOf = (blocks, first) => blocks.filter((b) => b.type === "table").find((b) => b.columns[0] === first);
const headings = (blocks) => blocks.filter((b) => b.type === "heading").map((b) => b.text);
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);
const form = (blocks) => blocks.find((b) => b.type === "adminForm");
const valueOf = (f, name) => f.fields.find((x) => x.name === name)?.value;
const html = async (ctx, segments = []) => { const p = await def.page(ctx, { segments }); return p.notFound ? null : p.blocks[0].html; };
let ip = 0;
const post = (route, fields, cookie) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": `203.0.113.${(++ip % 250) + 1}`, accept: "application/json", ...(cookie ? { cookie } : {}) } });
};
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "5", published: "on", ...over });
  assert.ok(r.value, JSON.stringify(r.errors));
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const SUBJECT = { name: "Atelier Lune Douce", address: "1 Example street\n1000 Brussels", email: "Contact@Example.org", sellerKind: "business", vatStatus: "subject", vatNumber: "BE0000000000", legalForm: "Sole proprietorship", companyNumber: "0000.000.000", mediation: "Mediation body Etoile Nord, 2 Example street, 1000 Brussels", privacyUrl: "https://example.org/privacy" };

// ── 1. The seller's legal identity ──────────────────────────────────────────────────────────────────────────────
test("identity: the VAT status has no default and is a choice of two; the number is asked only for «subject»; rare details are optional and bounded", () => {
  const base = { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", sellerKind: "person" };
  assert.deepEqual(Object.keys(St.normaliseSeller(base).errors), ["vatStatus"], "the status must be chosen");
  assert.deepEqual(Object.keys(St.normaliseSeller({ ...base, vatStatus: "exempt" }).errors), ["vatStatus"], "only the two choices");
  assert.deepEqual(Object.keys(St.normaliseSeller({ ...base, vatStatus: "subject" }).errors), ["vatNumber"]);
  assert.deepEqual(Object.keys(St.normaliseSeller({ ...base, vatStatus: "subject", vatNumber: "12" }).errors), ["vatNumber"]);
  const subject = St.normaliseSeller({ ...base, vatStatus: "subject", vatNumber: " be0000000000 " }).value;
  assert.equal(subject.vatNumber, "be0000000000");
  const franchise = St.normaliseSeller({ ...base, vatStatus: "franchise", vatNumber: "BE0000000000" }).value;
  assert.equal(franchise.vatNumber, "", "a number typed for a seller who is not subject to VAT is not kept");
  assert.equal(St.normaliseSeller({ ...base, vatStatus: "franchise", privacyUrl: "http://example.org/p" }).errors.privacyUrl, "privacyUrl", "https only");
  assert.equal(St.normaliseSeller({ ...base, vatStatus: "franchise", privacyUrl: "https://user:pw@example.org/p" }).errors.privacyUrl, "privacyUrl", "no credentials in an address");
  const long = St.normaliseSeller({ ...base, sellerKind: "business", vatStatus: "franchise", legalForm: "x".repeat(500), companyNumber: "y".repeat(500), mediation: "z".repeat(5000) }).value;
  assert.deepEqual([long.legalForm.length, long.companyNumber.length, long.mediation.length], [80, 40, 600]);
  assert.equal(St.normaliseSeller({ ...base, vatStatus: "franchise" }).value.legalForm, "", "optional");
});
test("identity: complete only with the VAT status; a seller saved before has contact details but no complete identity", async () => {
  const ctx = mk({ seller: false });
  assert.equal(await St.readIdentity(ctx), null);
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org" } }]);
  assert.ok(await St.readSeller(ctx), "the contact details are there");
  assert.equal(await St.readIdentity(ctx), null, "but the identity is not complete");
  assert.deepEqual(await St.sellerStep(ctx), { done: false, partial: true }, "step 1 is not «done» with the contact details only: it is to complete");
  assert.equal(await St.legalDone(ctx), false);
  assert.ok((await def.adminActions.saveSeller.run(ctx, SUBJECT)).ok);
  const id = await St.readIdentity(ctx);
  assert.deepEqual([id.vatStatus, id.vatNumber, id.email, id.legalForm, id.companyNumber, id.privacyUrl], ["subject", "BE0000000000", "contact@example.org", "Sole proprietorship", "0000.000.000", "https://example.org/privacy"]);
  const damaged = mk({ seller: false });
  damaged.api.store.seed([{ collection: "config", key: "seller", data: { ...SUBJECT, vatNumber: "" } }]);
  assert.equal(await St.readIdentity(damaged), null, "«subject» without a number counts as not done");
});
test("identity window: five fields in sight (name, address, e-mail, how you sell, VAT status), the rest folded, each free field with an example, no promise about tax", async () => {
  const ctx = mk({ seller: false });
  const dlg = form(await blocksOf(ctx, { seller: "1" }));
  const shown = dlg.fields.filter((f) => !f.folded);
  assert.deepEqual(shown.map((f) => f.name), ["name", "address", "email", "sellerKind", "vatStatus"]);
  assert.deepEqual(dlg.fields.filter((f) => f.folded).map((f) => f.name), ["vatNumber", "companyNumber", "legalForm", "mediation", "privacyUrl"]);
  const kind = dlg.fields.find((f) => f.name === "sellerKind");
  assert.equal(kind.kind, "segmented"); assert.deepEqual(kind.options.map((o) => o.label), ["A business", "A person"]); assert.equal(kind.value, "", "nothing chosen for the person");
  const vat = dlg.fields.find((f) => f.name === "vatStatus");
  assert.equal(vat.kind, "segmented"); assert.deepEqual(vat.options.map((o) => o.label), ["Subject to VAT", "Not subject to VAT (franchise)"]); assert.equal(vat.value, "", "nothing chosen for the person");
  assert.ok(dlg.fields.filter((f) => f.kind !== "segmented").every((f) => f.example), "an example under every free field");
  assert.deepEqual(problems([dlg]), []);
  for (const l of [en, fr]) for (const k of ["fVatStatus", "vat_subject", "vat_franchise", "fVatNumber", "vatNumberHelp"]) assert.doesNotMatch(l[k], /exempt|exon|tax[- ]free|sans impôt|no tax|legal|conforme|compliant/i, `${k}: no fiscal promise`);
  const noRight = mk({ rights: ["manage"], seller: false });
  assert.deepEqual((await blocksOf(noRight, { seller: "1" })).filter((b) => b.action === "saveSeller"), [], "no window for someone without the right");
  const bad = await def.adminActions.saveSeller.run(ctx, { name: "Atelier", address: "1 Example street", email: "contact@example.org", vatStatus: "subject", vatNumber: "" });
  assert.match(bad.errors.vatNumber, /for example BE0000000000/);
  const bad2 = await def.adminActions.saveSeller.run(ctx, { name: "Atelier", address: "1 Example street", email: "contact@example.org", vatStatus: "franchise", privacyUrl: "example.org" });
  assert.match(bad2.errors.privacyUrl, /for example https:\/\//);
});

// ── 2. The generated texts ──────────────────────────────────────────────────────────────────────────────────────
const factsOf = async (ctx, identity) => Legal.factsOf(ctx, identity);
const IDENT = { ...SUBJECT, email: "contact@example.org" };
test("generation: both pages, both languages, every placeholder filled from the identity and the settings, none left over", async () => {
  const ctx = mk();
  for (const [shipMode, vals] of [["none", { pickupInfo: "Saturdays at the market" }], ["flat", { flat: "5.00" }], ["zones", { homeCountry: "BE", price_home: "5", price_europe: "9", price_world: "" }]]) {
    await Ship.saveConfig(ctx, Ship.normaliseConfig(shipMode, vals).value);
    const facts = await factsOf(ctx, IDENT);
    for (const doc of Legal.DOCS) for (const lang of Legal.LANGS) {
      const text = Legal.generate(doc, lang, facts);
      assert.doesNotMatch(text, /\{\w+\}/, `${doc} ${lang} ${shipMode}: a placeholder was not filled`);
      assert.doesNotMatch(text, /\blg_|undefined|\[object/, `${doc} ${lang}: no key or undefined value`);
      assert.doesNotMatch(text, /\[\[/, "no marker left to fill");
      assert.ok(text.includes("Atelier Lune Douce") && text.includes("contact@example.org"), `${doc} ${lang}: the identity is in the text`);
    }
  }
  const facts = await factsOf(ctx, IDENT);
  const notice = Legal.generateAll("notice", facts), terms = Legal.generateAll("terms", facts);
  assert.notEqual(notice.en, notice.fr); assert.notEqual(terms.en, terms.fr);
  assert.match(notice.en, /Name: Atelier Lune Douce/); assert.match(notice.fr, /Nom : Atelier Lune Douce/);
  assert.match(notice.en, /Address: 1 Example street, 1000 Brussels/, "an address on two lines is one line in the list");
  assert.match(notice.en, /Legal form: Sole proprietorship/); assert.match(notice.en, /Company number: 0000\.000\.000/); assert.match(notice.en, /VAT number: BE0000000000/);
  assert.match(notice.fr, /Numéro de TVA : BE0000000000/);
  assert.match(notice.en, /Mediation body Etoile Nord/, "the mediation lines are the seller's own words");
  assert.match(notice.en, /https:\/\/example\.org\/privacy/, "the site's privacy page is linked when the seller gave it");
  assert.match(terms.en, /It is shown before you pay|shown before you pay/);
  assert.match(terms.en, /14 days/); assert.match(terms.fr, /14 jours/);
  assert.match(terms.en, /items made to your specification or clearly personalised/); assert.match(terms.fr, /faits selon vos indications ou nettement personnalisés/);
  assert.match(terms.en, /may not apply/, "the exceptions are worded as «may not apply», never as a promise");
  assert.match(terms.en, /legal guarantee of conformity/); assert.match(terms.fr, /garantie légale de conformité/);
  assert.match(terms.en, /30 days/, "the retention default is written (the setting reference)");
});
test("generation: the VAT status, the delivery and the optional lines each change the text; nothing is invented when a detail is missing", async () => {
  const ctx = mk();
  const franchise = { ...IDENT, vatStatus: "franchise", vatNumber: "", legalForm: "", companyNumber: "", mediation: "", privacyUrl: "" };
  const f1 = await factsOf(ctx, franchise);
  const nt = Legal.generate("notice", "en", f1), tt = Legal.generate("terms", "en", f1);
  assert.match(nt, /VAT: not applicable \(franchise\)/); assert.doesNotMatch(nt, /VAT number|Legal form|Company number/);
  assert.match(tt, /not subject to VAT, so no VAT is added/);
  assert.doesNotMatch(nt + tt, /Mediation body|https:\/\/example\.org\/privacy|turn to this body/i, "no dispute resolution line and no privacy link when the seller wrote none");
  assert.match(Legal.generate("terms", "en", await factsOf(ctx, IDENT)), /They include VAT\./);
  await Ship.saveConfig(ctx, Ship.normaliseConfig("none", { pickupInfo: "Saturdays at the market" }).value);
  assert.match(Legal.generate("terms", "en", await factsOf(ctx, IDENT)), /picked up in person\. Saturdays at the market/);
  assert.doesNotMatch(Legal.generate("terms", "en", await factsOf(ctx, IDENT)), /30 days after your order/, "no shipping promise for a pickup-only shop");
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "5.00" }).value);
  assert.match(Legal.generate("terms", "en", await factsOf(ctx, IDENT)), /Delivery costs €5\.00 per order/);
  assert.match(Legal.generate("terms", "fr", await factsOf(ctx, IDENT)), /La livraison coûte 5,00\s€ par commande/);
  await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5", price_europe: "", price_world: "" }).value);
  assert.match(Legal.generate("terms", "en", await factsOf(ctx, IDENT)), /depends on the destination country/);
  const cartMinutes = mk({ settings: { cartMinutes: 12 } });
  assert.match(Legal.generate("terms", "en", await factsOf(cartMinutes, IDENT)), /stay in your cart for 12 minutes/, "the cart time is the setting's");
  const kept = mk({ settings: { retentionDays: 45 } });
  assert.match(Legal.generate("terms", "en", await factsOf(kept, IDENT)), /45 days/, "the retention days are the setting's, 30 by default");
});
test("generation: the public texts say nothing about test mode, claim no legal compliance, and are neutral in both languages", async () => {
  const facts = await factsOf(mk(), IDENT);
  for (const doc of Legal.DOCS) for (const lang of Legal.LANGS) {
    const text = Legal.generate(doc, lang, facts);
    assert.doesNotMatch(text, /\btest\b|\bmode test\b|sandbox/i, `${doc} ${lang}: the test mode is for the administration only`);
    assert.doesNotMatch(text, /complies|conforms to the law|is compliant|conforme à la loi|en conformité avec|garantit/i, `${doc} ${lang}: no claim of compliance`);
    assert.deepEqual(forbiddenWords(text, "shop"), [], `${doc} ${lang}: no word of code`);
    assert.deepEqual(toneProblems(text, lang), [], `${doc} ${lang}: tone, sentence length`);
    assert.doesNotMatch(text, /vendeur|vendeuse|clients?\b|acheteu/i);
  }
  const keys = Object.keys(en).filter((k) => k.startsWith("lg_"));
  assert.ok(keys.length > 40);
  for (const k of keys) assert.deepEqual([...(fr[k] ?? "").matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), `${k}: same {variables}`);
});
test("the text a person writes is checked on the server: not empty, not too long, no marker left; and it is only ever shown escaped", () => {
  assert.equal(Legal.normaliseText("").error, "empty"); assert.equal(Legal.normaliseText("too short").error, "empty");
  assert.equal(Legal.normaliseText("x".repeat(20_001)).error, "long");
  assert.equal(Legal.normaliseText("## Prices\n\nTo be written [[ask the owner]] later.").error, "blank");
  assert.equal(Legal.normaliseText("## Prices\r\n\r\n\r\n\r\nPrices are in euros.").value, "## Prices\n\nPrices are in euros.", "line ends and blank runs are tidied");
  const shown = Legal.renderText("## <script>alert(1)</script>\n\nA line with <b>markup</b> & more.\nSecond line.\n\n- one <i>x</i>\n- two\n\nSee https://example.org/privacy.");
  assert.doesNotMatch(shown, /<script|<b>|<i>/); assert.match(shown, /<h2>&lt;script&gt;/); assert.match(shown, /<br>Second line/); assert.match(shown, /<ul><li>one &lt;i&gt;x&lt;\/i&gt;<\/li><li>two<\/li><\/ul>/);
  assert.match(shown, /<a href="https:\/\/example\.org\/privacy" rel="noopener noreferrer">https:\/\/example\.org\/privacy<\/a>\./, "an address becomes a link; the final dot stays outside");
  assert.doesNotMatch(Legal.renderText("javascript:alert(1) [x](javascript:alert(1))"), /<a /, "nothing but https addresses become links");
});

// ── 3. Versions ─────────────────────────────────────────────────────────────────────────────────────────────────
test("versions: each save is a version with an id and a time; the same text twice is one version; the page shows the current one only", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  const facts = await factsOf(ctx, await St.readIdentity(ctx));
  const t0 = Date.parse("2026-12-06T10:00:00Z");
  const a = await Legal.publish(ctx, "terms", { en: "## Prices\n\nOne.", fr: "## Prix\n\nUn." }, facts, t0);
  assert.deepEqual([a.ok, a.changed, /^terms-1-[0-9a-f]{8}$/.test(a.id)], [true, true, true]);
  const cur = await Legal.current(ctx, "terms");
  assert.deepEqual([cur.id, cur.at], [a.id, "2026-12-06T10:00:00.000Z"]);
  const again = await Legal.publish(ctx, "terms", { en: "## Prices\n\nOne.", fr: "## Prix\n\nUn." }, facts, t0 + 5000);
  assert.deepEqual([again.ok, again.changed, again.id], [true, false, a.id], "a double click makes one version");
  const b = await Legal.publish(ctx, "terms", { en: "## Prices\n\nTwo.", fr: "## Prix\n\nDeux." }, facts, t0 + 60_000);
  assert.ok(b.changed && b.id !== a.id && b.id.startsWith("terms-2-"), "the counter only goes up");
  assert.equal((await Legal.current(ctx, "terms")).id, b.id);
  assert.equal((await Legal.current(ctx, "terms")).texts.en, "## Prices\n\nTwo.");
  assert.deepEqual(await Legal.versionOf(ctx, "terms", a.id), { id: a.id, at: "2026-12-06T10:00:00.000Z" }, "the old version is still known: an order can point to it");
  assert.equal(await Legal.versionOf(ctx, "notice", a.id), null, "a version belongs to its page");
  assert.equal(await Legal.versionOf(ctx, "terms", "../x"), null);
  assert.equal(await Legal.current(ctx, "notice"), null, "the other page is not published");
  assert.equal((await Legal.publish(ctx, "terms", { en: "x" }, facts)).ok, false);
  assert.equal((await Legal.publish(ctx, "other", { en: "x", fr: "y" }, facts)).ok, false);
  assert.equal(await ctx.api.store.count("legalVersions"), 2);
  const doc = JSON.stringify((await ctx.api.store.page("legalVersions", { limit: 10 })).items);
  assert.ok(!/@|Camille/.test(doc.replace(/contact@example\.org/g, "")), "a version holds no personal data of a customer");
});
test("versions: the oldest are removed beyond thirty, except the current one and the ones an order accepted", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  const facts = await factsOf(ctx, await St.readIdentity(ctx));
  const ids = [];
  const save = async (i) => ids.push((await Legal.publish(ctx, "terms", { en: `## Prices\n\nVersion ${i}.`, fr: `## Prix\n\nVersion ${i}.` }, facts, 1_800_000_000_000 + i * 1000)).id);
  for (let i = 0; i < 3; i++) await save(i);
  ctx.api.store.seed([{ collection: "orders", data: { terms: { id: ids[1], at: "2026-12-06T10:00:00.000Z" }, lines: [] } }]);   // an order accepted the second version
  for (let i = 3; i < 36; i++) await save(i);
  assert.equal(ids.length, new Set(ids).size);
  await Legal.publish(ctx, "terms", { en: "## Prices\n\nLast.", fr: "## Prix\n\nDernière." }, facts, 1_800_000_100_000);
  const left = (await ctx.api.store.page("legalVersions", { limit: 200 })).items.map((r) => r.data.id);
  assert.ok(left.length <= 31 + 1, `${left.length} versions kept`);
  assert.ok(left.includes(ids[1]), "the version an order accepted is kept");
  assert.ok(!left.includes(ids[0]), "an old version nobody accepted is removed");
  assert.ok(left.includes((await Legal.current(ctx, "terms")).id));
});

// ── 4. The public pages ─────────────────────────────────────────────────────────────────────────────────────────
test("public pages: /legal and /terms under the shop, in the language of the visit, with the version; unpublished or unknown is a plain not-found", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  assert.equal(await html(ctx, ["legal"]), null); assert.equal(await html(ctx, ["terms"]), null);
  const facts = await factsOf(ctx, await St.readIdentity(ctx));
  const notice = await Legal.publish(ctx, "notice", Legal.generateAll("notice", facts), facts, Date.parse("2026-12-06T10:00:00Z"));
  const terms = await Legal.publish(ctx, "terms", Legal.generateAll("terms", facts), facts, Date.parse("2026-12-06T10:00:00Z"));
  const h = await html(ctx, ["legal"]);
  assert.match(h, /<h2>Who sells<\/h2>/); assert.match(h, /Atelier Lune Douce/); assert.match(h, new RegExp(`Version ${notice.id}, saved on 2026-12-06`));
  const page = await def.page(ctx, { segments: ["terms"] });
  assert.equal(page.title, "Terms of sale"); assert.ok(page.description.length > 10);
  assert.match(page.blocks[0].html, /Right of withdrawal/); assert.match(page.blocks[0].html, new RegExp(terms.id));
  assert.match(page.blocks[0].html, /href="\/shop\/legal">Legal notice/, "a link to the other page, under the shop's own address (/m/<key>/ serves only the routes)");
  assert.match(page.blocks[0].html, /href="\/shop">Back to the shop/, "and one back to the shop");
  const fren = mk({ locale: "fr", store: ctx.api.store }); fren.instance.key = ctx.instance.key;
  assert.match(await html(fren, ["terms"]), /Droit de rétractation/, "the French visit reads the French text");
  const other = mk({ locale: "en", store: ctx.api.store }); other.locale = "de"; other.instance.key = ctx.instance.key;
  assert.match(await html(other, ["terms"]), /Right of withdrawal/, "another language falls back to English");
  for (const bad of [["legal", "x"], ["terms", "track"], ["Legal"], ["legal.html"]]) assert.equal(await html(ctx, bad), null, bad.join("/"));
  const list = await html(ctx, []);
  assert.match(list, /<nav aria-label="Legal information">.*Legal notice.*Terms of sale/s, "the shop page links both pages");
});
test("public pages: open whether the shop is open, paused or closed; a damaged version is a not-found, never a broken page; typed text is escaped", async () => {
  const ctx = mk();
  const owned = Legal.generateAll("terms", await factsOf(ctx, IDENT));
  owned.en += "\n\n## <img src=x onerror=alert(1)>\n\nLine.";
  await Legal.publish(ctx, "terms", owned, await factsOf(ctx, IDENT));
  assert.doesNotMatch(await html(ctx, ["terms"]), /<img/);
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  assert.match(await html(ctx, ["terms"]), /Right of withdrawal/, "paused: the page stays");
  const noMail = mk({ mailConfigured: false, store: ctx.api.store }); noMail.instance.key = ctx.instance.key;
  assert.match(await html(noMail, ["terms"]), /Right of withdrawal/, "closed: the page stays");
  assert.match(await html(noMail, []), /Terms of sale/, "and the closed shop page still links it");
  const damaged = mk({ legal: false });
  damaged.api.store.seed([{ collection: "legalVersions", key: "terms-9-deadbeef", data: { doc: "terms", id: "terms-9-deadbeef", at: "x", texts: { en: 1 } } }, { collection: "config", key: "legal", data: { terms: { id: "terms-9-deadbeef", at: "x" }, notice: "bad" } }]);
  assert.equal(await html(damaged, ["terms"]), null); assert.equal(await html(damaged, ["legal"]), null);
});

// ── 5. The administration ───────────────────────────────────────────────────────────────────────────────────────
const legalRows = (blocks) => tableOf(blocks, "Page");
test("administration: the legal pages table is for the people who can set the shop up, with the draft tag and its bubble; states, last save, edit and restart", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  let blocks = await blocksOf(ctx);
  assert.ok(headings(blocks).includes("Legal pages"));
  const note = blocks.find((b) => b.type === "markdown" && /templates/.test(b.text));
  assert.equal(note.text, "These texts are templates, not legal advice. Have them checked before selling.", "a sentence, not a one-line table with a pill; no colon");
  assert.ok(!tableOf(blocks, "State"), "no table of one pill");
  assert.deepEqual(legalRows(blocks).rows.map((r) => [cellText(r[0]), cellText(r[1]), r[1].badge]), [["Legal notice", "To publish", "warn"], ["Terms of sale", "To publish", "warn"]]);
  assert.ok(legalRows(blocks).rows.every((r) => /publish/i.test(r[1].title)), "the state says the action");
  assert.deepEqual(legalRows(blocks).rowActions.map((a) => [a.label, a.presentation, a.inMenu ?? false]), [["Edit", "dialog", false], ["Start again from my details", "dialog", true]]);
  assert.deepEqual(problems(blocks), []);
  const dlg = form(await blocksOf(ctx, { legal: "terms" }));
  assert.deepEqual([dlg.action, dlg.title, dlg.submitLabel, dlg.presentation, dlg.cancelHref], ["saveLegal", "Terms of sale", "Publish the terms of sale", "dialog", "?"]);
  assert.deepEqual(dlg.fields.map((f) => f.name), ["id", "textEn", "textFr"]); assert.equal(dlg.secondaryAction, undefined, "nothing destructive here");
  assert.match(valueOf(dlg, "textEn"), /Atelier Lune Douce/); assert.match(valueOf(dlg, "textFr"), /Droit de rétractation/);
  assert.deepEqual(problems([dlg]), []);
  const saved = await def.adminActions.saveLegal.run(ctx, { id: "terms", textEn: valueOf(dlg, "textEn"), textFr: valueOf(dlg, "textFr") });
  assert.deepEqual(saved, { ok: "Page published." });
  blocks = await blocksOf(ctx);
  const row = legalRows(blocks).rows[1];
  assert.deepEqual([cellText(row[0]), row[0].href, cellText(row[1]), row[1].badge], ["Terms of sale", "/shop/terms", "Published", "ok"], "the name links the public page once it exists");
  assert.match(row[2].text, /^[A-Z][a-z]{2}\u00a0\d{1,2},\u00a0\d{4}$/, "the month in letters, on one line"); assert.match(row[2].title, /^terms-1-/);
  assert.equal(legalRows(blocks).rows[0][0].href, undefined, "no link to a page that does not exist");
  // an edited text opens as saved; «start again» writes it again from the details
  const edited = (await blocksOf(ctx, { legal: "terms" })).find((b) => b.type === "adminForm");
  assert.equal(valueOf(edited, "textEn"), valueOf(dlg, "textEn"));
  assert.ok((await def.adminActions.saveLegal.run(ctx, { id: "terms", textEn: "## Mine\n\nMy own English text.", textFr: "## Le mien\n\nMon propre texte." })).ok);
  assert.equal(valueOf(form(await blocksOf(ctx, { legal: "terms" })), "textEn"), "## Mine\n\nMy own English text.");
  assert.match(valueOf(form(await blocksOf(ctx, { legal: "terms", fresh: "1" })), "textEn"), /Right of withdrawal/, "start again: generated again, the saved page untouched until published");
  assert.equal((await Legal.current(ctx, "terms")).texts.en, "## Mine\n\nMy own English text.");
});
test("administration: «Details changed» when the details or the delivery moved after the text was written; publishing again clears it", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  for (const d of Legal.DOCS) { const f = form(await blocksOf(ctx, { legal: d })); assert.ok((await def.adminActions.saveLegal.run(ctx, { id: d, textEn: valueOf(f, "textEn"), textFr: valueOf(f, "textFr") })).ok); }
  const states = async () => legalRows(await blocksOf(ctx)).rows.map((r) => cellText(r[1]));
  assert.deepEqual(await states(), ["Published", "Published"]);
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "7.00" }).value);
  assert.deepEqual(await states(), ["To review, details changed", "To review, details changed"]);
  const warn = legalRows(await blocksOf(ctx)).rows[0][1];
  assert.equal(warn.badge, "warn"); assert.match(warn.title, /start again from your details/);
  const f = form(await blocksOf(ctx, { legal: "terms", fresh: "1" }));
  assert.match(valueOf(f, "textEn"), /Delivery costs €7\.00/);
  assert.ok((await def.adminActions.saveLegal.run(ctx, { id: "terms", textEn: valueOf(f, "textEn"), textFr: valueOf(f, "textFr") })).ok);
  assert.deepEqual(await states(), ["To review, details changed", "Published"]);
  assert.equal(await St.legalDone(ctx), true, "a text that is out of date is still published: the shop does not close on it");
});
test("administration: errors under the field with an example, nothing saved on an error; the right and the details are needed; a refusal says who can help", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  const ok = form(await blocksOf(ctx, { legal: "notice" }));
  const e1 = await def.adminActions.saveLegal.run(ctx, { id: "notice", textEn: "", textFr: valueOf(ok, "textFr") });
  assert.match(e1.errors.textEn, /for example/); assert.equal(e1.errors.textFr, undefined, "only the field in error");
  const e2 = await def.adminActions.saveLegal.run(ctx, { id: "notice", textEn: "x".repeat(20_001), textFr: "y".repeat(21) });
  assert.match(e2.errors.textEn, /20000 characters/);
  const e3 = await def.adminActions.saveLegal.run(ctx, { id: "notice", textEn: "A text with a [[marker]] inside.", textFr: valueOf(ok, "textFr") });
  assert.match(e3.errors.textEn, /double square brackets, for example \[\[to complete\]\]/);
  assert.equal(await Legal.current(ctx, "notice"), null, "nothing published on an error");
  assert.match((await def.adminActions.saveLegal.run(mk({ rights: ["manage"] }), { id: "notice", textEn: valueOf(ok, "textEn"), textFr: valueOf(ok, "textFr") })).error, /Ask the administration/);
  assert.match((await def.adminActions.saveLegal.run(ctx, { id: "../x", textEn: "x", textFr: "y" })).error, /./);
  const noIdentity = mk({ seller: false, legal: false });
  assert.match((await def.adminActions.saveLegal.run(noIdentity, { id: "notice", textEn: valueOf(ok, "textEn"), textFr: valueOf(ok, "textFr") })).error, /Complete your details first/);
  const banner = (await blocksOf(noIdentity, { legal: "notice" })).find((b) => b.type === "banner");
  assert.deepEqual([banner.href, banner.text], ["?seller=1", "Complete your details first, including your VAT status."], "no window without the details: a box that acts");
  assert.deepEqual((await blocksOf(mk({ rights: ["manage"] }), { legal: "notice" })).filter((b) => b.action === "saveLegal"), [], "no window without the right");
  for (const l of [en, fr]) for (const k of ["errLegal_empty", "errLegal_long", "errLegal_blank", "errSeller_vatStatus", "errSeller_vatNumber", "errSeller_privacyUrl"]) assert.match(l[k], /exemple|example/i, `${k} gives an example`);
});
test("rights: the legal pages table and its windows are shown to the people with the right to set up the shop, not to the ones who only manage", async () => {
  const withRight = await blocksOf(mk());
  assert.ok(legalRows(withRight));
  const manager = await blocksOf(mk({ rights: ["manage"] }));
  assert.equal(legalRows(manager), undefined); assert.ok(!headings(manager).includes("Legal pages"));
  const reader = await blocksOf(mk({ rights: [] }));
  assert.equal(legalRows(reader), undefined);
  const setter = await blocksOf(mk({ rights: ["setup"] }));
  assert.ok(legalRows(setter), "a custom role with the single right to set up");
  assert.ok(!manifest.rights.some((r) => /legal/.test(r.id)), "no new right: the legal pages reuse « set up the shop »");
});

// ── 6. The acceptance at the checkout ───────────────────────────────────────────────────────────────────────────
const cookieOf = (res) => /shop_cart=([a-z2-7]{32})/.exec(res.headers.get("set-cookie"))[1];
const fields = (over = {}) => ({ firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID, ...over });
async function cartCookie(ctx, p) {
  const add = await def.routes.add(post("add", { productId: p.id, variantId: p.variants[0].id, qty: "1" }), ctx);
  assert.equal(add.status, 200);
  return `shop_cart=${cookieOf(add)}`;
}
test("checkout: the terms must be accepted; the server refuses a missing or an outdated acceptance with an error under the field; the cart answer carries the version to accept", async () => {
  const ctx = mk();
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(ctx);
  const cookie = await cartCookie(ctx, p);
  const cart = await (await def.routes.cart(new Request("https://example.test/m/x/cart", { headers: { cookie } }), ctx)).json();
  assert.deepEqual(cart.terms, { id: TERMS_ID });
  const none = await def.routes.checkout(post("checkout", fields({ terms: "" }), cookie), ctx);
  assert.equal(none.status, 400); assert.deepEqual((await none.json()).errors, { terms: "terms" });
  const absent = fields(); delete absent.terms;
  assert.deepEqual((await (await def.routes.checkout(post("checkout", absent, cookie), ctx)).json()).errors, { terms: "terms" }, "a form with no such field");
  const old = await def.routes.checkout(post("checkout", fields({ terms: "terms-0-00000000" }), cookie), ctx);
  assert.equal(old.status, 400); assert.deepEqual((await old.json()).errors, { terms: "changed" });
  assert.equal(await ctx.api.store.count("orders"), 0, "no order on a refusal");
  assert.equal((await C.viewCart(ctx, cookie.split("=")[1])).lines.length, 1, "the cart is kept");
  const both = await (await def.routes.checkout(post("checkout", { firstName: "", lastName: "", email: "x", address: "a", terms: "" }, cookie), ctx)).json();
  assert.deepEqual(Object.keys(both.errors).sort(), ["address", "email", "firstName", "lastName", "terms"], "every error at once");
  const ok = await def.routes.checkout(post("checkout", fields(), cookie), ctx);
  assert.equal(ok.status, 200);
  const order = (await D.listOrders(ctx))[0];
  assert.equal(order.terms.id, TERMS_ID); assert.match(order.terms.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.deepEqual(Object.keys(order.terms).sort(), ["at", "id"], "the version and the time, nothing else");
  assert.equal(Math.abs(Date.parse(order.terms.at) - Date.now()) < 10_000, true);
});
test("checkout: the terms accepted are the version published at that moment; a newer text must be accepted again; the order keeps the one it accepted", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  const facts = await factsOf(ctx, await St.readIdentity(ctx));
  await Legal.publish(ctx, "notice", Legal.generateAll("notice", facts), facts);
  const v1 = await Legal.publish(ctx, "terms", { en: "## Prices\n\nOne.", fr: "## Prix\n\nUn." }, facts);
  const p = await product(ctx);
  const cookie = await cartCookie(ctx, p);
  const v2 = await Legal.publish(ctx, "terms", { en: "## Prices\n\nTwo.", fr: "## Prix\n\nDeux." }, facts);
  assert.equal((await (await def.routes.checkout(post("checkout", fields({ terms: v1.id }), cookie), ctx)).json()).errors.terms, "changed");
  assert.equal((await def.routes.checkout(post("checkout", fields({ terms: v2.id }), cookie), ctx)).status, 200);
  const order = (await D.listOrders(ctx))[0];
  await Legal.publish(ctx, "terms", { en: "## Prices\n\nThree.", fr: "## Prix\n\nTrois." }, facts);
  assert.equal((await D.getOrder(ctx, order.id)).terms.id, v2.id, "a later text never changes what the order accepted");
  assert.deepEqual(await Legal.versionOf(ctx, "terms", v2.id), { id: v2.id, at: (await Legal.versionOf(ctx, "terms", v2.id)).at });
});
test("checkout: without published terms no order can be made, even straight through the order code", async () => {
  const ctx = mk({ legal: false });
  const p = await product(ctx);
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  assert.deepEqual(await O.checkout(ctx, c.token, fields(), Date.now()), { ok: false, reason: "closed" });
  assert.equal(await ctx.api.store.count("orders"), 0);
  const routes = await def.routes.cart(new Request("https://example.test/m/x/cart"), ctx);
  assert.equal((await routes.json()).terms, null, "nothing to accept");
});
test("old orders without acceptance keep working: tracking, payment, shipping, the sheet; no line about terms for them", async () => {
  const ctx = mk();
  const p = await product(ctx);
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const placed = await O.checkout(ctx, c.token, fields(), Date.now());
  const row = await ctx.api.store.get(placed.orderId);
  const { terms, ...old } = row.data;                                      // the order as an earlier version wrote it
  await ctx.api.store.update(placed.orderId, old);
  assert.equal((await D.getOrder(ctx, placed.orderId)).terms, undefined);
  assert.match(await html(ctx, ["track", placed.token]), /Waiting for payment/);
  assert.ok((await def.adminActions.markPaid.run(ctx, { id: placed.orderId })).ok);
  assert.ok((await def.adminActions.setState.run(ctx, { id: placed.orderId, state: "shipped", tracking: "TRACK1" })).ok);
  const sheet = await blocksOf(ctx, { order: placed.orderId });
  assert.ok(!JSON.stringify(sheet).includes("Terms of sale accepted"), "nothing to say for an order that accepted nothing");
  const withTerms = await O.checkout(ctx, (await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now())).token, fields(), Date.now());
  const sheet2 = await blocksOf(ctx, { order: withTerms.orderId });
  assert.match(JSON.stringify(sheet2.find((b) => b.type === "adminForm").fields.find((f) => f.name === "state").help), new RegExp(`Terms of sale accepted: version ${TERMS_ID}, \\d{4}-\\d{2}-\\d{2}\\.`));
  assert.deepEqual(problems(sheet2), []);
});
test("checkout script: the box carries the version, the error shows under it, a changed text reloads the version and unticks", () => {
  const src = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");
  assert.match(src, /cart\.terms && cart\.terms\.id/); assert.match(src, /name: "terms", value: cart\.terms\.id, required: "required"/);
  assert.match(src, /sh-err-terms/); assert.match(src, /errs\.terms === "changed"/); assert.match(src, /b\.checked = false/);
  assert.doesNotMatch(src, /innerHTML/, "text only, never markup");
  const html1 = fs.readFileSync(`${DIR}/public.mjs`, "utf8");
  for (const k of ["acceptTerms", "readTerms", "errTerms", "errTermsChanged"]) { assert.match(html1, new RegExp(k)); assert.ok(en[k] && fr[k], k); }
  assert.match(fr.acceptTerms, /J'ai lu les conditions de vente/); assert.equal(en.acceptTerms, "I have read the terms of sale");
});

// ── 7. The setup assistant, step 3 ──────────────────────────────────────────────────────────────────────────────
const stepBlocks = (blocks) => blocks.filter((b) => b.type === "connection" && b.id.startsWith("step-"));
const steps = (blocks) => { const l = stepBlocks(blocks); return l.length ? l.map((b) => [b.title, b.state]) : undefined; };
const publishButtons = (blocks) => stepBlocks(blocks).flatMap((b) => [b.primary?.label, ...(b.rows ?? []).map((r) => r.primary?.label)]).filter((l) => /^Publish/.test(l ?? ""));
test("setup assistant: step 3 is done only with the complete identity AND both pages; the shop is closed until then; the card goes at the end and does not come back", async () => {
  const ctx = mk({ seller: false, legal: false });
  assert.equal((await St.setup(ctx, { fresh: true })).opens, false);
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org" } }]);
  let s = await St.setup(ctx, { fresh: true });
  assert.deepEqual(s.steps.map((x) => x.done), [false, true, false], "the contact details alone are not a complete identity: step 1 is not done, the pages cannot be written");
  assert.equal(s.opens, false); assert.equal(await St.openState(ctx), "notSetUp");
  let blocks = await blocksOf(ctx);
  assert.deepEqual(steps(blocks).map((r) => r[1]), ["degraded", "configured", "notConfigured"], "step 1 says « Degraded » (to complete), not « Configured »");
  assert.match(stepBlocks(blocks)[0].reason, /how you sell/, "the reason is written on the card");
  assert.match(stepBlocks(blocks)[2].setup[0].text, /Complete your details first/, "the card says what comes first, and does not repeat the button of step 1");
  assert.equal(stepBlocks(blocks)[2].primary, undefined);
  assert.deepEqual(publishButtons(blocks), [], "no page window before the details are complete");
  assert.ok((await def.adminActions.saveSeller.run(ctx, SUBJECT)).ok);
  blocks = await blocksOf(ctx);
  assert.deepEqual(steps(blocks).map((r) => r[1]), ["configured", "configured", "notConfigured"]);
  assert.match(stepBlocks(blocks)[2].reason, /Both pages/);
  assert.deepEqual(publishButtons(blocks), ["Publish the legal notice", "Publish the terms of sale"]);
  for (const d of ["notice", "terms"]) {
    assert.equal((await St.setup(ctx, { fresh: true })).opens, false, `before ${d}`);
    const dlg = form(await blocksOf(ctx, { legal: d }));
    assert.ok((await def.adminActions.saveLegal.run(ctx, { id: d, textEn: valueOf(dlg, "textEn"), textFr: valueOf(dlg, "textFr") })).ok);
    if (d === "notice") assert.deepEqual(steps(await blocksOf(ctx)).map((r) => r[1]), ["configured", "configured", "notConfigured"], "one page is not enough");
  }
  s = await St.setup(ctx, { fresh: true });
  assert.deepEqual([s.steps.every((x) => x.done), s.opens, s.complete], [true, true, true]);
  assert.equal(await St.openState(ctx), "open");
  blocks = await blocksOf(ctx);
  assert.equal(steps(blocks), undefined); assert.ok(!headings(blocks).includes("Set up the shop"));
  assert.deepEqual(problems(blocks), []);
  const p = await product(ctx);
  assert.equal((await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx)).status, 200);
  // pausing or losing the e-mail does not bring the card back: it was about the setup, and the pill says the rest
  await def.adminActions.pauseShop.run(ctx);
  assert.equal(steps(await blocksOf(ctx)), undefined);
  assert.equal(steps(await blocksOf(mk({ mailConfigured: false, store: ctx.api.store }))), undefined);
});
test("setup assistant: removing the details or a page closes the shop again, and it says so", async () => {
  const ctx = mk();
  assert.equal(await St.openState(ctx), "open");
  const rows = (await ctx.api.store.page("config", { limit: 20 })).items;
  await ctx.api.store.update(rows.find((r) => r.key === "legal").id, { notice: { id: "notice-1-00000001", at: "x" }, seq: {} });   // the terms page is gone
  assert.equal(await St.openState(ctx), "notSetUp");
  assert.equal(await html(ctx, ["terms"]), null);
  const blocks = await blocksOf(ctx);
  assert.deepEqual(steps(blocks).map((r) => r[1]), ["configured", "configured", "notConfigured"]);
  assert.match(await html(ctx, []), /The shop is closed\./);
});

// ── 8. The notes of the operations task ─────────────────────────────────────────────────────────────────────────
test("N2: no box for «e-mail not set up»; the sentence says why, the person who can fix it gets the link, the others get nothing more", async () => {
  assert.ok(!("needMailBanner" in en) && !("needMailBanner" in fr), "the text is gone from both languages");
  assert.doesNotMatch(fs.readFileSync(`${DIR}/admin.mjs`, "utf8"), /needMailBanner/);
  const baseline = fs.readFileSync(new URL("./banners-baseline.json", import.meta.url), "utf8");
  assert.doesNotMatch(baseline, /needMail|shop\//, "no baseline entry for the shop");
  const withRight = await blocksOf(mk({ mailConfigured: false }));
  assert.ok(!withRight.some((b) => b.type === "banner"));
  assert.match(withRight[1].text, /e-mail/, "the sentence says why the shop is closed");
  assert.deepEqual(withRight.filter((b) => b.type === "links").flatMap((b) => b.items).filter((i) => i.href === "/admin/settings").map((i) => i.label), ["Set up e-mail sending"]);
  const without = await blocksOf(mk({ mailConfigured: false, rights: ["manage"] }));
  assert.ok(!without.some((b) => b.type === "banner") && !without.some((b) => b.type === "links" && b.items.some((i) => i.href === "/admin/settings")), "nothing for someone who cannot act");
  assert.match(without[1].text, /e-mail/, "the reason is still written");
  assert.deepEqual(problems(withRight), []); assert.deepEqual(problems(without), []);
});
test("N3: the administration shows the exact state the public gets: it reads the payment module live and the public uses that answer at once", async () => {
  let ready = true;
  const methods = { describe: () => ({ ready, name: "Fake", mode: "test" }) };
  const ctx = fakeCtx({ mailConfigured: true, key: "lgN3", basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: en, settings: {}, site: { name: "Atelier", tagline: "", logo: null }, serviceInstances: { "payment.provider": [{ instance: "fakeN3", name: "Fake", methods }] } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 }); ctx.instance.id = "lidN3"; ctx.can = () => true;
  openShop(ctx, { payment: false, choose: "id-fakeN3" });
  const p = await product(ctx);
  const add = async () => (await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx)).status;
  const pill = async () => { const b = (await blocksOf(ctx))[1]; return /closed/.test(b.title ?? b.text) ? "Closed" : "Open"; };
  assert.equal(await add(), 200); assert.equal(await pill(), "Open");
  ready = false;                                                    // the payment module's access code was removed a moment ago
  assert.equal(await add(), 200, "the public answer is kept for a few seconds: it has not looked yet");
  assert.equal(await pill(), "Closed", "the administration looks live");
  assert.equal(await add(), 503, "and from then on the public gets the very same answer: no 20 seconds of «Open» in the administration against a closed shop");
  ready = true;                                                     // the code is back
  assert.equal(await add(), 503, "the public still has the old answer");
  assert.equal(await pill(), "Open", "the administration says what is true now");
  assert.equal(await add(), 200, "and the public follows at once");
  assert.equal((await St.setup(ctx)).providers.length, 1);
});
test("N3: saving the details or a page drops the kept answer, and the answer is never kept for a different shop", async () => {
  const memo = globalThis[Symbol.for("curiosa.shop.paymentReady")];
  const a = mk(), b = mk();
  await St.setup(a, { fresh: true });
  assert.ok(memo.has(a.instance.key)); assert.ok(!memo.has(b.instance.key) || b.instance.key !== a.instance.key);
  await def.adminActions.saveSeller.run(a, SUBJECT);
  assert.ok(!memo.has(a.instance.key), "saved details: the answer is read again at the next request");
  await St.setup(a, { fresh: true });
  const dlg = form(await blocksOf(a, { legal: "notice" }));
  await def.adminActions.saveLegal.run(a, { id: "notice", textEn: valueOf(dlg, "textEn"), textFr: valueOf(dlg, "textFr") });
  assert.ok(!memo.has(a.instance.key), "a published page: the same");
});


// ── 8b. A4b: the order button, the information given before the contract, the company number ──────────────────
test("checkout button: it says the order carries an obligation to pay, in both languages, from the one text key the browser script reads", async () => {
  assert.equal(en.placeOrder, "Order with obligation to pay"); assert.equal(fr.placeOrder, "Commande avec obligation de paiement");
  for (const l of [en, fr]) { assert.ok(l.placeOrder.length <= 60); assert.deepEqual(labelProblems(l.placeOrder), []); assert.doesNotMatch(l.errTerms, /place the order|passez la commande/i, "the error does not name the old button"); }
  const ctx = mk();
  const p = await html(ctx);
  assert.ok(p.includes(en.placeOrder), "the page hands the label to the script");
  assert.match(fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8"), /text: T\.order/, "the script uses it, nothing else says «place»");
  const frPage = await html(mk({ locale: "fr" }));
  assert.ok(frPage.includes(fr.placeOrder));
  const all = JSON.stringify([en, fr]);
  assert.doesNotMatch(all, /Place the order|Passer la commande/);
});
test("terms: a model withdrawal form is there, filled with the seller's name, address and e-mail, with blanks for the customer, in both languages", async () => {
  const ctx = mk();
  const facts = await factsOf(ctx, IDENT);
  const terms = Legal.generateAll("terms", facts);
  assert.match(terms.en, /Model withdrawal form/); assert.match(terms.fr, /Modèle de formulaire de rétractation/);
  assert.match(terms.en, /To: Atelier Lune Douce, 1 Example street, 1000 Brussels, contact@example\.org/);
  assert.match(terms.fr, /À l'attention de Atelier Lune Douce, 1 Example street, 1000 Brussels, contact@example\.org/);
  for (const [t, labels] of [[terms.en, ["Order number: [order number]", "Name: [your name]", "Address: [your address]", "Date: [date]"]], [terms.fr, ["Numéro de commande : [numéro de commande]", "Nom : [votre nom]", "Adresse : [votre adresse]", "Date : [date]"]]]) for (const x of labels) assert.ok(t.includes(x), x);
  assert.doesNotMatch(terms.en + terms.fr, /\[\[/, "single brackets only: the form is not an unfilled marker, the page can be published");
  assert.equal(Legal.normaliseText(terms.en).value, terms.en); assert.equal(Legal.normaliseText(terms.fr).value, terms.fr);
  assert.doesNotMatch(Legal.generate("notice", "en", facts), /withdrawal form/, "the form belongs to the terms");
  assert.match(Legal.renderText(terms.en), /Order number: \[order number\]/, "it is shown on the public page");
});
test("notice: the dispute resolution body is the seller's words, introduced by one line, and nothing at all when it is empty", async () => {
  const ctx = mk();
  const withBody = Legal.generate("notice", "en", await factsOf(ctx, IDENT));
  assert.match(withBody, /you may turn to this body\.\n\nMediation body Etoile Nord/);
  assert.match(Legal.generate("notice", "fr", await factsOf(ctx, IDENT)), /vous adresser à cet organisme\.\n\nMediation body Etoile Nord/);
  for (const lang of Legal.LANGS) for (const doc of Legal.DOCS) {
    const none = Legal.generate(doc, lang, await factsOf(ctx, { ...IDENT, mediation: "   " }));
    assert.doesNotMatch(none, /turn to this body|adresser à cet organisme|Mediation body/, `${doc} ${lang}: no line, no placeholder`);
    assert.doesNotMatch(none, /\{\w+\}/, "no unfilled variable");
  }
  assert.equal(en.fMediation, "Dispute resolution body"); assert.equal(fr.fMediation, "Organisme de règlement des litiges");
});
test("privacy text: who is responsible, why, who receives the data, how long (the setting), the rights and how to use them, the right to complain; the same in both languages", async () => {
  const ctx = mk({ settings: { retentionDays: 45 } });
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "5.00" }).value);
  const facts = await factsOf(ctx, IDENT);
  for (const doc of Legal.DOCS) {
    const e = Legal.generate(doc, "en", facts), f = Legal.generate(doc, "fr", facts);
    assert.match(e, /Who is responsible for your data: Atelier Lune Douce, 1 Example street, 1000 Brussels\. Contact: contact@example\.org/); assert.match(f, /Responsable de vos données : Atelier Lune Douce/);
    assert.match(e, /process your order, deliver it, take your payment and keep our accounts/); assert.match(f, /traiter votre commande, la livrer, encaisser le paiement et tenir notre comptabilité/);
    assert.match(e, /the site host, the site's mail sender and the carrier that brings your order/); assert.match(f, /à l'hébergeur du site, à son envoi de courriels et au transporteur qui apporte votre commande/); assert.doesNotMatch(e, /share them only/); assert.doesNotMatch(f, /ne les transmettons qu/);
    assert.match(e, /erase them 45 days after the order/, "the retention is the setting in force"); assert.match(f, /effaçons 45 jours après/);
    assert.match(e, /a payment is waiting for a refund/); assert.match(f, /un paiement attend un remboursement/);
    assert.match(e, /right to see, correct or erase your data, and to object[^]*write to contact@example\.org/); assert.match(f, /droit de consulter, corriger ou effacer vos données, et de vous opposer[^]*écrivez à contact@example\.org/);
    assert.match(e, /complain to the data protection authority of your country/); assert.match(f, /plainte auprès de l'autorité de protection des données de votre pays/);
  }
  await Ship.saveConfig(ctx, Ship.normaliseConfig("none", { pickupInfo: "Saturdays at the market" }).value);
  const pickup = Legal.generate("terms", "en", await factsOf(ctx, IDENT));
  assert.match(pickup, /site host and the site's mail sender/); assert.doesNotMatch(pickup, /share them only/); assert.doesNotMatch(pickup, /carrier/, "no carrier is named for a pickup-only shop");
  for (const k of ["lg_data_controller", "lg_data_purposes", "lg_data_recipients", "lg_data_recipients_pickup", "lg_data_rights", "lg_data_authority", "lg_dispute", "lg_t_wf_intro", "lg_t_wf"]) assert.ok(en[k] && fr[k], k);
  assert.doesNotMatch(JSON.stringify([en, fr]), /lawyer|accountant|avocat\b|comptable\b/i, "no named role in a public repository");
});
test("public privacy text (module.json): the same facts in both languages, the cart cookie holds no personal data, a refund still open holds the data", () => {
  const { en: pe, fr: pf } = manifest.privacy;
  assert.match(pe, /holds no personal data/); assert.match(pf, /sans donnée personnelle/, "the French text keeps the sentence the English one has");
  assert.match(pe, /later while a dispute or a refund is open/); assert.match(pf, /plus tard si un litige ou un remboursement est en cours/, "a refund still open (to confirm, or a payment to give back) holds the data");
  assert.match(pe, /dispute/); assert.match(pf, /litige/);
  assert.doesNotMatch(JSON.stringify([en, fr, manifest.privacy]), /pour de vrai|for real\b/i, "a neutral phrase, not a familiar one");
});
test("README: the export leaves out the private note", () => {
  const readme = fs.readFileSync(`${DIR}/README.md`, "utf8");
  assert.match(readme, /The private note is NOT in the export/);
  assert.doesNotMatch(readme, /sell for real|lawyer|accountant/i);
});

// ── 8c. Business or person, the company number, the exact state of step 1 ─────────────────────────────────────
test("business or person: a two-choice control with no default; a business must give its company number; a person's number is never kept", () => {
  const base = { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", vatStatus: "franchise" };
  assert.deepEqual(Object.keys(St.normaliseSeller(base).errors), ["sellerKind"], "nothing chosen for the person");
  assert.deepEqual(Object.keys(St.normaliseSeller({ ...base, sellerKind: "company" }).errors), ["sellerKind"], "only the two choices");
  const noNumber = St.normaliseSeller({ ...base, sellerKind: "business", companyNumber: "  " });
  assert.deepEqual(Object.keys(noNumber.errors), ["companyNumber"], "a business cannot open the shop without a company number");
  assert.equal(noNumber.errors.companyNumber, "companyNumber");
  assert.equal(St.normaliseSeller({ ...base, sellerKind: "business", companyNumber: "0000.000.000", legalForm: "Sole proprietorship" }).value.companyNumber, "0000.000.000");
  const person = St.normaliseSeller({ ...base, sellerKind: "person", companyNumber: "0000.000.000", legalForm: "Sole proprietorship" }).value;
  assert.deepEqual([person.sellerKind, person.companyNumber, person.legalForm], ["person", "", ""], "hidden and cleared for a person");
  for (const l of [en, fr]) assert.match(l.errSeller_companyNumber, /0000\.000\.000/, "the message has an example");
});
test("step 1 states are exact: «To do» with nothing, «To complete» with contact details but no identity or no company number, «Done» only with the whole identity", async () => {
  const ctx = mk({ seller: false, legal: false });
  const first = async () => { const b = await blocksOf(ctx); return stepBlocks(b).length ? [stepBlocks(b)[0].title, { notConfigured: "To do", degraded: "To complete", configured: "Done" }[stepBlocks(b)[0].state]] : ["1. Your details", "Done"]; };
  assert.equal((await first())[1], "To do");
  // saved before this task: no «how you sell»
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", vatStatus: "franchise" } }]);
  assert.equal((await first())[1], "To complete");
  assert.equal((await St.setup(ctx, { fresh: true })).steps[0].done, false);
  // a business without a company number stored (a damaged document)
  const row = (await ctx.api.store.page("config", { limit: 20 })).items.find((r) => r.key === "seller");
  await ctx.api.store.update(row.id, { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", vatStatus: "franchise", sellerKind: "business", companyNumber: "" });
  assert.equal((await first())[1], "To complete", "a business without its number is not done");
  assert.equal(await St.openState(ctx), "notSetUp");
  const refused = await def.adminActions.saveSeller.run(ctx, { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", sellerKind: "business", vatStatus: "franchise" });
  assert.match(refused.errors.companyNumber, /for example 0000\.000\.000/); assert.equal((await first())[1], "To complete");
  assert.ok((await def.adminActions.saveSeller.run(ctx, { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", sellerKind: "business", companyNumber: "0000.000.000", vatStatus: "franchise" })).ok);
  assert.equal((await first())[1], "Done");
  assert.ok((await def.adminActions.saveSeller.run(ctx, { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", sellerKind: "person", vatStatus: "franchise" })).ok);
  assert.equal((await first())[1], "Done", "a person needs no company number");
  assert.equal((await St.readIdentity(ctx)).companyNumber, "");
  const notice = Legal.generate("notice", "en", await factsOf(ctx, await St.readIdentity(ctx)));
  assert.doesNotMatch(notice, /Company number/, "no number line for a person");
});
test("«Details changed» also follows the identity (how you sell, the e-mail) and the retention setting", async () => {
  const ctx = mk({ legal: false });
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  for (const d of Legal.DOCS) { const f = form(await blocksOf(ctx, { legal: d })); assert.ok((await def.adminActions.saveLegal.run(ctx, { id: d, textEn: valueOf(f, "textEn"), textFr: valueOf(f, "textFr") })).ok); }
  const states = async () => legalRows(await blocksOf(ctx)).rows.map((r) => cellText(r[1]));
  assert.deepEqual(await states(), ["Published", "Published"]);
  await def.adminActions.saveSeller.run(ctx, { ...SUBJECT, email: "other@example.org" });
  assert.deepEqual(await states(), ["To review, details changed", "To review, details changed"], "the identity moved");
  await def.adminActions.saveSeller.run(ctx, SUBJECT);
  assert.deepEqual(await states(), ["Published", "Published"], "back to the same facts");
  const longer = mk({ store: ctx.api.store, settings: { retentionDays: 90 } });
  longer.can = ctx.can;
  assert.deepEqual(legalRows(await blocksOf(longer)).rows.map((r) => cellText(r[1])), ["To review, details changed", "To review, details changed"], "the retention setting moved");
});

// ── 9. Texts ────────────────────────────────────────────────────────────────────────────────────────────────────
test("texts: English and French have the same keys and the same {variables}; every label is short and without a trailing colon; the admin words avoid the words of code", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(fr[k]), vars(en[k]), k);
  const labels = ["fVatStatus", "vat_subject", "vat_franchise", "fVatNumber", "fLegalForm", "fCompanyNumber", "fMediation", "fPrivacyUrl", "fTextEn", "fTextFr", "publish_notice", "publish_terms", "legalRewrite", "legalState_published", "legalState_changed", "legalState_none", "legal_notice", "legal_terms", "colPage", "colSaved", "legalTitle", "acceptTerms", "readTerms", "placeOrder", "fSellerKind", "kind_business", "kind_person", "completeSeller", "companyNumberHelp"];
  for (const k of labels) for (const l of [en, fr]) {
    assert.ok(l[k].length <= 60, `${k}: ${l[k].length} characters`);
    assert.deepEqual(labelProblems(l[k]), [], k);
    assert.deepEqual(forbiddenWords(l[k], "shop"), [], k);
  }
  for (const k of ["legalTemplateNote", "legalNoneTip", "legalChangedTip", "legalNeedsIdentity", "legalTipIdentity", "vatNumberHelp", "exMediation", "stepPartialTip", "errSeller_sellerKind", "errSeller_companyNumber", "errTerms"]) for (const l of [en, fr]) assert.deepEqual(toneProblems(l[k], l === en ? "en" : "fr"), [], k);
  assert.ok([en, fr].every((l) => l.vatNumberHelp.length <= 60 && l.companyNumberHelp.length <= 60), "a visible help is one short line");
  assert.doesNotMatch(JSON.stringify({ r: manifest.rights, s: manifest.settings, l: manifest.logEvents }), /legal|terms/i, "no new right, setting or journal event: only the privacy text mentions the accepted terms");
});

// ── 9. Phase review (A8): the privacy text, two helps, the README limits ─────────────────────────────────────────
test("privacy text: the time of acceptance in both languages, an open refund holds the data, the workshop receives the delivery details, 500 characters at most", () => {
  const { en: pe, fr: pf } = manifest.privacy;
  assert.ok(pe.length <= 500 && pf.length <= 500, `${pe.length} / ${pf.length}`);
  assert.match(pe, /terms version and time/); assert.match(pf, /conditions acceptées et heure/, "the French text says the time too");
  assert.match(pe, /a refund is open/); assert.match(pf, /un remboursement est en cours/);
  assert.match(pe, /For a workshop product, the workshop receives name, address, country and your text\./); assert.match(pf, /Produit d'atelier : l'atelier reçoit nom, adresse, pays et texte saisi\./, "and the customer text of a product that asks for one (T-081)");
});
test("the helps of the seller window: the dispute body is often required to be confirmed, a person who sells regularly is a business; no named role", () => {
  assert.match(en.mediationHelp, /often required for online sales\. To be confirmed before any real use\./);
  assert.match(fr.mediationHelp, /souvent obligatoire pour la vente en ligne\. À confirmer avant tout usage réel\./);
  assert.match(en.sellerKindHelp, /may count as a business\. To be confirmed/); assert.match(fr.sellerKindHelp, /peut compter comme pro\. À confirmer/);
  assert.doesNotMatch(en.sellerKindHelp + fr.sellerKindHelp, /\bis a business|est un professionnel/, "not absolute");
  assert.ok(en.sellerKindHelp.length <= 60 && fr.sellerKindHelp.length <= 60, "a visible help is one short line");
  assert.doesNotMatch(JSON.stringify([en.mediationHelp, fr.mediationHelp, en.sellerKindHelp, fr.sellerKindHelp]), /lawyer|accountant|avocat\b|comptable\b/i);
});
test("README: the limits are written in plain words (test mode, one server, generated legal text, pending refunds, no idempotency header, migration)", () => {
  const readme = fs.readFileSync(`${DIR}/README.md`, "utf8");
  for (const re of [/## Limits/, /Test mode or real payments/, /One server only/, /Confirm them before any real use/, /\(`amountRefunded`\) already counts a refund that is still pending\. This was not observed/, /No idempotency header is sent to Mollie/, /has no answer stored for it\. Its step 1 reads "To complete"/]) assert.match(readme, re);
  assert.doesNotMatch(readme, /extension|lawyer|accountant/i);
});
