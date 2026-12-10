// Génère catalogue/index.json (le Catalogue de Curiosa le relit) à partir des module.json du dépôt.
//   node scripts/build-index.mjs            écrit le fichier
//   node scripts/build-index.mjs --check    échoue s'il n'est pas à jour (utilisé par la CI)
// Chaque entrée est ÉPINGLÉE sur l'étiquette de la version de ce dépôt (v<version de package.json>) : ce qu'un site installe depuis le Catalogue est exactement
// ce qui a été relu pour cette version, jamais une branche qui bouge. Publier une nouvelle version = monter package.json, régénérer l'index, étiqueter.
// REF force une autre référence (étiquette ou commit) ; REPO : adresse de ce dépôt.
import fs from "node:fs";
import path from "node:path";
import { readUnpublished } from "./unpublished.mjs";
import { readBeta } from "./beta.mjs";
import { entryTexts, optionalNeedsProblems, placesOf, previewIndex, previewProblems, serviceList } from "./rules.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const repo = process.env.REPO ?? "https://github.com/helldog136/curiosa-extras";
const version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
const ref = process.env.REF ?? `v${version}`;
if (!/^(v\d+\.\d+\.\d+|[0-9a-f]{7,40})$/.test(ref)) { console.error(`Référence « ${ref} » refusée : une étiquette vX.Y.Z ou un commit, jamais une branche.`); process.exit(1); }
// Name and description: the plain texts are ENGLISH (an older core shows them), `i18n` has every language (see entryTexts in scripts/rules.mjs). The index never flattens a text to one language.
const readLocales = (dir) => {
  const out = {};
  const localesDir = path.join(dir, "locales");
  if (fs.existsSync(localesDir)) for (const f of fs.readdirSync(localesDir)) if (f.endsWith(".json")) out[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(localesDir, f), "utf8"));
  return out;
};
// Places (core 0.31.0): the admin pages where the module puts its settings (`places: ["live.alerts", "live.rewards"]`), read from the manifest (placesOf in scripts/rules.mjs).
// The names, order and intros of those pages are in catalogue/places.json (the places vocabulary, read by the core with this index).
// Services offerts / requis : le cœur choisit et annonce un fournisseur AVANT de télécharger le module (« installe aussi… »). Clé `needs` pour ne pas
// la confondre avec `requires: { core }` (version minimale du cœur). Le manifeste du module fait toujours foi à l'installation.
// Fonction partagée avec release-check.mjs et les tests : scripts/rules.mjs (elle recopie aussi `requires[].optional`, seulement la valeur true).
const services = serviceList;
// A `social` block with `detect: false` (a network that is never guessed from a pasted address) stays in the module and is NOT copied here: a core older than that key would read it
// from the index and guess the network anyway.
let unpublished, beta;
try { unpublished = readUnpublished(root); beta = readBeta(root); } catch (e) { console.error(e.message); process.exit(1); }
const modules = [];
const betaModules = [];
const previewErrors = [];
for (const group of ["modules", "examples"]) {
  for (const id of fs.readdirSync(path.join(root, group)).sort()) {
    const m = JSON.parse(fs.readFileSync(path.join(root, group, id, "module.json"), "utf8"));
    // Visuels de la fiche (`previews`) : la déclaration est recopiée dans l'entrée (le cœur peut ainsi les annoncer sans télécharger le module) ; les images restent dans le dépôt.
    // Un visuel invalide ou absent fait échouer l'index (écriture comme --check) : mieux vaut le savoir ici que voir le cœur l'écarter en silence.
    // Not yet published (catalogue/unpublished.json): validated above, never written to the index.
    if (unpublished.includes(m.id)) continue;
    for (const p of previewProblems(m.previews, path.join(root, group, id))) previewErrors.push(`${m.id} : ${p}`);
    // In beta (catalogue/beta.json): never in index.json, which a current core reads as "stable"; the entry (same shape) goes to catalogue/beta-index.json.
    (beta.includes(m.id) ? betaModules : modules).push({ id: m.id, ...entryTexts(m, readLocales(path.join(root, group, id))), repo, subdir: `${group}/${id}`, ref, version: m.version, ...(m.platform ? { platform: m.platform } : {}), apiVersion: m.apiVersion, author: m.author, icon: m.icon, ...(m.provides?.length ? { provides: m.provides.map((p) => p.topic) } : {}), ...(m.social && m.social.detect !== false ? { social: m.social } : {}), ...(m.minCore ? { requires: { core: m.minCore } } : {}), ...(m.offers?.length ? { offers: services(m.offers, "version") } : {}), ...(m.requires?.length ? { needs: services(m.requires, "min") } : {}), ...(m.previews?.length ? { previews: previewIndex(m.previews) } : {}), ...(placesOf(m).length ? { places: placesOf(m) } : {}) });
  }
}
if (previewErrors.length) { console.error("Visuels de fiche (previews) :\n- " + previewErrors.join("\n- ")); process.exit(1); }
console.log(`${modules.length} published module(s), ${unpublished.length} not yet published${unpublished.length ? ` (${unpublished.join(", ")})` : ""}${beta.length ? `, ${beta.length} in beta (${beta.join(", ")}) kept out of index.json` : ""}.`);
const out = JSON.stringify({ version: 1, modules }, null, 2) + "\n";
const betaOut = JSON.stringify({ version: 1, modules: betaModules }, null, 2) + "\n";
const file = path.join(root, "catalogue/index.json");
const betaFile = path.join(root, "catalogue/beta-index.json");
if (process.argv.includes("--check")) {
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== out) { console.error("catalogue/index.json n'est pas à jour : lancez « node scripts/build-index.mjs »."); process.exit(1); }
  if (!fs.existsSync(betaFile) || fs.readFileSync(betaFile, "utf8") !== betaOut) { console.error("catalogue/beta-index.json n'est pas à jour : lancez « node scripts/build-index.mjs »."); process.exit(1); }
  // Règle explicite (en plus de l'égalité) : un besoin facultatif du manifeste (`requires[].optional: true`) est facultatif dans l'index, et rien d'autre ne l'est.
  const problems = optionalNeedsProblems([...modules, ...betaModules].map((m) => ({ id: m.id, requires: JSON.parse(fs.readFileSync(path.join(root, m.subdir, "module.json"), "utf8")).requires })), { modules: [...JSON.parse(fs.readFileSync(file, "utf8")).modules, ...JSON.parse(fs.readFileSync(betaFile, "utf8")).modules] });
  if (problems.length) { console.error("catalogue/index.json :\n- " + problems.join("\n- ")); process.exit(1); }
} else { fs.writeFileSync(file, out); fs.writeFileSync(betaFile, betaOut); }
