// The short label of every assistant action (`mcp[].label`, core after 0.62.0): the screens of assistant rights title each action with it, in plain words.
// Rules (docs/MODULES.md of the core, `label` row of the `mcp` table): English AND French, each text 1 to 40 characters, no colon, no underscore, never the action
// name itself; plain words (no code words); two actions of one module never share a label. An older core ignores the key.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/** The same limit as TOOL_LABEL_MAX of the core (src/core/services/mcp/toolLabels.ts). */
const LABEL_MAX = 40;
/** Code words a person should not read in a label (R9, R34 of docs/ERGONOMIE-ADMIN.md), English and French. */
const JARGON = [
  "api", "webhook", "slug", "instance", "token", "jeton", "payload", "json", "cache", "hash", "sse", "oauth", "eventsub", "endpoint", "route", "id",
  "key", "clé", "identifiant", "identifier", "plugin", "extension", "add-on", "fonctionnalité", "feature",
];
const JARGON_RE = new RegExp(`(^|[^\\p{L}\\p{N}])(${JARGON.join("|")})(?=$|[^\\p{L}\\p{N}])`, "iu");

/** Every manifest of the repository that declares assistant actions: the modules and the examples. */
function manifestsWithActions() {
  const out = [];
  for (const base of ["modules", "examples"]) {
    const dir = path.join(root, base);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name, "module.json");
      if (!fs.existsSync(file)) continue;
      const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
      if (Array.isArray(manifest.mcp) && manifest.mcp.length) out.push({ where: `${base}/${name}`, manifest });
    }
  }
  return out;
}

/** Why one text of a label cannot be used, or null. */
function labelTextProblem(text, actionName) {
  if (typeof text !== "string") return "is not a text";
  const s = text.trim();
  if (!s) return "is empty";
  if (s !== text) return "has spaces around it";
  if (s.length > LABEL_MAX) return `is longer than ${LABEL_MAX} characters`;
  if (s.includes(":")) return "contains a colon";
  if (s.includes("_")) return "contains an underscore (a code name)";
  const plain = (v) => v.toLowerCase().replace(/[_\s]+/g, " ").trim();
  if (plain(s) === plain(actionName)) return "is the action name itself";
  if (s.includes("!")) return "contains an exclamation mark";
  const jargon = JARGON_RE.exec(s);
  if (jargon) return `contains the code word « ${jargon[2]} »`;
  return null;
}

/** Every problem of the labels of one manifest (an empty list when all is well). */
function labelProblems(manifest) {
  const problems = [];
  const seen = { en: new Map(), fr: new Map() };
  for (const action of manifest.mcp ?? []) {
    const label = action?.label;
    if (label === null || typeof label !== "object" || Array.isArray(label)) { problems.push(`${action?.name}: no label { "en": "…", "fr": "…" }`); continue; }
    for (const lang of ["en", "fr"]) {
      const why = labelTextProblem(label[lang], action.name);
      if (why) { problems.push(`${action.name}: the ${lang} label ${why}`); continue; }
      const key = label[lang].toLowerCase();
      if (seen[lang].has(key)) problems.push(`${action.name}: the ${lang} label « ${label[lang]} » is also the label of ${seen[lang].get(key)}`);
      else seen[lang].set(key, action.name);
    }
  }
  return problems;
}

test("the label checker refuses what the core refuses, and what people should not read", () => {
  const one = (label, name = "scenes_list") => labelProblems({ mcp: [{ name, description: "x", label }] });
  assert.deepEqual(one({ en: "List the scenes", fr: "Voir les scènes" }), []);
  assert.equal(one(undefined).length, 1, "a missing label");
  assert.equal(one({ en: "List the scenes" }).length, 1, "the French text is missing");
  assert.equal(one({ en: "", fr: "Voir les scènes" }).length, 1, "an empty text");
  assert.equal(one({ en: "x".repeat(41), fr: "Voir les scènes" }).length, 1, "41 characters");
  assert.deepEqual(one({ en: "x".repeat(40), fr: "Voir les scènes" }), [], "40 characters");
  assert.equal(one({ en: "Scenes: list", fr: "Voir les scènes" }).length, 1, "a colon");
  assert.equal(one({ en: "scenes_list", fr: "Voir les scènes" }).length, 1, "an underscore");
  assert.equal(one({ en: "Scenes list", fr: "Voir les scènes" }).length, 1, "the action name in words");
  assert.equal(one({ en: "Read the API key", fr: "Voir les scènes" }).length, 1, "a code word");
  assert.equal(one({ en: "List the scenes", fr: "Lire la clé" }).length, 1, "a French code word");
  assert.deepEqual(one({ en: "Read the video", fr: "Lire la vidéo" }), [], "« video » is not « id »");
  const twice = labelProblems({ mcp: [{ name: "a_list", label: { en: "List", fr: "Voir" } }, { name: "b_list", label: { en: "list", fr: "Lire" } }] });
  assert.equal(twice.length, 1, "two actions of one module never share a label");
});

test("every assistant action of every module has a short label for people, in English and French", () => {
  const all = manifestsWithActions();
  assert.ok(all.length >= 30, "the modules with assistant actions are found");
  const problems = all.flatMap(({ where, manifest }) => labelProblems(manifest).map((p) => `${where}: ${p}`));
  assert.deepEqual(problems, [], "add \"label\": { \"en\": \"List the scenes\", \"fr\": \"Voir les scènes\" } to each action of « mcp » in module.json");
});
