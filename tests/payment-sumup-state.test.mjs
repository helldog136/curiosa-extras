// SumUp payments (beta): the STATE of the payment (the core's `connection` block: Configured, Degraded, Not configured; one "Edit" button that opens a window)
// and the RIGHT to change it (the Administration by default; anyone else sees who can help and nothing else). The access decisions are the core's own. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { FAKE_KEY, FAKE_MERCHANT } from "./helpers/fakeSumup.mjs";
import { adminPageErgonomicsProblems, assertConnectionStates } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";

const SUM = new URL("../modules/payment-sumup", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${SUM}/${p}`, "utf8"));
const manifest = readJson("module.json"), en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const def = (await import("../modules/payment-sumup/index.mjs")).default;
const Svc = await import("../modules/payment-sumup/service.mjs");
const CODES = { sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT };

let n = 0;
async function mk({ secrets = {}, live = false, siteUrl = "https://shop.example.org", can = true, locale = "en" } = {}) {
  const ctx = fakeCtx({ key: `ss${++n}`, basePath: null, moduleId: "payment-sumup", permissions: manifest.permissions, secrets, siteUrl, locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr });
  ctx.api.store = memStore();
  ctx.can = (r) => can === true || (Array.isArray(can) && can.includes(r));
  if (live) await Svc.setLive(ctx, true);
  return ctx;
}
const panel = (ctx, query) => def.adminPanel(ctx, { query: query ?? {} });
const connection = (blocks) => blocks.find((b) => b.type === "connection");

test("the payment state is the core's connection block in its three states, each with what to do; Bancontact is said to be unverified", async () => {
  const none = await panel(await mk());
  const half = await panel(await mk({ secrets: { sumupAccess: FAKE_KEY } }));
  const ok = await panel(await mk({ secrets: CODES, live: true }));
  const notLive = await panel(await mk({ secrets: CODES }));
  const bad = await panel(await mk({ secrets: { sumupAccess: "has space", sumupMerchant: FAKE_MERCHANT }, live: true }));
  const privateSite = await panel(await mk({ secrets: CODES, live: true, siteUrl: "http://localhost:3000" }));
  assert.deepEqual([none, half, ok, notLive, bad, privateSite].map((b) => connection(b).state), ["notConfigured", "notConfigured", "configured", "degraded", "degraded", "degraded"]);
  for (const degraded of [notLive, bad, privateSite]) assertConnectionStates({ notConfigured: none, configured: ok, degraded });
  const c0 = connection(none);
  assert.match(c0.reason, /No SumUp access code is saved/); assert.deepEqual(c0.primary, { label: "Add the SumUp codes", href: "?edit=codes" });
  assert.equal(c0.edit, undefined); assert.equal(c0.summary, undefined); assert.equal(c0.setup[0].items[0].label, "Open SumUp");
  assert.match(connection(half).reason, /No SumUp merchant code is saved/);
  const c1 = connection(ok);
  assert.match(c1.summary, /^Real payments/); assert.match(c1.summary, /Bancontact not verified, to try with a test account/);
  assert.deepEqual(c1.edit, { href: "?edit=codes" }); assert.equal(c1.setup, undefined); assert.equal(c1.reason, undefined); assert.equal(c1.primary, undefined);
  assert.deepEqual(c1.net, [{ host: "api.sumup.com", label: "SumUp" }]);
  assert.match(connection(notLive).reason, /Trial mode creates no payment/); assert.equal(connection(notLive).primary.label, "Change the mode"); assert.equal(connection(notLive).summary, "Trial mode, no payment is created", "the current mode is written in the card");
  assert.match(connection(bad).reason, /does not look right/); assert.equal(connection(bad).primary.label, "Replace the codes");
  assert.match(connection(privateSite).reason, /SumUp cannot reach your site/); assert.deepEqual(connection(privateSite).primary, { label: "Open the site settings", href: "/admin/settings" });
  for (const blocks of [none, half, ok, notLive, bad, privateSite]) assert.deepEqual(adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`), []);
  assert.deepEqual(ok.filter((b) => b.type === "adminForm").map((b) => b.action), ["testPayment"], "one form on the page at most (the test payment, a button without a field)");
  assert.deepEqual(notLive.filter((b) => b.type === "adminForm"), [], "not ready: no test payment");
  assert.doesNotMatch(JSON.stringify([none, ok, notLive, bad]), /Ab3dE5|MCAMILLE|has space/, "a code is on no screen");
  // the French screen too
  const frOk = await panel(await mk({ secrets: CODES, live: true, locale: "fr" }));
  assert.match(connection(frOk).summary, /^Paiements réels · Bancontact non vérifié, à essayer avec un compte de test/);
});

