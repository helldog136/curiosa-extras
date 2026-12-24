// Business cards, publication and the public card, without a browser: who may publish and unpublish, what a save does NOT touch, the one 404, the limit on unknown
// addresses, what is public (and what never is), the life of the public picture (republish, unpublish, delete, deleted account) and the budget of the scripts.
// People and site are invented (Camille, Lune douce, Etoile Nord, etoile_nord).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { world, act, openStudio, def, manifest, messages, PEOPLE, getFile, shape, withSlug } from "./helpers/businessCardWorld.mjs";
import { makePng } from "./helpers/business-card-make-png.mjs";
import { defaultRecipe, isSlug } from "../modules/business-card/lib/schema.mjs";
import { readCounters, saveDraftImage, getImages, listCards, publishCard, recount } from "../modules/business-card/lib/data.mjs";
import { LIMIT_STEPS } from "../modules/business-card/lib/public.mjs";

const MISS_LIMIT = 30; // unknown addresses a visitor may ask for before the 429 (5 failures of the limiter of the core, on 6 keys)

const [CAMILLE, LUNE, ADMIN] = PEOPLE;
const PNG = makePng(); // 2008 x 1299, valid
const PNG2 = makePng({ width: 2150, height: 1441, gradient: true }); // another valid picture (with bleed)
const SENTENCE = "Des histoires pour les nuits calmes";
const saveBody = (r) => { const body = JSON.stringify(r); return { body, headers: { "content-length": String(Buffer.byteLength(body)) } }; };
const ALL = ["open", "cards.create", "cards.all"];

/** A card of `person` with a saved drawing (draft). */
async function cardOf(w, person = CAMILLE, { name = person.name, draft = PNG, rights = ["open", "cards.create"] } = {}) {
  const ctx = w.as(person, rights);
  await act(ctx, "create", { name });
  const card = (await listCards(w.base)).map((c) => c.card).filter((c) => c.owner === person.id).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (draft) await saveDraftImage(w.base, card.slug, "front", new Uint8Array(draft));
  return { ctx, card };
}
const publishOf = (ctx, card) => act(ctx, "publish", { id: card.slug });
const readCard = async (w, id) => (await listCards(w.base)).find((c) => c.card.slug === id)?.card;

// ───────────────────────── who may publish ─────────────────────────

test("rights: the owner publishes their own card; another person cannot, even with cards.all; cards.all unpublishes and deletes but never publishes in someone's place", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  const lune = await cardOf(w, LUNE);
  assert.equal(camille.card.published, false, "a card starts private");
  // another person with the one right cards.create: refused, and the card stays private
  const refused = await publishOf(lune.ctx, camille.card);
  assert.equal(refused.error, messages.en.gone, "a person who cannot even see the card is told nothing about it");
  assert.equal((await readCard(w, camille.card.slug)).published, false);
  assert.equal((await getImages(w.base, camille.card.slug)).row.published, null);
  // the Administration (cards.all + cards.create) does not publish Camille's card either
  const admin = w.as(ADMIN, ALL);
  assert.match((await publishOf(admin, camille.card)).error, /Camille/, "cards.all may see the card: the refusal names its owner");
  assert.equal((await readCard(w, camille.card.slug)).published, false);
  // the owner publishes
  const done = await publishOf(camille.ctx, camille.card);
  assert.equal(done.ok, messages.en["admin.published"]);
  assert.equal((await readCard(w, camille.card.slug)).published, true);
  // cards.all unpublishes it; a person with cards.create only does not unpublish someone else's
  assert.ok((await act(lune.ctx, "unpublish", { id: camille.card.slug })).error);
  assert.equal((await readCard(w, camille.card.slug)).published, true);
  assert.equal((await act(admin, "unpublish", { id: camille.card.slug })).ok, messages.en["admin.unpublished"]);
  assert.equal((await readCard(w, camille.card.slug)).published, false);
  assert.equal((await getImages(w.base, camille.card.slug)).row.published, null);
  // the same through the switch of the list: on = publish (the owner only), off = unpublish
  assert.equal((await act(camille.ctx, "setPublished", { id: camille.card.slug, enabled: "1" })).ok, messages.en["admin.published"]);
  assert.ok((await act(admin, "setPublished", { id: camille.card.slug, enabled: "0" })).ok);
  assert.ok((await act(admin, "setPublished", { id: camille.card.slug, enabled: "1" })).error, "cards.all cannot switch somebody else's card on");
  assert.equal((await readCard(w, camille.card.slug)).published, false);
});

