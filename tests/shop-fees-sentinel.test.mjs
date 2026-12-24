// Shop (beta): the SENTINELS of the optional directory (« no rate, no customer data »).
//  1. With no directory configured: no card, no text, no network call, nothing written, the task answers at once.
//  2. The code of the lot holds no figure of any rule: no percentage, no currency amount, no number of 100 or more except a short list of structural bounds, no rate or
//     threshold given a value other than 0; and it never reads a customer's name, address, e-mail or phone.
//  3. The customer of a shop never reads anything of the directory: no visitor text, in either language, mentions the share, the directory or an introduction.
//  4. The words of the card are in the glossary BEFORE any text uses them; the texts follow the rules of the screens (R9, R10, R13, R29).
// The test values of the other files are invented and arbitrary (see tests/shop-fees.test.mjs); this file names no figure of any real rule.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { adminPageErgonomicsProblems } from "./helpers/connectionKit.mjs";
import { fakeDirectory, registered, shop, manifest, Dir, DAY, at } from "./helpers/feeWorld.mjs";

const DIR_URL = new URL("../modules/shop/", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, DIR_URL), "utf8");
const EN = JSON.parse(read("locales/en.json")), FR = JSON.parse(read("locales/fr.json"));
const LOT = ["feetime.mjs", "feepolicy.mjs", "fees.mjs", "feestore.mjs", "feedir.mjs", "feelines.mjs", "feeadmin.mjs"];
const FEE_KEYS = Object.keys(EN).filter((k) => k.startsWith("fee"));
const Index = (await import("../modules/shop/index.mjs")).default;
const Admin = await import("../modules/shop/admin.mjs");
const FA = await import("../modules/shop/feeadmin.mjs");

/** The code without comments, strings and regular expressions. */
function codeOf(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").replace(/`[^`]*`/g, "``").replace(/"[^"\n]*"/g, '""').replace(/'[^'\n]*'/g, '""').replace(/\/[^/\n ]+\/[gimsuy]*/g, "/re/");
}
const manager = (ctx) => { ctx.can = () => true; return ctx; };

test("sentinel 1: with no directory the shop shows nothing of it, calls nothing, writes nothing", async () => {
  const w = shop(null);
  manager(w.ctx);
  const blocks = await Admin.adminPanel(w.ctx, { query: {} });
  assert.equal(blocks.some((b) => b?.type === "connection" && b.id === "directory"), false);
  const shown = JSON.stringify(blocks);
  for (const k of FEE_KEYS) for (const text of [EN[k], FR[k]]) assert.equal(shown.includes(text.split("{")[0].trim()), false, `the text of "${k}" must not appear`);
  assert.deepEqual(await FA.blocks(w.ctx), []);
  assert.equal(await FA.previewText(w.ctx), null);
  assert.equal((await FA.actions.feeRefresh(w.ctx)).error !== undefined, true);
  const writesBefore = w.ctx.calls.writes.filter((x) => String(x.collection).startsWith("fee")).length;
  await Index.tasks.cleanup.run(w.ctx);
  assert.equal(w.ctx.calls.net.length, 0, "no network call");
  assert.equal(w.ctx.calls.writes.filter((x) => String(x.collection).startsWith("fee")).length, writesBefore, "nothing written by the directory");
  assert.equal(w.ctx.calls.writes.filter((x) => String(x.collection).startsWith("fee")).length, 0);
});

test("sentinel 1b: the card exists only for a person who can set the shop up, and says only the state", async () => {
  const d = fakeDirectory();
  const w = await registered(d);
  const NOW = at("2031-01-02T10:00:00Z");
  assert.deepEqual(await FA.blocks(w.ctx, {}, NOW), [], "a person without the right sees nothing");
  manager(w.ctx);
  const ok = await FA.blocks(w.ctx, {}, NOW + 1000);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].state, "configured");
  assert.equal(ok[0].summary.includes("2031"), true);
  const bad = await FA.blocks(w.ctx, {}, NOW + 9 * DAY);
  assert.equal(bad[0].state, "degraded");
  assert.match(bad[0].reason, /^Rule not checked since /);
  assert.equal(bad[0].primary.action, "feeRefresh");
  assert.equal(ok[0].edit.href, "?fee=edit");
  const win = await FA.blocks(w.ctx, { fee: "edit" }, NOW + 1000);
  assert.equal(win[0].type, "adminForm");
  for (const [state, blocks] of [["configured", ok], ["degraded", bad], ["configured", win]]) assert.deepEqual(adminPageErgonomicsProblems(blocks, { state }), [], state);
  // the rate is shown before a pairing, read from the signed rule (no figure written in the code)
  const line = await FA.previewText(w.ctx);
  assert.match(line, /^Curiosa share of [\d.,]+% above /);
  // « Check again »
  d.down = true;
  assert.equal((await FA.actions.feeRefresh(w.ctx)).error, EN.feeRefreshFailed);
  d.down = false;
  assert.equal((await FA.actions.feeRefresh(w.ctx)).ok, EN.feeRefreshed);
});

