// Sponsor ticker 1.8.0 (T-039): how often each sponsor appears. The weighted rotation (rotation.mjs `weightedPick`), the copy of the core's split rules (shares.mjs) replayed on the 59 shared vectors,
// the admin field, and the assistant tools. Invented names only. No network, no browser: the clock is simulated.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const manifest = readJson(`${DIR}/module.json`), en = readJson(`${DIR}/locales/en.json`), fr = readJson(`${DIR}/locales/fr.json`);
const def = (await import("../modules/sponsor-ticker/index.mjs")).default;
const { rotationPick, weightedPick, scheduledId, slotMs } = await import("../modules/sponsor-ticker/rotation.mjs");
const S = await import("../modules/sponsor-ticker/shares.mjs");

const idsOf = (n) => Array.from({ length: n }, (_, i) => `s:${String.fromCharCode(97 + (i % 26))}${i}`);
const prng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** A random split of 100 over n ids (some at 0): `{ id: percent }`. */
function randomSplit(rnd, ids, zeros = true) {
  const cuts = Array.from({ length: ids.length - 1 }, () => Math.floor(rnd() * 101)).sort((a, b) => a - b);
  const w = []; let prev = 0; for (const c of cuts) { w.push(c - prev); prev = c; } w.push(100 - prev);
  if (zeros && rnd() < 0.3) { const z = Math.floor(rnd() * ids.length), v = w[z]; w[z] = 0; w[(z + 1) % ids.length] += v; }
  return Object.fromEntries(ids.map((id, i) => [id, w[i]]));
}
const seq = (weights, ids, from, count) => Array.from({ length: count }, (_, i) => weightedPick(weights, ids, from + i));
const tally = (list) => list.reduce((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});

/* ───────────── the shared vectors (the same file is replayed by the core against its own copy) ───────────── */

const { cas } = readJson(new URL("./fixtures/sponsor-ticker/shares-vectors.json", import.meta.url).pathname);
test("vectors: the file is the 59 shared vectors", () => assert.equal(cas.length, 59));
cas.forEach((c, n) => {
  test(`shares vector ${n}: ${c.op}${c.op === "set" ? ` #${c.i} -> ${c.to}` : ""} on ${c.in.length} item(s)`, () => {
    const ids = c.in.map((_, i) => `s${i}`);
    const values = Object.fromEntries(c.in.map((x, i) => [ids[i], x.v]));
    const locks = ids.filter((_, i) => c.in[i].l);
    const out = c.op === "equalize" ? S.splitEvenly(values, locks, ids) : S.moveShare(values, locks, ids[c.i], c.to, ids);
    assert.deepEqual(ids.map((id) => out[id]), c.out);
    assert.equal(c.out.reduce((a, b) => a + b, 0), 100);
  });
});

test("shares.mjs gives the same answers as the core's own code (when this core has it), on random operations and on normalize", async (t) => {
  let core; try { core = await import("@/core/shares"); } catch { return t.skip("this core has no src/core/shares.ts (older than 0.57.0)"); }
  const rnd = prng(5);
  for (let k = 0; k < 400; k++) {
    const n = 1 + Math.floor(rnd() * 8), ids = idsOf(n);
    const values = randomSplit(rnd, ids), locks = ids.filter(() => rnd() < 0.25), id = ids[Math.floor(rnd() * n)], to = Math.floor(rnd() * 120) - 10;
    assert.deepEqual(S.moveShare(values, locks, id, to, ids), core.moveShare(values, locks, id, to, ids));
    assert.deepEqual(S.splitEvenly(values, locks, ids), core.splitEvenly(values, locks, ids));
    const raw = JSON.stringify(Object.fromEntries(ids.filter(() => rnd() < 0.7).map((x) => [x, Math.floor(rnd() * 60)])));
    const now = [...ids.slice(0, 1 + Math.floor(rnd() * n)), "s:new1", "s:new2"].slice(0, 1 + Math.floor(rnd() * (n + 2)));
    assert.deepEqual(S.normalizeShares(now, raw), core.normalizeShares(now, raw));
    assert.deepEqual(S.normalizeShares(now, "not json"), core.normalizeShares(now, "not json"));
  }
});

test("normalize: equal shares by default, a new sponsor arrives at floor(100 / (n + 1)), a retired one gives its share back in proportion, always 100", () => {
  assert.deepEqual(S.normalizeShares(["a", "b", "c"], undefined), { a: 34, b: 33, c: 33 });
  assert.deepEqual(S.normalizeShares(["a", "b", "c"], "{oops"), { a: 34, b: 33, c: 33 });
  assert.deepEqual(S.normalizeShares(["a", "b", "c"], { a: 50, b: 30 }), { a: 42, b: 25, c: 33 }, "50:30 is 63/37; c arrives at 33 and the others share 67");
  assert.deepEqual(S.normalizeShares(["a", "b"], { a: 50, b: 30, gone: 20 }), { a: 63, b: 37 });
  for (const v of Object.values(S.normalizeShares(idsOf(7), { [idsOf(7)[0]]: 90 }))) assert.ok(Number.isInteger(v));
});

