// Carousel cards: the manifest, the 12 skin parts, the setting, the section of the editor, the locales and the words people read.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseManifest } from "@/core/modules/manifest";
import { PART_IDS, PROBES_HTML } from "../modules/blog-cards/probes.mjs";
import { endingFor } from "../modules/blog-cards/split.mjs";

const DIR = new URL("../modules/blog-cards/", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, DIR), "utf8"));
const manifest = read("module.json");
const en = read("locales/en.json"), fr = read("locales/fr.json");

/** The 12 parts, frozen with the owner: skins name them, so a name never changes. */
const PARTS = ["card", "page", "card-title", "card-text", "card-number", "card-rule", "card-ornament", "card-corner", "card-cover", "card-cta", "card-logo", "card-quote"];

/** Words that are code, not words of a person (R9), checked on every text a person can read. */
const FORBIDDEN = ["clé", "clés", "slug", "instance", "topic", "token", "jeton", "webhook", "eventsub", "route", "service", "identifiant", "payload", "api", "json", "cache", "hash", "sse", "oauth", "key", "keys", "identifier"];
const EXTENSION_WORDS = ["extension", "plugin", "add-on", "fonctionnalité", "feature"]; // R34: a piece installed from the catalogue is a "module"

function visibleTexts() {
  const out = [manifest.name, manifest.description, ...manifest.skin.parts.flatMap((p) => [p.name, p.description]),
    ...manifest.settings.flatMap((s) => [s.label, s.help, s.example]), ...manifest.entryPanels.flatMap((p) => [p.title, p.help])];
  return out.flatMap((t) => [t.en, t.fr]).concat(Object.values(en), Object.values(fr));
}

test("the manifest is valid for the core, with the right id, name and minimum core", () => {
  const parsed = parseManifest(manifest);
  assert.equal(parsed.ok, true, parsed.error);
  assert.equal(parsed.manifest.id, "blog-cards");
  assert.deepEqual(manifest.name, { en: "Carousel cards", fr: "Cartes de carrousel" });
  assert.equal(manifest.minCore, "0.59.0");
  assert.equal(manifest.page, true, "the page of the cards");
  assert.equal(manifest.basePath, "cartes");
  assert.deepEqual(manifest.permissions, ["admin", "pages"], "admin: the section in the editor of an article; pages: the page of the cards");
  assert.deepEqual(manifest.entryPanels.map((p) => [p.id, p.for]), [["cards", { module: "blog" }]]);
  assert.ok(manifest.entryPanels[0].help.fr.length <= 60 && manifest.entryPanels[0].help.en.length <= 60, "one short sentence that says what the section is for");
});

test("one setting, nothing to fill in: the sentence of the closing card, one line per language, empty = the original sentence", () => {
  assert.equal(manifest.settings.length, 1);
  const [s] = manifest.settings;
  assert.deepEqual([s.key, s.type, s.translatable, s.optional, s.default], ["closingText", "text", true, true, undefined]);
  for (const lang of ["fr", "en"]) {
    assert.ok(s.label[lang].length <= 60 && !s.label[lang].trim().endsWith(":"), s.label[lang]);
    assert.ok(s.help[lang].length <= 60, s.help[lang]);
    assert.match(s.help[lang], lang === "fr" ? /\[adresse\]/ : /\[address\]/, "the marker of the address is explained");
    assert.match(s.example[lang], lang === "fr" ? /\[adresse\]/ : /\[address\]/, "a concrete example uses it");
  }
});

test("the description promises nothing and has the same shape in both languages", () => {
  assert.equal(manifest.description.en, "Prepares, from a blog article, images ready for a carousel.");
  assert.equal(manifest.description.fr, "Prépare, à partir d'un article du blog, des images prêtes pour un carrousel.");
});

test("exactly the 12 frozen skin parts, in this order, each named and described in English and French", () => {
  assert.deepEqual(manifest.skin.parts.map((p) => p.id), PARTS.map((p) => `blog-cards.${p}`));
  assert.equal(manifest.skin.since, 1);
  for (const p of manifest.skin.parts) {
    for (const f of ["name", "description"]) { assert.ok(p[f].en && p[f].fr, `${p.id} ${f}`); assert.notEqual(p[f].en, p[f].fr, `${p.id} ${f} is translated`); }
    assert.ok(p.description.en.length <= 60 && p.description.fr.length <= 60, `${p.id}: a short description`);
    assert.deepEqual(p.tokens ?? [], [], "no token: the look comes from the style sheet of the skin");
  }
  assert.equal(new Set(PART_IDS).size, 12);
});

test("the probes of the code are the parts of the manifest, no more and no fewer", () => {
  assert.deepEqual([...PART_IDS], manifest.skin.parts.map((p) => p.id));
  const used = [...PROBES_HTML.matchAll(/data-skin-part="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(used, [...PART_IDS]);
  assert.ok(!/<script|style=|on\w+=/i.test(PROBES_HTML));
});

test("English and French locales have exactly the same keys and the same {variables}", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => (s.match(/\{[^}]+\}/g) ?? []).sort();
  for (const k of Object.keys(en)) { assert.equal(typeof en[k], "string"); assert.deepEqual(vars(en[k]), vars(fr[k]), k); }
});

test("the ending of a long article is the same text in the locales and in the splitter", () => {
  assert.equal(endingFor("en"), en["card.continued"]);
  assert.equal(endingFor("fr"), fr["card.continued"]);
});

test("no word of code in what people read, no capitals shouting, no exclamation mark, the word module not extension", () => {
  for (const text of visibleTexts()) {
    const lower = text.toLowerCase();
    for (const w of FORBIDDEN) assert.ok(!new RegExp(`(?<![\\p{L}\\p{N}])${w}(?![\\p{L}\\p{N}])`, "iu").test(lower), `"${w}" in: ${text}`);
    for (const w of EXTENSION_WORDS) assert.ok(!lower.includes(w), `"${w}" in: ${text}`);
    assert.ok(!text.includes("!"), text);
    assert.ok(!/\b[A-ZÀ-Ý]{4,}\b/.test(text.replace(/\bJPEG\b/g, "")), text); // JPEG: the name of a file format, always written in capitals
    assert.ok(!/veuillez/i.test(text), text);
  }
});

test("no private data and no real name in the module", () => {
  for (const f of fs.readdirSync(DIR)) {
    if (!/\.(mjs|json|md)$/.test(f)) continue;
    const text = fs.readFileSync(new URL(f, DIR), "utf8");
    assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text.replace(/noreply@\S+/g, "")), `${f}: no e-mail address`);
    assert.ok(!/https?:\/\/(?!example\.|openfontlicense\.org)/i.test(text), `${f}: no real address`);
  }
});
