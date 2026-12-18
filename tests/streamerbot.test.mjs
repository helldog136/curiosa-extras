// Streamer.bot connector: pairing, allow list, poll and acknowledgements, live, cut switch, signals from Streamer.bot, service contract, topics, the copied C# code, admin page.
// No network: a fake Streamer.bot below plays the copied C# code (pair once, poll, run BY NAME, acknowledge) against the module's routes; the clock is simulated.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";
import { assertConnectionStates, adminPageErgonomicsProblems } from "./helpers/connectionKit.mjs";

const DIR = new URL("../modules/streamerbot", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), fr = readJson("locales/fr.json"), en = readJson("locales/en.json");
const def = (await import("../modules/streamerbot/index.mjs")).default;
const B = await import("../modules/streamerbot/bridge.mjs");
const S = await import("../modules/streamerbot/store.mjs");
const L = await import("../modules/streamerbot/live.mjs");
const A = await import("../modules/streamerbot/admin.mjs");
const { csharp, signalCsharp } = await import("../modules/streamerbot/script.mjs");

const T0 = Date.parse("2026-12-03T20:00:00Z");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const ALL_RIGHTS = manifest.rights.map((r) => r.id);
const defaults = Object.fromEntries(manifest.settings.filter((s) => s.default !== undefined).map((s) => [s.key, s.default]));
const service = () => def.services["streamerbot.bridge"];
const BASE = "https://site.example.test/m/sb";

/** A site with the connector. `live`: what "My Twitch channel" answers (null = not installed); `botNames`: the names the Twitch bot publishes. */
function world(o = {}) {
  B.resetMemory(); L.resetLive();
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now: T0 });
  const live = { known: true, live: true, ...o.live };
  const ctx = fakeCtx({
    key: "sb", moduleId: "streamerbot", name: "Streamer.bot", basePath: null, locale: o.locale ?? "fr", defaultLocale: "fr", locales: ["fr", "en"], messages: o.locale === "en" ? en : fr,
    settings: { ...defaults, ...o.settings }, permissions: manifest.permissions, siteUrl: "https://site.example.test", logEvents: manifest.logEvents,
    topics: { "streamerbot.actions": () => (o.botNames ?? []).map((name) => ({ name })) },
    serviceInstances: o.live === null ? {} : { "twitch.live": [{ instance: "chan", methods: { status: () => live } }] },
  });
  const rights = o.rights ?? ALL_RIGHTS;
  ctx.can = (r) => rights.includes(r);
  return { ctx, live, tick: (ms) => mock.timers.tick(ms), done: () => mock.timers.reset() };
}

