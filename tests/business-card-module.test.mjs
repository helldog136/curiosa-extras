// Business cards, without a browser: the strict recipe, the limits, the keys of the studio, the studio routes, the rights and the 404s.
// People and site are invented (Camille, etoile_nord, Etoile Nord). Nothing is public until a card is published: that is checked too (publication itself: business-card-public.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { world, act, openStudio, def, manifest, messages, PEOPLE, SITE } from "./helpers/businessCardWorld.mjs";
import { makePng } from "./helpers/business-card-make-png.mjs";
import { LIMITS, ENUMS, defaultRecipe, parseRecipe, isCard, makeSlug, slugBase, cardBytes } from "../modules/business-card/lib/schema.mjs";
import { adjust, readCounters, createCard, saveDraftImage, getImages, listCards, findToken, issueToken, TOKEN_SAVES, TOKEN_IMAGES } from "../modules/business-card/lib/data.mjs";

const [CAMILLE, LUNE, ADMIN] = PEOPLE;
const recipe = (o = {}) => ({ ...defaultRecipe({ name: "Camille", phrase: "Des histoires pour les nuits calmes" }), ...o });
const json = async (res) => JSON.parse(await res.text());
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const PNG = makePng(); // 2008 x 1299, valid
const png = (extra = {}) => ({ method: "POST", body: PNG, headers: { "content-type": "image/png", "content-length": String(PNG.length) }, ...extra });

// ───────────────────────── the recipe ─────────────────────────

test("recipe: the default recipe is valid and small; the stored row stays under 4096 bytes even with the longest texts", () => {
  assert.equal(parseRecipe(recipe()).ok, true);
  const long = "é".repeat(80);
  const r = parseRecipe(recipe({ name: long, role: long, sub: long, phrase: long }));
  assert.equal(r.ok, true);
  const slug = makeSlug(long);
  const row = { ...r.value, owner: "u".repeat(100), status: "draft", slug, published: false, createdAt: Date.now(), updatedAt: Date.now() };
  assert.ok(cardBytes(row) <= LIMITS.card, `${cardBytes(row)} bytes`);
  assert.equal(isCard(row), true);
});

test("recipe: strict. An unknown key, a missing key, a text over 80 characters, a bad choice or a bad colour is refused, at every level", () => {
  const bad = (change, field, code) => { const r = parseRecipe(change(recipe())); assert.deepEqual([r.ok, r.field, r.code], [false, field, code]); };
  bad((r) => ({ ...r, extra: 1 }), "extra", "unknown");
  bad((r) => ({ ...r, colors: { ...r.colors, hot: "#ffffff" } }), "colors.hot", "unknown");
  bad((r) => { delete r.qr; return r; }, "qr", "missing");
  bad((r) => { delete r.qr.pos; return r; }, "qr.pos", "missing");
  bad((r) => ({ ...r, name: "x".repeat(81) }), "name", "long");
  bad((r) => ({ ...r, phrase: "a\u0000b" }), "phrase", "chars");
  bad((r) => ({ ...r, phrase: "a\u202eb" }), "phrase", "chars");
  bad((r) => ({ ...r, role: 5 }), "role", "type");
  bad((r) => ({ ...r, template: "fancy" }), "template", "enum");
  bad((r) => ({ ...r, colors: { ...r.colors, bg: "red" } }), "colors.bg", "hex");
  bad((r) => ({ ...r, colors: { ...r.colors, bg: "#fff" } }), "colors.bg", "hex");
  bad((r) => ({ ...r, logo: { ...r.logo, show: "yes" } }), "logo.show", "type");
  bad((r) => ({ ...r, print: { ...r.print, format: "jpeg" } }), "print.format", "enum");
  bad((r) => ({ ...r, v: 2 }), "v", "version");
  bad(() => null, "recipe", "type");
  bad(() => [], "recipe", "type");
  bad((r) => ({ ...r, __proto__: { x: 1 }, name: "Camille" }), "recipe", "type");
  assert.deepEqual(parseRecipe(JSON.parse('{"__proto__":{"a":1}}')).ok, false);
  // 80 characters exactly passes, counted in characters (an emoji is one)
  assert.equal(parseRecipe(recipe({ name: "😀".repeat(80) })).ok, true);
  assert.equal(parseRecipe(recipe({ name: "😀".repeat(81) })).code, "long");
});

test("recipe: colours are lower-cased and texts trimmed; a row that is not a card is not one", () => {
  const r = parseRecipe(recipe({ name: "  Camille  ", colors: { bg: "#FFAA00", fg: "#000000", accent: "#AbCdEf" } }));
  assert.equal(r.value.name, "Camille");
  assert.deepEqual(r.value.colors, { bg: "#ffaa00", fg: "#000000", accent: "#abcdef" });
  assert.equal(isCard({ ...recipe(), owner: "u1", status: "draft", slug: "camille-abcdef", published: true, createdAt: 1, updatedAt: 1 }), false, "published must stay false");
  assert.equal(isCard({ ...recipe(), owner: "u1", status: "draft", slug: "camille-abcdef", published: false, createdAt: 1, updatedAt: 1, extra: 1 }), false);
});

test("addresses: a readable name and 6 random signs; never twice the same, never guessable from the previous one", () => {
  assert.equal(slugBase("Camille Étoile"), "camille-etoile");
  assert.equal(slugBase("   "), "card");
  assert.equal(slugBase("A".repeat(60)).length, 24);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) { const s = makeSlug("Camille"); assert.match(s, /^camille-[a-z2-9]{6}$/); seen.add(s); }
  assert.ok(seen.size > 4990, `${seen.size} different addresses out of 5000`);
  // each of the 6 positions uses the whole alphabet
  const counts = Array.from({ length: 6 }, () => new Set());
  for (const s of seen) for (let i = 0; i < 6; i++) counts[i].add(s.slice(-6)[i]);
  for (const c of counts) assert.ok(c.size >= 28, `${c.size} different signs`);
});

// ───────────────────────── nothing is public ─────────────────────────

