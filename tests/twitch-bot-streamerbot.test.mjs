// "Run a Streamer.bot action" in the Twitch bot (1.25.0), wired to the REAL Streamer.bot connector (service `streamerbot.bridge`, topics `streamerbot.result`
// and `streamerbot.actions`). Only Twitch and Streamer.bot are fakes: the fake Streamer.bot plays the copied C# code (poll, run by name, acknowledge).
//   - the reward form offers the choice once the connector is installed; the action gets a stable key `perso:<name>` with the target "streamerbot";
//   - the name is published to the connector's allow list, a redemption reaches Streamer.bot by name and is validated, or refunded with a reason that says "Streamer.bot";
//   - a Streamer.bot action never goes to the home, never follows the state of the home, and never enters `home.actions`.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { fakeRewardsApi } from "./helpers/fakeRewards.mjs";

const read = (m, p) => JSON.parse(fs.readFileSync(new URL(`../modules/${m}/${p}`, import.meta.url), "utf8"));
const botFr = read("twitch-bot", "locales/fr.json"), botEn = read("twitch-bot", "locales/en.json");
const sbManifest = read("streamerbot", "module.json"), sbFr = read("streamerbot", "locales/fr.json");
const sbDef = (await import("../modules/streamerbot/index.mjs")).default;
const botDef = (await import("../modules/twitch-bot/index.mjs")).default;
const SB = await import("../modules/streamerbot/bridge.mjs");
const SL = await import("../modules/streamerbot/live.mjs");
const SA = await import("../modules/streamerbot/admin.mjs");
const es = await import("../modules/twitch-bot/eventsub.mjs");
const S = await import("../modules/twitch-bot/state.mjs");
const SRC = await import("../modules/twitch-bot/sources.mjs");
const R = await import("../modules/twitch-bot/rewards.mjs");
const J = await import("../modules/twitch-bot/redeem.mjs");
const ACT = await import("../modules/twitch-bot/actions.mjs");
const BotAdmin = await import("../modules/twitch-bot/admin.mjs");
const RA = await import("../modules/twitch-bot/rewardsAdmin.mjs");
const { settingsOf } = await import("../modules/twitch-bot/settings.mjs");

const T0 = Date.parse("2026-12-03T20:00:00Z");
const sbDefaults = Object.fromEntries(sbManifest.settings.filter((s) => s.default !== undefined).map((s) => [s.key, s.default]));

/** The site: the real Twitch bot and, unless `noSb`, the real Streamer.bot connector. */
function world(o = {}) {
  SB.resetMemory(); SL.resetLive(); S.resetMemory(); SRC.resetSources(); R.resetRewards(); J.resetRedeem(); J.resetSims();
  mock.timers.reset(); mock.timers.enable({ apis: ["Date"], now: T0 });
  const locale = o.locale ?? "fr";
  const live = { known: true, live: o.live !== false };
  const sb = fakeCtx({
    key: "sb", moduleId: "streamerbot", name: "Connecteur Streamer.bot", basePath: null, locale, defaultLocale: "fr", locales: ["fr", "en"], messages: sbFr, settings: sbDefaults,
    permissions: sbManifest.permissions, siteUrl: "https://site.example.test", logEvents: sbManifest.logEvents,
    topics: { "streamerbot.actions": (opts) => botDef.exports["streamerbot.actions"](bot, opts) },
    serviceInstances: { "twitch.live": [{ instance: "camille", methods: { status: () => live } }] },
  });
  sb.can = () => true;
  const svc = sbDef.services["streamerbot.bridge"];
  const tw = fakeRewardsApi();
  const acct = { ok: true, channel: "camille", ready: true, https: true, status: "ok", login: "camille", userId: "100", scopes: [...es.SCOPES.own, ...es.REWARD_SCOPES], wanted: [], adminPath: "/admin/instances/tw1" };
  const bot = fakeCtx({
    key: "bot", moduleId: "twitch-bot", locale, defaultLocale: "fr", locales: ["fr", "en"], messages: locale === "en" ? botEn : botFr, siteUrl: "https://site.example.test",
    settings: { onlyWhenLive: true, timezone: "Europe/Paris" },
    instances: o.noSb ? [] : [{ id: "s1", key: "sb", module: "streamerbot", basePath: null, name: "Connecteur Streamer.bot", adminPath: "/admin/instances/s1" }],
    topics: { "social.stat": [], "planning.slot": [], "social.link": [], "ha.result": [], "ha.state": [], "streamerbot.result": (opts) => sbDef.exports["streamerbot.result"](sb, opts) },
    services: o.noSb ? {} : { "streamerbot.bridge": Object.fromEntries(Object.keys(svc).map((m) => [m, (args) => svc[m](sb, args)])) },
    serviceInstances: {
      "twitch.api": [{ instance: "camille", name: "camille", methods: { account: () => acct, wantScopes: () => ({ ok: true }), connectLink: () => ({ ok: true, url: "https://id.twitch.tv/x" }), disconnect: () => ({ ok: true }), request: (a) => tw.request(a) } }],
      "twitch.live": [{ instance: "camille", name: "camille", methods: { status: () => ({ channel: "camille", configured: true, known: true, live: o.live !== false, title: "T", game: "G", startedAt: new Date(T0 - 3_600_000).toISOString() }) } }],
    },
  });
  bot.can = () => true;
  return { sb, bot, tw, tick: (ms) => mock.timers.tick(ms) };
}
const done = () => mock.timers.reset();

