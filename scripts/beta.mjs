// Beta modules: ids listed in catalogue/beta.json are still offered in catalogue/index.json, exactly like a stable module.
// The marker is this separate file, published with the repository: index.json keeps its format (the core reads it as is and ignores unknown keys).
// A module is stable, in beta or not yet published, never two at once. See CONTRIBUTING.md.
import fs from "node:fs";
import path from "node:path";
import { readUnpublished, repoModuleIds } from "./unpublished.mjs";

export const BETA_FILE = "catalogue/beta.json";

/** The validated list: an array of unique ids, each one a module of the repository and none of them in catalogue/unpublished.json. Throws a clear error otherwise. */
export function readBeta(root) {
  const file = path.join(root, BETA_FILE);
  if (!fs.existsSync(file)) return [];
  let list;
  try { list = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${BETA_FILE} is not valid JSON (${e.message})`); }
  if (!Array.isArray(list) || list.some((x) => typeof x !== "string" || !x)) throw new Error(`${BETA_FILE} must be a JSON list of module ids, for example ["my-module"]`);
  const dup = list.filter((x, i) => list.indexOf(x) !== i);
  if (dup.length) throw new Error(`${BETA_FILE} lists ${[...new Set(dup)].join(", ")} more than once`);
  const known = repoModuleIds(root);
  const unknown = list.filter((x) => !known.includes(x));
  if (unknown.length) throw new Error(`${BETA_FILE} lists "${unknown.join('", "')}" but the repository has no module with that id (modules/ and examples/ have: ${known.sort().join(", ")})`);
  const both = list.filter((x) => readUnpublished(root).includes(x));
  if (both.length) throw new Error(`"${both.join('", "')}" is in both catalogue/unpublished.json and ${BETA_FILE}: a module is stable, in beta or not yet published, never two at once`);
  return list;
}