test("nothing is public by default: /card and every address that is not a published card are the 404 of the site; /card/studio holds no data", async () => {
  const { base } = world();
  for (const segments of [[], ["camille-abcdef"], ["studio", "x"], ["Studio"], [""], ["../studio"]]) {
    const page = await def.page(base, { segments });
    assert.deepEqual(page, { notFound: true }, JSON.stringify(segments));
  }
  const studio = await def.page(base, { segments: ["studio"] });
  assert.equal(studio.robots, "noindex");
  assert.deepEqual(studio.scripts, ["pdf.js", "render.js", "studio.js"]);
  const html = studio.blocks[0].html;
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  for (const secret of [SITE.name, SITE.tagline, "etoile-nord.example", "u-camille", "@example"]) assert.ok(!html.toLowerCase().includes(secret.toLowerCase()), `the shell must not hold "${secret}"`);
  // the same shell for everybody, in the same language
  const other = world();
  assert.equal((await def.page(other.as(LUNE), { segments: ["studio"] })).blocks[0].html, html);
  assert.equal(manifest.basePath, "card");
  assert.deepEqual(Object.keys(def.routes).sort(), ["file/:slug", "image", "save", "studio-data"], "the only public route is the picture of a published card");
  const w2 = world();
  await act(w2.as(CAMILLE), "create", { name: "Camille" });
  const fresh = (await rows(w2))[0].card;
  assert.deepEqual(await def.page(w2.base, { segments: [fresh.slug] }), { notFound: true }, "a card that was never published has no page");
});

// ───────────────────────── rights ─────────────────────────

const rows = (w) => listCards(w.base);