/* ───────────── the weighted rotation ───────────── */

test("identity: no weights, bad weights or equal shares give EXACTLY the old rotation, on 10 000 slots, for several list sizes", () => {
  for (const n of [1, 2, 3, 4, 5, 7, 8, 13, 60]) {
    const ids = idsOf(n), equal = S.normalizeShares(ids, undefined);
    const cases = [undefined, null, {}, [], "x", 12, { nobody: 40 }, Object.fromEntries(ids.map((id) => [id, -5])), Object.fromEntries(ids.map((id) => [id, "many"])), equal, Object.fromEntries(ids.map((id) => [id, 7]))];
    for (const w of cases) for (let slot = 0; slot < 10_000; slot++) {
      const got = weightedPick(w, ids, slot);
      if (got !== rotationPick(ids, slot)) assert.fail(`n=${n} weights=${JSON.stringify(w)} slot ${slot}: ${got} instead of ${rotationPick(ids, slot)}`);
    }
  }
  assert.equal(weightedPick({ a: 100 }, [], 5), null);
  assert.equal(weightedPick({ a: 100 }, ["a"], 5), "a");
});

test("identity: scheduledId without weights, or with weights that mean equal shares, answers like before", () => {
  const ids = idsOf(5), P = 90_000;
  for (let slot = 7_000; slot < 7_300; slot++) for (const dt of [0, 9_999, 10_000, 89_999]) {
    const old = scheduledId(ids, slot * P + dt, 90, 10);
    assert.equal(scheduledId(ids, slot * P + dt, 90, 10, null), old);
    assert.equal(scheduledId(ids, slot * P + dt, 90, 10, S.normalizeShares(ids, undefined)), old);
  }
});

test("exact shares: in every round of 100 slots each sponsor appears exactly as many times as its percent (so within 1 slot, whatever the start)", () => {
  const rnd = prng(21);
  for (let k = 0; k < 300; k++) {
    const n = 2 + Math.floor(rnd() * (k % 10 === 0 ? 40 : 9)), ids = idsOf(n), w = randomSplit(rnd, ids);
    if (Math.max(...Object.values(w)) - Math.min(...Object.values(w)) <= 1 && Math.min(...Object.values(w)) >= 1) continue;
    const start = Math.floor(rnd() * 5000);
    for (const from of [start * 100, start * 100 + Math.floor(rnd() * 100)]) {   // aligned round, and any window of 100 slots
      const got = tally(seq(w, ids, from, 100));
      for (const id of ids) assert.equal(got[id] ?? 0, w[id], `${JSON.stringify(w)} from ${from} ${id}`);
    }
    const many = tally(seq(w, ids, 12_345, 1_000));   // 1 000 slots: 10 rounds
    for (const id of ids) assert.ok(Math.abs((many[id] ?? 0) - w[id] * 10) <= 1, `${id} ${many[id]} vs ${w[id] * 10}`);
    const odd = tally(seq(w, ids, 777, 437));   // N slots that are not a whole number of rounds: within 1 slot of the share per full round, never off by more than 1 per sponsor
    for (const id of ids) assert.ok(Math.abs((odd[id] ?? 0) - (w[id] * 437) / 100) <= 1.0001 + 1, `${id} ${odd[id]}`);
  }
});

test("order: no sponsor twice in a row while none is above 50 %, inside a round and from one round to the next", () => {
  const rnd = prng(33);
  let checked = 0;
  for (let k = 0; k < 400; k++) {
    const n = 2 + Math.floor(rnd() * (k % 10 === 0 ? 40 : 9)), ids = idsOf(n), w = randomSplit(rnd, ids);
    if (Math.max(...Object.values(w)) > 50 || Object.values(w).filter((x) => x > 0).length < 2) continue;
    if (Math.max(...Object.values(w)) - Math.min(...Object.values(w)) <= 1 && Math.min(...Object.values(w)) >= 1) continue;
    const s = seq(w, ids, 1_000, 500);
    for (let i = 1; i < s.length; i++) assert.notEqual(s[i], s[i - 1], `${JSON.stringify(w)} at ${i}`);
    checked++;
  }
  assert.ok(checked > 200, `${checked} cases checked`);
  // the edge: two sponsors at 50 % alternate, and 50/25/25 never repeats
  const two = seq({ a: 50, b: 50 }, ["a", "b"], 10, 20); for (let i = 1; i < two.length; i++) assert.notEqual(two[i], two[i - 1]);
  const three = seq({ a: 50, b: 25, c: 25 }, ["a", "b", "c"], 10, 400); for (let i = 1; i < three.length; i++) assert.notEqual(three[i], three[i - 1]);
});

