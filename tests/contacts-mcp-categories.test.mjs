// Contacts 2.10.0: assistant tools — categories on create/update, listing a category with its accounts, find-or-create by account, labelled categories.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";

const DIR = new URL("../modules/contacts", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json");
const def = (await import("../modules/contacts/index.mjs")).default;
const B = await import("../modules/contacts/book.mjs");
const D = await import("../modules/contacts/data.mjs");
const T = def.mcp;

let n = 0;
function makeCtx(opts = {}) {
  const c = fakeCtx({ moduleId: "contacts", key: `contacts-mcpcat-${++n}`, locale: "en", messages: readJson("locales/en.json") });
  c.api.store = memStore();
  c.can = () => true;
  c.__contactsTest = opts;
  return c;
}
const cat = async (ctx, label) => (await B.createCategory(ctx, { label }, { allowed: true })).id ?? (await T.contact_categories(ctx, { q: label })).items[0].id;
const rejects = (p, re) => assert.rejects(p, (e) => re.test(e.message) && e.expose === true);

test("manifest: version, new tool declared like contact_create (not granted by default), EN/FR labels, categories inputs", () => {
  assert.equal(manifest.version, "2.10.0");
  const find = manifest.mcp.find((t) => t.name === "contact_ensure_by_account");
  const create = manifest.mcp.find((t) => t.name === "contact_create");
  assert.ok(find && find.label.en && find.label.fr);
  assert.deepEqual([find.default, find.right, find.readOnly ?? false, find.level, find.category], [create.default, create.right, create.readOnly ?? false, create.level, create.category]);
  assert.equal(find.default, false);
  assert.deepEqual(find.input.required, ["network", "handle"]);
  assert.equal(create.input.properties.categories.type, "array");
  assert.equal(manifest.mcp.find((t) => t.name === "contact_update").input.properties.categories.type, "array");
  assert.equal(manifest.mcp.find((t) => t.name === "contact_update").input.properties.addCategories.type, "array");
  assert.equal(typeof T.contact_ensure_by_account, "function");
});

test("contacts_list with categoryId returns the accounts (network + handle) and paginates by cursor", async () => {
  const ctx = makeCtx();
  const k = await cat(ctx, "Friends");
  const other = await cat(ctx, "Others");
  for (let i = 0; i < 7; i++) {
    const r = await T.contact_ensure_by_account(ctx, { network: "twitch", handle: `lune_douce${i}`, categories: [k] });
    assert.equal(r.created, true);
  }
  await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "etoile_nord", categories: [other] });
  const seen = [];
  let cursor, pages = 0;
  do {
    const r = await T.contacts_list(ctx, { categoryId: k, limit: 3, cursor });
    assert.ok(r.items.length <= 3);
    for (const c of r.items) { assert.deepEqual(c.categoryIds, [k]); seen.push(c.accounts.map((a) => `${a.network}:${a.handle}`)[0]); }
    cursor = r.next; pages++;
  } while (cursor);
  assert.equal(pages, 3);
  assert.deepEqual(seen.sort(), [0, 1, 2, 3, 4, 5, 6].map((i) => `twitch:lune_douce${i}`));
  await rejects(T.contacts_list(ctx, { categoryId: "nope" }), /category not found/);
});

test("contact_create / contact_update: categories are checked, never ignored, never created; labels come back", async () => {
  const ctx = makeCtx();
  const a = await cat(ctx, "Friends"), b = await cat(ctx, "Partners");
  await rejects(T.contact_create(ctx, { name: "Camille", categories: [a, "unknown_cat"] }), /unknown category "unknown_cat"/);
  assert.equal((await T.contacts_list(ctx, {})).items.length, 0, "nothing written on refusal");
  assert.equal((await T.contact_categories(ctx, {})).items.length, 2, "no category created on the side");
  await rejects(T.contact_create(ctx, { name: "Camille", categories: "x" }), /list of category ids/);
  const c = await T.contact_create(ctx, { name: "Camille", categories: [a, a] });
  assert.equal(c.created, true);
  assert.deepEqual(c.contact.categories, [{ id: a, label: "Friends" }]);
  assert.ok(!JSON.stringify(c).match(/"email"|"phone"/));
  // update: replace, then add, then clear
  let u = await T.contact_update(ctx, { id: c.id, categories: [b] });
  assert.deepEqual(u.contact.categories, [{ id: b, label: "Partners" }]);
  u = await T.contact_update(ctx, { id: c.id, addCategories: [a] });
  assert.deepEqual(u.contact.categories.map((x) => x.id).sort(), [a, b].sort());
  await rejects(T.contact_update(ctx, { id: c.id, addCategories: ["unknown_cat"] }), /unknown category "unknown_cat"/);
  await rejects(T.contact_update(ctx, { id: c.id, categories: ["x1", a] }), /unknown category "x1"/);
  assert.equal((await T.contact_get(ctx, { id: c.id })).categories.length, 2, "a refused update changes nothing");
  u = await T.contact_update(ctx, { id: c.id, categories: [] });
  assert.deepEqual(u.contact.categories, []);
  // categories alone is an update (not "nothing to update")
  assert.ok((await T.contact_update(ctx, { id: c.id, categories: [a] })).id);
});