/** Calls a route of the module as Streamer.bot would (its own address, a fixed visitor). */
function send(w, path, { method = "GET", token, body, slug } = {}) {
  const name = path.split("?")[0];
  const headers = { "x-forwarded-for": "203.0.113.7", ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) };
  w.ctx.params = slug ? { slug } : {};
  const route = slug ? def.routes["event/:slug"] : def.routes[name];
  return route(new Request(`${BASE}/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), w.ctx);
}

/** A fake Streamer.bot: the logic of the copied C# code. `actions`: the names that exist in it (name → function). */
class FakeStreamerbot {
  constructor(w, code, actions = {}) { Object.assign(this, { w, code, actions, token: null, cursor: "0", ran: [], acks: [] }); }
  async step() {
    if (!this.token) {
      const r = await send(this.w, "pair", { method: "POST", body: { code: this.code } });
      const b = await r.json();
      if (r.status !== 200) return { status: r.status, body: b };
      this.token = b.token;
    }
    const r = await send(this.w, `pull?cursor=${this.cursor}`, { token: this.token });
    const answer = await r.json();
    if (r.status === 401) this.token = null;
    if (r.status !== 200) return { status: r.status, body: answer };
    this.cursor = String(answer.cursor);
    for (const order of answer.actions) {
      const fn = this.actions[order.name];
      if (fn) { fn(order.args); this.ran.push(order); }
      const ack = { id: order.id, status: fn ? "done" : "ignored", code: fn ? "ok" : "unmapped" };
      this.acks.push((await send(this.w, "ack", { method: "POST", token: this.token, body: ack })).status);
    }
    return { status: 200, body: answer };
  }
}
async function paired(w, actions = { Confettis: () => {} }) {
  const { code } = await B.createPairing(w.ctx);
  const sb = new FakeStreamerbot(w, code, actions);
  assert.equal((await sb.step()).status, 200);
  w.tick(1100);
  return sb;
}

/* ───────────── Manifest, languages ───────────── */

test("the manifest is valid and declares the exact contract", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(manifest.minCore, "0.63.0", "the core that offers admin buttons to assistants (assistantActions; provisional until the core release)");
  assert.deepEqual(manifest.offers.map((o) => [o.service, o.version]), [["streamerbot.bridge", 1]]);
  assert.deepEqual(manifest.consumes.map((c) => c.topic), ["streamerbot.actions"]);
  assert.deepEqual(Object.keys(def.exports).sort(), manifest.provides.map((p) => p.topic).sort());
  assert.deepEqual(Object.keys(def.routes).sort(), ["ack", "event/:slug", "pair", "pull"]);
});

test("French and English: same keys, same variables, nothing empty", () => {
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();
  for (const k of Object.keys(fr)) { assert.ok(fr[k] && en[k], k); assert.equal(vars(fr[k]), vars(en[k]), k); }
});

/* ───────────── Pairing ───────────── */

test("pairing: the code works once; the token is given once and only its hash is kept", async () => {
  const w = world();
  const { code } = await B.createPairing(w.ctx);
  const first = await send(w, "pair", { method: "POST", body: { code: code.toLowerCase() } });
  const body = await first.json();
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(body).sort(), ["ok", "pollSeconds", "token"]);
  const dump = JSON.stringify(w.ctx.dumpStore());
  assert.ok(!dump.includes(body.token)); assert.ok(dump.includes(sha(body.token)));
  const again = await send(w, "pair", { method: "POST", body: { code } });
  assert.equal(again.status, 400);
  w.done();
});

test("pairing: 5 wrong tries cancel the code", async () => {
  const w = world();
  const { code } = await B.createPairing(w.ctx);
  for (let i = 0; i < 5; i++) assert.equal((await send(w, "pair", { method: "POST", body: { code: "AAAAAAAA" } })).status, 400);
  assert.equal((await send(w, "pair", { method: "POST", body: { code } })).status, 400);
  w.done();
});

test("a wrong token gets 401, then 429 after 20 refusals", async () => {
  const w = world();
  await paired(w);
  for (let i = 0; i < 20; i++) assert.equal((await send(w, "pull", { token: "x".repeat(43) })).status, 401);
  assert.equal((await send(w, "pull", { token: "x".repeat(43) })).status, 429);
  w.done();
});

/* ───────────── Allow list and orders ───────────── */

test("only an allowed name leaves the site; Streamer.bot runs it by name with three cleaned words", async () => {
  const w = world();
  const got = [];
  const sb = await paired(w, { Confettis: (args) => got.push(args) });
  assert.deepEqual(await service().enqueue(w.ctx, { name: "Confettis", ref: "r1" }), { ok: false, reason: "unknown_key" }, "not on the list yet");
  assert.equal((await B.allowAdd(w.ctx, "Confettis")).ok, true);
  const r = await service().enqueue(w.ctx, { name: "confettis", viewer: "etoile_nord", reward: "Pluie <b>dorée</b>", text: "Bravo https://x.example.test", ref: "r2" });
  assert.equal(r.ok, true);
  await sb.step();
  assert.equal(sb.ran.length, 1);
  assert.equal(sb.ran[0].name, "Confettis", "the name as written in the list");
  assert.deepEqual(got[0], { user: "etoile_nord", reward: "Pluie dorée", message: "Bravo" });
  assert.deepEqual(Object.keys(sb.ran[0]).sort(), ["args", "expiresAt", "id", "name"], "no code, nothing else");
  const res = await def.exports["streamerbot.result"](w.ctx, {});
  assert.deepEqual(res.map((x) => [x.ref, x.status, x.code]), [["r2", "done", "ok"]]);
  w.done();
});

test("names published by the Twitch bot are allowed too, and a name Streamer.bot does not know is reported", async () => {
  const w = world({ botNames: ["Lune douce", "<script>"] });
  const sb = await paired(w, {});
  assert.equal((await service().enqueue(w.ctx, { name: "Lune douce", ref: "r1" })).ok, true);
  assert.equal((await service().enqueue(w.ctx, { name: "<script>", ref: "r2" })).reason, "unknown_key");
  await sb.step();
  const res = await def.exports["streamerbot.result"](w.ctx, {});
  assert.deepEqual(res.map((x) => [x.status, x.code]), [["ignored", "unmapped"]]);
  const o = await A.overview(w.ctx);
  assert.deepEqual(o.unmapped.map((u) => u.name), ["Lune douce"]);
  assert.ok(w.ctx.dumpLog().some((l) => l.action === "action.unknown"));
  w.done();
});

test("outside a live a viewer's action is refused, the owner's test still runs", async () => {
  const w = world({ live: { live: false } });
  const sb = await paired(w);
  await B.allowAdd(w.ctx, "Confettis");
  assert.equal((await service().enqueue(w.ctx, { name: "Confettis", ref: "r1" })).reason, "not_live");
  assert.equal((await B.testSend(w.ctx, { name: "Confettis" })).ok, true);
  await sb.step();
  assert.equal(sb.ran.length, 1); assert.equal(sb.ran[0].test, true);
  w.done();
});

test("an action not fetched in time is given up (60 s by default)", async () => {
  const w = world();
  await paired(w);
  await B.allowAdd(w.ctx, "Confettis");
  w.tick(30_000);
  assert.equal((await service().enqueue(w.ctx, { name: "Confettis", ref: "r1" })).ok, true);
  w.tick(61_000);
  const res = await def.exports["streamerbot.result"](w.ctx, {});
  assert.deepEqual(res.map((x) => x.status), ["expired"]);
  w.done();
});

test("cut everything: what waits is refused, a moderator can cut but not resume", async () => {
  const w = world();
  await paired(w);
  await B.allowAdd(w.ctx, "Confettis");
  await service().enqueue(w.ctx, { name: "Confettis", ref: "r1" });
  assert.deepEqual(await service().stop(w.ctx, { by: "mod:lune_douce" }), { ok: true, enabled: false });
  assert.deepEqual((await def.exports["streamerbot.result"](w.ctx, {})).map((x) => [x.status, x.code]), [["refused", "off"]]);
  assert.equal((await service().enqueue(w.ctx, { name: "Confettis", ref: "r2" })).reason, "off");
  assert.equal((await service().start(w.ctx, { by: "mod:lune_douce" })).reason, "forbidden");
  assert.equal((await service().start(w.ctx, { by: "owner" })).ok, true);
  const history = JSON.stringify(w.ctx.dumpLog());
  assert.ok(!history.includes("lune_douce"), "never a username in the history");
  w.done();
});

/* ───────────── Signals from Streamer.bot ───────────── */

test("the secret event address records a scene (Fetch URL, GET) and an event (POST); a wrong address looks like none", async () => {
  const w = world();
  const r = await B.createEventAddress(w.ctx);
  assert.equal(r.ok, true);
  assert.equal((await send(w, `event/x?kind=scene&value=Jeu`, { slug: "x".repeat(32) })).status, 404);
  assert.equal((await send(w, `event/s?kind=scene&value=${encodeURIComponent("Discussion <i>du soir</i>")}`, { slug: r.secret })).status, 200);
  assert.equal((await send(w, "event/s", { method: "POST", slug: r.secret, body: { kind: "event", name: "raid", value: "lune_douce" } })).status, 200);
  assert.equal((await send(w, "event/s?kind=weather&value=x", { slug: r.secret })).status, 400);
  const [state] = await def.exports["streamerbot.state"](w.ctx, {});
  assert.equal(state.scene, "Discussion du soir");
  const signals = await def.exports["streamerbot.signal"](w.ctx, {});
  assert.deepEqual(signals.map((s) => s.kind), ["event", "scene"]);
  assert.ok(!JSON.stringify(w.ctx.dumpStore()).includes(r.secret), "the secret is sealed, never stored in clear");
  w.done();
});

test("a scene name Streamer.bot did not encode (« Jeu & Chat ») arrives whole when value comes last; the C# POST carries any name", async () => {
  const w = world();
  const r = await B.createEventAddress(w.ctx);
  assert.equal((await send(w, "event/s?kind=scene&value=Jeu & Chat", { slug: r.secret })).status, 200);
  assert.equal((await def.exports["streamerbot.state"](w.ctx, {}))[0].scene, "Jeu & Chat");
  assert.equal((await send(w, "event/s?kind=game&value=Tetris&name=x", { slug: r.secret })).status, 200, "value not last: the usual reading");
  assert.equal((await def.exports["streamerbot.state"](w.ctx, {}))[0].game, "Tetris");
  assert.equal((await send(w, "event/s", { method: "POST", slug: r.secret, body: { kind: "scene", value: "Rock & Roll #2" } })).status, 200);
  assert.equal((await def.exports["streamerbot.state"](w.ctx, {}))[0].scene, "Rock & Roll #2");
  w.done();
});

test("a new event address replaces the previous one", async () => {
  const w = world();
  const a = await B.createEventAddress(w.ctx), b = await B.createEventAddress(w.ctx);
  assert.equal((await send(w, "event/s?kind=game&value=Tetris", { slug: a.secret })).status, 404);
  assert.equal((await send(w, "event/s?kind=game&value=Tetris", { slug: b.secret })).status, 200);
  w.done();
});

/* ───────────── The copied C# code ───────────── */

test("the C# code runs actions by name only and carries the address and the code of this site", () => {
  const code = csharp({ base: BASE, code: "ABCD2345" });
  assert.ok(code.includes(`const string Site = "${BASE}";`));
  assert.ok(code.includes('const string Code = "ABCD2345";'));
  assert.equal((code.match(/CPH\.RunAction\(/g) ?? []).length, 1);
  for (const risky of ["CSharpCodeProvider", "Assembly.Load", "Process.Start", "CompileAssembly", "Reflection"]) assert.ok(!code.includes(risky), risky);
  assert.ok(code.split("\n").length <= 60, "short enough to read before pasting");
  assert.ok(!/(^|\s)\/\//m.test(code), "no line comment: the code stays valid if the newlines are lost when copied");
  assert.ok(!csharp({ base: 'x"; Evil(); "', code: "A" }).includes('x"; Evil'), "a quote cannot close the string");
  const signal = signalCsharp({ address: `${BASE}/event/abc` });
  assert.ok(!/(^|\s)\/\//m.test(signal) && !signal.includes("RunAction"), "the signal code only sends, and survives lost newlines");
});

test("the timer step follows the advised interval setting", async () => {
  const w = world({ settings: { pollSeconds: 10 } });
  await A.actions.pair.run(w.ctx, {});
  const setup = conn(await render(w), "sb").setup;
  assert.ok(setup.some((b) => b.type === "markdown" && b.text.includes(" 10 secondes")));
  w.done();
});

/* ───────────── Admin page (rendered blocks) ───────────── */

const render = async (w, query = {}) => def.adminPanel(w.ctx, { query });
const conn = (blocks, id) => blocks.find((b) => b.type === "connection" && b.id === id);

test("the page in its three states follows R33 (core kit)", async () => {
  const w1 = world();
  const notConfigured = await render(w1);
  const w2 = world();
  await paired(w2);
  const configured = await render(w2);
  w2.tick(120_000);
  const degraded = await render(w2);
  assertConnectionStates({ notConfigured, configured, degraded });
  assert.equal(conn(notConfigured, "sb").state, "notConfigured");
  assert.equal(conn(configured, "sb").state, "configured");
  assert.equal(conn(degraded, "sb").state, "degraded");
  w1.done(); w2.done();
});

test("while not paired, the setup shows the code to paste, with a valid pairing code inside", async () => {
  const w = world();
  await A.actions.pair.run(w.ctx, {});
  const blocks = await render(w);
  const setup = conn(blocks, "sb").setup;
  assert.ok(setup.some((b) => b.type === "markdown" && b.text.includes(" 3 secondes")), "the timer step says the interval of the setting");
  assert.ok(setup.some((b) => b.type === "html" && b.html.includes('class="sb-tip"') && b.html.includes("expérimental")), "Windows, Linux and macOS: in a tip of step 1");
  const copy = setup.find((b) => b.type === "copy");
  const code = /const string Code = "([A-Z0-9]{8})";/.exec(copy.text)[1];
  const sb = new FakeStreamerbot(w, code, {});
  assert.equal((await sb.step()).status, 200, "the code shown is the one the site accepts");
  w.done();
});

test("the allowed actions: one searchable table with the origin written and coloured; adding with one field", async () => {
  const w = world({ botNames: ["Lune douce"] });
  assert.ok(!(await render(w)).some((b) => b.type === "table" && b.columns[0] === fr.allow_col_name), "not before Streamer.bot is paired");
  await paired(w);
  await A.actions.allowAdd.run(w.ctx, { name: "Confettis" });
  const blocks = await render(w);
  const table = blocks.find((b) => b.type === "table" && b.columns[0] === fr.allow_col_name);
  assert.equal(table.searchable, true);
  assert.deepEqual(table.rows.map((r) => [r[0], r[1].text ?? r[1], r[1].badge ?? null]), [["Confettis", "", null], ["Lune douce", fr.from_bot, "info"]], "only the exception is written (R14)");
  assert.deepEqual(table.filters, [{ column: 1 }], "a filter only when the origins are mixed");
  const form = blocks.find((b) => b.type === "adminForm" && b.action === "allowAdd");
  assert.equal(form.fields.length, 1);
  const dup = await A.actions.allowAdd.run(w.ctx, { name: "confettis" });
  assert.equal(dup.errors.name, fr.allow_e_dup);
  w.done();
});

test("the events card: no address, waiting with the codes to paste, configured with the scene", async () => {
  const w = world();
  assert.equal(conn(await render(w), "events").state, "notConfigured");
  await A.actions.eventOn.run(w.ctx, {});
  const waiting = conn(await render(w), "events");
  assert.equal(waiting.state, "notConfigured");
  const [code, fetchUrl] = waiting.setup.filter((b) => b.type === "copy");
  assert.ok(code.text.includes('TryGetArg("obs.sceneName"') && code.text.includes('TryGetArg("gameName"'), "the C# code reads the variables the step names");
  assert.match(fetchUrl.text, /\?kind=event&name=raid$/, "Fetch URL only with a fixed name, never a variable in the address");
  const secret = /\/m\/sb\/event\/([A-Za-z0-9_-]+)\?/.exec(fetchUrl.text)[1];
  assert.ok(code.text.includes(`/m/sb/event/${secret}"`));
  assert.equal((await send(w, "event/s?kind=scene&value=Jeu", { slug: secret })).status, 200);
  const done = conn(await render(w), "events");
  assert.equal(done.state, "configured");
  assert.ok(done.summary.includes("Jeu"));
  assert.ok(!JSON.stringify(await render(w)).includes(secret), "once configured, the address is no longer shown");
  w.done();
});

