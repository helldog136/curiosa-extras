// Appearance by the skin (core 0.69.0): a colour written in the code of an overlay element instead of a token is reported by the module check `appearance.literal`
// (advice). This test turns the advice into a RATCHET: the number of such colours per element is frozen in tests/appearance-literals-baseline.json and can only go
// down (a new colour fails; a colour removed makes the test ask to lower the number). The five allowed cases (printing, frame of a picture or video, third-party
// brand mark, colours of data and artwork, neutral veil) are not counted. Needs a core that has the check; with an older core the test says so and stops.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const core = path.resolve(process.env.CURIOSA_DIR ?? process.cwd());
const root = path.resolve(process.env.CURIOSA_EXTRAS_DIR ?? path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const kit = await import(pathToFileURL(path.join(core, "testsupport/index.mjs")).href);
const rule = kit.REQUIREMENTS.find((r) => r.id === "appearance.literal");
const baselineFile = path.join(root, "tests/appearance-literals-baseline.json");
const baseline = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
const ids = fs.readdirSync(path.join(root, "modules")).filter((id) => {
  const f = path.join(root, "modules", id, "module.json");
  return fs.existsSync(f) && JSON.parse(fs.readFileSync(f, "utf8")).overlayElements?.length;
}).sort();

test("appearance.literal: the colours written in the code of the overlay elements only go down", { skip: rule ? false : "this core has no `appearance.literal` check (it comes with core 0.69.0): nothing to count" , timeout: 300000 }, async () => {
  const found = {};
  for (const id of ids) {
    const m = await kit.loadModuleDir(path.join(root, "modules", id));
    const res = await rule.run(m);
    for (const line of Array.isArray(res) ? res : []) {
      const hit = /^element "([^"]+)": (\d+) colours?/.exec(line);
      if (hit) found[`${id} ${hit[1]}`] = Number(hit[2]);
    }
  }
  const more = Object.entries(found).filter(([k, n]) => n > (baseline[k] ?? 0)).map(([k, n]) => `${k}: ${n} (frozen at ${baseline[k] ?? 0})`);
  const fewer = Object.entries(baseline).filter(([k, n]) => (found[k] ?? 0) < n).map(([k, n]) => `${k}: ${found[k] ?? 0} (frozen at ${n})`);
  assert.deepEqual(more, [], "a colour written in the code instead of a token: read var(--ov-accent, …), var(--ov-danger), var(--ov-warn), var(--ov-muted)… (docs/OVERLAY-SKINS.md \"Base tokens\")");
  assert.deepEqual(fewer, [], "fewer colours than frozen: lower the number (or remove the line) in tests/appearance-literals-baseline.json");
});