test("rights: a custom role with only cards.create makes a card, opens the studio and saves ITS card, and nothing of anybody else's", async () => {
  const w = world();
  const camille = w.as(CAMILLE, ["open", "cards.create"]), lune = w.as(LUNE, ["open", "cards.create"]);
  const made = await act(camille, "create", { name: "Camille" });
  assert.match(made.redirect, /^\?open=[0-9a-f]{24}$/);
  const [{ card }] = await rows(w);
  assert.equal(card.owner, CAMILLE.id);
  assert.equal(card.name, "Camille");
  assert.equal(card.published, false);
  assert.equal(card.status, "draft");
  // the hand-over: the link is built by the panel from the ticket, the key is in the fragment
  const blocks = await def.adminPanel(camille, { query: Object.fromEntries(new URLSearchParams(made.redirect.slice(1))) });
  const link = blocks.find((b) => b.type === "links").items[0].href;
  assert.match(link, /^\/card\/studio#t=[0-9a-f]{32}&c=camille-[a-z2-9]{6}$/);
  const [, token, cardId] = /#t=(\w+)&c=([\w-]+)/.exec(link);
  assert.equal(cardId, card.slug);
  // she saves her card
  const saved = await w.call("save", { token, query: `?c=${cardId}`, body: JSON.stringify(recipe({ phrase: "Un autre mot" })), headers: { "content-length": String(JSON.stringify(recipe({ phrase: "Un autre mot" })).length) } });
  assert.equal(saved.status, 200);
  assert.equal((await rows(w))[0].card.phrase, "Un autre mot");
  assert.equal((await rows(w))[0].card.owner, CAMILLE.id, "the owner is never changed by a save");
  // Lune sees nothing of Camille's, cannot open it, cannot delete it
  const lunePanel = await def.adminPanel(lune, { query: {} });
  assert.deepEqual(lunePanel.find((b) => b.type === "table").rows, []);
  assert.ok((await act(lune, "open", { id: cardId })).error);
  assert.equal((await act(lune, "open", { id: cardId })).redirect, undefined);
  assert.ok((await act(lune, "remove", { id: cardId })).error);
  assert.equal((await rows(w)).length, 1);
  assert.equal(await openStudio(lune, cardId), null);
  // and a card of her own is hers alone
  await act(lune, "create", { name: "Lune douce" });
  assert.equal((await rows(w)).length, 2);
  assert.equal((await def.adminPanel(lune, { query: {} })).find((b) => b.type === "table").rows.length, 1);
  assert.equal((await def.adminPanel(camille, { query: {} })).find((b) => b.type === "table").rows.length, 1);
});

test("rights: cards.all sees every card (with an Owner column), previews and deletes them, but does not open the studio for another person's card", async () => {
  const w = world();
  const camille = w.as(CAMILLE), admin = w.as(ADMIN, ["open", "cards.create", "cards.all"]);
  await act(camille, "create", { name: "Camille" });
  const id = (await rows(w))[0].card.slug;
  const tables = (await def.adminPanel(admin, { query: {} })).filter((b) => b.type === "table");
  const table = tables[tables.length - 1]; // the second table: other people's cards
  assert.equal(table.rows.length, 1);
  assert.deepEqual(table.columns.length, 4, "Card, Owner, Published, Changed on");
  assert.equal(table.rows[0][1], "Camille");
  const mine = (await def.adminPanel(camille, { query: {} })).find((b) => b.type === "table");
  assert.equal(mine.columns.length, 3, "no Owner column for a person who sees only their own: Card, Published, Changed on");
  const refused = await act(admin, "open", { id });
  assert.match(refused.error, /Camille/);
  assert.equal(refused.redirect, undefined);
  assert.equal(await openStudio(admin, id), null);
  assert.equal(JSON.stringify(await def.adminPanel(admin, { query: { preview: id } })).includes("admin.previewNone"), false);
  assert.ok((await act(admin, "remove", { id })).ok);
  assert.equal((await rows(w)).length, 0);
});

const tablesOf = async (ctx) => (await def.adminPanel(ctx, { query: {} })).filter((b) => b.type === "table");
const headings = async (ctx) => (await def.adminPanel(ctx, { query: {} })).filter((b) => b.type === "heading").map((b) => b.text);

test("R35: the studio is offered on your own cards only: two tables, and the second one (other people's cards) has no studio action at all", async () => {
  const w = world();
  const camille = w.as(CAMILLE), lune = w.as(LUNE, ["open", "cards.create"]), admin = w.as(ADMIN, ["open", "cards.create", "cards.all"]);
  await act(camille, "create", { name: "Camille" });
  await act(lune, "create", { name: "Lune douce" });
  await act(admin, "create", { name: "Etoile Nord" });
  const all = await rows(w);
  const idOf = (person) => all.find((c) => c.card.owner === person.id).card.slug;
  // a role with the one right cards.create: one table, only their own card, no heading, no Owner column, the studio on it; nothing of anybody else's
  const only = await tablesOf(lune);
  assert.equal(only.length, 1);
  assert.deepEqual(only[0].rowIds, [idOf(LUNE)]);
  assert.equal(only[0].columns.length, 3);
  assert.ok(only[0].rowActions.some((a) => a.action === "open"));
  assert.deepEqual(await headings(lune), []);
  assert.ok(!JSON.stringify(await def.adminPanel(lune, { query: {} })).includes(idOf(CAMILLE)));
  // cards.all: the two tables; the first holds yours only, the second holds the others', without the studio action
  const [first, second] = await tablesOf(admin);
  assert.deepEqual(first.rowIds, [idOf(ADMIN)]);
  assert.ok(first.rowActions.some((a) => a.action === "open"));
  assert.equal(first.columns.length, 3);
  assert.deepEqual([...second.rowIds].sort(), [idOf(CAMILLE), idOf(LUNE)].sort());
  assert.equal(second.columns.length, 4);
  assert.deepEqual(second.rowActions.map((a) => a.action ?? "preview"), ["preview", "unpublish", "remove"]);
  assert.ok(second.rowActions.every((a) => a.action !== "open"));
  assert.ok(second.rowActions.every((a) => a.inMenu || a.danger), "nothing is drawn on the row: the menu holds both");
  assert.equal(second.rowActions.find((a) => a.action === "remove").confirm, messages.en["admin.removeConfirm"]);
  assert.ok(first.searchable && second.searchable);
  assert.equal(second.rowIds.includes(idOf(ADMIN)), false);
  assert.deepEqual(await headings(admin), ["My cards", "Other people's cards"]);
  // the second table only exists when there is a card of somebody else; without any, a single table and no heading
  const alone = world();
  await act(alone.as(ADMIN, ["open", "cards.create", "cards.all"]), "create", { name: "Etoile Nord" });
  assert.equal((await tablesOf(alone.as(ADMIN, ["open", "cards.create", "cards.all"]))).length, 1);
  assert.deepEqual(await headings(alone.as(ADMIN, ["open", "cards.create", "cards.all"])), []);
  // the server still refuses on a forged request: the studio, on the card of another person, even with cards.all
  const forged = await act(admin, "open", { id: idOf(CAMILLE) });
  assert.ok(forged.error);
  assert.equal(forged.redirect, undefined);
  assert.equal(await openStudio(admin, idOf(CAMILLE)), null);
  assert.ok((await act(lune, "remove", { id: idOf(CAMILLE) })).error);
  assert.equal((await rows(w)).length, 3);
});

test("R35: the titles of the two tables exist in English and French, in plain words", () => {
  assert.deepEqual([messages.en["admin.mine"], messages.en["admin.others"]], ["My cards", "Other people's cards"]);
  assert.deepEqual([messages.fr["admin.mine"], messages.fr["admin.others"]], ["Mes cartes", "Cartes des autres"]);
});

test("R35: a person who may only look (cards.all without cards.create) sees one table of other people's cards, with no studio and no Create button", async () => {
  const w = world();
  await act(w.as(CAMILLE), "create", { name: "Camille" });
  const viewer = w.as(ADMIN, ["open", "cards.all"]);
  const blocks = await def.adminPanel(viewer, { query: {} });
  const tables = blocks.filter((b) => b.type === "table");
  assert.equal(tables.length, 1);
  assert.equal(tables[0].columns.length, 4);
  assert.ok(tables[0].rowActions.every((a) => a.action !== "open"));
  assert.ok(!blocks.some((b) => b.type === "heading" || b.type === "links"));
});

test("rights: without any right the page offers nothing, and the server refuses every action", async () => {
  const w = world();
  const nobody = w.as(CAMILLE, ["open"]);
  const blocks = await def.adminPanel(nobody, { query: { new: "1" } });
  assert.ok(!blocks.some((b) => b.type === "adminForm" || (b.type === "links" && b.items.some((i) => i.href === "?new=1"))), "no creation form, no create button");
  assert.deepEqual(blocks.find((b) => b.type === "table").rows, []);
  const made = await act(nobody, "create", { name: "Camille" });
  assert.ok(made.error);
  assert.equal((await rows(w)).length, 0);
  // a card exists (made by someone with the right); the person without rights cannot do anything with it, even knowing its address
  const owner = w.as(CAMILLE);
  await act(owner, "create", { name: "Camille" });
  const id = (await rows(w))[0].card.slug;
  assert.ok((await act(nobody, "open", { id })).error);
  assert.ok((await act(nobody, "remove", { id })).error);
  assert.match(JSON.stringify(await def.adminPanel(nobody, { query: { preview: id } })), /denied\.see|not yours/i);
  assert.equal((await rows(w)).length, 1);
});

test("rights: the manifest declares them, the defaults are Administration and Editor for cards.create and Administration only for cards.all", () => {
  const byId = Object.fromEntries(manifest.rights.map((r) => [r.id, r]));
  assert.deepEqual(byId["cards.create"].default, { admin: true, editor: true });
  assert.deepEqual(byId["cards.all"].default, { admin: true, editor: false });
  for (const r of manifest.rights) assert.ok(r.label.en && r.label.fr && r.help.en && r.help.fr);
  for (const a of Object.values(def.adminActions)) assert.equal(a.right, "open", "every action is checked inside, from the card read again");
});

test("rights: when nobody is identified (no viewer), every action is refused and nothing is listed, even for a person with every right", async () => {
  const w = world();
  await act(w.as(CAMILLE), "create", { name: "Camille" });
  const card = (await rows(w))[0].card;
  const blind = Object.create(w.base); // the core names nobody, and the rights say yes to everything
  blind.can = () => true;
  blind.viewer = null;
  assert.deepEqual((await def.adminPanel(blind, { query: {} })).find((b) => b.type === "table").rows, []);
  const blocks = await def.adminPanel(blind, { query: { new: "1" } });
  assert.ok(!blocks.some((b) => b.type === "adminForm" || (b.type === "links" && b.items.some((i) => i.href === "?new=1"))), "no creation form, no create button");
  assert.ok((await act(blind, "create", { name: "Etoile Nord" })).error);
  assert.ok((await act(blind, "open", { id: card.slug })).error);
  assert.ok((await act(blind, "remove", { id: card.slug })).error);
  assert.match(JSON.stringify(await def.adminPanel(blind, { query: { preview: card.slug } })), /denied\.see|not yours/i);
  assert.equal(await openStudio(blind, card.slug), null);
  assert.equal((await rows(w)).length, 1, "nothing was created or removed");
});

test("the preview of a card without a drawing names the card, as text (a name never becomes markdown)", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  const made = await createCard(w.base, { owner: CAMILLE.id, recipe: recipe({ name: "**Camille** [x](https://example.invalid)" }) });
  const text = (await def.adminPanel(me, { query: { preview: made.card.slug } })).find((b) => b.type === "markdown").text;
  assert.ok(text.startsWith("\\*\\*Camille\\*\\* \\[x\\]\\(https://example\\.invalid\\)"), text);
  assert.ok(!(await def.adminPanel(me, { query: {} })).some((b) => b.type === "markdown"), "no second sentence above the list: the core writes the purpose of the module");
});

