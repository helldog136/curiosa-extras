// Sponsor ticker 1.8.0 (T-041): "Chat promotion". When the Twitch bot posts the promotion of a sponsor in the chat (topic `sponsor.promo`), the overlay shows that sponsor at once for a set time,
// the rotation waits, then goes on exactly where it stood. Off by default: without it, everything is byte for byte what it was. Invented names only; no network, no browser: the clock is simulated.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import vm from "node:vm";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const tk = await import("../modules/sponsor-ticker/index.mjs");
const rot = await import("../modules/sponsor-ticker/rotation.mjs");
const pm = await import("../modules/sponsor-ticker/promo.mjs");
const def = tk.default;
const { rotationPick, weightedPick, scheduledId, slotMs } = rot;
const { PROMO, promoMs, emptyPromo, settle, offer, ingest, promoView, forgetPromo } = pm;

const T0 = Date.parse("2026-12-04T20:00:00Z");
const CARDS = [{ id: "n", name: "Etoile Nord" }, { id: "l", name: "Lune Douce" }, { id: "c", name: "Camille Outdoor" }];
const ITEM_IDS = ["s:n", "s:l", "s:c"];
const NAMES = { "s:n": "Etoile Nord", "s:l": "Lune Douce", "s:c": "Camille Outdoor" };
const ON = { promoChat: true, promoSeconds: 20 };
const iso = (ms) => new Date(ms).toISOString();
const OK = () => true;

/** A context whose topic `sponsor.promo` answers the records posted so far (ts <= the simulated now) from `from` on, like the bot does. */
function make({ settings = {}, cards = CARDS, promos = [] } = {}) {
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, settings, topics: {
    "sponsor.card": () => cards, "core.entry": () => [],
    "sponsor.promo": (o) => promos.filter((p) => Date.parse(p.ts) <= Date.now() && (!o?.from || Date.parse(p.ts) >= new Date(o.from).getTime())),
  } });
  ctx.api.siteUrl = "https://site.example.org";
  ctx.api.qr = async (t) => `<svg data-qr="${t}"></svg>`;
  return ctx;
}
const at = (ms) => { mock.timers.reset(); mock.timers.enable({ apis: ["Date"], now: ms }); };
const valueOf = async (ctx) => (await def.exports["home.info"](ctx))[0].value;
const items = async (ctx, q = "") => (await def.routes.items(new Request(`https://site.example.org/m/ticker/items?lang=en${q}`), ctx)).json();

/* ───────────── D-029: without a promotion, nothing changes ───────────── */

test("identity: scheduledId without the shift, with undefined and with 0 is the same on 10 000 slots (equal and weighted shares)", () => {
  const P = slotMs(90, 10);
  for (const weights of [undefined, null, { "s:n": 60, "s:l": 30, "s:c": 10 }]) {
    for (let k = 0; k < 10_000; k++) {
      const slot = 19_000_000 + k;
      for (const dt of [0, 4_321, 9_999, 10_000, 89_999]) {
        const now = slot * P + dt, want = scheduledId(ITEM_IDS, now, 90, 10, weights);
        assert.equal(scheduledId(ITEM_IDS, now, 90, 10, weights, undefined), want);
        assert.equal(scheduledId(ITEM_IDS, now, 90, 10, weights, 0), want);
      }
      assert.equal(scheduledId(ITEM_IDS, slot * P, 90, 10, weights), weights ? weightedPick(weights, ITEM_IDS, slot) : rotationPick(ITEM_IDS, slot));
    }
  }
});

