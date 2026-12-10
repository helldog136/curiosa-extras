// "Not yet published" modules (catalogue/unpublished.json): left out of catalogue/index.json, showcase/index.json and the showcase bundle, but still in the repository.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { makeTempDir } from "./helpers/tmp.mjs";
import { readUnpublished, repoModuleIds } from "../scripts/unpublished.mjs";
import { readBeta } from "../scripts/beta.mjs";
import { checkShowcase } from "../scripts/showcase-check.mjs";
import { buildBundle } from "../scripts/showcase-bundle.mjs";

const repo = path.resolve(new URL("..", import.meta.url).pathname);
const IDS = ["alpha", "beta", "gamma"];

function fakeWebp(width, height = 800, bytes = 4000) {
  const b = Buffer.alloc(bytes);
  b.write("RIFF", 0, "ascii"); b.writeUInt32LE(bytes - 8, 4); b.write("WEBPVP8X", 8, "ascii"); b.writeUInt32LE(10, 16);
  const w = width - 1, h = height - 1;
  b[24] = w & 255; b[25] = (w >> 8) & 255; b[26] = (w >> 16) & 255; b[27] = h & 255; b[28] = (h >> 8) & 255; b[29] = (h >> 16) & 255;
  return b;
}
const body = (l) => l === "en"
  ? "## What it does\n\nShows a poll.\n\n- Vote in one click.\n\n## Why you will like it\n\n- It is quick.\n\n## Good to know\n\n- Nothing to set up.\n\n## Since version 1.0.0\n\nAvailable since version 1.0.0. Current version: 1.2.0.\n"
  : "## Ce que ça fait\n\nMontre un sondage.\n\n- Votez en un clic.\n\n## Pourquoi vous allez l'aimer\n\n- C'est rapide.\n\n## Bon à savoir\n\n- Rien à régler.\n\n## Depuis la version 1.0.0\n\nDisponible depuis la version 1.0.0. Version actuelle : 1.2.0.\n";

/** A tiny repository: three modules, each with a showcase entry, and the optional unpublished list. */
function tinyRepo(t, unpublished) {
  const root = makeTempDir("unpub-", { t });
  fs.cpSync(path.join(repo, "scripts"), path.join(root, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(repo, "package.json"), path.join(root, "package.json"));
  fs.mkdirSync(path.join(root, "catalogue")); fs.mkdirSync(path.join(root, "examples"));
  for (const id of IDS) {
    fs.mkdirSync(path.join(root, "modules", id), { recursive: true });
    fs.writeFileSync(path.join(root, "modules", id, "module.json"), JSON.stringify({ id, name: id, description: "d", version: "1.2.0", apiVersion: 2, author: "x", icon: "z" }));
    const dir = path.join(root, "showcase/modules", id);
    fs.mkdirSync(path.join(dir, "shots"), { recursive: true });
    fs.writeFileSync(path.join(dir, "entry.json"), JSON.stringify({ id, category: "content", tags: ["demo"], order: 10, title: { en: "Demo", fr: "Démo" }, summary: { en: "A demo module.", fr: "Un module de démonstration." }, pitch: { en: "A demo module.", fr: "Un module de démonstration." }, since: "1.0.0", moduleVersion: "1.2.0", requires: [], worksWith: [], status: "stable", sources: [`modules/${id}/module.json`], screenshots: [{ file: "a.webp", kind: "admin", alt: { en: "Admin page", fr: "Page d'administration" }, caption: { en: "In the admin.", fr: "Dans l'administration." } }] }));
    fs.writeFileSync(path.join(dir, "entry.en.md"), body("en").replace("## Good to know", "## Good to know")); fs.writeFileSync(path.join(dir, "entry.fr.md"), body("fr"));
    fs.writeFileSync(path.join(dir, "shots/a.webp"), fakeWebp(1280));
  }
  // the bodies show the screenshot
  for (const id of IDS) for (const [l, h] of [["en", "How it looks"], ["fr", "À quoi ça ressemble"]]) {
    const f = path.join(root, "showcase/modules", id, `entry.${l}.md`);
    fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(/## (Good to know|Bon à savoir)/, `## ${h}\n\n![Admin](shot:a.webp)\n\n## $1`));
  }
  fs.writeFileSync(path.join(root, "showcase/categories.json"), JSON.stringify([{ id: "content", name: { en: "Content", fr: "Contenu" }, blurb: { en: "Pages.", fr: "Pages." } }]));
  setList(root, unpublished);
  return root;
}
const setList = (root, list) => { const f = path.join(root, "catalogue/unpublished.json"); if (list === undefined) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, typeof list === "string" ? list : JSON.stringify(list)); };
const build = (root, ...a) => spawnSync(process.execPath, [path.join(root, "scripts/build-index.mjs"), ...a], { encoding: "utf8" });
const published = (root) => JSON.parse(fs.readFileSync(path.join(root, "catalogue/index.json"), "utf8")).modules.map((m) => m.id);
const showcased = (root) => { checkShowcase(root, { write: true }); return JSON.parse(fs.readFileSync(path.join(root, "showcase/index.json"), "utf8")).modules.map((m) => m.id); };

test("a listed module is absent from the index, the showcase index and the bundle; the others stay", (t) => {
  const root = tinyRepo(t, ["beta"]);
  const r = build(root);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 published module\(s\), 1 not yet published \(beta\)/);
  assert.deepEqual(published(root), ["alpha", "gamma"]);
  assert.equal(build(root, "--check").status, 0, "--check agrees with the filtered index");
  assert.deepEqual(showcased(root), ["alpha", "gamma"]);
  const res = checkShowcase(root);
  assert.deepEqual(res.problems, []);
  assert.deepEqual(res.unpublished, ["beta"]);
  assert.ok(res.entries.includes("beta"), "the entry is still checked");
  assert.ok(fs.existsSync(path.join(root, "showcase/modules/beta/entry.json")), "and still in the repository");
  const b = buildBundle(root, "9.9.9");
  assert.deepEqual(b.modules.map((m) => m.id), ["alpha", "gamma"]);
  assert.deepEqual(b.index.map((m) => m.id), ["alpha", "gamma"]);
});

