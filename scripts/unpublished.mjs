// "Not yet published" modules: ids listed in catalogue/unpublished.json stay in the repository (modules/, showcase/modules/) and keep their tests,
// but the published artefacts (catalogue/index.json, showcase/index.json, the showcase bundle) do not offer them. See CONTRIBUTING.md.
import fs from "node:fs";
import path from "node:path";

export const UNPUBLISHED_FILE = "catalogue/unpublished.json";

/** Ids of every module of the repository (modules/ and examples/ with a module.json). */
export function repoModuleIds(root) {
  const ids = [];
  for (const group of ["modules", "examples"]) {
    const dir = path.join(root, group);
    if (fs.existsSync(dir)) for (const id of fs.readdirSync(dir)) if (fs.existsSync(path.join(dir, id, "module.json"))) ids.push(JSON.parse(fs.readFileSync(path.join(dir, id, "module.json"), "utf8")).id);
  }
  return ids;
}

/** The validated list: an array of unique ids, each one a module of the repository. Throws a clear error otherwise. */
export function readUnpublished(root) {
  const file = path.join(root, UNPUBLISHED_FILE);
  if (!fs.existsSync(file)) return [];
  let list;
  try { list = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${UNPUBLISHED_FILE} is not valid JSON (${e.message})`); }
  if (!Array.isArray(list) || list.some((x) => typeof x !== "string" || !x)) throw new Error(`${UNPUBLISHED_FILE} must be a JSON list of module ids, for example ["my-module"]`);
  const dup = list.filter((x, i) => list.indexOf(x) !== i);
  if (dup.length) throw new Error(`${UNPUBLISHED_FILE} lists ${[...new Set(dup)].join(", ")} more than once`);
  const known = repoModuleIds(root);
  const unknown = list.filter((x) => !known.includes(x));
  if (unknown.length) throw new Error(`${UNPUBLISHED_FILE} lists "${unknown.join('", "')}" but the repository has no module with that id (modules/ and examples/ have: ${known.sort().join(", ")})`);
  return list;
}