test("rights: a person with no right, or with cards.all and nothing else, publishes nothing; nobody identified, nothing at all", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  for (const ctx of [w.as(LUNE, ["open"]), w.as(ADMIN, ["open", "cards.all"]), w.as(null, ALL)]) {
    for (const name of ["publish", "setPublished"]) assert.ok((await act(ctx, name, { id: camille.card.slug, enabled: "1" })).error, name);
  }
  assert.equal((await readCard(w, camille.card.slug)).published, false);
  assert.ok((await act(w.as(null, ALL), "unpublish", { id: camille.card.slug })).error);
  assert.ok((await act(w.as(LUNE, ["open"]), "unpublish", { id: camille.card.slug })).error);
});

test("the administration list: a Published switch on your cards, on other people's cards only while they are public; no word repeated on the rows", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  const lune = await cardOf(w, LUNE);
  await publishOf(lune.ctx, lune.card);
  const admin = w.as(ADMIN, ALL);
  const tables = (await def.adminPanel(admin, { query: {} })).filter((b) => b.type === "table");
  const theirs = tables[tables.length - 1];
  assert.equal(theirs.columns[2], "Published");
  const cellOf = (id) => theirs.rows[theirs.rowIds.indexOf(id)][2];
  assert.equal(cellOf(lune.card.slug).switch.on, true);
  assert.equal(cellOf(lune.card.slug).switch.action, "setPublished");
  assert.equal(cellOf(lune.card.slug).text, "", "R37: no word on the row");
  assert.equal(cellOf(camille.card.slug), "", "nothing is drawn for a card that is not public");
  const mine = (await def.adminPanel(camille.ctx, { query: {} })).find((b) => b.type === "table");
  assert.equal(mine.rows[0][1].switch.on, false);
  assert.equal(mine.rows[0][1].switch.label, "Card Camille");
  assert.deepEqual([mine.rows[0][1].switch.onText, mine.rows[0][1].switch.offText], ["published", "not published"]);
  assert.ok(mine.rowActions.some((a) => a.action === "unpublish" && a.inMenu && a.confirm.includes("5 minutes")));
});

test("the preview says what becomes public, shows the draft, and carries the one Publish button (the owner only); cards.all sees what the public sees", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  const view = await def.adminPanel(camille.ctx, { query: { preview: camille.card.slug } });
  assert.match(view.find((b) => b.type === "html").html, /^<img src="data:image\/png;base64,/);
  assert.ok(view.some((b) => b.type === "markdown" && b.text === messages.en["admin.pub.line"]));
  const form = view.find((b) => b.type === "adminForm");
  assert.equal(form.action, "publish");
  assert.equal(form.submitLabel, "Publish the card");
  assert.deepEqual(form.fields.map((f) => [f.name, f.kind, f.value]), [["id", "hidden", camille.card.slug]]);
  assert.ok(!view.some((b) => b.type === "links" && b.items.some((i) => i.label === "Open the public page")), "no public page yet");
  const done = await publishOf(camille.ctx, camille.card);
  assert.equal(done.redirect, `?preview=${camille.card.slug}`);
  const after = await def.adminPanel(camille.ctx, { query: { preview: camille.card.slug } });
  assert.ok(!after.some((b) => b.type === "adminForm"), "nothing to publish: the public card is the drawing");
  assert.ok(!after.some((b) => b.type === "markdown"), "and nothing to say about it");
  assert.ok(after.find((b) => b.type === "links").items.some((i) => i.href === `/card/${camille.card.slug}`));
  // a new drawing: the button says it replaces the public card, and the page says the public one is older
  await saveDraftImage(w.base, camille.card.slug, "front", new Uint8Array(PNG2));
  const newer = await def.adminPanel(camille.ctx, { query: { preview: camille.card.slug } });
  assert.equal(newer.find((b) => b.type === "adminForm").submitLabel, "Replace the public card");
  assert.ok(newer.some((b) => b.type === "markdown" && b.text === messages.en["admin.pub.stale"]));
  // somebody who only holds cards.all sees the picture that is public, and no publish button
  const admin = w.as(ADMIN, ["open", "cards.all"]);
  const theirs = await def.adminPanel(admin, { query: { preview: camille.card.slug } });
  const published = (await getImages(w.base, camille.card.slug)).row.published.front;
  assert.ok(theirs.find((b) => b.type === "html").html.includes(published));
  assert.ok(!theirs.some((b) => b.type === "adminForm"));
});