test("each page passes the core's admin ergonomics check, in French and English", async () => {
  for (const locale of ["fr", "en"]) {
    const w = world({ locale, botNames: ["Lune douce"] });
    await paired(w);
    await B.allowAdd(w.ctx, "Confettis");
    await B.testSend(w.ctx, { name: "Confettis" });
    const blocks = await render(w);
    const problems = adminPageErgonomicsProblems ? adminPageErgonomicsProblems(blocks, { locale }) : [];
    assert.deepEqual(problems, [], `${locale}: ${JSON.stringify(problems)}`);
    assert.ok(!blocks.some((b) => b.type === "table" && b.columns[0] === (locale === "en" ? en : fr).jr_col), "the log has no list line of its own");
    w.done();
  }
});

test("rights: a person without the right to manage sees no setup and no form to add", async () => {
  const w = world({ rights: ["sb.stop"] });
  const blocks = await render(w);
  assert.deepEqual(conn(blocks, "sb").setup, []);
  assert.ok(!blocks.some((b) => b.type === "adminForm" && b.action === "allowAdd"));
  assert.equal(def.adminActions.stop.right, "sb.stop");
  for (const k of ["start", "pair", "unpair", "clearLog", "allowAdd", "allowRemove", "eventOn", "eventOff"]) assert.equal(def.adminActions[k].right, "sb.manage", k);
  assert.equal(def.adminActions.test.right, "sb.test");
  w.done();
});