test("identity: switch off (default) = the page, the items answer and home.info of before; the topic is never read", async () => {
  forgetPromo();
  const h = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
  for (const q of ["", "ov-w=720&ov-h=180&ov-tv=1", "ov-w=720&ov-h=180&ov-demo=1"]) {
    const off = def.overlay(make(), { query: new URLSearchParams(q) }), explicit = def.overlay(make({ settings: { promoChat: false, promoSeconds: 60 } }), { query: new URLSearchParams(q) });
    assert.equal(h(off), h(explicit), `page ${q}`);
    assert.ok(!/promo|poll\(|take\(/.test(off.script), "no promotion code in the page");
  }
  at(T0);
  const ctx = make({ promos: [{ sponsorId: "l", ts: iso(T0 - 1000) }] });
  const body = await items(ctx);
  assert.deepEqual(Object.keys(body).sort(), ["items", "serverTime"]);
  const light = await items(ctx, "&promo=1");
  assert.deepEqual(Object.keys(light), ["serverTime"], "the light poll says nothing while the switch is off");
  assert.equal(await valueOf(ctx), NAMES[scheduledId(ITEM_IDS, T0, 90, 10)] ?? null);
  assert.ok(!ctx.calls.topics.some(([t]) => t === "sponsor.promo"), "sponsor.promo is never read while off");
  mock.timers.reset();
});

/* ───────────── the rules (promo.mjs) ───────────── */

test("pause without a jump: after a promotion, the rotation shows what it would have shown without it, shifted by the promotion's length", () => {
  const dur = 20_000, P = slotMs(90, 10);
  for (const into of [0, 3_000, 9_000, 10_000, 50_000, 89_999]) {   // during a display, at its end, between two displays
    const s = emptyPromo(), from = 19_000_000 * P + into;
    settle(s, from, OK);
    assert.equal(offer(s, "s:l", from, dur, OK), "start");
    assert.deepEqual(promoView(s, from + 5_000), { promo: { id: "s:l", until: from + dur }, shift: dur });
    settle(s, from + dur + 1, OK);
    assert.equal(s.cur, null);
    assert.equal(s.shift, dur);
    for (let x = 0; x < 20 * P; x += 1_000) assert.equal(scheduledId(ITEM_IDS, from + dur + x, 90, 10, null, s.shift), scheduledId(ITEM_IDS, from + x, 90, 10), `+${into} / ${x}`);
  }
});

test("rules: the same sponsor prolongs (never beyond twice the time), a burst within 5 s is ignored", () => {
  const dur = 20_000, s = emptyPromo(), t = T0;
  settle(s, t, OK); offer(s, "s:l", t, dur, OK);
  settle(s, t + 3_000, OK);
  assert.equal(offer(s, "s:l", t + 3_000, dur, OK), "ignored:burst");
  assert.equal(s.cur.until, t + dur);
  settle(s, t + 8_000, OK);
  assert.equal(offer(s, "s:l", t + 8_000, dur, OK), "extend");
  assert.equal(s.cur.until, t + 28_000);
  settle(s, t + 25_000, OK);
  assert.equal(offer(s, "s:l", t + 25_000, dur, OK), "extend");
  assert.equal(s.cur.until, t + 2 * dur, "capped at twice the set time");
  settle(s, t + 2 * dur, OK);
  assert.equal(s.cur, null);
  assert.equal(s.shift, 2 * dur);
});

test("rules: another sponsor waits in a queue of 3, then is ignored; the queue plays in order, back to back (two sponsors and more)", () => {
  const dur = 20_000, s = emptyPromo(), t = T0, ids = ["s:a", "s:b", "s:c", "s:d", "s:e"];
  settle(s, t, OK);
  assert.deepEqual(ids.map((id, i) => offer(s, id, t + i, dur, OK)), ["start", "queue", "queue", "queue", "ignored:full"]);
  assert.equal(offer(s, "s:b", t + 9_000, dur, OK), "ignored:queued");
  assert.equal(s.queue.length, PROMO.queueMax);
  const seen = [];
  for (let x = 0; x < 100_000; x += 500) { settle(s, t + x, OK); const v = promoView(s, t + x); if (v.promo && seen.at(-1) !== v.promo.id) seen.push(v.promo.id); }
  assert.deepEqual(seen, ["s:a", "s:b", "s:c", "s:d"]);
  assert.equal(s.shift, 4 * dur, "the rotation stood still during the four of them, no gap between them");
});

test("rules: a sponsor at 0 % or removed is never shown; one that disappears on screen ends at once", () => {
  const dur = 20_000, s = emptyPromo(), t = T0;
  const ok = (id) => id !== "s:zero";
  settle(s, t, ok);
  assert.equal(offer(s, "s:zero", t, dur, ok), "ignored:invalid");
  assert.equal(offer(s, "", t, dur, ok), "ignored:invalid");
  assert.equal(s.cur, null);
  assert.equal(offer(s, "s:l", t, dur, ok), "start");
  offer(s, "s:gone", t + 1, dur, ok); offer(s, "s:n", t + 2, dur, ok);
  const later = (id) => id === "s:n";   // s:l and s:gone retired meanwhile
  settle(s, t + 5_000, later);
  assert.deepEqual(promoView(s, t + 5_000).promo, { id: "s:n", until: t + 5_000 + dur }, "s:l ends at once, s:gone is skipped");
  assert.equal(s.shift, 5_000);
});

test("rules: a promotion already over when read is ignored (never a pause in the past); records are read once", () => {
  const dur = 20_000, s = emptyPromo(), now = T0;
  const recs = [{ sponsorId: "n", ts: iso(now - 60_000) }, { sponsorId: "l", ts: iso(now - 2_000) }, { sponsorId: "c", ts: "not a date" }, { ts: iso(now) }];
  ingest(s, recs, now, dur, OK, (x) => `s:${x}`);
  assert.deepEqual(promoView(s, now), { promo: { id: "s:l", until: now - 2_000 + dur }, shift: dur });
  ingest(s, recs, now + 100, dur, OK, (x) => `s:${x}`);
  assert.deepEqual(s.queue, [], "the same records again change nothing");
});

test("restart: memory lost = no promotion running, shift back to 0; the bot's older records do not pause again", async () => {
  const P = 90_000, slot = 20_000_000, t = slot * P + 1_000;
  const promos = [{ sponsorId: "l", ts: iso(t) }];
  forgetPromo();
  at(t + 500);
  const ctx = make({ settings: ON, promos });
  assert.equal(await valueOf(ctx), "Lune Douce");
  forgetPromo();   // the module restarts while the promotion is still on screen
  at(t + 21_000);
  assert.deepEqual(await items(ctx, "&promo=1"), { serverTime: t + 21_000, promo: null, shift: 0 });
  assert.equal(await valueOf(ctx), NAMES[scheduledId(ITEM_IDS, t + 21_000, 90, 10)] ?? null, "the plain server clock again");
  mock.timers.reset();
});

test("duration: 20 seconds by default, between 5 and 300 seconds; the setting says so", () => {
  assert.equal(promoMs(undefined), 20_000);
  assert.equal(promoMs("abc"), 20_000);
  assert.equal(promoMs(0), 20_000);
  assert.equal(promoMs(1), 5_000);
  assert.equal(promoMs(45), 45_000);
  assert.equal(promoMs(10_000), 300_000);
  const s = manifest.settings.find((x) => x.key === "promoSeconds");
  assert.deepEqual([s.type, s.default, s.min, s.max, s.rare, s.unit.en, s.unit.fr], ["number", 20, 5, 300, true, "seconds", "secondes"]);
  const sw = manifest.settings.find((x) => x.key === "promoChat");
  assert.deepEqual([sw.type, sw.default, sw.rare], ["boolean", false, true]);
});

/* ───────────── the server (items route, home.info) ───────────── */

test("server: promotion during a sponsor on screen, then the interrupted sponsor for the rest of its time, then the rotation shifted", async () => {
  forgetPromo();
  const P = 90_000, slot = 21_000_000, t = slot * P + 4_000, dur = 20_000;   // 4 s into the display of slot `slot`
  const interrupted = NAMES[rotationPick(ITEM_IDS, slot)];
  const other = CARDS.find((c) => c.name !== interrupted);
  const ctx = make({ settings: ON, promos: [{ sponsorId: other.id, ts: iso(t) }] });
  at(t - 1_000); assert.equal(await valueOf(ctx), interrupted);
  at(t + 1_000);
  assert.equal(await valueOf(ctx), other.name);
  const body = await items(ctx);
  assert.deepEqual(body.promo, { id: `s:${other.id}`, until: t + dur });
  assert.equal(body.shift, dur);
  assert.equal(body.items.length, 3);
  const light = await items(ctx, "&promo=1");
  assert.deepEqual(light, { serverTime: t + 1_000, promo: { id: `s:${other.id}`, until: t + dur }, shift: dur }, "the light poll: no sponsor list, no QR code");
  at(t + dur + 10); assert.equal(await valueOf(ctx), interrupted, "the interrupted sponsor comes back for the rest of its time");
  at(t + dur + 5_990); assert.equal(await valueOf(ctx), interrupted);
  at(t + dur + 6_010); assert.equal(await valueOf(ctx), null, "its 10 s are used up (4 before, 6 after)");
  at((slot + 1) * P + dur); assert.equal(await valueOf(ctx), NAMES[rotationPick(ITEM_IDS, slot + 1)], "the next slot, shifted by the promotion");
  mock.timers.reset();
});

test("server: a sponsor at 0 % (saved split) or not in the list is ignored, and the shares do not change", async () => {
  forgetPromo();
  const t = 22_000_000 * 90_000 + 50_000;   // between two displays
  const ctx = make({ settings: ON, promos: [{ sponsorId: "c", ts: iso(t) }, { sponsorId: "ghost", ts: iso(t + 1) }] });
  await ctx.api.store.add("shares", { weights: { "s:n": 50, "s:l": 50, "s:c": 0 }, locked: [] }, { key: "main" });
  at(t + 2_000);
  const body = await items(ctx);
  assert.equal(body.promo, null);
  assert.equal(body.shift, 0);
  assert.deepEqual(body.weights, { "s:n": 50, "s:l": 50, "s:c": 0 });
  assert.equal(await valueOf(ctx), null);
  mock.timers.reset();
});

test("server: without the Twitch bot (or before 1.26.0) the topic is empty: nothing happens, `promo` is null", async () => {
  forgetPromo();
  at(T0);
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, settings: ON, topics: { "sponsor.card": () => CARDS, "core.entry": () => [] } });
  ctx.api.siteUrl = "https://site.example.org"; ctx.api.qr = async () => "<svg></svg>";
  const body = await items(ctx);
  assert.equal(body.promo, null);
  assert.equal(body.shift, 0);
  assert.equal(await valueOf(ctx), NAMES[scheduledId(ITEM_IDS, T0, 90, 10)] ?? null);
  mock.timers.reset();
});