// ───────────────────────── what a publication copies, and what a save never touches ─────────────────────────

test("publish copies the checked draft into `published` and nothing else writes it; a save of the studio never changes the public picture (C-149-6)", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE, { draft: PNG });
  const studio = await openStudio(camille.ctx, camille.card.slug);
  const q = `?c=${studio.cardId}`;
  assert.equal((await getImages(w.base, camille.card.slug)).row.published, null);
  await publishOf(camille.ctx, camille.card);
  const first = (await getImages(w.base, camille.card.slug)).row;
  assert.equal(first.published.front, first.draft.front);
  assert.deepEqual(Object.keys(first.published).sort(), ["at", "front", "name", "phrase", "role"]);
  const frozen = JSON.stringify(first.published);
  // the author saves a new recipe and a new picture, again and again: the public picture and its words stay the same
  for (let i = 0; i < 3; i++) {
    const r = { ...defaultRecipe({ name: `Camille ${i}`, phrase: `Autre phrase ${i}` }), role: "Illustratrice" };
    assert.equal((await w.call("save", { token: studio.token, query: q, ...saveBody(r) })).status, 200);
    const body = i % 2 ? PNG : PNG2;
    assert.equal((await w.call("image", { token: studio.token, query: `${q}&side=front`, body, headers: { "content-type": "image/png", "content-length": String(body.length) } })).status, 200);
    assert.equal(JSON.stringify((await getImages(w.base, camille.card.slug)).row.published), frozen, `round ${i}`);
  }
  assert.equal((await readCard(w, camille.card.slug)).published, true, "a save does not unpublish either");
  // the public side still serves the old picture and the old words
  const res = await getFile(w, camille.card.slug);
  assert.equal(Buffer.from(await res.arrayBuffer()).equals(PNG), true);
  const page = await def.page(w.base, { segments: [camille.card.slug] });
  assert.ok(page.blocks[0].html.includes('alt="Business card of Camille"'), "the words are the ones of the publication");
  assert.ok(!page.blocks[0].html.includes("Autre phrase"));
  // only a publication moves it
  await publishOf(camille.ctx, camille.card);
  const now = (await getImages(w.base, camille.card.slug)).row;
  assert.equal(now.published.front, now.draft.front);
  assert.notEqual(JSON.stringify(now.published), frozen);
  assert.equal(now.published.name, "Camille 2");
  // the studio routes have no way to write `published`: nothing in them mentions it
  const src = fs.readFileSync(new URL("../modules/business-card/lib/routes.mjs", import.meta.url), "utf8");
  assert.ok(!/published\s*:/.test(src) && !/publishCard|dropPublished/.test(src));
});

test("publishing is refused, in words, without a valid drawing; nothing becomes public", async () => {
  const w = world();
  const none = await cardOf(w, CAMILLE, { draft: null });
  assert.equal((await publishOf(none.ctx, none.card)).error, messages.en["admin.pub.noDraft"]);
  // a draft that is not a valid card picture (a row written by another version or by hand): checked again at publication
  const bad = await cardOf(w, LUNE, { draft: null });
  await w.base.api.store.addIfAbsent("images", bad.card.slug, { cardId: bad.card.slug, draft: { front: Buffer.from("not a png at all").toString("base64") }, published: null, bytes: 16, updatedAt: 1 });
  assert.equal((await publishOf(bad.ctx, bad.card)).error, messages.en["admin.pub.badDraft"]);
  const wrongSize = await cardOf(w, ADMIN, { draft: null, rights: ALL });
  await w.base.api.store.addIfAbsent("images", wrongSize.card.slug, { cardId: wrongSize.card.slug, draft: { front: makePng({ width: 800, height: 600 }).toString("base64") }, published: null, bytes: 1, updatedAt: 1 });
  assert.equal((await publishOf(wrongSize.ctx, wrongSize.card)).error, messages.en["admin.pub.badDraft"]);
  for (const c of [none, bad, wrongSize]) {
    assert.equal((await readCard(w, c.card.slug)).published, false);
    assert.equal((await getFile(w, c.card.slug)).status, 404);
  }
  // a full site is told so
  await w.base.api.store.update((await w.base.api.store.list("counters", { limit: 5 })).find((r) => r.data.cards !== undefined).id, { cards: 3, bytes: 299_999_000 });
  const ok = await cardOf(w, CAMILLE, { draft: null });
  await w.base.api.store.addIfAbsent("images", ok.card.slug, { cardId: ok.card.slug, draft: { front: PNG.toString("base64") }, published: null, bytes: 0, updatedAt: 1 });
  assert.equal((await publishOf(ok.ctx, ok.card)).error, messages.en["admin.pub.quota"]);
  assert.equal((await readCard(w, ok.card.slug)).published, false);
});

