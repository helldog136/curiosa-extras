// Twitch bot 1.28.0: five advanced settings are fixed values (waits 20 s / 60 s, 12 answers per 30 s, 6 word answers per minute, 10 minutes for a message from Twitch).
// A value saved by an older version is still read (legacySettings, `ctx.legacy`), bounded as before, never rewritten nor cleared; every guard stays.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { world, say, sent, NOW, S, es } from "./helpers/botWorld.mjs";

const DIR = new URL("../modules/twitch-bot", import.meta.url).pathname;
const manifest = JSON.parse(fs.readFileSync(`${DIR}/module.json`, "utf8"));
const SET = await import("../modules/twitch-bot/settings.mjs");
const WH = await import("../modules/twitch-bot/webhook.mjs");
const C = await import("../modules/twitch-bot/commands.mjs");
const tools = (await import("../modules/twitch-bot/tools.mjs")).default;
const { signature } = await import("../modules/twitch-bot/remote.mjs");
const KEYS = ["cooldownGlobal", "cooldownUser", "maxPer30s", "wordsPerMinute", "toleranceMinutes"];
const FIXED_FIELDS = { cdGlobal: 20, cdUser: 60, maxPerWindow: 12, wordsPerMinute: 6, toleranceMin: 10 };
const pick = (s) => Object.fromEntries(Object.keys(FIXED_FIELDS).map((k) => [k, s[k]]));

test("1.28.0: the five settings are gone from the page, declared as legacySettings; the refund notice is folded (rare), stopMods and replyAs are unchanged", () => {
  assert.equal(manifest.version, "1.28.0");
  for (const k of KEYS) assert.equal(manifest.settings.some((s) => s.key === k), false, k);
  assert.deepEqual(manifest.legacySettings.map((x) => x.key), KEYS);
  assert.deepEqual(SET.FIXED, { cooldownGlobal: 20, cooldownUser: 60, maxPer30s: 12, wordsPerMinute: 6, toleranceMinutes: 10 });
  const notice = manifest.settings.find((s) => s.key === "rewardsNotice");
  assert.deepEqual([notice.rare, notice.advanced, notice.tab, notice.default], [true, undefined, "rewards", false]);
  assert.equal(manifest.settings.find((s) => s.key === "stopMods").rare, undefined);
  assert.deepEqual([manifest.settings.find((s) => s.key === "replyAs").advanced, manifest.settings.find((s) => s.key === "rewardWaitSeconds").advanced], [true, true]);
});

test("identity: each value saved by an older version is still read and wins (toleranceMinutes 3 stays 3); nothing saved, no ctx.legacy, unreadable: the fixed values", async () => {
  const saved = { cooldownGlobal: 5, cooldownUser: 300, maxPer30s: 3, wordsPerMinute: 2, toleranceMinutes: 3 };
  const w = world({ settings: saved });
  assert.deepEqual(pick(await SET.readSettings(w.ctx)), { cdGlobal: 5, cdUser: 300, maxPerWindow: 3, wordsPerMinute: 2, toleranceMin: 3 });
  assert.deepEqual(pick(SET.settingsOf(w.ctx)), { cdGlobal: 5, cdUser: 300, maxPerWindow: 3, wordsPerMinute: 2, toleranceMin: 3 }, "settingsOf gives the values read last");
  assert.deepEqual(w.ctx.calls.legacyCleared, [], "never cleared");
  for (const [k, v] of Object.entries(saved)) {   // one at a time: only that one changes
    const one = pick(await SET.readSettings(world({ settings: { [k]: v } }).ctx));
    const field = { cooldownGlobal: "cdGlobal", cooldownUser: "cdUser", maxPer30s: "maxPerWindow", wordsPerMinute: "wordsPerMinute", toleranceMinutes: "toleranceMin" }[k];
    assert.deepEqual(one, { ...FIXED_FIELDS, [field]: v }, k);
  }
  assert.deepEqual(pick(await SET.readSettings(world().ctx)), FIXED_FIELDS, "nothing saved");
  S.resetMemory();
  const old = fakeCtx({ key: "old-core", settings: { maxPer30s: 3 } });
  assert.deepEqual(pick(await SET.readSettings(old)), FIXED_FIELDS, "no ctx.legacy (older core): the fixed values, a leftover setting is not read");
  assert.deepEqual(pick(await SET.readSettings(world({ settings: { cooldownGlobal: -1, cooldownUser: "abc", maxPer30s: 19, wordsPerMinute: 0, toleranceMinutes: 11 } }).ctx)), FIXED_FIELDS, "out of the former bounds: the fixed values");
  const broken = world();
  broken.ctx.legacy.get = async () => { throw new Error("down"); };
  assert.deepEqual(pick(await SET.readSettings(broken.ctx)), FIXED_FIELDS, "a failed read: the fixed values, no error");
});

test("the saved values are read once a minute at most, not for each chat message", async () => {
  const w = world({ settings: { maxPer30s: 4 } });
  let reads = 0;
  const get = w.ctx.legacy.get;
  w.ctx.legacy.get = async (k) => { reads += 1; return get(k); };
  for (let i = 0; i < 5; i++) await SET.readSettings(w.ctx);
  assert.equal(reads, KEYS.length, "one read of the five keys");
  S.memoryOf(w.ctx).limits.at -= SET.SAVED_MS;
  assert.equal((await SET.readSettings(w.ctx)).maxPerWindow, 4);
  assert.equal(reads, 2 * KEYS.length, "read again after a minute");
});