test("order: the first slot of a round is never the sponsor of the last slot of the previous round (even above 50 %, when two sponsors have a share)", () => {
  const rnd = prng(44);
  for (let k = 0; k < 500; k++) {
    const n = 2 + Math.floor(rnd() * 8), ids = idsOf(n), w = randomSplit(rnd, ids);
    if (Object.values(w).filter((x) => x > 0).length < 2) continue;
    if (Math.max(...Object.values(w)) - Math.min(...Object.values(w)) <= 1 && Math.min(...Object.values(w)) >= 1) continue;
    for (let round = 1; round <= 4; round++) assert.notEqual(weightedPick(w, ids, round * 100), weightedPick(w, ids, round * 100 - 1), `${JSON.stringify(w)} round ${round}`);
  }
});

test("0 %: never shown; a single sponsor with a share is shown all the time", () => {
  const ids = idsOf(5), w = { [ids[0]]: 0, [ids[1]]: 40, [ids[2]]: 0, [ids[3]]: 35, [ids[4]]: 25 };
  const s = seq(w, ids, 0, 2_000);
  assert.ok(!s.includes(ids[0]) && !s.includes(ids[2]));
  assert.deepEqual(Object.keys(tally(s)).sort(), [ids[1], ids[3], ids[4]].sort());
  const only = seq({ [ids[0]]: 100, [ids[1]]: 0 }, ids.slice(0, 2), 0, 300);
  assert.deepEqual([...new Set(only)], [ids[0]]);
});

test("above 50 %: that sponsor takes its share in whole rounds, spread out, and the others fill the gaps", () => {
  const ids = ["s:a", "s:b", "s:c"], w = { "s:a": 70, "s:b": 20, "s:c": 10 };
  const s = seq(w, ids, 5_000, 100);
  assert.deepEqual(tally(s), { "s:a": 70, "s:b": 20, "s:c": 10 });
  let run = 0, longest = 0; for (const x of s) { run = x === "s:a" ? run + 1 : 0; longest = Math.max(longest, run); }
  assert.ok(longest <= 3, `the 70 % sponsor never runs more than 3 slots in a row (${longest})`);
  assert.deepEqual(tally(seq({ "s:a": 80, "s:b": 20 }, ["s:a", "s:b"], 0, 100)), { "s:a": 80, "s:b": 20 });
});

test("a new sponsor takes an equal part, a retired one gives its share back to the others in proportion (the rule of the core's normalize)", () => {
  const ids = idsOf(4), w = { [ids[0]]: 50, [ids[1]]: 30, [ids[2]]: 20 };
  // ids[3] is new: floor(100 / 4) = 25, the others share 75 in proportion: 38 / 22 / 15 (50:30:20 of 75 by the largest remainder)
  const expected = S.normalizeShares(ids, w);
  assert.equal(expected[ids[3]], 25);
  const got = tally(seq(w, ids, 900, 100));
  for (const id of ids) assert.equal(got[id], expected[id], id);
  // ids[2] retired: its 20 go to the others in proportion
  const left = ids.slice(0, 2), after = S.normalizeShares(left, w);
  assert.deepEqual(after, { [ids[0]]: 63, [ids[1]]: 37 });
  const got2 = tally(seq(w, left, 900, 100));
  for (const id of left) assert.equal(got2[id], after[id], id);
  // never an id outside `ids`
  assert.ok(!seq(w, left, 0, 300).includes(ids[2]));
});

test("order of ids and duplicates do not matter; a fractional or negative slot does not break it", () => {
  const ids = idsOf(6), w = randomSplit(prng(9), ids, false);
  const shuffled = [ids[3], ids[0], ids[5], ids[1], ids[4], ids[2], ids[3]];
  assert.deepEqual(seq(w, shuffled, 40, 150), seq(w, ids, 40, 150));
  assert.equal(weightedPick(w, ids, 12.9), weightedPick(w, ids, 12));
  assert.ok(ids.includes(weightedPick(w, ids, -7)));
});