/* ───────────── manifest, texts ───────────── */

test("manifest: valid, still 1.8.0, consumes sponsor.promo with the bot's flat record; FR/EN parity; plain words", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(manifest.version, "1.10.0");
  const c = manifest.consumes.find((x) => x.topic === "sponsor.promo");
  assert.deepEqual(c.schema.map((f) => [f.key, f.type, f.required]), [["sponsorId", "string", true], ["ts", "datetime", true]]);
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const forbidden = /\b(cl[ée]s?|slug|instance|topic|sujet|token|jeton|webhook|eventsub|route|service|identifiant|payload|api|json|cache|hash|sse|oauth)\b/i;
  const texts = [c.label, ...manifest.settings.filter((s) => s.key.startsWith("promo")).flatMap((s) => [s.label, s.help, s.unit].filter(Boolean))];
  for (const t of texts) {
    assert.deepEqual(Object.keys(t).sort(), ["en", "fr"]);
    for (const v of Object.values(t)) { assert.doesNotMatch(v, forbidden, v); assert.ok(!/!|veuillez/i.test(v), v); }
  }
  for (const s of manifest.settings.filter((x) => x.key.startsWith("promo"))) for (const v of Object.values(s.label)) assert.ok(v.length <= 60 && !/:\s*$/.test(v), v);
  assert.equal(tk.promoItemId("n"), "s:n", "sponsorId of the bot = id of the sponsor.card = the overlay item s:<id>");
});