test("Edit opens the window: dots and « leave empty » once set, required fields before; the mode is Trial by default and the confirmation is asked only while real payments are off", async () => {
  const form = (blocks) => blocks.find((b) => b.type === "adminForm" && b.action === "saveCodes");
  const empty = form(await panel(await mk(), { edit: "codes" }));
  assert.equal(empty.presentation, "dialog"); assert.equal(empty.cancelHref, "?"); assert.equal(empty.submitLabel, "Save the SumUp settings");
  assert.deepEqual(empty.fields.map((f) => [f.name, f.kind, f.required, f.valueHint, f.value]), [["sumupAccess", "secret", true, undefined, undefined], ["sumupMerchant", "secret", true, undefined, undefined], ["mode", "segmented", undefined, undefined, "trial"], ["confirmLive", "switch", undefined, undefined, ""]]);
  for (const f of empty.fields) assert.ok(f.help.length <= 60, f.name);
  assert.ok(empty.fields[0].example && empty.fields[1].example);
  const set = form(await panel(await mk({ secrets: CODES, live: true }), { edit: "codes" }));
  assert.deepEqual(set.fields.map((f) => [f.valueHint, f.required, f.value]), [["kept", undefined, undefined], ["kept", undefined, undefined], [undefined, undefined, "live"]]);
  assert.equal((await panel(await mk())).some((b) => b.type === "adminForm" && b.action === "saveCodes"), false, "no form on the page until Edit is pressed");
  assert.deepEqual(adminPageErgonomicsProblems([empty, set]).map((p) => p.rule), []);
});

test("saving: nonsense is refused under its field; Real payments need the confirmation, going back to trial does not; the mode is two-state", async () => {
  const ctx = await mk();
  const run = (values, c = ctx) => def.adminActions.saveCodes.run(c, values);
  const e1 = await run({ sumupAccess: "", sumupMerchant: "" });
  assert.ok(e1.errors.sumupAccess && e1.errors.sumupMerchant); assert.equal(await ctx.api.secrets.has("sumupAccess"), false);
  const e2 = await run({ sumupAccess: "bad value with spaces", sumupMerchant: "no good!" });
  assert.ok(e2.errors.sumupAccess && e2.errors.sumupMerchant); assert.doesNotMatch(JSON.stringify(e2), /spaces|good!/);
  assert.equal(await ctx.api.secrets.has("sumupAccess"), false, "nothing stored on a refusal");
  const ok = await run({ sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT, mode: "trial" });
  assert.ok(ok.ok); assert.equal(ok.redirect, undefined);
  let d = await Svc.describe(ctx);
  assert.equal(d.ready, false); assert.deepEqual(d.problems, ["not_live"], "trial mode: never ready");
  // real payments without the confirmation: refused under the box, nothing changes, nothing stored
  const noBox = await run({ sumupAccess: "", sumupMerchant: "", mode: "live" });
  assert.equal(noBox.errors.confirmLive, "Tick the box to start real payments."); assert.equal(noBox.ok, undefined);
  assert.equal((await Svc.describe(ctx)).ready, false);
  const fresh = await mk();
  assert.ok((await run({ sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT, mode: "live" }, fresh)).errors.confirmLive); assert.equal(await fresh.api.secrets.has("sumupAccess"), false, "no code stored without the confirmation either");
  assert.ok((await run({ sumupAccess: "", sumupMerchant: "", mode: "live", confirmLive: "on" })).ok);
  assert.equal(await ctx.api.secrets.get("sumupAccess"), FAKE_KEY, "empty keeps the current code");
  d = await Svc.describe(ctx);
  assert.equal(d.ready, true); assert.equal(d.mode, "live");
  assert.ok((await run({ sumupAccess: "", sumupMerchant: "", mode: "live" })).ok, "already on: saving again needs no new confirmation");
  assert.ok((await run({ sumupAccess: "", sumupMerchant: "", mode: "trial" })).ok, "back to trial: no confirmation");
  d = await Svc.describe(ctx);
  assert.equal(d.ready, false); assert.equal(d.mode, "test");
  assert.deepEqual(fr.confirmLabel, "Je veux démarrer les paiements réels");
});