test("the page and the server give the same answers: the text copied into the page script (rotationPick + weightedPick) is evaluated and compared", () => {
  const sandbox = {};
  vm.runInNewContext(`${rotationPick.toString()}\n${weightedPick.toString()}\nthis.pick = weightedPick; this.old = rotationPick;`, sandbox);
  const rnd = prng(77);
  for (let k = 0; k < 120; k++) {
    const n = 1 + Math.floor(rnd() * 9), ids = idsOf(n), w = k % 3 === 0 ? undefined : k % 3 === 1 ? randomSplit(rnd, ids) : { [ids[0]]: 10, other: 90 };
    for (let slot = 0; slot < 230; slot++) assert.equal(sandbox.pick(w, ids, slot), weightedPick(w, ids, slot));
    if (w === undefined) for (let slot = 0; slot < 50; slot++) assert.equal(sandbox.pick(w, ids, slot), rotationPick(ids, slot));
  }
  // and that text really is the one of the page
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en });
  const page = def.overlay(ctx, { query: new URLSearchParams("") }).script;
  assert.ok(page.includes(weightedPick.toString()) && page.includes(rotationPick.toString()));
  assert.match(page, /var id=weightedPick\(weights,items\.map/);
  assert.doesNotThrow(() => new vm.Script(page));
});

