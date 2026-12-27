// The "Presentation" of a module sheet in the French admin is README.md, and only README.md: the core reads that one file (no README.fr.md, no field of
// module.json) and shows it as it is, with its first sentence as the visible summary. A published module whose README.md is all English therefore shows an
// English "Presentation" to a French admin (T-156: Carousel cards). Every published module must have its French in README.md.
// tests/readme-fr-baseline.json lists the KNOWN gaps (a ratchet: it can only shrink). Translate a README, then remove its id from the list.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { readAtBase, settle } from "./helpers/baseRef.mjs";
import { FRENCH_MIN_SHARE, classifyBlock, englishShare, frenchShare, proseBlocks } from "./helpers/readmeLanguage.mjs";
import { readUnpublished } from "../scripts/unpublished.mjs";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const baselineFile = "tests/readme-fr-baseline.json";
const baseline = readJson(baselineFile);
/** Every module offered to someone: the stable catalogue and the beta one (a module "not yet published" is offered to nobody). */
const entries = [...readJson("catalogue/index.json").modules, ...readJson("catalogue/beta-index.json").modules];
const published = entries.map((m) => m.id).sort();
/** README.md of a module, where the catalogue says the module lives (`modules/<id>`, or `examples/<id>`). */
const readme = (id) => fs.readFileSync(path.join(root, entries.find((m) => m.id === id).subdir, "README.md"), "utf8");

test("the detector tells French from English, and both in turn", () => {
  const fr = "# Cartes\n\nPrépare, à partir d'un article du blog, des images prêtes pour un carrousel. Vous pouvez les télécharger dans le navigateur.\n\n- **Réglage** : la phrase de la carte finale, pour chaque langue du site.\n";
  const en = "# Cards\n\nPrepares, from an article of the blog, images ready for a carousel. You can download them in the browser.\n\n- **Setting**: the sentence of the closing card, for each language of the site.\n";
  assert.ok(frenchShare(fr).share > 0.9, "all French");
  assert.ok(frenchShare(en).share < 0.05, "all English");
  const both = frenchShare(`${fr}\n## English\n\n${en}`).share;
  assert.ok(both > 0.35 && both < 0.65, `both languages in turn: ${both}`);
  assert.ok(englishShare(`${fr}\n## English\n\n${en}`).share > 0.35);
  // a French sentence quoted in an English README, and code, do not make it French
  const quoted = `${en}\nThe default sentence is "Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse]" in French.\n\n\`\`\`\nle la les des une est pour vous votre dans avec sur\n\`\`\`\n`;
  assert.ok(frenchShare(quoted).share < FRENCH_MIN_SHARE);
  assert.equal(classifyBlock("Voir dans la page").french, false, "too short to tell");
  assert.deepEqual(proseBlocks("a\n\n```\nb\n```\n\nc `d` e"), ["a", "c   e"]);
});

test("the baseline lists published modules only, in order, without duplicates", () => {
  assert.ok(Array.isArray(baseline.noFrench));
  assert.deepEqual([...baseline.noFrench], [...new Set(baseline.noFrench)].sort(), "sorted, no duplicates");
  const unknown = baseline.noFrench.filter((id) => !published.includes(id));
  assert.deepEqual(unknown, [], "a module that is not published needs no entry (an unpublished module is offered to nobody)");
});

test("every published module has its French in README.md (the one file the core shows as the Presentation)", () => {
  const missing = [];
  for (const id of published) {
    if (baseline.noFrench.includes(id)) continue;
    const { share } = frenchShare(readme(id));
    if (share < FRENCH_MIN_SHARE) missing.push(`${id} (${Math.round(share * 100)} % of its README is French)`);
  }
  assert.deepEqual(missing, [], "write the French in modules/<id>/README.md, after or next to the English: a French admin reads that file as the Presentation, and its first sentence as the summary");
});

test("the baseline does not hide a README that is French now (remove it from the list)", () => {
  const stale = baseline.noFrench.filter((id) => published.includes(id) && frenchShare(readme(id)).share >= FRENCH_MIN_SHARE);
  assert.deepEqual(stale, [], `remove from ${baselineFile}`);
});

test("the baseline only shrinks", (t) => {
  const old = readAtBase(root, baselineFile, ["origin/dev", "origin/main"]);
  if (!settle(t, old, assert.fail, "README French baseline")) return;
  const before = new Set(JSON.parse(old.text).noFrench);
  assert.deepEqual(baseline.noFrench.filter((id) => !before.has(id)), [], `the list grew compared to ${old.ref}: translate the README instead`);
});

test("a module that was translated keeps BOTH languages, and the French comes first (the visible summary is its first sentence)", () => {
  for (const id of ["blog-cards", "business-card"]) {
    const text = readme(id);
    assert.ok(frenchShare(text).share >= 0.4, `${id}: French part`);
    assert.ok(englishShare(text).share >= 0.4, `${id}: English part kept, nothing lost`);
    const firstProse = proseBlocks(text).find((b) => !/^#/.test(b));
    assert.equal(classifyBlock(firstProse).french, true, `${id}: the first paragraph is French, so the summary of the sheet is French in the French admin`);
    assert.ok(Array.from(/^(.+?[.!?…])(?:\s|$)/u.exec(firstProse.replace(/\s+/g, " "))?.[1] ?? firstProse).length <= 160, `${id}: the first sentence fits the 160 characters of the summary the core shows (no cut)`);
    // the two halves tell the same: same headings count, same code names
    const [fr, en] = text.split(/^## English\s*$/m);
    assert.ok(en, `${id}: an "## English" section`);
    const headings = (s) => (s.match(/^#{2,4} /gm) ?? []).length;
    assert.equal(headings(fr), headings(en), `${id}: the same number of headings in both halves`);
    // names, files and paths only: a span with a space, a quote or an angle bracket holds words (`/cartes/<adresse de l'article>`) that differ between the languages
    const code = (s) => [...new Set((s.match(/`[^`\s<>"']+`/g) ?? []))].sort();
    const only = (a, b) => a.filter((x) => !b.includes(x));
    assert.deepEqual(only(code(en), code(fr)), [], `${id}: a name in code present in English and missing in French`);
    assert.deepEqual(only(code(fr), code(en)), [], `${id}: a name in code present in French and missing in English`);
  }
});

test("no module of the list is left that is not in the repository, and unpublished modules are ignored", () => {
  const unpublished = readUnpublished(root);
  for (const id of unpublished) assert.ok(!published.includes(id), `${id} is unpublished and must not be in the catalogue`);
});