/* ───────────── the page == the server ───────────── */

function fakeDom() {
  const shown = [];
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {}, getPropertyValue: () => "", cssText: "" }; this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; this.className = ""; this.textContent = ""; this.offsetWidth = 400; this.offsetHeight = 100; this.scrollWidth = 200; this.clientWidth = 300; }
    append(...n) { this.children.push(...n); }
    appendChild(n) { this.children.push(n); return n; }
    replaceChildren(...n) { this.children = n; if (n[0]) shown.push(n[0].find("ticker-name")?.textContent ?? null); }
    find(cls) { for (const c of this.children) { if (String(c.className).split(" ").includes(cls)) return c; const d = c.find?.(cls); if (d) return d; } return null; }
    querySelector(sel) { return this.find(sel.replace(".", "")) ?? new El("div"); }
    getBoundingClientRect() { return { width: 400, height: 100, left: 0, top: 0, right: 400, bottom: 100 }; }
    animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; }
    addEventListener() {}
  }
  const slider = new El("div");
  const document = { getElementById: (id) => (id === "tk-slider" ? slider : new El("div")), createElement: (t) => new El(t), createElementNS: (n, t) => new El(t), documentElement: new El("html"), body: new El("body") };
  return { document, shown, slider };
}
const flush = () => new Promise((r) => setImmediate(r));

async function runPage({ settings, seconds, start, promos, skewMs = 0 }) {
  forgetPromo();
  const ctx = make({ settings, promos }), out = def.overlay(ctx, { query: new URLSearchParams("") });
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: start });
  const dom = fakeDom(), log = [], fetched = [];
  const RealDate = Date;
  const orig = dom.slider.replaceChildren.bind(dom.slider);
  dom.slider.replaceChildren = (...n) => { orig(...n); log.push({ at: RealDate.now(), name: dom.shown.at(-1) }); };
  const win = {
    document: dom.document, Date: { now: () => RealDate.now() - skewMs, parse: RealDate.parse }, JSON, Math, Number, String, Promise, Object, Array, Set, parseFloat, parseInt, Error, encodeURIComponent,
    window: null, addEventListener() {}, MutationObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: (f) => setTimeout(f, 16), matchMedia: () => ({ matches: false }), innerWidth: 1920, innerHeight: 1080, getComputedStyle: () => ({ getPropertyValue: () => "" }),
    setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a),
    fetch: async (url, init) => { fetched.push([String(url), init?.method ?? "GET"]); return await def.routes.items(new Request(new URL(url, "https://site.example.org").href), ctx); },
  };
  win.window = win;
  vm.createContext(win);
  new vm.Script(out.script).runInContext(win);
  for (let k = 0; k < seconds * 4; k++) { mock.timers.tick(250); for (let i = 0; i < 6; i++) await flush(); }
  mock.timers.reset();
  return { log, fetched, out, ctx };
}