test("too many categories: refused with a clear message (create, update, find-or-create)", async () => {
  const ctx = makeCtx();
  const max = B.LIMITS.categoriesPerContact;
  const ids = [];
  for (let i = 0; i < max + 1; i++) ids.push(await cat(ctx, `Cat ${i}`));
  await rejects(T.contact_create(ctx, { name: "Camille", categories: ids }), /too many categories/);
  const c = await T.contact_create(ctx, { name: "Camille", categories: ids.slice(0, max) });
  assert.equal(c.contact.categories.length, max);
  await rejects(T.contact_update(ctx, { id: c.id, addCategories: [ids[max]] }), /too many categories/);
  await rejects(T.contact_ensure_by_account(ctx, { network: "twitch", handle: "lune_douce", categories: ids }), /too many categories/);
});

test("contact_ensure_by_account: existing account (case, @, profile link), new card, categories on an existing card", async () => {
  const ctx = makeCtx();
  const k = await cat(ctx, "Friends");
  const made = await T.contact_create(ctx, { name: "Camille", email: "camille@example.test" });
  await T.contact_add_account(ctx, { id: made.id, network: "twitch", handle: "etoile_nord" });
  for (const handle of ["@Etoile_Nord", "ETOILE_NORD", "https://www.twitch.tv/Etoile_Nord/videos"]) {
    const r = await T.contact_ensure_by_account(ctx, { network: "twitch", handle, name: "Someone else" });
    assert.deepEqual([r.created, r.matchedBy, r.contact.id, r.contact.name, r.categoriesAdded], [false, "account", made.id, "Camille", []]);
    assert.ok(!JSON.stringify(r).match(/"email"|"phone"|camille@/), "no e-mail or phone");
  }
  assert.equal((await T.contacts_list(ctx, {})).items.length, 1);
  const withCat = await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "@etoile_nord", categories: [k] });
  assert.deepEqual([withCat.created, withCat.categoriesAdded], [false, [{ id: k, label: "Friends" }]]);
  assert.deepEqual(withCat.contact.categories, [{ id: k, label: "Friends" }]);
  const again = await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "etoile_nord", categories: [k] });
  assert.deepEqual(again.categoriesAdded, [], "already there: nothing added");
  // new card: name defaults to the handle
  const fresh = await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "@Lune_Douce", categories: [k] });
  assert.deepEqual([fresh.created, fresh.matchedBy, fresh.contact.name, fresh.contact.accounts.map((a) => [a.network, a.handle]), fresh.contact.categories.map((c) => c.label)], [true, "account", "lune_douce", [["twitch", "lune_douce"]], ["Friends"]]);
  const named = await T.contact_ensure_by_account(ctx, { network: "instagram", handle: "https://www.instagram.com/lune_douce/", name: "Lune" });
  assert.deepEqual([named.created, named.contact.name, named.contact.accounts[0].handle], [true, "Lune", "lune_douce"]);
  // errors
  await rejects(T.contact_ensure_by_account(ctx, { network: "twitch", handle: "ab" }), /invalid_handle/);
  await rejects(T.contact_ensure_by_account(ctx, { network: "nope", handle: "etoile_nord" }), /invalid_network/);
  await rejects(T.contact_ensure_by_account(ctx, { network: "twitch", handle: "new_person_x", categories: ["unknown_cat"] }), /unknown category "unknown_cat"/);
  const idx = await B.getIndex(ctx);
  assert.ok(!idx.byAccount.has("twitch:new_person_x"), "refused: no card created");
});