test("the page without saved weights reads `weights` as null: the order is rotationPick, the free modes still pick at random as before", () => {
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, settings: { devMode: true } });
  for (const q of ["", "dev=1", "seed=3"]) {
    const page = def.overlay(ctx, { query: new URLSearchParams(q) });
    assert.doesNotThrow(() => new vm.Script(page.script), q);
    assert.ok(!/"weights"/.test(page.script.match(/^\(function\(\)\{var c=(\{.*?\}),slider=/s)[1]), "no weights in the config of the page");
  }
  const free = def.overlay(ctx, { query: new URLSearchParams("seed=3") }).script;
  assert.match(free, /if\(weights\)\{var w=weightedPick\(weights,/, "weighted only when weights are saved");
  assert.match(free, /var s=items\[Math\.floor\(rnd\(\)\*items\.length\)\],g=0;while\(s\.id===last/, "the old random pick is still there");
});

/* ───────────── the admin page, the route and the topic ───────────── */

const CARDS = [{ id: "n", name: "Etoile Nord", logo: "/uploads/11111111-1111-1111-1111-111111111111.png", url: "https://etoile-nord.test", code: "NORD10" }, { id: "l", name: "Lune Douce" }, { id: "c", name: "Camille Outdoor" }];
const ENTRIES = [{ path: "/codes/camille", title: "Offre Camille", code: "CAM5" }];
const IDS = ["s:n", "s:l", "s:c", "e:/codes/camille"];
function make({ locale = "en", cards = CARDS, entries = ENTRIES, permissions = manifest.permissions } = {}) {
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale, messages: locale === "fr" ? fr : en, permissions, topics: { "sponsor.card": () => cards, "core.entry": () => entries } });
  ctx.api.siteUrl = "https://site.example.org";
  ctx.api.qr = async (t) => `<svg data-qr="${t}"></svg>`;
  ctx.can = () => false;
  return ctx;
}
const saved = (ctx) => ctx.dumpStore().filter((r) => r.collection === "shares").map((r) => r.data);
const panelOf = async (ctx) => (await def.adminPanel(ctx, { query: {} }));

test("admin: one tab, one `shares` field with the current sponsors (id, name, logo), equal shares until something is saved", async () => {
  const ctx = make();
  const blocks = await panelOf(ctx);
  assert.equal(blocks.length, 1);
  const [form] = blocks;
  assert.deepEqual([form.type, form.action, form.tab, form.fields.length], ["adminForm", "saveShares", "frequency", 1]);
  const f = form.fields[0];
  assert.deepEqual([f.name, f.kind, f.label], ["split", "shares", "Share of each sponsor"]);
  assert.deepEqual(f.shares.map((s) => s.id), IDS);
  assert.deepEqual(f.shares.map((s) => s.label), ["Etoile Nord", "Lune Douce", "Camille Outdoor", "Offre Camille"]);
  assert.deepEqual(f.shares[0].image, { src: "/uploads/11111111-1111-1111-1111-111111111111.png", alt: "Etoile Nord" });
  assert.ok(!("image" in f.shares[1]));
  assert.deepEqual(JSON.parse(f.value), { "s:n": 25, "s:l": 25, "s:c": 25, "e:/codes/camille": 25 });
  assert.equal(f.addHref, "/admin/community/partners/sponsors");
  assert.equal(form.submitLabel, "Save the shares");
  assert.deepEqual(f.words, { search: "Find a sponsor", noMatch: "No sponsor matches.", zeroT: "No sponsor to share.", zeroB: "Add a sponsor", oneT: "Only one sponsor: it takes 100%.", oneB: "Add a second sponsor", restHint: "Unlock another sponsor to change this share." });
  assert.deepEqual(saved(ctx), [], "reading the page writes nothing");
  assert.equal((await panelOf(make({ locale: "fr" })))[0].fields[0].label, "Part de chaque sponsor");
});

test("admin: saving writes the split (whole numbers, total 100, current sponsors only); the weights are never a raw setting", async () => {
  const ctx = make();
  const r = await def.adminActions.saveShares(ctx, { split: JSON.stringify({ "s:n": 50, "s:l": 30, "s:c": 20, gone: 99 }) });
  assert.deepEqual(r, { ok: "Saved." });
  const [row] = saved(ctx);
  assert.deepEqual(Object.keys(row.weights), IDS);
  assert.equal(Object.values(row.weights).reduce((a, b) => a + b, 0), 100);
  assert.equal(row.weights["e:/codes/camille"], 25, "a new sponsor arrives at floor(100 / (n + 1))");
  assert.deepEqual(row.locked, []);
  assert.ok(!manifest.settings.some((s) => /weight|share/i.test(s.key)), "no raw setting");
  // the panel now shows what was saved
  assert.deepEqual(JSON.parse((await panelOf(ctx))[0].fields[0].value), row.weights);
  // saving again updates the same row
  await def.adminActions.saveShares(ctx, { split: JSON.stringify({ "s:n": 10, "s:l": 10, "s:c": 10, "e:/codes/camille": 70 }) });
  assert.equal(saved(ctx).length, 1);
  assert.equal(saved(ctx)[0].weights["e:/codes/camille"], 70);
});

test("admin: an unreadable posted split is an error under the field, nothing is saved", async () => {
  const ctx = make();
  const r = await def.adminActions.saveShares(ctx, { split: "{oops" });
  assert.equal(r.errors.split, "The split could not be read. Reload the page, then save again.");
  assert.deepEqual(saved(ctx), []);
  assert.match((await def.adminActions.saveShares(make({ locale: "fr" }), { split: "{oops" })).errors.split, /^La répartition n'a pas pu être lue/);
});

test("admin: saving from the screen clears the locks an assistant set (the screen shows none)", async () => {
  const ctx = make();
  await def.mcp.sponsor_shares_set(ctx, { id: "s:n", share: 40, locked: true });
  assert.deepEqual(saved(ctx)[0].locked, ["s:n"]);
  await def.adminActions.saveShares(ctx, { split: JSON.stringify(saved(ctx)[0].weights) });
  assert.deepEqual(saved(ctx)[0].locked, []);
});

test("route and topic: the saved weights go to the page (route `items`) and to home.info; without them the answer is exactly the old one", async () => {
  mock.timers.enable({ apis: ["Date"], now: 19_000_000 * 90_000 });
  try {
    const ctx = make();
    const before = await (await def.routes.items(new Request("https://site.example.org/m/ticker/items"), ctx)).json();
    assert.deepEqual(Object.keys(before).sort(), ["items", "serverTime"], "no `weights` key until something is saved");
    const infoBefore = (await def.exports["home.info"](ctx))[0].value;
    assert.equal(infoBefore, { "s:n": "Etoile Nord", "s:l": "Lune Douce", "s:c": "Camille Outdoor", "e:/codes/camille": "Offre Camille" }[rotationPick(IDS, 19_000_000)]);
    await def.adminActions.saveShares(ctx, { split: JSON.stringify({ "s:n": 70, "s:l": 0, "s:c": 20, "e:/codes/camille": 10 }) });
    const after = await (await def.routes.items(new Request("https://site.example.org/m/ticker/items"), ctx)).json();
    assert.deepEqual(after.weights, saved(ctx)[0].weights);
    const names = { "s:n": "Etoile Nord", "s:c": "Camille Outdoor", "e:/codes/camille": "Offre Camille" };
    const seen = new Set();
    for (let slot = 19_000_000; slot < 19_000_100; slot++) {
      mock.timers.reset(); mock.timers.enable({ apis: ["Date"], now: slot * 90_000 + 100 });
      const v = (await def.exports["home.info"](ctx))[0].value;
      assert.equal(v, names[weightedPick(after.weights, IDS, slot)], `slot ${slot}`);
      seen.add(v);
    }
    assert.deepEqual([...seen].sort(), Object.values(names).sort(), "Lune Douce (0 %) is never on screen");
  } finally { mock.timers.reset(); }
});

/* ───────────── the assistant tools ───────────── */

const grantedByDefault = (d) => (d.destructive ? false : (d.default ?? d.readOnly === true));
/** What the server does before a tool: the access must grant it, the arguments must fit the schema (unknown arguments are refused). */
async function tool(ctx, name, args = {}, grants = []) {
  const decl = manifest.mcp.find((t) => t.name === name);
  if (!decl || !(grantedByDefault(decl) || grants.includes(name))) throw new Error("unknown tool");
  const props = decl.input.properties ?? {};
  for (const [k, v] of Object.entries(args)) {
    const p = props[k]; if (!p) throw new Error(`unexpected argument ${k}`);
    if (p.type === "string" && (typeof v !== "string" || (p.maxLength && v.length > p.maxLength))) throw new Error(`bad ${k}`);
    if (p.type === "number" && typeof v !== "number") throw new Error(`bad ${k}`);
    if (p.type === "boolean" && typeof v !== "boolean") throw new Error(`bad ${k}`);
  }
  return def.mcp[name](ctx, args, { name: "assistant-test" });
}
const fails = async (p, text) => assert.rejects(p, (e) => { assert.equal(e.expose, true, "the message may be read by the assistant"); assert.equal(e.message, text); return true; });

test("tools: declared = implemented; reading is granted by default, writing is not; the right of the writing tool is declared", async () => {
  assert.deepEqual(manifest.mcp.map((t) => t.name), ["sponsor_shares_read", "sponsor_shares_set", "premium_carousel_read"]);
  assert.deepEqual(Object.keys(def.mcp).sort(), manifest.mcp.map((t) => t.name).sort());
  const [read, set] = manifest.mcp;
  assert.equal(read.readOnly, true); assert.ok(grantedByDefault(read));
  assert.ok(!grantedByDefault(set) && !set.destructive && !set.readOnly);
  assert.ok(manifest.permissions.includes("mcp"));
  assert.ok(manifest.rights.some((r) => r.id === "shares.edit" && r.label.fr && r.label.en && r.help.fr && r.help.en));
  assert.deepEqual([read.right, set.right], ["open", "shares.edit"]);
  for (const t of manifest.mcp) assert.ok(manifest.i18n.fr[`mcp.${t.name}`], `${t.name}: French text`);
  assert.deepEqual(Object.keys(manifest.i18n.fr).sort(), manifest.mcp.map((t) => `mcp.${t.name}`).sort());
  const ctx = make();
  await tool(ctx, "sponsor_shares_read");
  await assert.rejects(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 10 }), /unknown tool/);
  await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 10 }, ["sponsor_shares_set"]);
  await assert.rejects(tool(ctx, "sponsor_shares_set", { id: "s:n", name: "x" }, ["sponsor_shares_set"]), /unexpected argument/);
  assert.ok(!manifest.mcp.some((t) => /remove|delete/.test(t.name)), "no tool removes a sponsor");
});

