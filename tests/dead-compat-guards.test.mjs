// A module's `minCore` already guarantees every context member that the core introduced at or below that version:
// a core that is too old refuses to load the module, so a guard such as `typeof ctx.can === "function"` is dead code.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CTX_MEMBER_SINCE, compareCoreVersions, deadCompatGuards } from "../scripts/rules.mjs";
import { listModuleDirs } from "./helpers/moduleLoader.mjs";

const root = new URL("..", import.meta.url).pathname;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === "node_modules" ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
// The shop and payment modules are cleaned by their own chantier (same rule, same function): they leave this list when it lands, never join it.
const OWN_CHANTIER = (id) => id === "shop" || id.startsWith("shop-") || id.startsWith("payment-");

test("the table of introduction versions is well formed", () => {
  for (const [member, since] of Object.entries(CTX_MEMBER_SINCE)) {
    assert.match(member, /^ctx(\.[A-Za-z]+)+$/, member);
    assert.match(since, /^\d+\.\d+\.\d+$/, `${member} : ${since}`);
  }
  assert.ok(compareCoreVersions("0.10.0", "0.9.9") > 0 && compareCoreVersions("0.2.0", "v0.2.0") === 0);
});

test("a guard on a context member that minCore already guarantees is dead code", () => {
  const dead = [];
  for (const { dir, id } of listModuleDirs()) {
    if (OWN_CHANTIER(id)) continue;
    const { minCore } = JSON.parse(fs.readFileSync(path.join(root, dir, "module.json"), "utf8"));
    for (const file of walk(path.join(root, dir)).filter((f) => f.endsWith(".mjs")))
      for (const g of deadCompatGuards(fs.readFileSync(file, "utf8"), minCore)) dead.push(`${path.relative(root, file)}:${g.line} : ${g.member} (since ${g.since}, minCore ${minCore}) : ${g.text.slice(0, 100)}`);
  }
  assert.equal(dead.length, 0, `${dead.length} dead compatibility guard(s): the module requires a core that already has the member, call it directly.\n${dead.join("\n")}`);
});