test("contact_ensure_by_account: two simultaneous calls make ONE card", async () => {
  const ctx = makeCtx();
  const k = await cat(ctx, "Friends");
  const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => T.contact_ensure_by_account(ctx, { network: "twitch", handle: i % 2 ? "@Lune_Douce" : "lune_douce", categories: [k] })));
  assert.deepEqual(rs.filter((r) => r.created).length, 1);
  assert.equal(new Set(rs.map((r) => r.contact.id)).size, 1);
  const all = await T.contacts_list(ctx, {});
  assert.equal(all.items.length, 1);
  assert.deepEqual(all.items[0].categories, [{ id: k, label: "Friends" }]);
});

test("find-or-create respects the size of the address book", async () => {
  const ctx = makeCtx({ maxContacts: 1 });
  await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "lune_douce" });
  await rejects(T.contact_ensure_by_account(ctx, { network: "twitch", handle: "etoile_nord" }), /too_many/);
  assert.equal((await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "lune_douce" })).created, false);
});

test("contact_get / contact_get_private / contacts_list: categories with labels next to categoryIds; the service card is unchanged", async () => {
  const ctx = makeCtx();
  const k = await cat(ctx, "Friends");
  const c = await T.contact_create(ctx, { name: "Camille", email: "camille@example.test", categories: [k] });
  for (const r of [await T.contact_get(ctx, { id: c.id }), await T.contact_get_private(ctx, { id: c.id }), (await T.contacts_list(ctx, {})).items[0]]) {
    assert.deepEqual([r.categoryIds, r.categories], [[k], [{ id: k, label: "Friends" }]]);
  }
  assert.equal((await T.contact_get(ctx, { id: c.id })).email, undefined);
  assert.equal((await T.contact_get_private(ctx, { id: c.id })).email, "camille@example.test");
  assert.equal("categories" in (await def.services["contact.book"].get(ctx, { id: c.id })).contact, false);
  // a renamed category shows its new label
  assert.equal((await B.renameCategory(ctx, k, "Close friends")).ok, true);
  assert.equal((await T.contact_get(ctx, { id: c.id })).categories[0].label, "Close friends");
});

test("C-433-1: contact_ensure_by_account (write) never returns notes, other channels or relation of an existing card", async () => {
  const ctx = makeCtx();
  const c = await T.contact_create(ctx, { name: "Camille", others: "secret channel", relation: "close friend" });
  await T.contact_add_account(ctx, { id: c.id, network: "twitch", handle: "etoile_nord" });
  await T.contact_note(ctx, { id: c.id, text: "private note text" });
  const r = await T.contact_ensure_by_account(ctx, { network: "twitch", handle: "@Etoile_Nord" });
  assert.equal(r.created, false);
  assert.ok(!JSON.stringify(r).match(/secret channel|close friend|private note|"notes"|"others"|"relation"/));
  assert.equal((await T.contact_get(ctx, { id: c.id })).notes.length, 1, "contact_get (read) still gives them");
});

test("C-433-2: a refused categories list writes nothing, organisation included (update and create)", async () => {
  const ctx = makeCtx();
  const c = await T.contact_create(ctx, { name: "Camille" });
  await rejects(T.contact_update(ctx, { id: c.id, organisation: "Studio Lune", categories: ["nope"] }), /unknown category "nope"/);
  await rejects(T.contact_create(ctx, { name: "Lune Douce", organisation: "Studio Lune", categories: ["nope"] }), /unknown category "nope"/);
  const idx = await B.getIndex(ctx);
  assert.equal(idx.list.length, 1, "no organisation card, no new card");
  assert.equal((await T.contacts_list(ctx, { q: "Studio Lune" })).items.length, 0);
});

test("C-433-3: contact_create on an existing e-mail returns only { id, created, matchedBy }", async () => {
  const ctx = makeCtx();
  const k = await cat(ctx, "Friends");
  const first = await T.contact_create(ctx, { name: "Camille", email: "camille@example.test", categories: [k] });
  assert.ok(first.contact, "a new card is returned");
  const again = await T.contact_create(ctx, { name: "Other", email: "camille@example.test" });
  assert.deepEqual(again, { id: first.id, created: false, matchedBy: "email" });
});