test("the journal: publish and unpublish are written with the address of the card and nothing of what is on it", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  await publishOf(camille.ctx, camille.card);
  await publishOf(camille.ctx, camille.card);
  await act(camille.ctx, "unpublish", { id: camille.card.slug });
  const lines = w.base.calls.log;
  assert.deepEqual(lines.map((l) => l.action), ["card.publish", "card.publish", "card.unpublish"]);
  assert.deepEqual(lines.map((l) => l.data), [{ id: camille.card.slug, again: false }, { id: camille.card.slug, again: true }, { id: camille.card.slug }]);
  assert.ok(lines.every((l) => l.target === camille.card.slug));
  assert.ok(!JSON.stringify(lines).includes(SENTENCE) && !JSON.stringify(lines).includes("@"));
  assert.deepEqual(manifest.logEvents.map((e) => e.key), ["card.publish", "card.unpublish"]);
});

// ───────────────────────── the public picture and page ─────────────────────────

test("the picture: image/png, nosniff, cache of 5 minutes and not immutable, no download header; the bytes are the published ones", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  await publishOf(camille.ctx, camille.card);
  const res = await getFile(w, camille.card.slug, { query: "?v=1" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("cache-control"), "public, max-age=300");
  assert.ok(!/immutable/.test(res.headers.get("cache-control")));
  assert.equal(res.headers.get("content-disposition"), null);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.equals(PNG), true);
  assert.equal(res.headers.get("content-length"), String(PNG.length));
  assert.equal((await getFile(w, camille.card.slug, { method: "POST" })).status, 405);
});

test("the page: the published picture, the PNG download named after the card, the PDF button, the alt text built on the server, noindex, two scripts", async () => {
  const w = world({ locale: "fr" });
  const camille = await cardOf(w, CAMILLE);
  await act(camille.ctx, "create", { name: "x" }); // a second card, never public
  const studio = await openStudio(camille.ctx, camille.card.slug);
  const r = { ...defaultRecipe({ name: "Camille", phrase: SENTENCE }), role: "Illustratrice" };
  await w.call("save", { token: studio.token, query: `?c=${studio.cardId}`, ...saveBody(r) });
  await publishOf(camille.ctx, camille.card);
  const page = await def.page(w.base, { segments: [camille.card.slug] });
  assert.equal(page.robots, "noindex");
  assert.deepEqual(page.scripts, ["pdf.js", "public.js"]);
  assert.equal(page.title, "Carte de visite de Camille");
  const html = page.blocks[0].html;
  const slug = camille.card.slug;
  assert.ok(html.includes(`src="/m/business-card/file/${slug}?v=`));
  assert.ok(html.includes(`download="carte-${slug}.png"`));
  assert.ok(html.includes(`alt="Carte de visite de Camille, Illustratrice : ${SENTENCE}"`));
  assert.ok(html.includes('width="2008" height="1299"'));
  assert.ok(html.includes("Télécharger l&#39;image") && html.includes("Télécharger en PDF"));
  assert.ok(!/<script/i.test(html), "no script in the page: the core serves the two files of `scripts`");
  assert.ok(!/onclick|javascript:/i.test(html));
  // a name that tries to write markup stays text
  const evil = await cardOf(w, LUNE, { name: 'Lune "><img src=x onerror=alert(1)>' });
  await publishOf(evil.ctx, evil.card);
  const evilHtml = (await def.page(w.base, { segments: [evil.card.slug] })).blocks[0].html;
  assert.ok(!evilHtml.includes("<img src=x") && !evilHtml.includes('onerror="'));
});

