// Mollie payments (experimental, not published): the STATE of the payment (the core's `connection` block: Configured, Degraded, Not configured; one "Edit" button that opens a window)
// and the RIGHT to change it (the Administration by default; anyone else sees who can help and nothing else). The access decisions are the core's own. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { TEST_KEY } from "./helpers/fakeMollie.mjs";
import { adminPageErgonomicsProblems, assertConnectionStates } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";

const MOL = new URL("../modules/payment-mollie", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${MOL}/${p}`, "utf8"));
const manifest = readJson("module.json"), en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const def = (await import("../modules/payment-mollie/index.mjs")).default;
const LIVE = "live_" + "Zy9xW7vU5tS3rQ1pO9nM7lK5jI3h";

let n = 0;
function mk({ secrets = {}, siteUrl = "https://shop.example.org", can = true, locale = "en" } = {}) {
  const ctx = fakeCtx({ key: `ms${++n}`, basePath: null, moduleId: "payment-mollie", permissions: manifest.permissions, secrets, siteUrl, locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr });
  ctx.api.store = memStore();
  ctx.can = (r) => can === true || (Array.isArray(can) && can.includes(r));
  return ctx;
}
const panel = (ctx, query) => def.adminPanel(ctx, { query: query ?? {} });
const connection = (blocks) => blocks.find((b) => b.type === "connection");

test("the payment state is the core's connection block in its three states, each with what to do", async () => {
  const none = await panel(mk());
  const ok = await panel(mk({ secrets: { mollieCode: TEST_KEY } }));
  const bad = await panel(mk({ secrets: { mollieCode: "hello" } }));
  const live = await panel(mk({ secrets: { mollieCode: LIVE } }));
  const privateSite = await panel(mk({ secrets: { mollieCode: TEST_KEY }, siteUrl: "http://localhost:3000" }));
  assert.deepEqual([none, ok, bad, live, privateSite].map((b) => connection(b).state), ["notConfigured", "configured", "degraded", "degraded", "degraded"]);
  // the kit's three-state check (R33a, R33b, R33c, R33d, R33f) for each way of being degraded
  for (const degraded of [bad, live, privateSite]) assertConnectionStates({ notConfigured: none, configured: ok, degraded });
  // not configured: what is missing, the one action, the way to get a code; no Edit button, no summary
  const c0 = connection(none);
  assert.match(c0.reason, /No Mollie test access code is saved/); assert.deepEqual(c0.primary, { label: "Add the access code", href: "?edit=code" });
  assert.equal(c0.edit, undefined); assert.equal(c0.summary, undefined); assert.equal(c0.setup[0].items[0].label, "Open Mollie");
  // configured: one line and one Edit button, no instruction, no reason
  const c1 = connection(ok);
  assert.equal(c1.summary, "Test mode, no real money"); assert.deepEqual(c1.edit, { href: "?edit=code" }); assert.equal(c1.setup, undefined); assert.equal(c1.reason, undefined); assert.equal(c1.primary, undefined);
  assert.deepEqual(c1.net, [{ host: "api.mollie.com", label: "Mollie" }], "a Mollie that does not answer turns it degraded, written by the core");
  // degraded: the reason in the person's words, and the way out
  assert.match(connection(bad).reason, /does not look right/); assert.equal(connection(bad).primary.label, "Replace the access code");
  assert.match(connection(live).reason, /not available in this version/); assert.doesNotMatch(connection(live).reason, /yet|for now/i);
  assert.match(connection(privateSite).reason, /Mollie cannot reach your site/); assert.deepEqual(connection(privateSite).primary, { label: "Open the site settings", href: "/admin/settings" });
  for (const blocks of [none, ok, bad, live, privateSite]) assert.deepEqual(adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`), []);
  // one form on the page at most (the test payment, a button without a field), never the code
  assert.deepEqual(ok.filter((b) => b.type === "adminForm").map((b) => b.action), ["testPayment"]);
  assert.deepEqual(none.filter((b) => b.type === "adminForm"), [], "not configured: no test payment");
  assert.doesNotMatch(JSON.stringify([none, ok, bad, live]), /Zy9xW7|Ab3dE5|hello/, "a code is on no screen");
});

test("Edit opens the window with the code field: dots and « leave empty » once set, a required empty field before", async () => {
  const empty = (await panel(mk(), { edit: "code" })).find((b) => b.type === "adminForm" && b.action === "saveKey");
  assert.equal(empty.presentation, "dialog"); assert.equal(empty.cancelHref, "?"); assert.equal(empty.submitLabel, "Save the access code"); assert.equal(empty.title, "Mollie test access code");
  assert.deepEqual(empty.fields.map((f) => [f.name, f.kind, f.required, f.valueHint, f.value]), [["mollieCode", "secret", true, undefined, undefined]]);
  assert.ok(empty.fields[0].example && empty.fields[0].help.length <= 60);
  const set = (await panel(mk({ secrets: { mollieCode: TEST_KEY } }), { edit: "code" })).find((b) => b.type === "adminForm" && b.action === "saveKey");
  assert.deepEqual(set.fields.map((f) => [f.valueHint, f.required, f.value]), [["kept", undefined, undefined]]);
  assert.equal((await panel(mk())).some((b) => b.type === "adminForm" && b.action === "saveKey"), false, "no form on the page until Edit is pressed");
  assert.deepEqual(adminPageErgonomicsProblems([empty, set]).map((p) => p.rule), []);
  const ctx = mk();
  const ok = await def.adminActions.saveKey.run(ctx, { mollieCode: TEST_KEY });
  assert.ok(ok.ok); assert.equal(ok.redirect, undefined, "the core closes the window itself on a success");
});