/* ───────────── The guards stay ───────────── */

const signedPost = (secret, body, ts) => {
  const id = `msg-${Math.random()}`;
  const headers = { "twitch-eventsub-message-id": id, "twitch-eventsub-message-timestamp": new Date(ts).toISOString(), "twitch-eventsub-message-type": "webhook_callback_verification", "twitch-eventsub-message-signature": es.sign(secret, id, new Date(ts).toISOString(), body) };
  return new Request("https://site.example.org/m/bot/webhook", { method: "POST", headers, body });
};
const challenge = JSON.stringify({ challenge: "abc-123", subscription: { type: es.TYPE, status: "webhook_callback_verification_pending" } });
async function status(o, ageMin) {
  const w = world(o);
  const secret = await S.ensureSecret(w.ctx);
  return (await WH.handle(signedPost(secret, challenge, NOW - ageMin * 60_000), w.ctx, { now: NOW })).response.status;
}

test("anti-replay: a message from Twitch older than 10 minutes is refused; a saved stricter limit (3 min) still applies; the fixed 10 is the maximum", async () => {
  assert.equal(await status({}, 9), 200);
  assert.equal(await status({}, 11), 403, "a replayed message");
  assert.equal(await status({ settings: { toleranceMinutes: 3 } }, 2), 200);
  assert.equal(await status({ settings: { toleranceMinutes: 3 } }, 4), 403, "the saved 3 minutes still apply");
  assert.equal(await status({ settings: { toleranceMinutes: 30 } }, 11), 403, "a saved value cannot widen it beyond 10 (former bounds)");
});

test("answer cap: 12 answers per 30 s by default, a saved 3 still applies; default waits 20 s / 60 s, a command's own wait still wins", async () => {
  const fixed = world();
  await C.saveCommand(fixed.ctx, { kind: "builtin", id: "jeu" }, { cdGlobal: 0, cdUser: 0 }, { src: { partners: { installed: false, items: [] }, networks: { items: [] }, planning: {}, followers: {} }, t: fixed.ctx.t, prefix: "!" });
  const out = [];
  for (let i = 0; i < 14; i++) out.push((await say(fixed.ctx, "!jeu", { chatterId: String(i) }, NOW + i * 1000)).reason);
  assert.deepEqual([out.filter((x) => x === "ok").length, out.slice(12)], [12, ["rate", "rate"]]);
  const saved = world({ settings: { maxPer30s: 3, cooldownGlobal: 0, cooldownUser: 0 } });
  const few = [];
  for (let i = 0; i < 5; i++) few.push((await say(saved.ctx, "!jeu", { chatterId: String(i) }, NOW + i * 1000)).reason);
  assert.deepEqual(few, ["ok", "ok", "ok", "rate", "rate"]);
  // default waits: 20 s for everyone, 60 s per person
  const waits = world();
  assert.equal((await say(waits.ctx, "!jeu", { chatterId: "1" }, NOW)).reason, "ok");
  assert.equal((await say(waits.ctx, "!jeu", { chatterId: "2" }, NOW + 15_000)).reason, "cooldown");
  assert.equal((await say(waits.ctx, "!jeu", { chatterId: "2" }, NOW + 21_000)).reason, "ok");
  assert.equal((await say(waits.ctx, "!jeu", { chatterId: "1" }, NOW + 45_000)).reason, "cooldown", "same person: 60 s");
  assert.equal((await say(waits.ctx, "!jeu", { chatterId: "1" }, NOW + 61_000)).reason, "ok");
  const longer = world({ settings: { cooldownGlobal: 120 } });
  assert.equal((await say(longer.ctx, "!jeu", { chatterId: "1" }, NOW)).reason, "ok");
  assert.equal((await say(longer.ctx, "!jeu", { chatterId: "2" }, NOW + 60_000)).reason, "cooldown", "a saved 120 s still applies");
  assert.equal(sent(longer.tw).length, 1);
});

test("assistants: no tool takes the five values; the per-command waits are still written and listed, and the remote signature of a command is unchanged", async () => {
  for (const tool of manifest.mcp) for (const k of [...KEYS, "rewardsNotice"]) assert.equal(tool.input?.properties?.[k], undefined, `${tool.name}.${k}`);
  const { ctx } = world({ settings: { cooldownGlobal: 5 } });
  assert.deepEqual(await tools.bot_command_create(ctx, { name: "salut", text: "Bonjour", delayAllSeconds: 45, delayPerPersonSeconds: 90 }), { created: true, name: "salut" });
  const doc = (await C.loadConfig(ctx)).data.custom[0];
  assert.deepEqual([doc.cdGlobal, doc.cdUser], [45, 90]);
  const view = (await tools.bot_commands_list(ctx, { kind: "custom" })).commands[0];
  assert.deepEqual([view.delayAllSeconds, view.delayPerPersonSeconds], [45, 90]);
  assert.equal(signature(doc), JSON.stringify([doc.name, doc.text, true, "everyone", [], 45, 90, null, null, false]), "the signature reads the command's own waits only, never the saved defaults");
});

test("rewards: « Tell the chat when points are given back » is still read as before (off by default)", () => {
  assert.equal(SET.settingsOf(world().ctx).rewardsNotice, false);
  assert.equal(SET.settingsOf(world({ settings: { rewardsNotice: true } }).ctx).rewardsNotice, true);
});
