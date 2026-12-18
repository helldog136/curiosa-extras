// What declaring `mcp[].right` changes for the AI accesses that belong to a person (core 0.46.0, "personal" accesses), over the whole catalogue.
//   node scripts/mcp-rights-snapshot.mjs                    compares the working tree with origin/dev
//   node scripts/mcp-rights-snapshot.mjs --base v1.130.0    compares with another reference (tag or commit)
//   node scripts/mcp-rights-snapshot.mjs --json             the same, as JSON
// Read only: it reads module.json files (now, and at the reference through `git show`) and prints a report. Nothing is written.
//
// The rule it replays (core, src/core/services/mcp/ownerCeiling.ts and access.ts):
//   - a module tool WITHOUT `right` is hidden from every NEW personal access (fail closed); a legacy access ("coarse") sees it under the admin tier;
//   - a tool WITH `right` is visible when the owner holds that right; it is then callable when the access is granted it: an explicit grant, else the module default
//     (`default`, or: read yes, write no, destructive never; toolGrantedByDefault in mcpProvider.ts);
//   - a personal KEY that its owner gave full powers ("keyPowers") gets every visible tool, writes included, without any grant.
// So a tool that gains `right` becomes callable at once, for a new personal access whose owner holds the right, only if it is granted by default. The report lists those
// first: they are the ones nobody has to tick. It also lists the tools whose default was turned off (independent accesses that relied on the default lose them).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/** The default of a tool, exactly as the core computes it (toolGrantedByDefault). */
export const grantedByDefault = (t) => (t.destructive ? false : (t.default ?? t.readOnly === true));

const manifestNow = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const manifestAt = (ref, rel) => {
  try { return JSON.parse(execFileSync("git", ["show", `${ref}:${rel}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); } catch { return null; }
};

/** One row per tool of every module and example that has `mcp` now (a tool that exists only at the reference is ignored: it is gone). */
export function snapshot(ref) {
  const rows = [];
  for (const group of ["modules", "examples"]) {
    for (const id of fs.readdirSync(path.join(root, group)).sort()) {
      const rel = `${group}/${id}/module.json`;
      if (!fs.existsSync(path.join(root, rel))) continue;
      const now = manifestNow(rel);
      if (!Array.isArray(now.mcp) || now.mcp.length === 0) continue;
      const before = manifestAt(ref, rel);
      for (const t of now.mcp) {
        const old = before?.mcp?.find((x) => x.name === t.name) ?? null;
        rows.push({
          module: id, tool: t.name, kind: t.readOnly ? "read" : t.destructive ? "destructive" : "write",
          rightBefore: old?.right ?? null, rightAfter: t.right ?? null,
          defaultBefore: old ? grantedByDefault(old) : null, defaultAfter: grantedByDefault(t),
          newTool: old === null,
          category: t.category ?? now.mcpCategory ?? null,
        });
      }
    }
  }
  return rows;
}

function main() {
const argv = process.argv.slice(2);
const base = argv.includes("--base") ? argv[argv.indexOf("--base") + 1] : "origin/dev";
const asJson = argv.includes("--json");
const rows = snapshot(base);
const newlyVisible = rows.filter((r) => r.rightBefore === null && r.rightAfter !== null);
const groups = {
  readsOpenAtOnce: newlyVisible.filter((r) => r.kind === "read" && r.defaultAfter),
  readsNotByDefault: newlyVisible.filter((r) => r.kind === "read" && !r.defaultAfter),
  writes: newlyVisible.filter((r) => r.kind === "write"),
  destructive: newlyVisible.filter((r) => r.kind === "destructive"),
};
const narrowed = rows.filter((r) => r.defaultBefore === true && r.defaultAfter === false);
const stillHidden = rows.filter((r) => r.rightAfter === null);

if (asJson) {
  console.log(JSON.stringify({ base, tools: rows.length, newlyVisible: newlyVisible.length, ...Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.map((r) => `${r.module}.${r.tool}`)])), narrowed: narrowed.map((r) => `${r.module}.${r.tool}`), stillHidden: stillHidden.map((r) => `${r.module}.${r.tool}`) }, null, 2));
} else {
  const list = (rs) => (rs.length ? rs.map((r) => `- \`${r.module}\` ${r.tool} (right \`${r.rightAfter}\`)`).join("\n") : "- none");
  const modules = new Set(newlyVisible.map((r) => r.module));
  console.log(`# AI accesses of a person: what declaring \`right\` changes (base ${base})

${rows.length} tools in ${new Set(rows.map((r) => r.module)).size} modules. ${newlyVisible.length} tools of ${modules.size} modules were hidden from new personal accesses and become visible to an access whose owner holds the declared right. ${stillHidden.length} tools still declare no right.

| Newly visible | Count | Callable without anyone ticking it |
|---|---|---|
| Reads granted by default | ${groups.readsOpenAtOnce.length} | yes |
| Reads not granted by default (people data, sensitive) | ${groups.readsNotByDefault.length} | no: an explicit grant, or a personal key with full powers |
| Writes | ${groups.writes.length} | no: an explicit grant, or a personal key with full powers |
| Destructive | ${groups.destructive.length} | no: an explicit grant, or a personal key with full powers |

Default turned off (an independent access that relied on the default loses the tool; an explicit grant is kept): ${narrowed.length}.

## Reads granted by default (callable at once)
${list(groups.readsOpenAtOnce)}

## Reads not granted by default
${list(groups.readsNotByDefault)}

## Writes
${list(groups.writes)}

## Destructive
${list(groups.destructive)}

## Default turned off
${list(narrowed)}
`);
}
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