test("sentinel 2: the code of the lot holds no rate, no threshold, no amount and never reads a customer's details", () => {
  const STRUCTURAL = new Set(["100", "2000", "2999", "10000", "10000000000", "120", "1000000", "500", "5000", "128", "1024", "3600000", "256", "512", "8000", "4096"]);
  for (const f of LOT) {
    const raw = read(f), code = codeOf(raw);
    assert.equal(/\d\s*%/.test(code), false, `${f}: a percentage`);
    assert.equal(/[€£]|\$\s*\d|\d\s*\$/.test(code), false, `${f}: a currency sign`);
    assert.equal(/\d\.\d/.test(code), false, `${f}: a decimal figure`);
    const big = [...code.matchAll(/(?<![\w.])(\d[\d_]*)(?![\w])/g)].map((m) => m[1].replace(/_/g, "")).filter((n) => Number(n) >= 100);
    for (const n of big) assert.ok(STRUCTURAL.has(n), `${f}: the number ${n} is not a known structural bound`);
    assert.equal(/(rate|Rate|threshold|Threshold|Bp|Cents)\w*\s*[:=]\s*-?[1-9]/.test(code), false, `${f}: a rate or a threshold given a value in the code`);
    assert.equal(/\b(delivery|customer|customers|email|phone|address\s*:)\b/i.test(code), false, `${f}: reads a customer's details`);
  }
  // the lot is wired in only through its own door: the other shop files hold no figure and no text of it
  for (const f of ["index.mjs", "admin.mjs"]) assert.equal(/feeRate|rateBp|thresholdCents/.test(codeOf(read(f))), false, f);
});

test("sentinel 3: no visitor text, in either language, mentions the share, the directory or an introduction", () => {
  const words = /commission|part curiosa|curiosa share|annuaire|directory|mise en relation|introduc/i;
  const visitor = (lang, dict) => Object.entries(dict).filter(([k]) => !FEE_KEYS.includes(k));
  for (const [lang, dict] of [["en", EN], ["fr", FR]]) {
    for (const [k, text] of visitor(lang, dict)) assert.equal(words.test(String(text)), false, `${lang}.${k}: "${text}"`);
  }
  // the places a visitor reads that are not the language files: the manifest (privacy summary, description) and the source of the visitor-facing files
  const m = JSON.stringify([manifest.privacy, manifest.description, manifest.name]);
  assert.equal(words.test(m), false, "module.json (visitor-facing parts)");
  for (const f of ["public.mjs", "cart.mjs", "orders.mjs", "mail.mjs", "routes.mjs", "legal.mjs", "shipping.mjs", "payments.mjs", "refunds.mjs"]) {
    assert.equal(words.test(codeOf(read(f)) + (read(f).match(/"[^"\n]*"/g) ?? []).join(" ")), false, `${f}: a text that a visitor can read`);
  }
  // and the feeLines/feeStatements/directory collections are never read by a visitor-facing file
  for (const f of ["public.mjs", "cart.mjs", "orders.mjs", "mail.mjs", "routes.mjs"]) assert.equal(/fee(Lines|Statements|Policies|Intros|Bindings|Config)|feelines|feedir|feeadmin/.test(read(f)), false, f);
});

test("sentinel 4: the words are in the glossary first; the texts of the card follow the rules of the screens", () => {
  const glossary = read("GLOSSARY.md");
  for (const row of [["directory", "annuaire"], ["introduction", "mise en relation"], ["Curiosa share", "part Curiosa"]]) {
    assert.ok(glossary.includes(`| ${row[0]} | ${row[1]} |`), `glossary row ${row.join(" / ")}`);
  }
  assert.ok(FEE_KEYS.length >= 6);
  assert.deepEqual(Object.keys(FR).filter((k) => k.startsWith("fee")).sort(), FEE_KEYS.sort(), "the same keys in both languages");
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of FEE_KEYS) {
    assert.equal(vars(EN[k]), vars(FR[k]), `${k}: the same {variables}`);
    for (const text of [EN[k], FR[k]]) {
      assert.ok(text.length <= 60 || k.startsWith("feeErr") || k === "feePreview", `${k}: short`);
      assert.equal(/!|veuillez|please/i.test(text), false, `${k}: tone`);
      assert.equal(/\b(token|jeton|webhook|slug|payload|json|oauth|api|cache|hash|identifiant|instance|route|service)\b/i.test(text), false, `${k}: a word of the code`);
      assert.ok(text.split(/\s+/).length <= 20, `${k}: at most 20 words`);
    }
  }
  for (const k of ["feeTitle", "feeChecked", "feeStale", "feeCheckAgain"]) for (const text of [EN[k], FR[k]]) assert.equal(/:\s*$/.test(text) || text.includes(":"), false, `${k}: no colon in a label`);
});