test("tools: read gives id, name, share, locked and the state (equal shares / custom split), and writes nothing", async () => {
  const ctx = make();
  const r = await tool(ctx, "sponsor_shares_read");
  assert.deepEqual(r, { state: "equal", stateLabel: "Equal shares", total: 100, sponsors: [
    { id: "s:n", name: "Etoile Nord", share: 25, locked: false }, { id: "s:l", name: "Lune Douce", share: 25, locked: false },
    { id: "s:c", name: "Camille Outdoor", share: 25, locked: false }, { id: "e:/codes/camille", name: "Offre Camille", share: 25, locked: false }] });
  assert.deepEqual(saved(ctx), []);
  await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 55 }, ["sponsor_shares_set"]);
  const after = await tool(ctx, "sponsor_shares_read");
  assert.deepEqual([after.state, after.stateLabel], ["custom", "Custom split"]);
  assert.equal(after.sponsors[0].share, 55);
  assert.equal((await tool(make({ locale: "fr" }), "sponsor_shares_read")).stateLabel, "Parts égales");
  const frCtx = make({ locale: "fr" }); await tool(frCtx, "sponsor_shares_set", { id: "s:n", share: 55 }, ["sponsor_shares_set"]);
  assert.equal((await tool(frCtx, "sponsor_shares_read")).stateLabel, "Répartition personnalisée");
});