test("creating: the name is checked under its field, with an example", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  assert.match((await act(me, "create", { name: "  " })).errors.name, /Camille/);
  assert.match((await act(me, "create", { name: "x".repeat(81) })).errors.name, /80/);
  assert.match((await act(me, "create", { name: "a\u0000b" })).errors.name, /Camille/);
  assert.equal((await rows(w)).length, 0);
  const form = (await def.adminPanel(me, { query: { new: "1" } })).find((b) => b.type === "adminForm");
  assert.equal(form.fields.length, 1);
  assert.equal(form.fields[0].value, "Camille", "the name of the account, never the e-mail");
  assert.ok(!JSON.stringify(form).includes("@"));
  assert.equal(form.presentation, "dialog");
  assert.equal(form.cancelHref, "?");
});

// ───────────────────────── limits ─────────────────────────

test("limits: 20 cards per person and 300 per site, with a message that says what to do", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  for (let i = 0; i < LIMITS.perPerson; i++) assert.ok((await act(me, "create", { name: `Camille ${i}` })).redirect);
  const twenty1 = await act(me, "create", { name: "One more" });
  assert.match(twenty1.error, /already have 20 cards\. Delete one/);
  // the site: 300 cards in all (other owners), then refused
  for (let p = 0; (await readCounters(w.base)).cards < LIMITS.perSite; p++) {
    const r = await createCard(w.base, { owner: `u-${p % 14}`, recipe: recipe({ name: `P${p}` }) });
    if (!r.ok) assert.equal(r.reason, "person-limit");
  }
  assert.equal((await readCounters(w.base)).cards, 300);
  const lune = w.as(LUNE);
  const refused = await act(lune, "create", { name: "Lune douce" });
  assert.match(refused.error, /maximum number of cards\. Ask the Administration/);
  // deleting one frees one place
  await act(me, "remove", { id: (await rows(w)).find((c) => c.card.owner === CAMILLE.id).card.slug });
  assert.equal((await readCounters(w.base)).cards, 299);
  assert.ok((await act(lune, "create", { name: "Lune douce" })).redirect);
});

test("limits: the byte counter of the site is the one that counts: 300 cards x 2 pictures x 1.5 MB cannot fit in 300 MB", async () => {
  assert.ok(300 * 2 * 1_500_000 > LIMITS.siteBytes);
  const w = world();
  const made = await createCard(w.base, { owner: CAMILLE.id, recipe: recipe() });
  const id = made.card.slug;
  const two = new Uint8Array(1_500_000).fill(7);
  // the site is full but for 1.5 MB: one more picture of 1.5 MB fits exactly, the next is refused and nothing is written
  await adjust(w.base, { bytes: LIMITS.siteBytes - 1_500_000 });
  assert.equal((await saveDraftImage(w.base, id, "front", two)).ok, true);
  assert.equal((await readCounters(w.base)).bytes, LIMITS.siteBytes);
  const before = JSON.stringify(await getImages(w.base, id));
  const refused = await saveDraftImage(w.base, id, "back", two);
  assert.deepEqual([refused.ok, refused.reason], [false, "site-bytes"]);
  assert.equal(JSON.stringify(await getImages(w.base, id)), before, "a refused picture changes nothing");
  assert.equal((await readCounters(w.base)).bytes, LIMITS.siteBytes);
  // replacing the front by a smaller picture gives room back
  assert.equal((await saveDraftImage(w.base, id, "front", new Uint8Array(1000))).ok, true);
  assert.equal((await readCounters(w.base)).bytes, LIMITS.siteBytes - 1_500_000 + 1000);
  // deleting the card gives back everything it weighed
  await act(w.as(CAMILLE), "remove", { id });
  assert.equal((await readCounters(w.base)).bytes, LIMITS.siteBytes - 1_500_000);
  assert.equal((await readCounters(w.base)).cards, 0);
  assert.equal(await getImages(w.base, id), null);
});

test("limits: the same quota answers 'quota' through the route, in words the author can use", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  await act(me, "create", { name: "Camille" });
  const { token, cardId } = await openStudio(me, (await rows(w))[0].card.slug);
  await adjust(w.base, { bytes: LIMITS.siteBytes - 10 });
  const res = await w.call("image", { token, query: `?c=${cardId}&side=front`, ...png() });
  assert.equal(res.status, 409);
  assert.deepEqual(await json(res), { ok: false, error: "quota" });
});

// ───────────────────────── the keys of the studio ─────────────────────────

async function setup(opts) {
  const w = world(opts);
  const me = w.as(CAMILLE);
  await act(me, "create", { name: "Camille" });
  const card = (await rows(w))[0].card;
  const studio = await openStudio(me, card.slug);
  return { w, me, card, ...studio, q: `?c=${studio.cardId}` };
}
const saveBody = (r) => { const body = JSON.stringify(r); return { body, headers: { "content-length": String(Buffer.byteLength(body)) } }; };