test("the page and the picture show only what the card holds: no e-mail address of the account, no phone, in the page, the picture, the 404 or the 429", async () => {
  const w = world();
  const accounts = w.accounts.map((a) => a.email);
  const camille = await cardOf(w, CAMILLE);
  await publishOf(camille.ctx, camille.card);
  const page = await def.page(w.base, { segments: [camille.card.slug] });
  const file = await getFile(w, camille.card.slug);
  const lost = await getFile(w, "nobody-abcdef");
  const picture = Buffer.from(await file.arrayBuffer()).toString("latin1"); // binary: only the exact addresses of the accounts are looked for in it
  const everything = JSON.stringify(page) + JSON.stringify([...file.headers]) + (await lost.text()) + JSON.stringify([...lost.headers]);
  for (const mail of accounts) assert.ok(!(everything + picture).toLowerCase().includes(mail), mail);
  assert.ok(!/@|example\.test/.test(everything), "no address of any kind");
  assert.ok(!/\+?\d[\d .-]{8,}\d/.test(JSON.stringify(page).replace(/\?v=\d+/g, "")), "no phone number (the version stamp of the picture address is not one)");
  assert.ok(!everything.includes(CAMILLE.id) && !everything.includes("u-camille"), "no account key either");
});

// ───────────────────────── the one 404 ─────────────────────────

/** Four addresses that are not public, for four reasons. */
async function fourReasons(w) {
  const gone = await cardOf(w, ADMIN, { rights: ALL });
  const lune = await cardOf(w, LUNE);
  await publishOf(gone.ctx, gone.card);
  const camille = await cardOf(w, CAMILLE);
  await publishOf(camille.ctx, camille.card);
  w.accounts.splice(w.accounts.findIndex((p) => p.id === ADMIN.id), 1); // the owner of `gone` no longer exists
  return { camille, lune, gone, ids: { malformed: "Not A Slug!", unknown: "nobody-k3x9q2", unpublished: lune.card.slug, ownerGone: gone.card.slug } };
}