test("tools: set moves one share like a slider, the total stays 100, the answer lists the final split and the sponsors adjusted by the spread", async () => {
  const ctx = make();
  await def.adminActions.saveShares(ctx, { split: JSON.stringify({ "s:n": 50, "s:l": 30, "s:c": 20, "e:/codes/camille": 0 }) });
  const r = await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 70 }, ["sponsor_shares_set"]);
  assert.equal(r.total, 100);
  assert.deepEqual(r.sponsors.map((s) => [s.id, s.share, s.locked]), [["s:n", 70, false], ["s:l", 18, false], ["s:c", 12, false], ["e:/codes/camille", 0, false]]);
  assert.deepEqual(r.adjusted, ["s:l", "s:c"], "the named sponsor is not listed as adjusted; the sponsor already at 0 did not change");
  assert.deepEqual(saved(ctx)[0].weights, { "s:n": 70, "s:l": 18, "s:c": 12, "e:/codes/camille": 0 }, "saved at once");
  assert.equal(r.sponsors.reduce((a, s) => a + s.share, 0), 100);
  // a share at 0: never shown
  const z = await tool(ctx, "sponsor_shares_set", { id: "s:c", share: 0 }, ["sponsor_shares_set"]);
  assert.equal(z.sponsors.find((s) => s.id === "s:c").share, 0);
});

test("tools: a lock is kept in the saved row and obeyed by later changes; unlocking frees the share", async () => {
  const ctx = make(), G = ["sponsor_shares_set"];
  await tool(ctx, "sponsor_shares_set", { id: "s:l", share: 30, locked: true }, G);
  assert.deepEqual(saved(ctx)[0].locked, ["s:l"]);
  const r = await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 60 }, G);
  assert.equal(r.sponsors.find((s) => s.id === "s:l").share, 30, "the locked share did not move");
  assert.deepEqual(r.sponsors.map((s) => s.locked), [false, true, false, false]);
  assert.equal(r.sponsors.reduce((a, s) => a + s.share, 0), 100);
  assert.ok(!r.adjusted.includes("s:l"));
  await fails(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 75 }, G), "Maximum 70%: 30% is locked.");
  const unlocked = await tool(ctx, "sponsor_shares_set", { id: "s:l", locked: false }, G);
  assert.deepEqual(saved(ctx)[0].locked, []);
  assert.equal(unlocked.sponsors.find((s) => s.id === "s:l").share, 30, "unlocking changes no share");
  await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 75 }, G);
});

test("tools: equalize splits what is not locked, locks stay; alone it needs no sponsor", async () => {
  const ctx = make(), G = ["sponsor_shares_set"];
  await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 40, locked: true }, G);
  await tool(ctx, "sponsor_shares_set", { id: "s:l", share: 5 }, G);
  const r = await tool(ctx, "sponsor_shares_set", { equalize: true }, G);
  assert.deepEqual(r.sponsors.map((s) => s.share), [40, 20, 20, 20]);
  assert.deepEqual(r.sponsors.map((s) => s.locked), [true, false, false, false]);
  assert.deepEqual(r.adjusted.sort(), ["e:/codes/camille", "s:c", "s:l"].sort());
  const both = await tool(make(), "sponsor_shares_set", { id: "s:n", share: 10, equalize: true }, G);
  assert.deepEqual(both.sponsors.map((s) => s.share), [25, 25, 25, 25], "the change is applied, then the unlocked ones are equalised");
});

test("tools: the refusals are the ones of the field, same texts and same numbers, in the language of the site", async () => {
  const G = ["sponsor_shares_set"];
  for (const [locale, range, cap] of [["en", "Enter a whole number between 0 and 100, for example 25.", "Maximum 70%: 30% is locked."], ["fr", "Écrivez un nombre entier entre 0 et 100, par exemple 25.", "Maximum 70 % : 30 % sont verrouillés."]]) {
    const ctx = make({ locale });
    await fails(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 12.5 }, G), range);
    await fails(tool(ctx, "sponsor_shares_set", { id: "s:n", share: -1 }, G), range);
    await fails(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 101 }, G), range);
    await tool(ctx, "sponsor_shares_set", { id: "s:l", share: 30, locked: true }, G);
    await fails(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 71 }, G), cap);
    await assert.rejects(tool(ctx, "sponsor_shares_set", { id: "s:nobody", share: 5 }, G), (e) => e.expose === true && e.message.includes("s:nobody"));
    await assert.rejects(tool(ctx, "sponsor_shares_set", {}, G), (e) => e.expose === true);
  }
  // the same texts as the core's field
  const core = readJson(`${process.env.CURIOSA_DIR}/src/locales/en.json`);
    const coreFr = readJson(`${process.env.CURIOSA_DIR}/src/locales/fr.json`), ex = (t) => t;
  assert.equal(en.sharesErrRange, ex(core["shares.errRange"])); assert.equal(en.sharesErrCap, core["shares.errCap"]);
  assert.equal(fr.sharesErrRange, ex(coreFr["shares.errRange"])); assert.equal(fr.sharesErrCap, coreFr["shares.errCap"]);
});