/** The fake Streamer.bot (the copied C# code): pairs, polls, runs what exists BY NAME, acknowledges. */
async function streamerbot(w, existing) {
  const call = (path, { method = "GET", token, body } = {}) => sbDef.routes[path.split("?")[0]](new Request(`https://site.example.test/m/sb/${path}`, { method, headers: { "x-forwarded-for": "203.0.113.8", ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), w.sb);
  const { code } = await SB.createPairing(w.sb);
  const { token } = await (await call("pair", { method: "POST", body: { code } })).json();
  const client = { ran: [], cursor: 0 };
  client.step = async () => {
    const answer = await (await call(`pull?cursor=${client.cursor}`, { token })).json();
    client.cursor = answer.cursor;
    for (const order of answer.actions) {
      const ok = existing.includes(order.name);
      if (ok) client.ran.push(order);
      await call("ack", { method: "POST", token, body: { id: order.id, status: ok ? "done" : "ignored", code: ok ? "ok" : "unmapped" } });
    }
  };
  await client.step(); w.tick(1100);
  return client;
}
const enable = (w) => BotAdmin.actions.rewardsEnable.run(w.bot, {});
const create = (w, over) => RA.actions.rewardCreate.run(w.bot, { title: "R", cost: "100", cooldownMin: "", prompt: "", ...over });
const panel = async (w, query = {}) => RA.blocks(w.bot, await BotAdmin.context(w.bot, { declare: false }), query);
const fieldsOf = (blocks, action) => blocks.find((b) => b.type === "adminForm" && b.action === action).fields;
let n = 0;
const redemption = (rw, over = {}) => es.parseRedemption({ id: `red-${++n}-sbsb`, broadcaster_user_id: "100", user_login: "etoile_nord", user_name: "etoile_nord", user_input: "", status: "unfulfilled", reward: { id: rw.tid, title: rw.title, cost: rw.cost }, redeemed_at: new Date(Date.now()).toISOString(), ...over });

test("the form offers « Lancer une action Streamer.bot » only once the connector is installed", async () => {
  const without = world({ noSb: true }); await enable(without);
  const optsWithout = fieldsOf(await panel(without, { rewardNew: "1" }), "rewardCreate").find((f) => f.name === "what").options.map((o) => o.value);
  assert.ok(!optsWithout.includes("streamerbot"));
  done();
  const w = world(); await enable(w);
  const f = fieldsOf(await panel(w, { rewardNew: "1" }), "rewardCreate");
  const what = f.find((x) => x.name === "what");
  assert.ok(what.options.some((o) => o.value === "streamerbot" && o.label === botFr.rw_w_sb));
  assert.deepEqual(f.filter((x) => x.kind !== "hidden" && !x.folded).map((x) => x.name), ["title", "cost", "what"], "short path unchanged: three visible fields");
  done();
});

test("creating the reward: a stable key perso:<name>, the target, the name published to the connector's allow list", async () => {
  const w = world(); await enable(w);
  const r = await create(w, { title: "Pluie de confettis", what: "streamerbot", actionName: "Confettis" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.ok, botFr.rw_created_sb.replace("{title}", "Pluie de confettis").replace("{action}", "Confettis"));
  const [rw] = await R.list(w.bot);
  assert.equal(rw.action, "perso:confettis");
  const list = await ACT.named(w.bot, settingsOf(w.bot));
  assert.deepEqual(list.map((a) => [a.key, a.label, a.target]), [["perso:confettis", "Confettis", "streamerbot"]]);
  assert.deepEqual(await botDef.exports["streamerbot.actions"](w.bot, {}), [{ name: "Confettis" }]);
  assert.deepEqual(await botDef.exports["home.actions"](w.bot, {}), [], "never offered to the home");
  // Renaming keeps the key and the target.
  assert.ok((await RA.actions.actionSave.run(w.bot, { ref: "perso:confettis", name: "Confettis dorés" })).ok);
  const after = await ACT.named(w.bot, settingsOf(w.bot));
  assert.deepEqual(after.map((a) => [a.key, a.target]), [["perso:confettis", "streamerbot"]]);
  // The connector page shows it, origin "Twitch bot".
  await streamerbot(w, []);
  const allow = (await SA.panel(w.sb)).find((b) => b.type === "table" && b.columns[0] === sbFr.allow_col_name);
  assert.deepEqual(allow.rows.map((row) => [row[0], row[1].text]), [["Confettis dorés", sbFr.from_bot]]);
  done();
});

test("a redemption reaches Streamer.bot by name with the viewer, is validated at Twitch; an unknown action is refunded with a Streamer.bot reason", async () => {
  const w = world(); await enable(w);
  await create(w, { title: "Pluie de confettis", what: "streamerbot", actionName: "Confettis", needsInput: "on" });
  await create(w, { title: "Danse", what: "streamerbot", actionName: "Danse" });
  const client = await streamerbot(w, ["Confettis"]);
  const [confettis, danse] = await R.list(w.bot);
  const a = await J.processRedemption(w.bot, redemption(confettis, { user_input: "Bravo https://x.example.test" }));
  assert.equal(a.result, "waiting");
  const b = await J.processRedemption(w.bot, redemption(danse));
  assert.equal(b.result, "waiting");
  await client.step();
  assert.deepEqual(client.ran.map((o) => [o.name, o.args.user, o.args.reward, o.args.message]), [["Confettis", "etoile_nord", "Pluie de confettis", "Bravo"]]);
  w.tick(2000);
  await J.reconcile(w.bot, { force: true });
  const journal = await J.journal(w.bot);
  const by = (title) => journal.find((d) => d.title === title);
  assert.equal(by("Pluie de confettis").status, "done");
  assert.equal(by("Danse").status, "refunded");
  assert.equal(by("Danse").reason, "sb_unmapped");
  assert.ok(botFr.rw_reason_sb_unmapped.includes("Streamer.bot"));
  done();
});

test("refusals of the connector become reasons in the person's words; the state of the home never pauses a Streamer.bot reward", async () => {
  const w = world({ live: false }); await enable(w);
  await create(w, { title: "Pluie de confettis", what: "streamerbot", actionName: "Confettis" });
  await streamerbot(w, ["Confettis"]);
  const [rw] = await R.list(w.bot);
  const r = await J.processRedemption(w.bot, redemption(rw));
  assert.equal(r.reason, "not_live");
  await R.applyHouseState(w.bot, settingsOf(w.bot), { enabled: false, live: false, paired: true });
  assert.equal((await R.list(w.bot))[0].pause ?? null, null, "a cut home does not pause a Streamer.bot reward");
  done();
});

test("without the connector, choosing an existing Streamer.bot action says what to install", async () => {
  const w = world(); await enable(w);
  await create(w, { title: "Pluie de confettis", what: "streamerbot", actionName: "Confettis" });
  done();
  const v = world({ noSb: true }); await enable(v);
  await ACT.commit(v.bot, { isNew: true, action: { key: "perso:confettis", label: "Confettis", target: "streamerbot" } });
  const r = await create(v, { title: "Encore", what: "named:perso:confettis" });
  assert.equal(r.errors.what, botFr.rw_err_action_sb);
  const blocks = await panel(v);
  assert.ok(blocks.some((b) => b.type === "suggestInstall" && b.service === "streamerbot.bridge"), "the core suggests the connector");
  done();
});

test("the simulation of a Streamer.bot reward runs the test through the connector, even outside a live", async () => {
  const w = world({ live: false }); await enable(w);
  await create(w, { title: "Pluie de confettis", what: "streamerbot", actionName: "Confettis" });
  const client = await streamerbot(w, ["Confettis"]);
  const [rw] = await R.list(w.bot);
  const pending = J.simulate(w.bot, settingsOf(w.bot), rw.id, { waitMs: 3000, pollMs: 1 });
  await new Promise((ok) => setImmediate(ok));
  await client.step();
  const r = await pending;
  assert.ok(r.ok);
  assert.ok(["result", "pending"].includes(r.mode));
  assert.equal(client.ran.length, 1); assert.equal(client.ran[0].test, true);
  done();
});

test("French and English: the new texts exist in both languages with the same variables", () => {
  const keys = Object.keys(botFr).filter((k) => /sb/.test(k));
  assert.ok(keys.length >= 10);
  for (const k of keys) {
    assert.ok(botEn[k], k);
    const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();
    assert.equal(vars(botFr[k]), vars(botEn[k]), k);
  }
});