test("keys: 128 random bits, kept only as a SHA-256 hash, 30 minutes, tied to one card and one person", async () => {
  const { w, token, card } = await setup();
  const stored = await w.base.api.store.list("tokens", { limit: 100 });
  assert.equal(stored.length, 1);
  assert.match(token, /^[0-9a-f]{32}$/);
  const json = JSON.stringify(stored) + JSON.stringify(await w.base.api.store.list("tickets", { limit: 100 }));
  assert.ok(!json.includes(token), "the key itself is never stored");
  const rec = await w.base.api.store.getWithVersion("tokens", sha256(token));
  assert.deepEqual(Object.keys(rec.value).sort(), ["cardId", "createdAt", "exp", "images", "personId", "uses"]);
  assert.equal(rec.value.personId, CAMILLE.id);
  assert.equal(rec.value.cardId, card.slug);
  assert.equal(rec.value.uses, 0);
  assert.equal(rec.value.exp - rec.value.createdAt, 30 * 60_000);
  // two keys never look alike
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(await issueToken(w.base, { personId: `u${i % 3}`, cardId: card.slug }));
  assert.equal(seen.size, 200);
});

test("keys: a ticket works once; a second reader of the same address gets nothing", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  await act(me, "create", { name: "Camille" });
  const id = (await rows(w))[0].card.slug;
  const r = await act(me, "open", { id });
  const query = Object.fromEntries(new URLSearchParams(r.redirect.slice(1)));
  const first = await def.adminPanel(me, { query });
  assert.ok(first.some((b) => b.type === "links" && b.items[0].href.startsWith("/card/studio#t=")));
  const again = await def.adminPanel(me, { query });
  assert.ok(!again.some((b) => b.type === "links" && b.items?.[0]?.href?.startsWith("/card/studio")));
  assert.ok(again.some((b) => b.type === "banner"));
  // somebody else holding the address gets nothing either
  const r2 = await act(me, "open", { id });
  const q2 = Object.fromEntries(new URLSearchParams(r2.redirect.slice(1)));
  const lune = w.as(LUNE);
  assert.ok(!(await def.adminPanel(lune, { query: q2 })).some((b) => b.type === "links" && b.items?.[0]?.href?.includes("#t=")));
  // and the keys are never written in the journal or in any answer of the page
  assert.ok(!JSON.stringify(first.filter((b) => b.type !== "links")).includes("#t="));
});

test("keys: an expired key is refused; so is a key made up, a key for another card, and a key of a person who no longer exists, all with the SAME answer", async () => {
  const { w, me, token, cardId, q, card } = await setup();
  const ok = await w.call("studio-data", { method: "GET", token, query: q });
  assert.equal(ok.status, 200);
  const refusals = [];
  let n = 0; // a different visitor each time: the limiter of wrong keys is tested on its own below
  const ask = async (label, args) => { const r = await w.call("studio-data", { method: "GET", ip: `192.0.2.${++n}`, ...args }); refusals.push([label, r.status, await r.text(), [...r.headers].filter(([k]) => k !== "date").sort().join("|")]); };
  await ask("no key", { query: q });
  await ask("made up", { token: "0".repeat(32), query: q });
  await ask("malformed", { token: "nope", query: q });
  await ask("right key, no card named", { token });
  await ask("right key, another card named", { token, query: "?c=camille-zzzzzz" });
  // another card of Lune: Camille's key cannot be used for it
  const lune = w.as(LUNE);
  await act(lune, "create", { name: "Lune douce" });
  const luneCard = (await rows(w)).find((c) => c.card.owner === LUNE.id).card.slug;
  await ask("her key, Lune's card", { token, query: `?c=${luneCard}` });
  // expired: move the clock of the key
  const rec = await w.base.api.store.getWithVersion("tokens", sha256(token));
  await w.base.api.store.updateIf("tokens", sha256(token), rec.version, { ...rec.value, exp: Date.now() - 1 });
  await ask("expired", { token, query: q });
  await w.base.api.store.updateIf("tokens", sha256(token), rec.version + 1, { ...rec.value, exp: Date.now() + 60_000 });
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q })).status, 200, "the key works again once its time is back");
  // the person is deleted from the site
  w.accounts.splice(w.accounts.findIndex((p) => p.id === CAMILLE.id), 1);
  await ask("person deleted", { token, query: q });
  assert.equal(refusals.length, 8);
  const [first, ...rest] = refusals;
  assert.equal(first[1], 403);
  for (const r of rest) assert.deepEqual([r[1], r[2], r[3]], [first[1], first[2], first[3]], r[0]);
  assert.equal(first[2], JSON.stringify({ ok: false, error: "denied" }));
  assert.match(first[3], /cache-control,no-store/);
  assert.match(first[3], /x-content-type-options,nosniff/);
});

test("keys: a key of another card, or another person's card, cannot be used to write", async () => {
  const { w, token, q, card } = await setup();
  const lune = w.as(LUNE);
  await act(lune, "create", { name: "Lune douce" });
  const luneCard = (await rows(w)).find((c) => c.card.owner === LUNE.id).card;
  const body = saveBody(recipe({ name: "Hacked" }));
  const res = await w.call("save", { token, query: `?c=${luneCard.slug}`, ...body });
  assert.equal(res.status, 403);
  const res2 = await w.call("image", { token, query: `?c=${luneCard.slug}&side=front`, ...png() });
  assert.equal(res2.status, 403);
  assert.equal((await rows(w)).find((c) => c.card.slug === luneCard.slug).card.name, "Lune douce");
  assert.equal(await getImages(w.base, luneCard.slug), null);
  // the card was handed to another person (a row written by hand): the key no longer works
  const row = (await w.base.api.store.list("cards", { limit: 10 })).find((r) => r.data.slug === card.slug);
  const cur = await w.base.api.store.getWithVersion("cards", card.slug);
  await w.base.api.store.updateIf("cards", card.slug, cur.version, { ...row.data, owner: LUNE.id });
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q })).status, 403);
});