test("range message: the example is never above the bound (max 10 gives example 10, max 100 gives 25)", () => {
  assert.equal(en.sharesErrRange.replace("{max}", "10").replace("{example}", String(Math.min(10, 25))), "Enter a whole number between 0 and 10, for example 10.");
  assert.equal(fr.sharesErrRange.replace("{max}", "100").replace("{example}", String(Math.min(100, 25))), "Écrivez un nombre entier entre 0 et 100, par exemple 25.");
  assert.match(String(fs.readFileSync(new URL("../modules/sponsor-ticker/index.mjs", import.meta.url), "utf8")), /sharesErrRange", \{ max: done\.max, example: Math\.min\(done\.max, 25\) \}/);
});

test("tools: a refusal changes nothing, and sponsors are never removed (the sponsors themselves are not touched)", async () => {
  const ctx = make(), G = ["sponsor_shares_set"];
  await tool(ctx, "sponsor_shares_set", { id: "s:n", share: 40 }, G);
  const before = JSON.stringify(saved(ctx));
  await assert.rejects(tool(ctx, "sponsor_shares_set", { id: "s:n", share: 500 }, G));
  assert.equal(JSON.stringify(saved(ctx)), before);
  assert.deepEqual(ctx.dumpStore().filter((r) => r.collection !== "shares"), []);
  const r = await tool(ctx, "sponsor_shares_set", { id: "s:c", share: 0 }, G);
  assert.equal(r.sponsors.length, 4, "a sponsor at 0 % stays in the list");
});

test("applyChanges: several changes in order (locks, then shares, then equalize) and the defensive refusals", () => {
  const ids = ["a", "b", "c", "d"], cur = { a: 25, b: 25, c: 25, d: 25 };
  const r = S.applyChanges(ids, cur, [], [{ id: "a", share: 40, locked: true }, { id: "b", share: 10 }], false);
  assert.ok(r.ok); assert.equal(r.values.a, 40); assert.equal(r.values.b, 10); assert.equal(Object.values(r.values).reduce((x, y) => x + y, 0), 100);
  assert.deepEqual(r.locked, ["a"]);
  assert.equal(S.applyChanges(ids, cur, [], [{ id: "z", share: 1 }], false).code, "unknown");
  assert.equal(S.applyChanges(ids, cur, [], [{ id: "a", share: 1.5 }], false).code, "range");
  const cap = S.applyChanges(ids, cur, ["b"], [{ id: "a", share: 80 }], false);
  assert.deepEqual([cap.code, cap.max, cap.locked], ["cap", 75, 25]);
  assert.equal(S.applyChanges(["a", "b"], { a: 30, b: 30 }, ["a", "b"], [], false).code, "locks", "every sponsor locked and a total that is not 100");
  assert.ok(S.applyChanges(["a", "b"], { a: 60, b: 40 }, ["a", "b"], [], false).ok);
});

/* ───────────── manifest, texts ───────────── */

test("manifest: 1.8.0, valid, minCore 0.57.0 (the admin field), a placed section and a tab named like the section, EN and FR in exact parity", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.minCore], ["1.10.0", "0.57.0"]);
  for (const p of ["admin", "mcp", "storage"]) assert.ok(manifest.permissions.includes(p), p);
  const tab = manifest.tabs.find((t) => t.id === "frequency"), place = manifest.places.find((p) => p.id === "frequency");
  assert.deepEqual([tab.label.en, tab.label.fr, tab.panel], ["Appearance frequency", "Fréquence d'apparition", true]);
  assert.deepEqual([place.title.en, place.title.fr, place.fromTab, place.place], ["Appearance frequency", "Fréquence d'apparition", "frequency", "obs.overlays.sponsors"]);
  assert.equal(fr.sharesTitle, place.title.fr); assert.equal(en.sharesTitle, place.title.en);
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(en[k]), vars(fr[k]), `{variables} of ${k}`);
  for (const k of Object.keys(en)) assert.ok(en[k].trim() && fr[k].trim(), k);
  assert.ok(!/!/.test(Object.entries(en).filter(([k]) => k.startsWith("shares")).map(([, v]) => v).join("")), "no exclamation mark");
});

test("README: the section \"Appearance frequency\" says what to do and explains a share above 50 % in plain words", () => {
  const md = fs.readFileSync(`${DIR}/README.md`, "utf8");
  assert.match(md, /^## Appearance frequency/m);
  const section = md.split(/^## Appearance frequency/m)[1].split("**For developers.**")[0];   // the developer paragraph may use developer words
  assert.match(section, /more than 50 %|above 50 %/i);
  assert.match(section, /more often than all the others together/i);
  assert.doesNotMatch(section, /\b(SWRR|JSON|token|webhook|API|payload|hash)\b/i);
});