test("the right to change the payment: the Administration by default, a custom role only when given; everyone else sees who can help and nothing else", async () => {
  const right = manifest.rights.find((r) => r.id === "payment.edit");
  assert.deepEqual(right.default, { admin: true, editor: false }); assert.equal(right.sensitive, true); assert.ok(right.label.en && right.label.fr && right.help.en && right.help.fr);
  for (const name of ["saveKey", "testPayment"]) { assert.equal(def.adminActions[name].right, "payment.edit"); assert.equal(typeof def.adminActions[name].run, "function"); }
  const catalogue = rightsCatalogue([{ moduleId: "payment-mollie", name: "payment-mollie", rights: manifest.rights }]);
  const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
  const may = (user, name) => { const d = decideAdminAction(user, "payment-mollie", def.adminActions, name); return Boolean(d && "handler" in d); };
  for (const name of ["saveKey", "testPayment"]) {
    assert.equal(may(person("admin"), name), true, `Administration: ${name}`);
    assert.equal(may(person("editor", ["payment-mollie:open"]), name), false, `Editorial role: ${name}`);
    assert.equal(may(person("none", ["payment-mollie:open"]), name), false, `a custom role that can only open the page: ${name}`);
    assert.equal(may(person("none", ["payment-mollie:open", "payment-mollie:payment.edit"]), name), true, `a custom role with the single right: ${name}`);
    assert.equal(may(person("none", ["payment-mollie:payment.edit"]), name), false, `the right without the right to open the page: ${name}`);
  }
  // what a person without the right sees: one sentence, no card, no form, no field, no address of the code
  const denied = mk({ secrets: { mollieCode: TEST_KEY }, can: [] });
  const blocks = await panel(denied, { edit: "code" });
  assert.deepEqual(blocks, [{ type: "markdown", text: "Reserved to the administration. Ask the site owner." }]);
  assert.match((await def.adminActions.saveKey.run(denied, { mollieCode: TEST_KEY })).error, /Ask the site owner/);
  assert.match((await def.adminActions.testPayment.run(denied)).error, /Ask the site owner/);
  assert.equal(await denied.api.secrets.get("mollieCode"), TEST_KEY, "refused: nothing changed");
  assert.deepEqual(denied.calls.secrets.map((c) => c.op).filter((o) => o === "set"), []);
  const fresh = mk({ can: [] });
  assert.ok((await def.adminActions.saveKey.run(fresh, { mollieCode: TEST_KEY })).error); assert.equal(await fresh.api.secrets.has("mollieCode"), false);
  assert.deepEqual(fr.reserved, "Réservé à l'administration. Demandez à la personne qui gère le site.");
  // with the right everything is as before
  assert.ok(connection(await panel(mk({ can: ["payment.edit"] }))));
});

test("the baseline of known banners no longer lists the payment banner, and the texts are in both languages with the same variables", () => {
  const baseline = JSON.parse(fs.readFileSync(new URL("./banners-baseline.json", import.meta.url), "utf8"));
  assert.ok(!baseline.known.some((k) => k.startsWith("payment-mollie/")), "the banner is gone, its entry too");
  assert.ok(!Object.keys(baseline.justified).some((k) => k.startsWith("payment-mollie/")));
  assert.doesNotMatch(fs.readFileSync(path.join(MOL, "admin.mjs"), "utf8"), /type: "banner"/);
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(en[k]), vars(fr[k]), k);
  const src = fs.readFileSync(path.join(MOL, "admin.mjs"), "utf8");
  for (const m of src.matchAll(/\bctx\.t\(\s*"([A-Za-z0-9_]+)"/g)) assert.ok(m[1] in en, `${m[1]} missing`);
  for (const k of ["problem_no_key", "problem_bad_key", "problem_live_key"]) assert.ok(en[k] && fr[k], k);
  for (const k of ["readyTest", "step1", "step2", "siteOk"]) assert.ok(!(k in en), `${k} is gone`);
  for (const [k, v] of Object.entries(en)) if (/^(key|save|add|replace|edit|open|test)/.test(k) && !/Help|Example|Kept|Saved|Failed|Created|Only|Err/.test(k)) assert.ok(v.length <= 60 && !v.endsWith(":"), k);
  void pathToFileURL;
});