test("keys: 10 saves, 20 pictures at most, then the author is told to open the studio again; a deleted card refuses everything", async () => {
  const { w, me, token, q, card } = await setup();
  const body = saveBody(recipe());
  for (let i = 0; i < TOKEN_SAVES; i++) assert.equal((await w.call("save", { token, query: q, ...body })).status, 200, `save ${i}`);
  const tired = await w.call("save", { token, query: q, ...body });
  assert.equal(tired.status, 429);
  assert.deepEqual(await json(tired), { ok: false, error: "key-tired" });
  for (let i = 0; i < TOKEN_IMAGES; i++) assert.equal((await w.call("image", { token, query: `${q}&side=front`, ...png() })).status, 200, `image ${i}`);
  assert.equal((await w.call("image", { token, query: `${q}&side=front`, ...png() })).status, 429);
  await act(me, "remove", { id: card.slug });
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q })).status, 403);
});

test("keys: opening the studio again replaces the older key of the same card; a person keeps 5 keys at most", async () => {
  const { w, me, token, card, q } = await setup();
  const second = await openStudio(me, card.slug);
  assert.notEqual(second.token, token);
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q })).status, 403, "the first key was replaced");
  assert.equal((await w.call("studio-data", { method: "GET", token: second.token, query: q })).status, 200);
  for (let i = 0; i < 8; i++) { await act(me, "create", { name: `Camille ${i}` }); }
  for (const { card: c } of await rows(w)) await openStudio(me, c.slug);
  assert.ok((await w.base.api.store.list("tokens", { limit: 100 })).length <= 5);
});

// ───────────────────────── the routes ─────────────────────────

test("studio-data: gives the recipe, the card, the site and the QR of the site address; nothing else of anybody", async () => {
  const { w, token, q, card } = await setup();
  const res = await w.call("studio-data", { method: "GET", token, query: q });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const body = await json(res);
  assert.deepEqual(Object.keys(body).sort(), ["card", "fresh", "ok", "qrSvg", "recipe", "site"]);
  assert.equal(body.fresh, true, "a card never saved is fresh: the studio then starts it with the look of the site");
  assert.deepEqual(body.card, { id: card.slug });
  assert.equal(body.recipe.name, "Camille");
  assert.ok(!("owner" in body.recipe) && !("slug" in body.recipe));
  assert.deepEqual(body.site, { name: "Etoile Nord", address: "etoile-nord.example", tagline: SITE.tagline, logo: SITE.logo });
  assert.match(body.qrSvg, /data-qr="https:\/\/etoile-nord\.example"/);
  assert.ok(!JSON.stringify(body).includes("@"), "no e-mail address anywhere");
  assert.equal((await w.call("studio-data", { method: "POST", token, query: q })).status, 405);
});

test("save: the recipe is checked again; what is wrong is said to the author; the owner, the address and the state never change", async () => {
  const { w, token, q, card } = await setup();
  const res = await w.call("save", { token, query: q, ...saveBody(recipe({ phrase: "Nouvelle phrase", template: "poster" })) });
  assert.equal(res.status, 200);
  const now = (await rows(w))[0].card;
  assert.equal(now.phrase, "Nouvelle phrase");
  assert.equal(now.template, "poster");
  assert.deepEqual([now.owner, now.slug, now.published, now.status, now.createdAt], [card.owner, card.slug, false, "draft", card.createdAt]);
  const wrong = await w.call("save", { token, query: q, ...saveBody({ ...recipe(), owner: "u-admin" }) });
  assert.equal(wrong.status, 422);
  assert.deepEqual(await json(wrong), { ok: false, error: "recipe", field: "owner", code: "unknown" });
  const wrong2 = await w.call("save", { token, query: q, ...saveBody(recipe({ role: "x".repeat(81) })) });
  assert.deepEqual(await json(wrong2), { ok: false, error: "recipe", field: "role", code: "long" });
  const bad = "{not json";
  assert.equal((await w.call("save", { token, query: q, body: bad, headers: { "content-length": String(bad.length) } })).status, 422);
  assert.equal((await rows(w))[0].card.owner, CAMILLE.id);
  assert.equal((await w.call("save", { method: "GET", token, query: q })).status, 405);
});

test("the length is read BEFORE the body; a body that is too large, or whose length is missing, is never read", async () => {
  const { w, token, q } = await setup();
  const reads = [];
  const stream = (n, label) => new ReadableStream({ pull(c) { reads.push(label); c.enqueue(new Uint8Array(1024)); }, cancel() { reads.push(`${label}:cancel`); } }, { highWaterMark: 0 });
  const big = (route, length, extra = {}) => w.call(route, { token, query: q + (route === "image" ? "&side=front" : ""), body: stream(length, route), headers: { "content-length": String(length), ...extra }, ...({ duplex: "half" }) });
  const asRequest = (route, length, headers = {}) => def.routes[route](new Request(w.url(route, q + (route === "image" ? "&side=front" : "")), { method: "POST", headers: { "x-card-token": token, ...(length === null ? {} : { "content-length": String(length) }), ...headers }, body: stream(0, route), duplex: "half" }), w.base);
  const r1 = await asRequest("save", LIMITS.recipeBody + 1);
  assert.equal(r1.status, 413);
  assert.deepEqual(await json(r1), { ok: false, error: "recipe-size" });
  const r2 = await asRequest("image", LIMITS.imageBody + 1, { "content-type": "image/png" });
  assert.equal(r2.status, 413);
  const r3 = await asRequest("save", null);
  assert.equal(r3.status, 411);
  const r4 = await asRequest("image", null, { "content-type": "image/png" });
  assert.equal(r4.status, 411);
  const r5 = await asRequest("image", 100, { "content-type": "text/plain" });
  assert.equal(r5.status, 415);
  // a refused key never has its body read either
  const bad = await def.routes.save(new Request(w.url("save", q), { method: "POST", headers: { "x-card-token": "f".repeat(32), "content-length": "10" }, body: stream(0, "bad"), duplex: "half" }), w.base);
  assert.equal(bad.status, 403);
  assert.deepEqual(reads, [], "no body was pulled in any of these cases");
  assert.equal((await w.base.api.store.getWithVersion("tokens", sha256(token))).value.uses, 0, "a refused request does not use up the key");
});

test("a sender that lies about the length is cut off at the limit", async () => {
  const { w, token, q } = await setup();
  let pulled = 0;
  const lying = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(4096)); if (pulled > 50) c.close(); } }, { highWaterMark: 0 });
  const res = await def.routes.save(new Request(w.url("save", q), { method: "POST", headers: { "x-card-token": token, "content-length": "100" }, body: lying, duplex: "half" }), w.base);
  assert.equal(res.status, 413);
  assert.ok(pulled <= 4, `read ${pulled} chunks of 4 KB before stopping`);
});