test("404 (C-149-4): a badly formed, an unknown, an unpublished and an orphan address get the SAME answer: status, body and headers (page and picture)", async () => {
  const w = world();
  const { ids, camille } = await fourReasons(w);
  const pages = await Promise.all(Object.values(ids).map((id) => def.page(w.base, { segments: [id] })));
  assert.deepEqual(pages[0], { notFound: true });
  for (const p of pages) assert.deepEqual(p, pages[0]);
  const files = [];
  for (const [i, id] of Object.values(ids).entries()) files.push(await shape(await getFile(w, id, { ip: `198.51.100.${i + 1}` })));
  assert.equal(files[0].status, 404);
  for (const f of files) assert.deepEqual(f, files[0]);
  assert.equal(files[0].body, "Not found.");
  assert.deepEqual(Object.fromEntries(files[0].headers), { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" });
  // and the card that IS public answers 200 in the same world
  assert.equal((await getFile(w, camille.card.slug)).status, 200);
  assert.equal((await def.page(w.base, { segments: [camille.card.slug] })).notFound, undefined);
  // the other shapes of a segment of the page (the core lowercases them): the same 404 again
  for (const segments of [[], [camille.card.slug, "x"], ["studio", "x"], [""], ["../studio"], ["STUDIO-ABCDEF"]]) assert.deepEqual(await def.page(w.base, { segments }), pages[0], JSON.stringify(segments));
});

test("404 (C-149-4): the four cases do the SAME work: the same reads of the store and of the accounts, in the same order", async () => {
  const w = world();
  const { ids } = await fourReasons(w);
  const trail = [];
  const real = w.base.api.store;
  w.base.api.store = new Proxy(real, { get: (t, k) => (["getWithVersion", "list", "page", "getByKey", "count", "get"].includes(k) ? (...a) => { trail.push(`${String(k)}:${a[0]}`); return t[k](...a); } : t[k]) });
  const topics = w.base.api.topics;
  w.base.api.topics = { ...topics, collect: (...a) => { trail.push(`topic:${a[0]}`); return topics.collect(...a); } };
  const seen = {};
  for (const [name, id] of Object.entries(ids)) {
    trail.length = 0;
    await def.page(w.base, { segments: [id] });
    seen[`page ${name}`] = trail.join(" > ");
    trail.length = 0;
    await getFile(w, id, { ip: `192.0.2.${trail.length + 100 + Object.keys(seen).length}` }); // a new visitor each time: the first miss of a visitor adds a row
    seen[`file ${name}`] = trail.join(" > ");
  }
  const pageTrails = Object.entries(seen).filter(([k]) => k.startsWith("page ")).map(([, v]) => v);
  assert.ok(pageTrails[0].includes("getWithVersion:cards") && pageTrails[0].includes("topic:core.user") && pageTrails[0].includes("getWithVersion:images"), pageTrails[0]);
  for (const t of pageTrails) assert.equal(t, pageTrails[0]);
  // the picture route reads the same things, in the same order, plus the counter of the visitor (the miss is written once: the first answer is a 404 for all four)
  const fileTrails = Object.entries(seen).filter(([k]) => k.startsWith("file ")).map(([, v]) => v);
  for (const t of fileTrails) assert.equal(t, fileTrails[0]);
  assert.equal(fileTrails[0].split(" > ").filter((s) => s === "getWithVersion:cards").length, 1, fileTrails[0]);
});

test("404: a card whose flag and picture disagree (a crash between the two writes) is not served, in either direction", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  await publishOf(camille.ctx, camille.card);
  assert.equal((await getFile(w, camille.card.slug)).status, 200);
  // flag on, no public picture
  const images = await w.base.api.store.getWithVersion("images", camille.card.slug);
  await w.base.api.store.updateIf("images", camille.card.slug, images.version, { ...images.value, published: null });
  assert.equal((await getFile(w, camille.card.slug, { ip: "192.0.2.1" })).status, 404);
  assert.deepEqual(await def.page(w.base, { segments: [camille.card.slug] }), { notFound: true });
  // picture there, flag off: the daily clean-up erases the leftover and the counters follow
  await publishOf(camille.ctx, camille.card);
  const card = await w.base.api.store.getWithVersion("cards", camille.card.slug);
  await w.base.api.store.updateIf("cards", camille.card.slug, card.version, { ...card.value, published: false, status: "draft" });
  assert.equal((await getFile(w, camille.card.slug, { ip: "192.0.2.2" })).status, 404);
  assert.ok((await getImages(w.base, camille.card.slug)).row.published, "still there before the clean-up");
  await def.tasks.daily.run(w.base);
  assert.equal((await getImages(w.base, camille.card.slug)).row.published, null);
  assert.equal((await readCounters(w.base)).bytes, PNG.length, "only the draft is left on the counter");
});

test("the owner must exist at every visit: a deleted account makes its public card a 404 at once, and the daily clean-up erases the rest", async () => {
  const w = world();
  const lune = await cardOf(w, LUNE);
  await publishOf(lune.ctx, lune.card);
  assert.equal((await getFile(w, lune.card.slug)).status, 200);
  w.accounts.splice(w.accounts.findIndex((p) => p.id === LUNE.id), 1);
  assert.equal((await getFile(w, lune.card.slug, { ip: "192.0.2.5" })).status, 404);
  assert.deepEqual(await def.page(w.base, { segments: [lune.card.slug] }), { notFound: true });
  const res = await def.tasks.daily.run(w.base);
  assert.equal(res.orphans, 1);
  assert.equal((await readCounters(w.base)).bytes, 0);
  assert.equal(await getImages(w.base, lune.card.slug), null);
});

// ───────────────────────── the limit on unknown addresses ─────────────────────────

test("limit (C-149-4): 30 unknown addresses per visitor, then a neutral 429 with Retry-After; an address that exists is never refused; others are not slowed; a GET writes nothing", async () => {
  const w = world();
  const { camille, ids } = await fourReasons(w);
  const ip = "198.51.100.77";
  assert.equal(LIMIT_STEPS * 5, MISS_LIMIT);
  const writes = w.base.calls.writes.length;
  const statuses = [];
  for (let i = 0; i < MISS_LIMIT + 3; i++) statuses.push((await getFile(w, i % 2 ? `unknown-${String(i).padStart(2, "0")}aaaa` : "Bad Address", { ip })).status);
  assert.deepEqual(statuses, [...Array(MISS_LIMIT).fill(404), 429, 429, 429]);
  assert.equal(w.base.calls.writes.length, writes, "the count lives in the limiter of the core: the module writes nothing on a GET");
  // while slowed down, the four kinds of unknown address get the same neutral answer, whatever they are
  const slow = [];
  for (const id of Object.values(ids)) slow.push(await getFile(w, id, { ip }));
  assert.deepEqual(slow.map((r) => r.status), [429, 429, 429, 429]);
  const shapes = await Promise.all(slow.map(shape));
  for (const s of shapes) assert.deepEqual(s, shapes[0], "the same neutral answer for every kind of address");
  assert.equal(shapes[0].body, "Too many requests. Try again later.");
  assert.deepEqual(Object.keys(Object.fromEntries(shapes[0].headers)).sort(), ["cache-control", "content-type", "retry-after", "x-content-type-options"]);
  const retry = Number(Object.fromEntries(shapes[0].headers)["retry-after"]);
  assert.ok(Number.isInteger(retry) && retry >= 1 && retry <= 3600, String(retry));
  // a card that exists is served to the very visitor who is slowed down, and the page does not care
  const served = await getFile(w, camille.card.slug, { ip });
  assert.equal(served.status, 200);
  assert.equal((await def.page(w.base, { segments: [camille.card.slug] })).notFound, undefined);
  // another visitor behind another address is not slowed
  assert.equal((await getFile(w, "unknown-abcdef", { ip: "198.51.100.78" })).status, 404);
  // nothing the module keeps holds the address of a visitor
  assert.ok(!JSON.stringify(await w.base.api.store.list("counters", { limit: 100 })).includes(ip));
});

test("limit: 29 unknown addresses slow nobody; the 30th is still a 404 and the 31st is slowed; a good address in between changes nothing", async () => {
  const w = world();
  const { camille } = await fourReasons(w);
  const ip = "198.51.100.5";
  for (let i = 0; i < MISS_LIMIT - 1; i++) {
    assert.equal((await getFile(w, `unknown-${i}`, { ip })).status, 404);
    if (i % 10 === 0) assert.equal((await getFile(w, camille.card.slug, { ip })).status, 200, "a good address is not counted");
  }
  assert.equal((await getFile(w, "unknown-abcdef", { ip })).status, 404, "the 30th is still a 404");
  assert.equal((await getFile(w, "unknown-abcdef", { ip })).status, 429, "the 31st is slowed");
});

test("the route needs the visitor's fingerprint from the core, never the address header itself", () => {
  const src = fs.readFileSync(new URL("../modules/business-card/lib/public.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("ctx.api.visitor.fingerprint(request"));
  assert.ok(!/x-forwarded-for|x-real-ip/i.test(src));
});

// ───────────────────────── the life of the public picture ─────────────────────────

test("republishing N times keeps ONE public picture; unpublishing and deleting give every byte back (C-149-3)", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE, { draft: PNG });
  const counter = async () => (await readCounters(w.base)).bytes;
  assert.equal(await counter(), PNG.length, "the draft alone");
  await publishOf(camille.ctx, camille.card);
  assert.equal(await counter(), 2 * PNG.length, "the draft and the public copy");
  for (let i = 0; i < 6; i++) {
    await saveDraftImage(w.base, camille.card.slug, "front", new Uint8Array(i % 2 ? PNG : PNG2));
    const done = await publishOf(camille.ctx, camille.card);
    assert.equal(done.ok, messages.en["admin.republished"]);
    const row = (await getImages(w.base, camille.card.slug)).row;
    assert.equal(row.published.front, row.draft.front);
    assert.equal(Object.keys(row).filter((k) => /publi/i.test(k)).join(), "published", "one slot, never a list");
    assert.equal(row.bytes, 2 * Buffer.from(row.draft.front, "base64").length);
    assert.equal(await counter(), row.bytes, `round ${i}`);
  }
  assert.equal((await w.base.api.store.list("images", { limit: 100 })).length, 1, "one row of pictures for the card");
  // unpublish: the public copy is gone from the row in the same write, the counter keeps the draft only, the page and the picture are 404
  const draftBytes = Buffer.from((await getImages(w.base, camille.card.slug)).row.draft.front, "base64").length;
  assert.ok((await act(camille.ctx, "unpublish", { id: camille.card.slug })).ok);
  const row = (await getImages(w.base, camille.card.slug)).row;
  assert.equal(row.published, null);
  assert.equal(row.bytes, draftBytes);
  assert.equal(await counter(), draftBytes);
  assert.equal((await getFile(w, camille.card.slug, { ip: "192.0.2.9" })).status, 404);
  assert.deepEqual(await def.page(w.base, { segments: [camille.card.slug] }), { notFound: true });
  // publish again, then delete the card: 0 byte, the picture is erased in the same write, the address is a 404
  await publishOf(camille.ctx, camille.card);
  assert.ok((await act(camille.ctx, "remove", { id: camille.card.slug })).ok);
  assert.equal(await counter(), 0);
  assert.equal(await getImages(w.base, camille.card.slug), null);
  assert.equal(JSON.stringify(await w.base.api.store.list("images", { limit: 100 })).includes("iVBOR"), false, "no picture left anywhere");
  assert.equal((await getFile(w, camille.card.slug, { ip: "192.0.2.10" })).status, 404);
  assert.equal((await readCounters(w.base)).cards, 0);
});

test("two publications at once leave one public picture and a counter that matches the rows", async () => {
  const w = world();
  const camille = await cardOf(w, CAMILLE);
  await Promise.all(Array.from({ length: 5 }, () => publishCard(w.base, camille.card.slug)));
  await Promise.all([act(camille.ctx, "unpublish", { id: camille.card.slug }), publishCard(w.base, camille.card.slug)]);
  const rows = (await w.base.api.store.list("images", { limit: 10 }));
  const counted = await recount(w.base);
  assert.equal(rows.length, 1);
  assert.equal((await readCounters(w.base)).bytes, counted.bytes);
});

// ───────────────────────── no collision, budget, words ─────────────────────────

test("/card/<address> cannot meet another page: the studio word is no address, no other module takes /card, and the core does not reserve it", () => {
  assert.equal(isSlug("studio"), false);
  assert.equal(isSlug("studio-abcdef"), true);
  assert.equal(manifest.basePath, "card");
  const modules = new URL("../modules/", import.meta.url).pathname;
  for (const dir of fs.readdirSync(modules)) {
    if (dir === "business-card") continue;
    const file = path.join(modules, dir, "module.json");
    if (!fs.existsSync(file)) continue;
    const m = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.notEqual((m.basePath ?? "").replace(/^\/+/, "").split("/")[0], "card", `${dir} takes /card`);
    assert.ok(!JSON.stringify(m.instances?.defaults ?? {}).includes('"card"'), `${dir} proposes /card`);
  }
  const core = path.join(process.env.CURIOSA_DIR ?? process.cwd(), "src/core/config.ts");
  if (fs.existsSync(core)) {
    const reserved = /RESERVED_PATHS = new Set\(\[([^\]]*)\]/.exec(fs.readFileSync(core, "utf8"))?.[1] ?? "";
    assert.ok(reserved.length > 10 && !/"card"/.test(reserved), "the core does not reserve /card (it would never reach the module)");
  }
});

test("scripts: three at most on a page, each under 32 KB, the visitor's page loads two and the studio three; the visitor's script makes the PDF with the studio's function", () => {
  const dir = new URL("../modules/business-card/scripts/", import.meta.url);
  for (const f of fs.readdirSync(dir)) assert.ok(fs.statSync(new URL(f, dir)).size < 32 * 1024, f);
  const pub = fs.readFileSync(new URL("public.js", dir), "utf8");
  const studio = fs.readFileSync(new URL("studio.js", dir), "utf8");
  assert.ok(pub.includes("CardPdf.pdfFromPngs") && studio.includes("CardPdf.pdfFromPngs"), "ONE function builds the PDF, for the author and for the visitor");
  assert.ok(!/\bimport\b|\beval\b|new Function|document\.write|innerHTML/.test(pub));
  assert.ok(!/fetch\(\s*["'`]https?:/.test(pub), "the visitor's script only talks to the site itself");
});

test("words: every key of the public side exists in English and in French with the same {variables}; the page uses plain words", () => {
  const { en, fr } = messages;
  const keys = Object.keys(en).filter((k) => /^(public|admin\.pub|admin\.unpublish|admin\.published|admin\.republished|admin\.col\.public|denied\.unpublish)/.test(k));
  assert.ok(keys.length >= 20, String(keys.length));
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of keys) { assert.ok(fr[k], `fr ${k}`); assert.equal(vars(en[k]), vars(fr[k]), k); }
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  for (const k of keys) { assert.ok(!/extension|plugin|add-on|!/.test(en[k]), k); assert.ok(!/extension|plugin|!/.test(fr[k]), k); }
  for (const k of keys.filter((x) => x.startsWith("admin.pub") || x.startsWith("public"))) assert.ok(en[k].split(/\s+/).length <= 20 && fr[k].split(/\s+/).length <= 20, k);
});
