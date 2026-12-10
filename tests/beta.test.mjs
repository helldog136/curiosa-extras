// Beta modules (catalogue/beta.json): left out of catalogue/index.json, written to catalogue/beta-index.json, never also "not yet published", warnings in the showcase check.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { makeTempDir } from "./helpers/tmp.mjs";
import { readBeta } from "../scripts/beta.mjs";
import { moduleStates } from "../scripts/list-beta.mjs";
import { checkShowcase } from "../scripts/showcase-check.mjs";

const repo = path.resolve(new URL("..", import.meta.url).pathname);
const IDS = ["alpha", "beta-one", "gamma"];

function fakeWebp(width, height = 800, bytes = 4000) {
  const b = Buffer.alloc(bytes);
  b.write("RIFF", 0, "ascii"); b.writeUInt32LE(bytes - 8, 4); b.write("WEBPVP8X", 8, "ascii"); b.writeUInt32LE(10, 16);
  const w = width - 1, h = height - 1;
  b[24] = w & 255; b[25] = (w >> 8) & 255; b[26] = (w >> 16) & 255; b[27] = h & 255; b[28] = (h >> 8) & 255; b[29] = (h >> 16) & 255;
  return b;
}
const body = (l) => l === "en"
  ? "## What it does\n\nShows a poll.\n\n## Why you will like it\n\n- It is quick.\n\n## How it looks\n\n![Admin](shot:a.webp)\n\n## Good to know\n\n- Nothing to set up.\n\n## Since version 1.0.0\n\nAvailable since version 1.0.0. Current version: 1.2.0.\n"
  : "## Ce que ça fait\n\nMontre un sondage.\n\n## Pourquoi vous allez l'aimer\n\n- C'est rapide.\n\n## À quoi ça ressemble\n\n![Admin](shot:a.webp)\n\n## Bon à savoir\n\n- Rien à régler.\n\n## Depuis la version 1.0.0\n\nDisponible depuis la version 1.0.0. Version actuelle : 1.2.0.\n";

/** A tiny repository: three modules with showcase entries (statuses given by `status`), the optional beta and unpublished lists. */
function tinyRepo(t, { beta, unpublished, status = {} } = {}) {
  const root = makeTempDir("beta-", { t });
  fs.cpSync(path.join(repo, "scripts"), path.join(root, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(repo, "package.json"), path.join(root, "package.json"));
  fs.mkdirSync(path.join(root, "catalogue")); fs.mkdirSync(path.join(root, "examples"));
  for (const id of IDS) {
    fs.mkdirSync(path.join(root, "modules", id), { recursive: true });
    fs.writeFileSync(path.join(root, "modules", id, "module.json"), JSON.stringify({ id, name: id, description: "d", version: "1.2.0", apiVersion: 2, author: "x", icon: "z" }));
    const dir = path.join(root, "showcase/modules", id);
    fs.mkdirSync(path.join(dir, "shots"), { recursive: true });
    fs.writeFileSync(path.join(dir, "entry.json"), JSON.stringify({ id, category: "content", tags: ["demo"], order: 10, title: { en: "Demo", fr: "Démo" }, summary: { en: "A demo module.", fr: "Un module de démonstration." }, pitch: { en: "A demo module.", fr: "Un module de démonstration." }, since: "1.0.0", moduleVersion: "1.2.0", requires: [], worksWith: [], status: status[id] ?? "stable", sources: [`modules/${id}/module.json`], screenshots: [{ file: "a.webp", kind: "admin", alt: { en: "Admin page", fr: "Page d'administration" }, caption: { en: "In the admin.", fr: "Dans l'administration." } }] }));
    fs.writeFileSync(path.join(dir, "entry.en.md"), body("en")); fs.writeFileSync(path.join(dir, "entry.fr.md"), body("fr"));
    fs.writeFileSync(path.join(dir, "shots/a.webp"), fakeWebp(1280));
  }
  fs.writeFileSync(path.join(root, "showcase/categories.json"), JSON.stringify([{ id: "content", name: { en: "Content", fr: "Contenu" }, blurb: { en: "Pages.", fr: "Pages." } }]));
  setList(root, "beta", beta); setList(root, "unpublished", unpublished);
  return root;
}
const setList = (root, name, list) => { const f = path.join(root, `catalogue/${name}.json`); if (list === undefined) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, typeof list === "string" ? list : JSON.stringify(list)); };
const build = (root, ...a) => spawnSync(process.execPath, [path.join(root, "scripts/build-index.mjs"), ...a], { encoding: "utf8" });
const published = (root) => JSON.parse(fs.readFileSync(path.join(root, "catalogue/index.json"), "utf8")).modules.map((m) => m.id);