test("wrong keys are counted per visitor; after 5 in a row the visitor is slowed down with a neutral answer, and others are not", async () => {
  const { w, token, q } = await setup();
  const wrong = (ip) => w.call("studio-data", { method: "GET", token: "a".repeat(32), query: q, ip });
  for (let i = 0; i < 5; i++) assert.equal((await wrong("198.51.100.9")).status, 403);
  const blocked = await wrong("198.51.100.9");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) >= 3000);
  assert.deepEqual(await json(blocked), { ok: false, error: "slow-down" });
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q, ip: "198.51.100.9" })).status, 429, "even a good key waits when the visitor is blocked");
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q, ip: "203.0.113.50" })).status, 200, "another visitor is not slowed down");
  // a good call resets the counter of its visitor
  for (let i = 0; i < 3; i++) await wrong("203.0.113.50");
  assert.equal((await w.call("studio-data", { method: "GET", token, query: q, ip: "203.0.113.50" })).status, 200);
  for (let i = 0; i < 4; i++) assert.equal((await wrong("203.0.113.50")).status, 403);
  assert.equal((await wrong("203.0.113.50")).status, 403, "the fifth failure after a success is still an answer, not yet a block");
});

// ───────────────────────── pictures kept apart, drafts only ─────────────────────────

test("pictures: a PNG is checked on the server (type, size, dimensions, structure); the reason is told to the author", async () => {
  const { w, token, q } = await setup();
  const post = (body, side = "front", headers = {}) => w.call("image", { token, query: `${q}&side=${side}`, body, headers: { "content-type": "image/png", "content-length": String(body.length), ...headers } });
  assert.equal((await post(PNG)).status, 200);
  assert.equal((await post(PNG, "back")).status, 200);
  assert.equal((await post(PNG, "left")).status, 400);
  assert.deepEqual(await json(await post(makePng({ width: 100, height: 100 }))), { ok: false, error: "image-dimensions" });
  assert.deepEqual(await json(await post(Buffer.from("GIF89a nothing"))), { ok: false, error: "image-invalid" });
  const bleed = makePng({ width: 2150, height: 1441 });
  assert.equal((await json(await post(bleed))).bleed, true);
  const text = Buffer.concat([PNG.subarray(0, 33), Buffer.from([0, 0, 0, 4, 0x74, 0x45, 0x58, 0x74, 1, 2, 3, 4, 0, 0, 0, 0]), PNG.subarray(33)]);
  assert.equal((await post(text)).status, 422, "a chunk that is not in the short list (text, profile…) is refused");
  assert.equal((await post(PNG, "front", { "content-type": "image/jpeg" })).status, 415);
  const heavy = makePng({ width: 2150, height: 1441, gradient: true, level: 0 });
  assert.ok(heavy.length > LIMITS.imageBody);
  const res = await post(heavy);
  assert.ok([413].includes(res.status), String(res.status));
});

test("the pictures live in their own collection, never in the row of the card", async () => {
  const { w, token, q, card } = await setup();
  await w.call("image", { token, query: `${q}&side=front`, ...png() });
  const cardsRows = await w.base.api.store.list("cards", { limit: 100 });
  assert.ok(cardsRows.every((r) => !JSON.stringify(r.data).includes("iVBOR")), "no picture in a card row");
  assert.ok(cardsRows.every((r) => cardBytes(r.data) <= LIMITS.card));
  const img = await getImages(w.base, card.slug);
  assert.deepEqual(Object.keys(img.row).sort(), ["bytes", "cardId", "draft", "published", "updatedAt"]);
  assert.equal(img.row.cardId, card.slug);
  assert.deepEqual(Object.keys(img.row.draft), ["front"]);
  assert.equal(Buffer.from(img.row.draft.front, "base64").equals(PNG), true);
  assert.equal(img.row.published, null);
  assert.equal(img.row.bytes, PNG.length);
  assert.equal((await readCounters(w.base)).bytes, PNG.length);
  // the administration preview of a card that is NOT published: a data: picture, built from the draft, for the owner and for cards.all only
  const me = w.as(CAMILLE);
  const view = await def.adminPanel(me, { query: { preview: card.slug } });
  const html = view.find((b) => b.type === "html").html;
  assert.ok(/^<img src="data:image\/png;base64,[A-Za-z0-9+/]+=*" alt="Business card of Camille"/.test(html));
  assert.equal((await rows(w))[0].card.published, false);
  assert.ok(!JSON.stringify(await def.adminPanel(w.as(LUNE), { query: { preview: card.slug } })).includes("base64"));
  assert.ok(JSON.stringify(await def.adminPanel(w.as(ADMIN, ["open", "cards.all"]), { query: { preview: card.slug } })).includes("base64"));
  assert.ok(JSON.stringify(await def.adminPanel(w.as(CAMILLE, ["open"]), { query: { preview: card.slug } })).indexOf("base64") === -1, "no right, no preview");
  // the preview is not a route either: nothing in the routes serves a picture
  assert.deepEqual(Object.keys(def.routes).sort(), ["file/:slug", "image", "save", "studio-data"]);
});

/** Counts what is read from the store, by collection: `list`, `page`, `listByKey` and `getByKey`. The faux store is replaced by a spy for the context. */
function spyReads(ctx) {
  const real = ctx.api.store;
  const reads = [];
  ctx.api.store = new Proxy(real, { get: (t, k) => (["list", "page", "listByKey", "getByKey"].includes(k) ? (collection, ...rest) => { reads.push({ op: k, collection, limit: rest[0]?.limit }); return t[k](collection, ...rest); } : t[k]) });
  return reads;
}