test("the right to change the payment: the Administration by default, a custom role only when given; everyone else sees who can help and nothing else", async () => {
  const right = manifest.rights.find((r) => r.id === "payment.edit");
  assert.deepEqual(right.default, { admin: true, editor: false }); assert.equal(right.sensitive, true); assert.ok(right.label.en && right.label.fr && right.help.en && right.help.fr);
  for (const name of ["saveCodes", "testPayment"]) { assert.equal(def.adminActions[name].right, "payment.edit"); assert.equal(typeof def.adminActions[name].run, "function"); }
  const catalogue = rightsCatalogue([{ moduleId: "payment-sumup", name: "payment-sumup", rights: manifest.rights }]);
  const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
  const may = (user, name) => { const d = decideAdminAction(user, "payment-sumup", def.adminActions, name); return Boolean(d && "handler" in d); };
  for (const name of ["saveCodes", "testPayment"]) {
    assert.equal(may(person("admin"), name), true, `Administration: ${name}`);
    assert.equal(may(person("editor", ["payment-sumup:open"]), name), false, `Editorial role: ${name}`);
    assert.equal(may(person("none", ["payment-sumup:open"]), name), false, `a custom role that can only open the page: ${name}`);
    assert.equal(may(person("none", ["payment-sumup:open", "payment-sumup:payment.edit"]), name), true, `a custom role with the single right: ${name}`);
    assert.equal(may(person("none", ["payment-sumup:payment.edit"]), name), false, `the right without the right to open the page: ${name}`);
  }
  const denied = await mk({ secrets: CODES, can: [] });
  assert.deepEqual(await panel(denied, { edit: "codes" }), [{ type: "markdown", text: "Reserved to the administration. Ask the site owner." }]);
  assert.match((await def.adminActions.saveCodes.run(denied, { sumupAccess: FAKE_KEY, sumupMerchant: FAKE_MERCHANT, mode: "live", confirmLive: "on" })).error, /Ask the site owner/);
  assert.match((await def.adminActions.testPayment.run(denied)).error, /Ask the site owner/);
  assert.equal((await Svc.describe(denied)).ready, false, "refused: the box stays unticked");
  assert.deepEqual(denied.calls.secrets.map((c) => c.op).filter((o) => o === "set"), []);
  assert.equal(fr.reserved, "Réservé à l'administration. Demandez à la personne qui gère le site.");
  assert.ok(connection(await panel(await mk({ can: ["payment.edit"] }))));
});

test("texts: both languages with the same keys and variables, every text used exists, no banner, short labels", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(en[k]), vars(fr[k]), k);
  const src = fs.readFileSync(path.join(SUM, "admin.mjs"), "utf8");
  assert.doesNotMatch(src, /type: "banner"/);
  for (const m of src.matchAll(/\bctx\.t\(\s*"([A-Za-z0-9_]+)"/g)) assert.ok(m[1] in en, `${m[1]} missing`);
  for (const k of ["problem_no_key", "problem_no_merchant", "problem_bad_key", "problem_bad_merchant", "problem_not_live"]) assert.ok(en[k] && fr[k], k);
  for (const [k, v] of Object.entries(en)) if (/^(key|merchant|mode|confirm|save|add|replace|confirm|open|test)/.test(k) && !/Help|Example|Failed|Created|NotReady/.test(k)) assert.ok(v.length <= 60 && !v.endsWith(":"), k);
  for (const text of [...Object.values(en), ...Object.values(fr)]) assert.doesNotMatch(text, /!/, "no exclamation mark");
  assert.doesNotMatch(JSON.stringify([en, fr]), /international|worldwide|monde entier/i, "nothing promised beyond Belgium and France");
  assert.match(fs.readFileSync(path.join(SUM, "README.md"), "utf8"), /Trial mode.*creates \*\*no payment at all/s);
});
