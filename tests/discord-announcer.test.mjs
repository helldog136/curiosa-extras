import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";

const { assertConnectionStates } = await import(pathToFileURL(path.join(process.env.CURIOSA_DIR ?? process.cwd(), "testsupport/ergonomics.mjs")).href);
const DIR = new URL("../modules/discord-announcer", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifestJson = readJson("module.json");
const source = fs.readFileSync(`${DIR}/index.mjs`, "utf8");
const mod = await import("../modules/discord-announcer/index.mjs");
const def = mod.default;
const HOOK = "https://discord.com/api/webhooks/123456/abc-DEF_9";
const NOW = Date.parse("2030-06-01T12:00:00Z");
const ago = (h) => new Date(NOW - h * 3600_000).toISOString();

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
function mockFetch(handler = () => ({ ok: true, status: 204 })) {
  const calls = [];
  globalThis.fetch = async (url, init) => { const body = JSON.parse(init.body); calls.push({ url, body }); const r = handler(calls.length, body); return { ok: r.ok, status: r.status, statusText: "x", text: async () => r.text ?? "" }; };
  return calls;
}
// The sending address is no longer a setting: a site that still holds it as one hands it over (see "hand-over" below), so the tests start from that state.
// Since 1.6.0 the three timings are fixed and their former settings are `legacySettings` too: declared (absent = null), like the real core does.
const ctxWith = (topics, { webhookUrl = HOOK, legacy = {}, ...settings } = {}) => fakeCtx({ key: "discord", messages: readJson("locales/en.json"), settings, legacy: { webhookUrl, freshHours: null, liveCooldownHours: null, youtubeCheckMinutes: null, ...legacy }, topics });
const entry = (title, path, publishedAt) => ({ title, path, publishedAt, source: { instance: "blog", module: "blog", name: "Blog" } });

test("manifeste valide, réglages lus déclarés, parité en/fr, clés ctx.t existantes", () => {
  const r = parseManifest(manifestJson); assert.ok(r.ok, r.ok ? "" : r.error);
  const declared = new Set(manifestJson.settings.map((s) => s.key));
  for (const m of source.matchAll(/ctx\.setting\("([A-Za-z0-9_]+)"\)/g)) assert.ok(declared.has(m[1]), m[1]);
  const en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const m of source.matchAll(/\bt\("([A-Za-z0-9_]+)"/g)) assert.ok(m[1] in en, m[1]);
});

test("seules les adresses de webhook Discord sont acceptées", () => {
  assert.ok(mod.isWebhook(HOOK));
  for (const bad of ["http://discord.com/api/webhooks/1/x", "https://evil.example/api/webhooks/1/x", "https://discord.com.evil.io/api/webhooks/1/x", "https://discord.com/api/webhooks/abc/x", "", null]) assert.equal(mod.isWebhook(bad), false, String(bad));
});

test("annonce un élément récent une seule fois ; un ancien est noté comme vu sans être annoncé", async () => {
  const calls = mockFetch();
  const ctx = ctxWith({ "core.entry": [entry("Nouveau", "/blog/nouveau", ago(2)), entry("Vieux", "/blog/vieux", ago(100))] });
  const first = await mod.announce(ctx, NOW);
  assert.deepEqual(first, { sent: 1, skipped: 1 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.content, /Nouveau\nhttps:\/\/example\.test\/blog\/nouveau/);
  assert.deepEqual(calls[0].body.allowed_mentions, { parse: [] }, "aucun ping sans mention configurée");
  assert.deepEqual(await mod.announce(ctx, NOW + 60_000), { sent: 0, skipped: 0 }, "rien de nouveau au passage suivant");
  assert.equal(calls.length, 1);
});

test("feed.item : adresse relative rendue absolue, schéma non http(s) écarté ; mention → ping autorisé", async () => {
  const calls = mockFetch();
  const ctx = ctxWith({ "feed.item": [{ id: "a1", title: "Concert", url: "/agenda/1", publishedAt: ago(1), source: {} }, { id: "a2", title: "Piège", url: "javascript:alert(1)", publishedAt: ago(1), source: {} }] }, { mention: "@everyone" });
  assert.equal((await mod.announce(ctx, NOW)).sent, 1);
  assert.match(calls[0].body.content, /^@everyone .*Concert\nhttps:\/\/example\.test\/agenda\/1$/);
  assert.deepEqual(calls[0].body.allowed_mentions, { parse: ["everyone", "roles"] });
});

test("échec d'envoi : retenté au passage suivant, une seule ligne de journal qui compte les tentatives", async () => {
  let fail = true;
  const calls = mockFetch(() => (fail ? { ok: false, status: 500, text: "boum" } : { ok: true, status: 204 }));
  const ctx = ctxWith({ "core.entry": [entry("Nouveau", "/blog/n", ago(1))] });
  assert.equal((await mod.announce(ctx, NOW)).sent, 0);
  assert.equal((await mod.announce(ctx, NOW + 60_000)).sent, 0);
  const log = await ctx.api.store.list("log");
  assert.equal(log.length, 1);
  assert.deepEqual([log[0].data.ok, log[0].data.attempts, log[0].data.status], [false, 2, 500]);
  fail = false;
  assert.equal((await mod.announce(ctx, NOW + 120_000)).sent, 1);
  assert.equal(calls.length, 3);
});

test("jamais plus de 5 annonces par passage ; limite de débit (429) : on s'arrête", async () => {
  const many = Array.from({ length: 8 }, (_, i) => entry(`E${i}`, `/e/${i}`, ago(1)));
  const calls = mockFetch();
  const ctx = ctxWith({ "core.entry": many });
  assert.equal((await mod.announce(ctx, NOW)).sent, 5);
  assert.equal((await mod.announce(ctx, NOW + 60_000)).sent, 3);
  assert.equal(calls.length, 8);
  const calls429 = mockFetch(() => ({ ok: false, status: 429, text: "rate" }));
  await mod.announce(ctxWith({ "core.entry": many }), NOW);
  assert.equal(calls429.length, 1, "arrêt dès le premier 429");
});

test("sans webhook valide : rien n'est envoyé ; le bouton de test refuse", async () => {
  const calls = mockFetch();
  const ctx = ctxWith({ "core.entry": [entry("N", "/n", ago(1))] }, { webhookUrl: "https://evil.example/x" });
  assert.deepEqual(await mod.announce(ctx, NOW), { sent: 0, skipped: 0 });
  assert.equal(calls.length, 0);
  assert.deepEqual(await def.adminActions.test(ctx), { error: "No valid sending address is set." });
});

test("panneau d'admin : état, bouton de test, journal ; le test envoie un message sans ping", async () => {
  const calls = mockFetch();
  const ctx = ctxWith({});
  const out = await def.adminActions.test(ctx);
  assert.equal(out.ok, "Test message sent.");
  assert.deepEqual(calls[0].body.allowed_mentions, { parse: [] });
  const blocks = await def.adminPanel(ctx);
  assert.deepEqual(blocks.find((b) => b.type === "connection").menu.map((m) => m.action), ["test"], "le test est dans le menu de la connexion, pas un bouton de plus");
  assert.ok(blocks.some((b) => b.type === "table"));
  assert.ok(def.tasks.announce.everyMinutes >= 1);
});

test("live : annoncé une fois, titre + jeu, 🔴 ; un live relancé dans le délai compte pour le même", async () => {
  const calls = mockFetch();
  const live = (id, startedAt) => ({ id, title: "Soirée jeux", url: "https://twitch.tv/moi", startedAt, game: "Zelda", source: {} });
  const ctx = ctxWith({ "stream.live": [live("s1", ago(0.1))] });
  assert.equal((await mod.announce(ctx, NOW)).sent, 1);
  assert.match(calls[0].body.content, /^🔴 Soirée jeux \(Zelda\)\nhttps:\/\/twitch\.tv\/moi$/);
  // coupure de connexion : nouveau stream 30 min plus tard
  ctx.api.topics.collect = async (t) => (t === "stream.live" ? [live("s2", new Date(NOW + 30 * 60_000).toISOString())] : []);
  assert.deepEqual(await mod.announce(ctx, NOW + 31 * 60_000), { sent: 0, skipped: 1 });
  assert.equal(calls.length, 1);
  // un vrai nouveau live, 3 h plus tard
  ctx.api.topics.collect = async (t) => (t === "stream.live" ? [live("s3", new Date(NOW + 3 * 3600_000).toISOString())] : []);
  assert.equal((await mod.announce(ctx, NOW + 3 * 3600_000 + 60_000)).sent, 1);
});

test("connexion en trois états (R33) : à régler, réglée, dégradée après un envoi refusé ; jamais de champ, de consigne ni de phrase « tout va bien » une fois réglée", async () => {
  const notConfigured = await def.adminPanel(ctxWith({}, { webhookUrl: "" }));
  const configured = await def.adminPanel(ctxWith({}));
  const failed = ctxWith({});
  await failed.api.store.add("log", { key: "k", subject: "Annonce", ok: false, status: 404, error: "Unknown Webhook", attempts: 2, at: "2030-06-01T12:00:00Z" });
  const degraded = await def.adminPanel(failed);
  assertConnectionStates({ notConfigured, configured, degraded });
  const only = (blocks) => blocks.filter((b) => b.type === "connection");
  assert.equal(only(notConfigured).length + only(configured).length + only(degraded).length, 3, "un seul bloc par état");
  assert.deepEqual(only(notConfigured)[0].primary, { label: "Add the address", href: "?edit=webhook" }, "the address is typed in a window");
  assert.match(only(notConfigured)[0].setup[0].text, /Integrations/, "la consigne n'existe que tant que l'adresse manque");
  assert.equal(only(configured)[0].setup, undefined);
  assert.equal(only(configured)[0].summary, "Site news and Twitch lives");
  assert.equal(only(configured)[0].edit.href, "?edit=webhook");
  assert.equal(configured.some((b) => b.type === "table" || b.type === "heading"), false, "journal vide : ni titre ni tableau vide");
  assert.equal(only(configured)[0].tab, undefined);
  const row = degraded.find((b) => b.type === "table").rows[0];
  assert.equal(row[2], "failed (404) · 2 tries · Unknown Webhook", "no \"attempt(s)\", no dangling colon");
  assert.equal(only(degraded)[0].reason, "The last send failed (code 404).");
  assert.deepEqual(only(degraded)[0].primary, { label: "Send a test message", action: "test" });
  assert.ok(degraded.some((b) => b.type === "table"), "le journal montre l'échec");
  const quiet = ctxWith({});
  await quiet.api.store.add("log", { key: "q", subject: "Annonce", ok: false, status: 404, error: null, attempts: 1, at: "2030-06-01T12:00:00Z" });
  assert.equal((await def.adminPanel(quiet)).find((b) => b.type === "table").rows[0][2], "failed (404)", "nothing after the status when the service gave no text and one try was made");
  // Une adresse réglée mais qui n'est pas celle de Discord : à régler, avec la raison.
  const bad = await def.adminPanel(ctxWith({}, { webhookUrl: "https://evil.example/x" }));
  assert.equal(only(bad)[0].state, "notConfigured"); assert.match(only(bad)[0].reason, /not a valid/);
  // Un envoi réussi après l'échec : redevenue réglée.
  await failed.api.store.add("log", { key: "k2", subject: "Annonce", ok: true, status: 204, error: null, attempts: 1, at: "2030-06-01T12:05:00Z" });
  assert.equal(only(await def.adminPanel(failed))[0].state, "configured");
});

test("the sending address lives in the store: handed over once from the former setting (written first, cleared after), never a field on the Settings tab", async () => {
  const ctx = ctxWith({});
  assert.equal(await mod.webhookOf(ctx), HOOK);
  assert.deepEqual((await ctx.api.store.list("secret")).map((r) => r.data), [{ url: HOOK }]);
  assert.deepEqual(ctx.calls.legacyCleared, ["webhookUrl"]);
  assert.equal(await mod.webhookOf(ctx), HOOK, "second read: from the store");
  assert.equal(manifestJson.settings.some((s) => s.key === "webhookUrl"), false);
  assert.deepEqual(manifestJson.legacySettings, [{ key: "webhookUrl", secret: true }, { key: "freshHours" }, { key: "liveCooldownHours" }, { key: "youtubeCheckMinutes" }]);
  assert.equal(manifestJson.places.some((p) => (p.settings ?? []).includes("webhookUrl")), false);
});

test("the window \"Edit\": the address shows as kept, an empty field keeps it, a wrong address is refused under the field, a good one replaces it", async () => {
  const ctx = ctxWith({});
  assert.equal((await def.adminPanel(ctx)).some((b) => b.type === "adminForm"), false, "closed by default: no field on the page");
  const dialog = (await def.adminPanel(ctx, { query: { edit: "webhook" } })).find((b) => b.type === "adminForm");
  assert.equal(dialog.presentation, "dialog");
  assert.deepEqual([dialog.fields.length, dialog.fields[0].kind, dialog.fields[0].valueHint, dialog.fields[0].value], [1, "secret", "kept", undefined]);
  assert.equal((await def.adminActions.saveWebhook(ctx, { webhookUrl: "" })).ok, "Address saved.");
  assert.equal(await mod.webhookOf(ctx), HOOK);
  const bad = await def.adminActions.saveWebhook(ctx, { webhookUrl: "https://evil.example/x" });
  assert.match(bad.errors.webhookUrl, /starts with https:\/\/discord\.com/);
  assert.equal(await mod.webhookOf(ctx), HOOK);
  const NEW = "https://discord.com/api/webhooks/999/zzz";
  assert.equal((await def.adminActions.saveWebhook(ctx, { webhookUrl: NEW })).redirect, "?");
  assert.equal(await mod.webhookOf(ctx), NEW);
  assert.equal((await ctx.api.store.list("secret")).length, 1, "one document");
  const empty = ctxWith({}, { webhookUrl: "" });
  const first = (await def.adminPanel(empty, { query: { edit: "webhook" } })).find((b) => b.type === "adminForm");
  assert.equal(first.fields[0].valueHint, undefined, "nothing set: an empty field, no \"leave empty\" sentence");
  assert.match((await def.adminActions.saveWebhook(empty, { webhookUrl: "" })).errors.webhookUrl, /Paste/);
});

test("1.6.0: the three timings are fixed (24 h, 2 h, 10 min), gone from the settings and the places; a value saved by an older version is still read, never cleared", async () => {
  const keys = ["freshHours", "liveCooldownHours", "youtubeCheckMinutes"];
  assert.equal(manifestJson.version, "1.6.0");
  for (const k of keys) {
    assert.equal(manifestJson.settings.some((s) => s.key === k), false, k);
    assert.equal(manifestJson.places.some((p) => (p.settings ?? []).includes(k)), false, k);
  }
  assert.deepEqual(mod.FIXED, { freshHours: 24, liveCooldownHours: 2, youtubeCheckMinutes: 10 });
  assert.deepEqual(await mod.timingOf(ctxWith({})), { freshHours: 24, liveCooldownHours: 2, youtubeCheckMinutes: 10 }, "nothing saved: the fixed values");
  assert.deepEqual(await mod.timingOf(fakeCtx({ key: "old-core" })), { freshHours: 24, liveCooldownHours: 2, youtubeCheckMinutes: 10 }, "no ctx.legacy: the fixed values, no error");
  assert.deepEqual(await mod.timingOf(ctxWith({}, { legacy: { freshHours: 200, liveCooldownHours: 6, youtubeCheckMinutes: 30 } })), { freshHours: 200, liveCooldownHours: 6, youtubeCheckMinutes: 30 }, "identity: saved values win");
  assert.deepEqual(await mod.timingOf(ctxWith({}, { legacy: { freshHours: "abc", liveCooldownHours: "abc", youtubeCheckMinutes: 9999 } })), { freshHours: 24, liveCooldownHours: 2, youtubeCheckMinutes: 10 }, "unreadable values: the fixed ones, the guards stay on");
  // Identity: an item 30 h old is announced with a saved 48 h window, and skipped (seen, not announced) with the fixed 24 h.
  const calls = mockFetch();
  const old = { "core.entry": [entry("Trente heures", "/blog/trente", ago(30))] };
  assert.deepEqual(await mod.announce(ctxWith(old), NOW), { sent: 0, skipped: 1 });
  const kept = ctxWith(old, { legacy: { freshHours: 48 } });
  assert.deepEqual(await mod.announce(kept, NOW), { sent: 1, skipped: 0 });
  assert.equal(calls.length, 1);
  assert.deepEqual(kept.calls.legacyCleared, ["webhookUrl"], "only the address is handed over; the saved timings are never cleared");
});

test("1.6.0: the anti-duplicate guard between two lives stays (fixed 2 h), and a saved longer delay is still honoured", async () => {
  mockFetch();
  const live = (id, at) => ({ id, title: "Soirée jeux", url: "https://twitch.tv/moi", startedAt: new Date(at).toISOString(), game: "Zelda", source: {} });
  for (const [legacy, at, sent] of [[{}, NOW + 90 * 60_000, 0], [{}, NOW + 3 * 3600_000, 1], [{ liveCooldownHours: 6 }, NOW + 3 * 3600_000, 0], [{ liveCooldownHours: 6 }, NOW + 7 * 3600_000, 1]]) {
    const ctx = ctxWith({ "stream.live": [live("s1", NOW - 60_000)] }, { legacy });
    assert.equal((await mod.announce(ctx, NOW)).sent, 1);
    ctx.api.topics.collect = async (t) => (t === "stream.live" ? [live("s2", at)] : []);
    assert.equal((await mod.announce(ctx, at + 60_000)).sent, sent, `${JSON.stringify(legacy)} ${(at - NOW) / 60_000} min`);
  }
});