test("deleting a card does not list the pictures of anybody: the row is read and emptied by its name, the pictures are erased at once", async () => {
  const w = world();
  const me = w.as(CAMILLE);
  for (const n of ["Camille", "Camille deux", "Camille trois"]) await act(me, "create", { name: n });
  const [a, b] = (await rows(w)).map((c) => c.card.slug);
  const pic = new Uint8Array(200_000).fill(9);
  for (const id of [a, b]) { await saveDraftImage(w.base, id, "front", pic); await saveDraftImage(w.base, id, "back", pic); }
  assert.equal((await readCounters(w.base)).bytes, 4 * 200_000);
  const reads = spyReads(w.base);
  assert.ok((await act(me, "remove", { id: a })).ok);
  assert.deepEqual(reads.filter((r) => r.collection !== "cards"), [], "nothing but the cards is listed when a card is deleted");
  assert.equal(await getImages(w.base, a), null, "the pictures of the deleted card are not served any more");
  assert.ok(await getImages(w.base, b), "the other card keeps its pictures");
  assert.deepEqual(await readCounters(w.base), { cards: 2, bytes: 2 * 200_000 });
  const stored = await w.base.api.store.list("images", { limit: 100 });
  assert.deepEqual(stored.filter((r) => r.data.draft).map((r) => r.data.cardId), [b], "only the other card still holds pictures");
  const emptied = stored.find((r) => r.data.cardId === a);
  assert.deepEqual(emptied.data, { cardId: a, gone: true });
  // the address of a deleted card can start again from nothing
  assert.equal((await saveDraftImage(w.base, a, "front", new Uint8Array(10))).ok, true);
  assert.equal((await getImages(w.base, a)).row.bytes, 10);
  assert.equal((await readCounters(w.base)).bytes, 2 * 200_000 + 10);
});

test("the daily clean-up reads the pictures a few rows at a time, removes the emptied rows and the ones that belong to no card, and keeps the counters right", async () => {
  const w = world();
  const ids = [];
  for (let i = 0; i < 25; i++) { const made = await createCard(w.base, { owner: PEOPLE[i % 3].id, recipe: recipe({ name: `P${i}` }) }); ids.push(made.card.slug); await saveDraftImage(w.base, made.card.slug, "front", new Uint8Array(1000)); }
  await act(w.as(PEOPLE[0]), "remove", { id: ids[0] });
  await w.base.api.store.addIfAbsent("images", "no-card-abcdef", { cardId: "no-card-abcdef", draft: { front: "AAAA" }, published: null, bytes: 3, updatedAt: 1 }); // left by a crash
  const reads = spyReads(w.base);
  const res = await def.tasks.daily.run(w.base);
  const pictures = reads.filter((r) => r.collection === "images");
  assert.ok(pictures.length >= 3 && pictures.every((r) => r.op === "page" && r.limit <= 10), JSON.stringify(pictures));
  assert.deepEqual(res.counters, { cards: 24, bytes: 24 * 1000 });
  const left = await w.base.api.store.list("images", { limit: 100 });
  assert.equal(left.length, 24, "the emptied row and the orphan are gone");
  assert.ok(left.every((r) => !r.data.gone && ids.includes(r.data.cardId)));
});

test("a save writes the draft ONLY; the published picture is the same, byte for byte, after repeated saves of the recipe and of the pictures", async () => {
  const { w, token, q, card } = await setup();
  const published = { front: Buffer.from("published front picture").toString("base64"), back: Buffer.from("published back").toString("base64"), at: 1_700_000_000_000 };
  await w.base.api.store.addIfAbsent("images", card.slug, { cardId: card.slug, draft: {}, published, bytes: 40, updatedAt: 1 });
  await adjust(w.base, { bytes: 40 });
  const frozen = JSON.stringify((await getImages(w.base, card.slug)).row.published);
  for (let i = 0; i < 3; i++) {
    assert.equal((await w.call("save", { token, query: q, ...saveBody(recipe({ phrase: `Phrase ${i}` })) })).status, 200);
    assert.equal((await w.call("image", { token, query: `${q}&side=front`, ...png() })).status, 200);
    assert.equal((await w.call("image", { token, query: `${q}&side=back`, ...png() })).status, 200);
    assert.equal(JSON.stringify((await getImages(w.base, card.slug)).row.published), frozen, `published after round ${i}`);
  }
  const row = (await getImages(w.base, card.slug)).row;
  assert.equal(Object.keys(row.draft).sort().join(), "back,front");
  assert.equal(row.bytes, 40 + 2 * PNG.length, "the draft counts, the published picture keeps its own weight");
  assert.equal((await readCounters(w.base)).bytes, row.bytes);
  assert.ok(!("publish" in def.routes), "a route never publishes: publication is an action of the administration, with the right checked again");
});

// ───────────────────────── the daily task ─────────────────────────

test("daily task: expired keys and tickets go; cards of deleted accounts go with their pictures; the counters are put right", async () => {
  const { w, token, q, card } = await setup();
  await w.call("image", { token, query: `${q}&side=front`, ...png() });
  const lune = w.as(LUNE);
  await act(lune, "create", { name: "Lune douce" });
  const luneId = (await rows(w)).find((c) => c.card.owner === LUNE.id).card.slug;
  await openStudio(lune, luneId);
  const key = await issueToken(w.base, { personId: LUNE.id, cardId: luneId, now: Date.now() - 3 * 60 * 60_000 });
  await w.base.api.store.addIfAbsent("counters", "scratch", { n: 1 });
  assert.equal((await findToken(w.base, key)), null, "an expired key is not found");
  w.accounts.splice(w.accounts.findIndex((p) => p.id === LUNE.id), 1);
  await w.base.api.store.update((await w.base.api.store.list("counters", { limit: 5 })).find((r) => r.data.cards !== undefined).id, { cards: 99, bytes: 12345 });
  const res = await def.tasks.daily.run(w.base);
  assert.equal(res.orphans, 1);
  assert.deepEqual((await rows(w)).map((c) => c.card.owner), [CAMILLE.id]);
  assert.equal(await getImages(w.base, luneId), null);
  assert.ok(await getImages(w.base, card.slug));
  assert.deepEqual(await readCounters(w.base), { cards: 1, bytes: PNG.length });
  const left = await w.base.api.store.list("tokens", { limit: 100 });
  assert.ok(left.every((r) => r.data.exp > Date.now()));
  // an empty account list means "this core does not know the topic": nobody is removed
  w.accounts.length = 0;
  assert.equal((await def.tasks.daily.run(w.base)).orphans, 0);
  assert.equal((await rows(w)).length, 1);
});