test("the real list exists and is valid", () => {
  assert.ok(fs.existsSync(path.join(repo, "catalogue/beta.json")));
  assert.ok(Array.isArray(readBeta(repo)));
});

test("format: not JSON, not a list, empty or non-string ids are clear errors", (t) => {
  const root = tinyRepo(t, { beta: "{" });
  assert.throws(() => readBeta(root), /catalogue\/beta\.json is not valid JSON/);
  setList(root, "beta", { a: 1 }); assert.throws(() => readBeta(root), /must be a JSON list of module ids/);
  setList(root, "beta", [""]); assert.throws(() => readBeta(root), /must be a JSON list of module ids/);
  setList(root, "beta", [3]); assert.throws(() => readBeta(root), /must be a JSON list of module ids/);
  setList(root, "beta", undefined); assert.deepEqual(readBeta(root), []);
});

test("an id that is not a module, and a duplicate, are errors", (t) => {
  const root = tinyRepo(t, { beta: ["ghost"] });
  assert.throws(() => readBeta(root), /"ghost" but the repository has no module with that id/);
  const r = build(root);
  assert.equal(r.status, 1); assert.match(r.stderr, /ghost/);
  setList(root, "beta", ["alpha", "alpha"]);
  assert.throws(() => readBeta(root), /lists alpha more than once/);
});

test("an id in both unpublished.json and beta.json is an error everywhere", (t) => {
  const root = tinyRepo(t, { beta: ["alpha"], unpublished: ["alpha"] });
  assert.throws(() => readBeta(root), /"alpha" is in both catalogue\/unpublished\.json and catalogue\/beta\.json/);
  const r = build(root);
  assert.equal(r.status, 1); assert.match(r.stderr, /never two at once/);
  assert.ok(checkShowcase(root).problems.some((p) => /never two at once/.test(p)));
});

test("an empty list leaves index.json exactly as with no list; a beta module is only in beta-index.json", (t) => {
  const root = tinyRepo(t, { beta: undefined });
  assert.equal(build(root).status, 0);
  const idx = () => fs.readFileSync(path.join(root, "catalogue/index.json"), "utf8");
  const without = idx();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, "catalogue/beta-index.json"), "utf8")), { version: 1, modules: [] });
  setList(root, "beta", []);
  assert.equal(build(root, "--check").status, 0, "an empty list changes nothing");
  assert.equal(idx(), without);
  setList(root, "beta", ["beta-one"]);
  assert.equal(build(root, "--check").status, 1, "both generated files are checked");
  const r = build(root);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 published module\(s\), 0 not yet published, 1 in beta \(beta-one\) kept out of index\.json/);
  assert.equal(build(root, "--check").status, 0);
  assert.deepEqual(published(root), ["alpha", "gamma"]);
  const beta = JSON.parse(fs.readFileSync(path.join(root, "catalogue/beta-index.json"), "utf8"));
  assert.equal(beta.version, 1);
  assert.deepEqual(beta.modules.map((m) => m.id), ["beta-one"]);
  const stable = JSON.parse(idx()).modules[0];
  assert.equal(beta.modules[0].ref, stable.ref, "same pinned ref as the other entries");
  assert.deepEqual(Object.keys(beta.modules[0]).sort(), Object.keys(stable).sort(), "same entry shape");
  fs.writeFileSync(path.join(root, "catalogue/beta-index.json"), "{}\n");
  assert.equal(build(root, "--check").status, 1, "a stale beta-index.json fails --check");
});

test("list-beta sorts modules into stable, beta and not yet published", (t) => {
  const root = tinyRepo(t, { beta: ["beta-one"], unpublished: ["gamma"] });
  assert.deepEqual(moduleStates(root), { stable: ["alpha"], beta: ["beta-one"], unpublished: ["gamma"] });
  const r = spawnSync(process.execPath, [path.join(root, "scripts/list-beta.mjs")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Stable \(1\): alpha\nBeta \(1\): beta-one\nNot yet published \(1\): gamma/);
});

test("showcase check warns, never fails, on beta mismatches", (t) => {
  const root = tinyRepo(t, { beta: ["alpha"], unpublished: ["gamma"], status: { "beta-one": "beta", gamma: "beta", alpha: "stable" } });
  checkShowcase(root, { write: true });
  const r = checkShowcase(root);
  assert.deepEqual(r.problems, []);
  assert.ok(r.warnings.some((w) => /^beta-one: showcase status is "beta" but .* neither/.test(w)), r.warnings.join("\n"));
  assert.ok(r.warnings.some((w) => /^alpha: listed in catalogue\/beta\.json but the showcase status is "stable"/.test(w)));
  assert.ok(!r.warnings.some((w) => w.startsWith("gamma:")), "a beta status on a not yet published module is fine");
});
