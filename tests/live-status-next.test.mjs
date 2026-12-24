// Live status 1.7: while nobody is live, the banner announces the next stream of the Stream schedule (optional service `planning.next`).
// The real planning service on a fake calendar topic; a mocked clock; invented names.
import test, { afterEach, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadModule } from "./helpers/moduleLoader.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { assertValidManifest } from "./helpers/builtinChecks.mjs";

const ls = await loadModule("modules/live-status");
const { definition: def, manifest } = ls;
const N = await import("../modules/live-status/next.mjs");
const planning = (await import("../modules/planning/index.mjs")).default;
const planningManifest = JSON.parse(fs.readFileSync(new URL("../modules/planning/module.json", import.meta.url), "utf8"));
const read = (lang) => JSON.parse(fs.readFileSync(new URL(`../modules/live-status/locales/${lang}.json`, import.meta.url), "utf8"));
const fr = read("fr"), en = read("en");

const T0 = Date.parse("2026-12-24T10:00:00Z");
const H = 3_600_000, DAY = 24 * H;
const iso = (ms) => new Date(ms).toISOString();
beforeEach(() => { mock.timers.reset(); mock.timers.enable({ apis: ["Date"], now: T0 }); N.resetNext(); N.timing.waitMs = 2_500; });
afterEach(() => mock.timers.reset());

const slot = (id, startMs, over = {}) => ({ id, title: `Soiree ${id}`, start: iso(startMs), end: iso(startMs + 2 * H), timezone: "Europe/Brussels", ...over });
const planningCtx = (items, settings = {}) => fakeCtx({ moduleId: "planning", settings: { timezone: "Europe/Brussels", ...settings }, messages: fr, locale: "fr", rawgConfigured: false, topics: { "planning.slot": () => items } });
/** A site: the real planning service on `items` (null: module not installed), Live status with `own` settings. */
function site(items, { own = {}, locale = "fr", messages = fr, broken = false } = {}) {
  const methods = { next: () => planning.services["planning.next"].next(planningCtx(items ?? [])) };
  const serviceInstances = items === null ? {} : { "planning.next": [{ instance: "pl0", name: "Planning", methods: broken ? { next: () => { throw new Error("down"); } } : methods }] };
  return fakeCtx({ key: "live-status", settings: own, serviceInstances, messages, locale, siteUrl: "https://www.example.org" });
}
const banner = (ctx) => def.slots["layout.banner"](ctx);
const textOf = async (ctx) => (await banner(ctx))?.[0]?.text ?? null;

test("manifest: setting on by default, the need is optional, the offer is read-only, versions bumped, FR/EN parity", async () => {
  const m = await assertValidManifest(manifest);
  assert.equal(m.version, "1.7.0");
  assert.equal(m.settings.find((s) => s.key === "announceNext").default, true);
  const need = m.requires.find((r) => r.service === "planning.next");
  assert.equal(need.optional, true);
  assert.equal(planningManifest.version, "2.13.0");
  assert.deepEqual(planningManifest.offers.find((o) => o.service === "planning.next").readOnly, ["next"]);
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const k of ["next", "nextGame"]) assert.deepEqual(fr[k].match(/\{\w+\}/g)?.sort(), en[k].match(/\{\w+\}/g)?.sort(), k);
});

test("offline with a stream to come: title-less line with day, hour, zone name and game", async () => {
  const ctx = site([slot("a", Date.parse("2026-12-24T19:00:00Z"), { games: ["Zelda", "Mario"] })]);
  const text = await textOf(ctx);
  assert.match(text, /^Prochain stream : jeudi 24 décembre/);
  assert.match(text, /20:00 UTC\+1/, "hour in the site zone, with its name");
  assert.match(text, / · Zelda$/);
  assert.doesNotMatch(text, /Mario|Soiree/, "first game only, no title, nothing else");
  assert.equal((await banner(ctx))[0].tone, "info");
});

test("language of the visitor", async () => {
  const text = await textOf(site([slot("a", Date.parse("2026-12-24T19:00:00Z"))], { locale: "en", messages: en }));
  assert.match(text, /^Next stream: Thursday, December 24/);
});

test("only a future, not cancelled stream: cancelled, started and past ones are skipped", async () => {
  const items = [slot("past", T0 - 3 * H), slot("under-way", T0 - 30 * 60_000), slot("off", T0 + 2 * H, { status: "cancelled" }), slot("ok", T0 + 2 * DAY, { games: ["Celeste"] })];
  assert.match(await textOf(site(items)), /Prochain stream : samedi 26 décembre.* · Celeste/);
});

test("nothing: empty schedule, only cancelled/started streams, module absent, service broken, stream beyond 30 days", async () => {
  assert.equal(await textOf(site([])), null);
  assert.equal(await textOf(site([slot("c", T0 + H, { status: "cancelled" }), slot("s", T0 - H)])), null);
  assert.equal(await textOf(site(null)), null);
  assert.equal(await textOf(site([], { broken: true })), null);
  assert.equal(await textOf(site([slot("far", T0 + 45 * DAY)])), null);
});