test("removing a module from the list publishes it again; no list at all publishes everything", (t) => {
  const root = tinyRepo(t, ["beta"]);
  assert.equal(build(root).status, 0);
  setList(root, []);
  assert.equal(build(root, "--check").status, 1, "the committed index is now stale");
  assert.equal(build(root).status, 0);
  assert.deepEqual(published(root), IDS);
  assert.deepEqual(showcased(root), IDS);
  assert.deepEqual(buildBundle(root, "9.9.9").modules.map((m) => m.id), IDS);
  setList(root, undefined);
  assert.equal(build(root).status, 0);
  assert.deepEqual(published(root), IDS);
});

test("an id that is not a module of the repository is a clear error everywhere", (t) => {
  const root = tinyRepo(t, ["beta", "ghost"]);
  assert.throws(() => readUnpublished(root), /"ghost" but the repository has no module with that id/);
  const r = build(root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /"ghost"/);
  assert.equal(build(root, "--check").status, 1);
  assert.ok(checkShowcase(root).problems.some((p) => p.includes("ghost")));
  assert.throws(() => buildBundle(root, "9.9.9"), /ghost/);
});

test("a malformed list is refused", (t) => {
  const root = tinyRepo(t, ["alpha", "alpha"]);
  assert.throws(() => readUnpublished(root), /more than once/);
  setList(root, { alpha: true }); assert.throws(() => readUnpublished(root), /JSON list of module ids/);
  setList(root, "[not json"); assert.throws(() => readUnpublished(root), /not valid JSON/);
});

test("this repository: the list names real modules, none is in the published artefacts, every other module is", () => {
  const list = readUnpublished(repo);
  const all = repoModuleIds(repo);
  const beta = readBeta(repo);
  const index = JSON.parse(fs.readFileSync(path.join(repo, "catalogue/index.json"), "utf8")).modules.map((m) => m.id);
  const show = JSON.parse(fs.readFileSync(path.join(repo, "showcase/index.json"), "utf8")).modules.map((m) => m.id);
  for (const id of list) { assert.ok(all.includes(id)); assert.ok(!index.includes(id), `${id} is in the catalogue`); assert.ok(!show.includes(id), `${id} is in the showcase`); }
  assert.deepEqual([...index].sort(), all.filter((id) => !list.includes(id) && !beta.includes(id)).sort(), "a module in neither list stays published");
  for (const id of list) assert.ok(fs.existsSync(path.join(repo, "showcase/modules", id, "entry.json")), `${id}: its showcase entry stays in the repository`);
});

// A module ported "as it was" for a later redesign carries the marker [task A0] in the reason of each baseline entry it needs: the banners it shows without an action
// (tests/banners-baseline.json, "justified") and its line in NOT_PLACED (tests/places.test.mjs). Such a reason is a promise to redo the screen: the module must not
// be published (leave catalogue/unpublished.json) while one is left (review A0, point R-c).
const A0 = "[task A0]";
/** Module ids that still hold an A0 reason: from the banner baseline ("<module>/<file> <key>": reason) and from the NOT_PLACED source (`id: "reason"`). */
function a0Holders(bannerBaseline, placesSource) {
  const ids = new Set();
  for (const [key, reason] of Object.entries(bannerBaseline?.justified ?? {})) if (String(reason).includes(A0)) ids.add(key.split("/")[0]);
  const block = /const NOT_PLACED = \{([\s\S]*?)\n\};/.exec(placesSource)?.[1] ?? "";
  for (const m of block.matchAll(/(?:^|[\s,{])("?)([a-z][a-z0-9-]*)\1:\s*"((?:[^"\\]|\\.)*)"/g)) if (m[3].includes(A0)) ids.add(m[2]);
  return [...ids].sort();
}
test("a module with a [task A0] reason left in the banner baseline or in NOT_PLACED stays in catalogue/unpublished.json", () => {
  const banners = JSON.parse(fs.readFileSync(path.join(repo, "tests/banners-baseline.json"), "utf8"));
  const places = fs.readFileSync(path.join(repo, "tests/places.test.mjs"), "utf8");
  const holders = a0Holders(banners, places);
  // The shop and its Mollie payment module left catalogue/unpublished.json for catalogue/beta.json, and their NOT_PLACED reasons no longer carry the marker: no holder today. The check stays for the next module ported "as it was".
  const unpublished = readUnpublished(repo);
  for (const id of holders) assert.ok(unpublished.includes(id), `${id} still has a [task A0] reason in tests/banners-baseline.json or tests/places.test.mjs: redo the screen and remove the reason before it leaves catalogue/unpublished.json`);
  // The check itself, on made-up inputs: it names a module whose reason is still there, and ignores the others.
  const fakeBanners = { justified: { "alpha/admin.mjs saved": `${A0} ported`, "beta/admin.mjs saved": "kept on purpose" } };
  const fakePlaces = `const NOT_PLACED = {\n  gamma: "${A0} as ported", "delta-two": "content only: entries",\n};\nconst X = 1;`;
  assert.deepEqual(a0Holders(fakeBanners, fakePlaces), ["alpha", "gamma"]);
});
