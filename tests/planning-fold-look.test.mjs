// Planning 2.11.0: density, showRelative and showCovers are advanced settings (hidden in the simple admin). Same keys, same defaults, same reading.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dir = new URL("../modules/planning/", import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL("module.json", dir), "utf8"));
const { normalizeOptions, DEFAULTS } = await import("../modules/planning/appearances/options.mjs");
const byKey = Object.fromEntries(manifest.settings.map((s) => [s.key, s]));

test("2.11.0: the three look settings are advanced, with the same keys, defaults, group and tab", () => {
  assert.equal(manifest.version, "2.11.0");
  assert.deepEqual([byKey.density.default, byKey.showRelative.default, byKey.showCovers.default], ["comfortable", true, true]);
  for (const k of ["density", "showRelative", "showCovers"]) assert.deepEqual([byKey[k].advanced, byKey[k].rare, byKey[k].group, byKey[k].tab], [true, undefined, "appearance", "look"], k);
  assert.equal(byKey.appearance.advanced, undefined, "the look choice itself stays visible");
  assert.equal(byKey.showPartnerPhotos.advanced, true);
});

test("identity: nothing saved reads as before (comfortable, relative day, covers); values saved before still win", () => {
  const read = (saved) => normalizeOptions((k) => saved[k]);
  assert.deepEqual([DEFAULTS.density, DEFAULTS.showRelative, DEFAULTS.showCovers], ["comfortable", true, true]);
  const none = read({});
  assert.deepEqual([none.density, none.relative, none.covers], ["comfortable", true, true]);
  const saved = read({ density: "compact", showRelative: false, showCovers: false });
  assert.deepEqual([saved.density, saved.relative, saved.covers], ["compact", false, false]);
});