test("setting off: nothing, and the schedule is not even asked", async () => {
  let asked = 0;
  const ctx = fakeCtx({ key: "live-status", settings: { announceNext: false }, serviceInstances: { "planning.next": [{ instance: "p", name: "P", methods: { next: () => { asked++; return { ok: true, next: null }; } } }] }, messages: fr, locale: "fr" });
  assert.equal(await textOf(ctx), null);
  assert.equal(asked, 0);
});

test("whole-day stream: day only, no hour; still announced during its own day", async () => {
  const items = [slot("d", Date.parse("2026-12-26T00:00:00Z"), { allDay: true, day: "2026-12-26", end: iso(Date.parse("2026-12-27T00:00:00Z")) })];
  const text = await textOf(site(items));
  assert.match(text, /^Prochain stream : samedi 26 décembre$/);
});

test("answer kept 60 s: one question for many visitors, a new one after; a slow schedule never holds the page", async () => {
  let asked = 0;
  const methods = { next: () => { asked++; return { ok: true, next: { title: "Soiree x", start: iso(T0 + 5 * H), allDay: false, timeZone: "UTC" } }; } };
  const ctx = fakeCtx({ key: "live-status", serviceInstances: { "planning.next": [{ instance: "p", name: "P", methods }] }, messages: fr, locale: "fr" });
  await Promise.all([banner(ctx), banner(ctx), banner(ctx)]);
  await banner(ctx);
  assert.equal(asked, 1);
  mock.timers.setTime(T0 + 61_000);
  await banner(ctx);
  assert.equal(asked, 2);
  N.resetNext(); N.timing.waitMs = 20; mock.timers.reset();
  const slow = fakeCtx({ key: "live-status", serviceInstances: { "planning.next": [{ instance: "p", name: "P", methods: { next: () => new Promise((r) => setTimeout(() => r({ ok: true, next: null }), 300)) } }] }, messages: fr, locale: "fr" });
  const t = Date.now();
  assert.equal(await banner(slow), null);
  assert.ok(Date.now() - t < 200);
});

test("planning.next: public data only, no partner, no note, no link; title cleaned", async () => {
  const items = [slot("a", T0 + 3 * H, { title: "Soiree\u0007  avec\n lune_douce", games: ["Zelda"], partners: ["etoile_nord"], description: "note privee", url: "https://example.org/x" })];
  const r = await planning.services["planning.next"].next(planningCtx(items));
  assert.deepEqual(Object.keys(r.next).sort(), ["allDay", "game", "start", "timeZone", "title"]);
  assert.equal(r.next.title, "Soiree avec lune_douce");
  assert.equal(r.next.timeZone, "Europe/Brussels");
  assert.deepEqual(await planning.services["planning.next"].next(planningCtx([])), { ok: true, next: null });
});

test("live now: no announcement of the next stream (the live banner stays as before)", async () => {
  const st = { live: true, known: true, configured: true, channel: "etoile_nord", displayName: "etoile_nord", title: "x", game: "y", viewers: 3 };
  const ctx = fakeCtx({ key: "live-status", serviceInstances: {
    "twitch.live": [{ instance: "t0", name: "T", methods: { channel: () => ({ channel: "etoile_nord", ready: true, missing: [] }), status: () => st } }],
    "planning.next": [{ instance: "p", name: "P", methods: { next: () => ({ ok: true, next: { title: "x", start: iso(T0 + H), allDay: false, timeZone: "UTC" } }) } }],
  }, messages: { ...fr, live: "{channel} est en direct" }, locale: "fr", siteUrl: "https://www.example.org" });
  const b = await banner(ctx);
  assert.equal(b[0].tone, "success");
  assert.doesNotMatch(JSON.stringify(b), /Prochain stream/);
});

test("admin: one line, only while the Stream schedule module is missing and the announcement is on", async () => {
  const st = { live: false, known: true, configured: true, channel: "etoile_nord", displayName: "etoile_nord" };
  const twitch = [{ instance: "t0", name: "T", methods: { channel: () => ({ channel: "etoile_nord", ready: true, missing: [] }), status: () => st } }];
  const planningInst = [{ instance: "p", name: "P", methods: { next: () => ({ ok: true, next: null }) } }];
  const admin = (serviceInstances, own = {}) => fakeCtx({ key: "live-status", settings: own, serviceInstances, messages: fr, locale: "fr", siteUrl: "https://www.example.org" });
  const cardsOf = async (c) => (await def.adminPanel(c)).filter((b) => b.id === "next");
  assert.equal((await cardsOf(admin({ "twitch.live": twitch, "planning.next": planningInst }))).length, 0, "nothing when all is well");
  const [card] = await cardsOf(admin({ "twitch.live": twitch }));
  assert.equal(card?.state, "notConfigured");
  assert.equal(card.setup[0].type, "suggestInstall");
  assert.equal((await cardsOf(admin({ "twitch.live": twitch }, { announceNext: false }))).length, 0, "nothing when turned off");
});