test("page == server: the promoted sponsor at once, nothing else until its end, then the rotation with the server's shift; nothing is sent", async () => {
  const settings = { ...ON, periodSeconds: 20, holdSeconds: 6, showQr: false }, P = 20_000, dur = 20_000;
  const start = 90_000 * P + 3_000;
  for (const [skewMs, into] of [[0, 2_000], [7_000, 12_000], [-4_500, 18_500]]) {   // promotion during a display (4 s of it left), between two displays, 1.5 s before a display
    const tp = 90_005 * P + into;
    const interrupted = rotationPick(ITEM_IDS, Math.floor(tp / P));
    const promoted = ITEM_IDS.find((id) => id !== interrupted);
    const r = await runPage({ settings, seconds: 300, start, skewMs, promos: [{ sponsorId: promoted.slice(2), ts: iso(tp) }] });
    assert.ok(r.fetched.every(([u, m]) => m === "GET" && u.includes("/items")), "only reads its own items");
    assert.ok(r.fetched.some(([u]) => u.endsWith("&promo=1")), "the light poll runs");
    const i = r.log.findIndex((l) => l.at >= tp && l.name === NAMES[promoted]);
    assert.ok(i > 0, "something was shown before");
    // a slot boundary that falls on the very poll that reads the promotion: the promoted card replaces it in the same instant (nothing painted in between)
    for (const l of r.log.filter((x, k) => k < i && x.at >= tp)) assert.equal(l.at, r.log[i].at, `only the promoted sponsor once the chat said so (skew ${skewMs})`);
    assert.ok(r.log[i].at - tp <= 3_250, `at once: ${r.log[i].at - tp} ms after the chat`);
    const until = tp + dur;
    for (const l of r.log.slice(i + 1)) assert.ok(l.at >= until, "nothing else during the promotion");
    for (const l of r.log.slice(0, i)) assert.equal(l.name, NAMES[scheduledId(ITEM_IDS, l.at + 1, 20, 6)], "before: the plain rotation");
    const after = r.log.slice(i + 1);
    if (into === 2_000) {   // the interrupted sponsor comes back at once for the rest of its time (two reads of the items route, a few simulated ticks)
      assert.equal(after[0].name, NAMES[interrupted]);
      assert.ok(after[0].at >= until && after[0].at - until <= 750, `${after[0].at - until} ms after the end`);
    }
    assert.ok(after.length >= 5, `${after.length} displays after the promotion`);
    for (const l of after) assert.equal(l.name, NAMES[scheduledId(ITEM_IDS, l.at + 1, 20, 6, null, dur)], `after: the server's answer with the shift (+${l.at - until} ms)`);
    // what the server says at those instants is what the page shows
    for (const l of after.slice(0, 3)) { at(l.at + 1); assert.equal(await valueOf(r.ctx), l.name); }
    mock.timers.reset();
    // one display per (shifted) slot, no gap, no double
    const slots = after.filter((l) => l.at > until + 50).map((l) => Math.round((l.at - dur) / P));
    for (let k = 1; k < slots.length; k++) assert.equal(slots[k], slots[k - 1] + 1);
  }
});

test("page: the script is valid with the switch on, polls every 3 s, and keeps the server-clock rotation code", () => {
  const out = def.overlay(make({ settings: ON }), { query: new URLSearchParams("") });
  assert.doesNotThrow(() => new vm.Script(out.script));
  assert.ok(out.script.includes('c.itemsUrl+"&promo=1"') && out.script.includes("},3000)"));
  assert.ok(out.script.includes(rotationPick.toString()) && out.script.includes(slotMs.toString()));
  assert.equal(JSON.parse(out.script.match(/^\(function\(\)\{var c=(\{.*?\}),slider=/s)[1]).promo, 1);
  // the test page and the developer modes stay random, without promotion
  for (const [s, q] of [[ON, "ov-w=720&ov-h=180&ov-demo=1"], [{ ...ON, devMode: true }, "dev=1"]]) {
    const o = def.overlay(make({ settings: s }), { query: new URLSearchParams(q) });
    assert.ok(!/poll\(/.test(o.script), q);
  }
});
