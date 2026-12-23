// Partnerships 2.8.1: the name and the logo of a PREMIUM partner (what goes to the screen) need the right `premium.edit`; everything else stays open. Invented names only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";

const DIR = new URL("../modules/partnerships", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json");
const messages = { en: readJson("locales/en.json"), fr: readJson("locales/fr.json") };
const def = (await import("../modules/partnerships/index.mjs")).default;
const actor = { name: "claude" };
const roles = (rights) => (right) => rights.includes(right);
const defaults = (role) => manifest.rights.filter((r) => r.default?.[role] === true).map((r) => r.id);
const ADMIN = roles(defaults("admin")), EDITOR = roles(defaults("editor"));

const setup = (can, shared) => { const ctx = fakeCtx({ key: "partnerships", locale: "en", messages: messages.en }); ctx.can = can; if (shared) ctx.api.store = shared.api.store; return ctx; };
const add = (ctx, brand, extra = {}) => ctx.api.store.add("partners", { brand, status: "discussion", ...extra });
const rowOf = async (ctx, id) => (await ctx.api.store.get(id)).data;
const edit = (ctx, v) => def.adminActions.savePartner(ctx, v);

test("admin: the Administration changes the name and the logo of a premium partner; the Editors get an error under each field and nothing is written", async () => {
  const base = setup(ADMIN);
  const id = await add(base, "etoile_nord", { tier: "premium", share: 100, logo: "/uploads/etoile.png" });
  assert.ok((await edit(base, { id, brand: "etoile_nord 2", logo: "/uploads/etoile2.png" })).ok);
  assert.deepEqual([(await rowOf(base, id)).brand, (await rowOf(base, id)).logo], ["etoile_nord 2", "/uploads/etoile2.png"]);
  const ed = setup(EDITOR, base);
  const before = ed.calls.writes.length;
  const r = await edit(ed, { id, brand: "lune_douce", logo: "/uploads/autre.png", status: "accepte" });
  assert.deepEqual(Object.keys(r.errors).sort(), ["brand", "logo"]);
  assert.match(r.errors.brand, /^Reserved to the Administration, because this partner is premium\. Ask the person who runs the site\.$/);
  assert.equal(ed.calls.writes.length, before);
  assert.deepEqual([(await rowOf(base, id)).brand, (await rowOf(base, id)).status], ["etoile_nord 2", "discussion"]);
  const onlyLogo = await edit(ed, { id, brand: "etoile_nord 2", logo: "" });
  assert.deepEqual(Object.keys(onlyLogo.errors), ["logo"], "removing the logo is a change too");
  assert.equal((await rowOf(base, id)).logo, "/uploads/etoile2.png");
});

test("admin: the Editors still edit the rest of a premium file, sending the name and logo unchanged; a role with only the premium right may change them", async () => {
  const base = setup(ADMIN);
  const id = await add(base, "etoile_nord", { tier: "premium", share: 100, logo: "/uploads/etoile.png", hook: "Games" });
  const ed = setup(EDITOR, base);
  const r = await edit(ed, { id, brand: "etoile_nord", logo: "/uploads/etoile.png", status: "accepte", chances: "40", sector: "Games", contact: "Camille" });
  assert.ok(r.ok);
  const d = await rowOf(base, id);
  assert.deepEqual([d.status, d.chances, d.sector, d.tier, d.share, d.hook, d.brand, d.logo], ["accepte", 40, "Games", "premium", 100, "Games", "etoile_nord", "/uploads/etoile.png"]);
  const solo = setup(roles(["premium.edit"]), base);
  assert.ok((await edit(solo, { id, brand: "lune_douce" })).ok);
});

test("admin: a partner that is not premium is unchanged for the Editors (name and logo)", async () => {
  const base = setup(EDITOR);
  const id = await add(base, "etoile_nord", { logo: "/uploads/a.png" });
  assert.ok((await edit(base, { id, brand: "lune_douce", logo: "/uploads/b.png" })).ok);
  assert.deepEqual([(await rowOf(base, id)).brand, (await rowOf(base, id)).logo], ["lune_douce", "/uploads/b.png"]);
  assert.ok((await edit(setup(() => false, base), { id, brand: "Camille" })).ok, "no right at all: not premium, so nothing is held back");
});

test("admin: without any right (ctx.can answers false, as outside the administration) a premium name or logo cannot change", async () => {
  const base = setup(ADMIN);
  const id = await add(base, "etoile_nord", { tier: "premium", share: 100 });
  const r = await edit(setup(() => false, base), { id, brand: "lune_douce" });
  assert.ok(r.errors?.brand);
  assert.equal((await rowOf(base, id)).brand, "etoile_nord");
});

test("assistant: partner_update refuses the name and logo of a premium partner without writing, and still updates the rest", async () => {
  const ctx = setup(ADMIN);
  const id = await add(ctx, "etoile_nord", { tier: "premium", share: 100, logo: "/uploads/etoile.png" });
  const before = ctx.calls.writes.length;
  await assert.rejects(def.mcp.partner_update(ctx, { id, brand: "lune_douce" }, actor), /brand of a premium partner.*premium right.*ask the person who runs the site/);
  await assert.rejects(def.mcp.partner_update(ctx, { id, logo: "/uploads/x.png", status: "accepte" }, actor), /logo of a premium partner/);
  assert.equal(ctx.calls.writes.length, before);
  assert.deepEqual([(await rowOf(ctx, id)).brand, (await rowOf(ctx, id)).status], ["etoile_nord", "discussion"]);
  const r = await def.mcp.partner_update(ctx, { id, brand: "etoile_nord", status: "accepte", chances: 70 }, actor);
  assert.deepEqual(r.updated, ["brand", "status", "chances"]);
  assert.equal((await rowOf(ctx, id)).status, "accepte");
});

test("assistant: partner_update on a partner that is not premium is unchanged; create and import never touch a premium name or logo", async () => {
  const ctx = setup(ADMIN);
  const id = await add(ctx, "lune_douce");
  await def.mcp.partner_update(ctx, { id, brand: "Camille", logo: "/uploads/c.png" }, actor);
  assert.deepEqual([(await rowOf(ctx, id)).brand, (await rowOf(ctx, id)).logo], ["Camille", "/uploads/c.png"]);
  const created = await def.mcp.partner_create(ctx, { brand: "etoile_nord", logo: "/uploads/n.png" }, actor);
  assert.equal((await rowOf(ctx, created.id)).tier, undefined, "a creation is never premium");
  const prem = await add(ctx, "nuit_claire", { tier: "premium", share: 100 });
  const r = await def.adminActions.importPartners(ctx, { csv: "brand,logo,sector\nnuit_claire,/uploads/zz.png,Games\n" });
  assert.ok(r.ok);
  const d = await rowOf(ctx, prem);
  assert.deepEqual([d.logo, d.sector], [undefined, "Games"], "the import completes the rest, never the logo of a premium partner");
});

test("2.8.2 admin: the logo of a premium partner is in sight in the edit window (never folded), a plain partner keeps it folded; a refused logo is also said next to the button", async () => {
  const base = setup(ADMIN);
  const prem = await add(base, "etoile_nord", { tier: "premium", share: 100, logo: "" });
  const plain = await add(base, "lune_douce");
  const logoField = async (ctx, id) => {
    const blocks = await def.adminPanel(ctx, { query: { edit: id } });
    const forms = blocks.filter((b) => b.type === "adminForm" && b.action === "savePartner");
    assert.equal(forms.length, 1);
    return forms[0].fields.find((f) => f.name === "logo");
  };
  assert.equal((await logoField(base, prem)).folded, false, "premium: not folded, so an error under it is seen");
  assert.equal((await logoField(base, plain)).folded, true, "a plain partner is unchanged");
  const ed = setup(EDITOR, base);
  // Without premium.edit the name and the logo of a premium partner cannot be edited: single-value choices that post what is there, with the reason in the label (the core has no disabled field)
  const lockedFields = async (ctx, id) => { const f = (await def.adminPanel(ctx, { query: { edit: id } })).find((b) => b.action === "savePartner").fields; return Object.fromEntries(["brand", "logo"].map((n) => [n, f.find((x) => x.name === n)])); };
  const lk = await lockedFields(ed, prem);
  assert.deepEqual([lk.brand.kind, lk.brand.options, lk.brand.value, lk.brand.label], ["select", [{ value: "etoile_nord", label: "etoile_nord" }], "etoile_nord", "Brand (Administration only)"]);
  assert.deepEqual([lk.logo.kind, lk.logo.options, lk.logo.value, lk.logo.label], ["select", [{ value: "", label: "No logo" }], "", "Logo (Administration only)"]);
  assert.equal(lk.logo.help, "Reserved to the Administration, because this partner is premium. Ask the person who runs the site.");
  const open = await lockedFields(base, prem);
  assert.deepEqual([open.brand.kind ?? "text", open.logo.kind], ["text", "image"], "the Administration edits both");
  const plainEd = await lockedFields(ed, plain);
  assert.deepEqual([plainEd.brand.kind ?? "text", plainEd.logo.kind], ["text", "image"], "a partner that is not premium stays editable for the Editors");
  assert.ok((await edit(ed, { id: prem, brand: "etoile_nord", logo: "", status: "accepte" })).ok, "what the locked window posts is never refused");
  const r = await edit(ed, { id: prem, brand: "etoile_nord", logo: "/uploads/autre.png" });
  assert.deepEqual(Object.keys(r.errors), ["logo"]);
  assert.match(r.error, /^Logo: reserved to the Administration/, "a forged request is still refused, and said next to the button");
  const fr = fakeCtx({ key: "partnerships", locale: "fr", messages: messages.fr }); fr.can = EDITOR; fr.api.store = base.api.store;
  assert.match((await edit(fr, { id: prem, brand: "etoile_nord", logo: "/uploads/autre.png" })).error, /^Logo : réservé à l'Administration/);
  const brandOnly = await edit(ed, { id: prem, brand: "autre", logo: "" });
  assert.deepEqual([Object.keys(brandOnly.errors), brandOnly.error], [["brand"], undefined], "no logo refused: no extra message");
});
