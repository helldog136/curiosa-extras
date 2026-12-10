#!/usr/bin/env node
// Lists the modules of the repository by state: stable, in beta (catalogue/beta.json), not yet published (catalogue/unpublished.json).
//   node scripts/list-beta.mjs
import path from "node:path";
import { readBeta } from "./beta.mjs";
import { readUnpublished, repoModuleIds } from "./unpublished.mjs";

/** @returns {{ stable: string[], beta: string[], unpublished: string[] }} sorted ids */
export function moduleStates(root) {
  const beta = readBeta(root), unpublished = readUnpublished(root);
  const stable = repoModuleIds(root).filter((id) => !beta.includes(id) && !unpublished.includes(id));
  return { stable: stable.sort(), beta: [...beta].sort(), unpublished: [...unpublished].sort() };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  let s;
  try { s = moduleStates(root); } catch (e) { console.error(e.message); process.exit(1); }
  for (const [label, ids] of [["Stable", s.stable], ["Beta", s.beta], ["Not yet published", s.unpublished]]) console.log(`${label} (${ids.length}): ${ids.length ? ids.join(", ") : "none"}`);
}
