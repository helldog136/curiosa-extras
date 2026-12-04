// On-screen chat (chat-overlay 1.0.1): the feed read from the Twitch bot, its cleaning (untrusted chat), live removals, bounds, the secret OBS address, the phone page (off by default),
// the administration page (R33 states, ergonomics kit), FR/EN parity. The real-browser checks (four sizes, no message cut, no scroll) are in chat-overlay-browser.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";
import { analyzeModule, assertAdminPageErgonomics, assertConnectionStates, forbiddenWords } from "./helpers/ergonomics.mjs";

const DIR = new URL("../modules/chat-overlay", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json");
const fr = readJson("locales/fr.json"), en = readJson("locales/en.json");
const sources = ["index.mjs", "admin.mjs", "engine.mjs", "feed.mjs", "state.mjs"].map((f) => fs.readFileSync(`${DIR}/${f}`, "utf8")).join("\n");
const def = (await import("../modules/chat-overlay/index.mjs")).default;
const { resetLimits } = await import("../modules/chat-overlay/index.mjs");
const F = await import("../modules/chat-overlay/feed.mjs");
const E = await import("../modules/chat-overlay/engine.mjs");
const S = await import("../modules/chat-overlay/state.mjs");
const A = await import("../modules/chat-overlay/admin.mjs");

let seq = 0;
const BOT = { id: "id-twitch-bot", key: "twitch-bot", module: "twitch-bot", basePath: null, name: "Bot Twitch", adminPath: "/admin/instances/id-twitch-bot" };
/** A fresh world: its own instance key (the module keeps a little memory per instance), the bot installed or not, the three topics. */
function world({ lang = "fr", bot = true, messages = [], removes = [], clears = [], throws = false, settings = {}, status } = {}) {
  const key = `chat-${++seq}`;
  const feed = { "chat.message": messages, "chat.remove": removes, "chat.clear": clears, ...(status !== undefined ? { "chat.status": status } : {}) }; // no `status`: an older bot (topic absent)
  const topics = Object.fromEntries(Object.keys(feed).map((t) => [t, () => { if (throws) throw new Error("provider down"); return feed[t]; }]));
  const ctx = fakeCtx({ key, name: "Chat", locale: lang, messages: lang === "fr" ? fr : en, settings, topics, instances: bot ? [BOT] : [], permissions: manifest.permissions, siteUrl: "https://atelier.example" });
  return { ctx, feed, key };
}
const iso = (ms) => new Date(ms).toISOString();
const msg = (id, over = {}) => ({ id, ts: iso(Date.now() - 2000), key: `k-${over.who ?? "camille"}`, login: over.who ?? "camille", display: "Camille", color: "#ff4500", badges: ["moderator"], frags: ["t:Salut tout le monde"], ...over });
const get = (ctx, name, query = "", method = "GET") => def.routes[name](new Request(`https://atelier.example/m/${ctx.instance.key}/${name}${query}`, { method, headers: { "x-forwarded-for": "203.0.113.9" } }), ctx);
async function secretOf(ctx) { await def.hooks.onInstanceCreate(ctx); return S.currentSecret(ctx); }

/* ───────────── Manifest, words, parity ───────────── */

test("manifest: valid, an overlay with one instance per scene, the three chat topics consumed, nothing more asked than used", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(manifest.type, "overlay");
  assert.equal(manifest.instances, "multiple");
  assert.deepEqual(manifest.consumes.map((c) => c.topic), ["chat.message", "chat.remove", "chat.clear", "chat.status"]);
  assert.deepEqual([...manifest.permissions].sort(), ["admin", "overlay", "routes", "secrets", "storage", "topics"]);
  const keys = manifest.settings.map((s) => s.key);
  for (const k of keys) assert.ok(sources.includes(`ctx.setting("${k}")`), `setting ${k} declared but never read`);
  for (const m of sources.matchAll(/ctx\.setting\("([A-Za-z0-9_]+)"\)/g)) assert.ok(keys.includes(m[1]), `setting ${m[1]} read but not declared`);
});

test("settings: 7 simple ones at most (R5), the rare ones folded, the look of the design in one control each", () => {
  const simple = manifest.settings.filter((s) => !s.rare && !s.advanced).map((s) => s.key);
  assert.deepEqual(simple, ["font", "textSize", "textColor", "background", "direction", "lines", "duration"]);
  assert.deepEqual(manifest.settings.filter((s) => s.rare).map((s) => s.key), ["animation", "badges", "nameColor", "shadow"]);
  const lines = manifest.settings.find((s) => s.key === "lines");
  assert.equal(lines.min, 1); assert.equal(lines.max, 30);
});

test("ergonomics kit: no gap in the manifest and the texts (R5, R9, R10, R11, R13, R29, R33)", () => {
  const gaps = analyzeModule({ id: "chat-overlay", manifest, locales: { fr, en } });
  assert.deepEqual(gaps.map((g) => `${g.rule} ${g.where}: ${g.message}`), []);
});

test("FR/EN: the same keys, the same {variables}, every key the code uses exists, no forbidden word (R9, R29)", () => {
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(fr)) assert.equal(vars(fr[k]), vars(en[k]), k);
  for (const m of sources.matchAll(/ctx\.t\("([A-Za-z0-9_]+)"/g)) assert.ok(m[1] in en, `key ${m[1]} missing`);
  for (const k of E.wordsOf(fakeCtx({ messages: en })) && Object.keys(E.wordsOf(fakeCtx({ messages: en })))) assert.ok(k in en, k);
  for (let k = 1; k <= 6; k++) assert.ok(`sample_${k}` in en);
  for (const [lang, msgs] of [["fr", fr], ["en", en]]) for (const [k, v] of Object.entries(msgs)) assert.deepEqual(forbiddenWords(v, "chat-overlay"), [], `${lang}:${k}`);
});

/* ───────────── The flat records of the bot ───────────── */

test("decodeFrags: the copy reads the bot's records exactly (a text with « e: » or « : » stays whole, anything else is dropped)", () => {
  assert.deepEqual(F.decodeFrags(["t:Salut", "e:25:Kappa", "t:a e:b:c", "e:emotesv2_ab12:Lune:douce", "x:nope", 42, null, "e::nom", "e:"]), [
    { t: "text", v: "Salut" }, { t: "emote", id: "25", name: "Kappa" }, { t: "text", v: "a e:b:c" }, { t: "emote", id: "emotesv2_ab12", name: "Lune:douce" },
  ]);
  assert.deepEqual(F.decodeFrags("t:x"), []);
});

test("decodeFrags: same body as the bot's own function (twitch-bot/chatfeed.mjs), when this repository has it", (t) => {
  const file = new URL("../modules/twitch-bot/chatfeed.mjs", import.meta.url).pathname;
  const body = (src) => { const i = src.indexOf("export function decodeFrags(frags) {"); return i < 0 ? null : src.slice(i, src.indexOf("\n}\n", i) + 2); };
  const theirs = fs.existsSync(file) ? body(fs.readFileSync(file, "utf8")) : null;
  if (!theirs) { t.skip("twitch-bot 1.26.0 (chatfeed.mjs with decodeFrags) is not in this branch: compared on the branch of the bot"); return; }
  assert.equal(body(fs.readFileSync(`${DIR}/feed.mjs`, "utf8")), theirs);
});

test("cleaning: hostile messages stay plain text; colours, badges, emote ids and lengths are checked again", () => {
  const evil = F.cleanMessage(msg("m1", {
    display: "<img src=x onerror=alert(1)>" + "x".repeat(80), color: "red;background:url(javascript:alert(1))", badges: ["moderator", "staff", "__proto__", "vip", "vip", "subscriber", "founder", "broadcaster"],
    frags: ["t:<script>alert(2)</script> javascript:alert(3)", "e:../../evil:Kappa", "e:25\"onerror=\"x:Bad", "e:25:<b>K</b>", `t:${"a".repeat(500)}`],
  }));
  assert.equal(evil.n, ("<img src=x onerror=alert(1)>" + "x".repeat(80)).slice(0, 40), "display bounded to 40, kept as text");
  assert.equal(evil.c, "", "an invalid colour is dropped");
  assert.deepEqual(evil.b, ["m", "v", "s"], "known badges only, once each");
  assert.deepEqual(evil.f[0], ["t", "<script>alert(2)</script> javascript:alert(3)"], "text stays text (the page writes it with createTextNode)");
  assert.deepEqual(evil.f[1], ["t", "Kappa"], "an emote id that is not a plain id becomes its name, as text");
  assert.deepEqual(evil.f[2], ["t", "Bad"]);
  assert.deepEqual(evil.f[3], ["e", "25", "<b>K</b>"], "a name is only an alt text");
  const total = evil.f.reduce((n, p) => n + (p[0] === "t" ? p[1].length : p[2].length), 0);
  assert.ok(total <= 300, `300 characters of text at most (${total})`);
  const huge = F.cleanMessage(msg("m2", { frags: Array.from({ length: 200 }, () => "t:ab") }));
  assert.equal(huge.f.length, 60, "60 pieces at most");
  assert.equal(F.cleanMessage(msg("m3", { display: "Ca\u202emille\u0007\u2028" })).n, "Ca mille", "direction marks and control characters removed");
  assert.equal(F.cleanMessage(msg("m3b", { display: "lune\u061c\u200b\u2060douce" })).n, "lune   douce", "Arabic letter mark, zero-width space and word joiner removed");
  assert.equal(F.cleanMessage(msg("m3c", { frags: ["t:\ud83d\udc68\u200d\ud83d\udc69"] })).f[0][1], "\ud83d\udc68\u200d\ud83d\udc69", "the zero-width joiner of an emoji stays");
  assert.equal(F.cleanMessage(msg("m4", { color: "#ABCDEF" })).c, "#abcdef");
  for (const bad of [null, "x", { id: "a b", ts: iso(Date.now()), display: "A", frags: ["t:x"] }, msg("m5", { ts: "not a date" }), msg("m6", { display: "   " }), msg("m7", { frags: [] }), msg("m8", { id: "x".repeat(101) })]) assert.equal(F.cleanMessage(bad), null);
});

test("the answer never carries the person key or the login, only what is shown", async () => {
  const { ctx } = world({ messages: [msg("m1"), msg("m2", { who: "etoile_nord", display: "etoile_nord" })] });
  const snap = await F.snapshot(ctx);
  const json = JSON.stringify(F.answerFor(snap, 0));
  assert.ok(!json.includes("k-camille") && !json.includes("k-etoile_nord"), "no key");
  assert.ok(!json.includes("\"camille\""), "no login");
  assert.deepEqual(Object.keys(F.answerFor(snap, 0).msgs[0]).sort(), ["b", "c", "f", "i", "n", "t"]);
});

/* ───────────── Live removals ───────────── */

test("removals: one message by id, all the messages of a person by key (resolved on the server), a cleared chat", async () => {
  const w = world({ messages: [msg("m1"), msg("m2", { who: "lune_douce", display: "lune_douce" }), msg("m3", { who: "lune_douce", display: "lune_douce" }), msg("m4")] });
  const first = F.answerFor(await F.snapshot(w.ctx, { now: Date.now() }), 0);
  assert.deepEqual(first.msgs.map((m) => m.i), ["m1", "m2", "m3", "m4"]);
  // a moderator deletes m1, a ban removes lune_douce: the bot drops them from its memory and publishes the removals
  w.feed["chat.message"] = [msg("m4")];
  w.feed["chat.remove"] = [{ id: "m1", key: "", ts: iso(Date.now()) }, { id: "", key: "k-lune_douce", ts: iso(Date.now()) }];
  const later = F.answerFor(await F.snapshot(w.ctx, { now: Date.now() + 1500 }), first.now);
  assert.deepEqual(later.rm.sort(), ["m1", "m2", "m3"]);
  assert.deepEqual(later.msgs.map((m) => m.i), ["m4"]);
  w.feed["chat.message"] = [];
  w.feed["chat.clear"] = [{ ts: iso(Date.now()) }];
  const cleared = F.answerFor(await F.snapshot(w.ctx, { now: Date.now() + 3000 }), later.now);
  assert.ok(cleared.clear > 0, "the clear time is sent");
});

test("bounds: 60 messages at most, a short answer for a page that already has the rest, one reading per second whatever the number of pages", async () => {
  const many = Array.from({ length: 100 }, (_, i) => msg(`m${i}`, { ts: iso(Date.now() - 100_000 + i * 900) }));
  const w = world({ messages: many });
  const calls = () => w.ctx.calls.topics.length;
  const now = Date.now();
  const a = await F.snapshot(w.ctx, { now });
  assert.equal(a.msgs.length, 60);
  assert.equal(a.msgs.at(-1).i, "m99", "the newest are kept");
  const before = calls();
  await F.snapshot(w.ctx, { now: now + 200 });
  await F.snapshot(w.ctx, { now: now + 900 });
  assert.equal(calls(), before, "read again only after a second");
  const small = F.answerFor(a, Date.now());
  assert.ok(small.msgs.length < 25, `only what is new, with a 15-second margin (${small.msgs.length})`);
});

/* ───────────── Routes: secret, phone page off by default, headers, limits ───────────── */

test("feed: 404 without the secret or with a wrong one, never cached, 405 for a write, 429 when hammered", async () => {
  resetLimits();
  const { ctx } = world({ messages: [msg("m1")] });
  const k = await secretOf(ctx);
  assert.match(k, S.SECRET_RE);
  assert.equal((await get(ctx, "feed")).status, 404);
  assert.equal((await get(ctx, "feed", "?k=" + "A".repeat(32))).status, 404);
  assert.equal((await get(ctx, "feed", `?k=${k}x`)).status, 404);
  const ok = await get(ctx, "feed", `?k=${k}&since=0`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  const body = await ok.json();
  assert.equal(body.msgs[0].n, "Camille");
  assert.equal((await get(ctx, "feed", `?k=${k}`, "POST")).status, 405);
  let last;
  for (let i = 0; i < 160; i++) last = await get(ctx, "feed", `?k=${k}`);
  assert.equal(last.status, 429);
  resetLimits();
});

test("phone page: off by default (404 for the page AND its feed), on after the switch, with a strict content policy; same messages as OBS", async () => {
  resetLimits();
  const { ctx } = world({ messages: [msg("m1", { frags: ["t:<img src=x onerror=alert(1)>"] })] });
  const k = await secretOf(ctx);
  assert.equal((await get(ctx, "chat")).status, 404);
  assert.equal((await get(ctx, "feed", "?pub=1")).status, 404);
  assert.deepEqual(await A.actions.setPublic(ctx, { id: "public", enabled: "1" }), { ok: fr.pubDoneOn });
  const page = await get(ctx, "chat");
  assert.equal(page.status, 200);
  const csp = page.headers.get("content-security-policy");
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'nonce-[A-Za-z0-9+/=]+'/);
  assert.match(csp, /img-src https:\/\/static-cdn\.jtvnw\.net;/);
  assert.equal(page.headers.get("cache-control"), "no-store");
  assert.match(page.headers.get("x-robots-tag"), /noindex/);
  const html = await page.text();
  assert.ok(!html.includes("onerror=alert"), "the chat is never in the HTML of the page (the script writes it as text)");
  assert.ok(!html.includes(k), "the OBS secret is not on the phone page");
  assert.match(html, /id="ch-freeze"[^>]*aria-pressed="false">Figer</);
  assert.ok(!html.includes("Reprendre"), "one fixed label: the pressed state carries the state");
  const pub = await (await get(ctx, "feed", "?pub=1")).json();
  const obs = await (await get(ctx, "feed", `?k=${k}`)).json();
  assert.deepEqual(pub.msgs, obs.msgs, "the phone page shows exactly what OBS shows");
  await A.actions.setPublic(ctx, { id: "public", enabled: "0" });
  assert.equal((await get(ctx, "chat")).status, 404);
  resetLimits();
});

test("overlay: a wrong secret gives an empty page; the right one gives the engine and its settings, in JSON that cannot close its tag", async () => {
  const { ctx } = world({ settings: { background: "light", direction: "down", lines: 4 } });
  const k = await secretOf(ctx);
  const empty = await def.overlay(ctx, { query: new URLSearchParams("k=nope") });
  assert.equal(empty.html, "<div></div>");
  assert.ok(!empty.script);
  const out = await def.overlay(ctx, { query: new URLSearchParams(`k=${k}&size=band`) });
  const json = /<script type="application\/json" id="ch-cfg">(.*)<\/script>/s.exec(out.html)[1];
  assert.ok(!/[<>]/.test(json));
  const cfg = JSON.parse(json);
  assert.equal(cfg.look.bg, "light"); assert.equal(cfg.look.dir, "down"); assert.equal(cfg.look.lines, 4);
  assert.equal(cfg.feed, `/m/${ctx.instance.key}/feed?k=${k}&lang=fr`);
  assert.equal(cfg.emote, F.EMOTE_URL);
  assert.equal(F.EMOTE_URL, "https://static-cdn.jtvnw.net/emoticons/v2/{id}/static/dark/1.0", "the documented template (Twitch Get Global Emotes: format static, theme dark, scale 1.0), fixed host, id only");
  assert.match(out.css, /background:transparent!important/);
  assert.match(out.css, /container-type:size/);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(out.script), "the page never turns text into markup");
  // lines empty: from the size; hostile settings fall back to the defaults
  const band = E.lookOf(fakeCtx({ settings: { font: "<x>", textColor: "red", lines: "999", duration: "7" } }), "band");
  assert.deepEqual([band.font, band.color, band.lines, band.dur], ["sys", "auto", 3, 60]);
  assert.equal(E.lookOf(fakeCtx(), "col").lines, 10);
  assert.equal(E.lookOf(fakeCtx(), "full").lines, 12);
  const demo = JSON.parse(/id="ch-cfg">(.*)<\/script>/s.exec((await def.overlay(ctx, { query: new URLSearchParams("demo=1") })).html)[1]);
  assert.equal(demo.feed, null, "the preview reads nothing, and needs no secret");
  assert.equal(demo.demo[0].n, "Camille");
});

test("safeJson escapes everything that could end the tag or start markup", () => {
  const s = E.safeJson({ a: "</script><script>alert(1)</script>", b: "\u2028&" });
  assert.ok(!/[<>&\u2028]/.test(s));
  assert.equal(JSON.parse(s).a, "</script><script>alert(1)</script>");
});

/* ───────────── Administration ───────────── */

const conn = (blocks) => blocks.find((b) => b.type === "connection");

test("administration: the three states of the chat source, in the person's words, with what to do (R33)", async () => {
  const notConfigured = await A.panel(world({ bot: false }).ctx, { query: {} });
  assert.equal(conn(notConfigured).state, "notConfigured");
  assert.equal(conn(notConfigured).reason, fr.sourceNoBot);
  const quiet = await A.panel(world({ bot: true }).ctx, { query: {} });
  assert.equal(conn(quiet).state, "notConfigured", "an older bot (no chat.status) and no message: the module cannot know, it asks for the update");
  assert.equal(conn(quiet).reason, fr.sourceUpdate);
  assert.equal(conn(quiet).primary.href, "/admin/extensions/updates");
  const configured = await A.panel(world({ messages: [msg("m1")] }).ctx, { query: {} });
  assert.equal(conn(configured).state, "configured");
  const degraded = await A.panel(world({ throws: true }).ctx, { query: {} });
  assert.equal(conn(degraded).state, "degraded");
  // R33f is left out ON PURPOSE: the kit reads every « copy » block of a configured page as a setup instruction, but here the copies are the main task of the page
  // (the width and height to type in OBS for a new scene, design T-040), not a step of the chat source. Every other R33 check runs.
  assertConnectionStates({ notConfigured, configured, degraded }, { skip: ["R33f"] });
  assertConnectionStates({ notConfigured: quiet, configured, degraded }, { skip: ["R33f"] });
  const r33f = (await import("./helpers/ergonomics.mjs")).adminPageErgonomicsProblems(configured, { state: "configured" }).filter((p) => p.rule === "R33f");
  assert.equal(r33f.length, 2, "only the two size copies (width, height) are what the kit reads as a setup instruction");
});

test("administration (T-044): why there is no chat, with one way forward and one link, only when useful", async () => {
  const ADD = "/admin/extensions/add/details?id=twitch-bot";
  // (a) the bot is not installed
  const a = conn(await A.panel(world({ bot: false }).ctx, { query: {} }));
  assert.deepEqual([a.state, a.reason, a.primary.href, a.primary.label], ["notConfigured", fr.sourceNoBot, ADD, fr.sourceInstall]);
  assert.match(fr.sourceNoBot, /Bot Twitch n'est pas installé/);
  // (b) installed, sharing off: the link goes to the page of the bot
  const b = conn(await A.panel(world({ status: [{ ts: iso(Date.now()), sharing: false, state: "off" }] }).ctx, { query: {} }));
  assert.deepEqual([b.state, b.reason, b.primary.href, b.primary.label], ["notConfigured", fr.status_off, BOT.adminPath, fr.sourceOpen]);
  assert.match(b.setup[0].text, /Cochez/);
  // (c) degraded and not configured with the reasons already handled
  const c = conn(await A.panel(world({ status: [{ ts: iso(Date.now()), sharing: true, state: "degraded", reason: "twitch_down" }] }).ctx, { query: {} }));
  assert.deepEqual([c.state, c.reason, c.primary.href], ["degraded", fr.status_twitch_down, BOT.adminPath]);
  const c2 = conn(await A.panel(world({ status: [{ ts: iso(Date.now()), sharing: true, state: "not_configured", reason: "permission_missing" }] }).ctx, { query: {} }));
  assert.deepEqual([c2.state, c2.reason], ["notConfigured", fr.status_permission_missing]);
  // configured: a short summary, no reason, no setup text, no link other than « edit » (R33)
  const ok = conn(await A.panel(world({ status: [{ ts: iso(Date.now()), sharing: true, state: "configured" }] }).ctx, { query: {} }));
  assert.equal(ok.state, "configured");
  assert.ok(!ok.reason && !ok.setup && !ok.primary);
  // (d) an older bot without chat.status: unchanged
  const d = conn(await A.panel(world({}).ctx, { query: {} }));
  assert.deepEqual([d.state, d.reason, d.primary.href], ["notConfigured", fr.sourceUpdate, "/admin/extensions/updates"]);
  // the same in English
  const en1 = conn(await A.panel(world({ bot: false, lang: "en" }).ctx, { query: {} }));
  assert.deepEqual([en1.reason, en1.primary.label], [en.sourceNoBot, en.sourceInstall]);
  // the list of installed modules cannot be read: no false « not installed », the state comes from the bot's own word
  const w = world({ status: [{ ts: iso(Date.now()), sharing: false, state: "off" }] });
  w.ctx.api.instances.list = async () => { throw new Error("unreadable"); };
  const e = conn(await A.panel(w.ctx, { query: {} }));
  assert.equal(e.state, "notConfigured");
  assert.equal(e.reason, fr.status_off);
  assert.ok(!e.primary, "no bot found: no link to claim");
  const w2 = world({ messages: [msg("m1")] });
  w2.ctx.api.instances.list = async () => { throw new Error("unreadable"); };
  assert.equal(conn(await A.panel(w2.ctx, { query: {} })).state, "configured");
  // no word of the code in the new texts, same keys and variables in both languages
  for (const k of ["botName", "sourceNoBot", "sourceInstall", "sourceShare", "status_off"]) {
    assert.ok(fr[k] && en[k], k);
    assert.deepEqual(forbiddenWords(fr[k], "chat-overlay"), []); assert.deepEqual(forbiddenWords(en[k], "chat-overlay"), []);
  }
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const page of [a, b, c, c2, ok, d, e]) assert.ok(page.title);
});

test("administration: ready sizes with the address hidden until asked and the exact size to type; the preview at that size; free size checked", async () => {
  const { ctx } = world({ messages: [msg("m1")] });
  const k = await secretOf(ctx);
  const page = await A.panel(ctx, { query: { size: "band" } });
  assertAdminPageErgonomics(page);
  const links = page.find((b) => b.type === "links");
  assert.deepEqual(links.items.map((i) => i.label), ["Colonne latérale · 400 × 1080", "✓ Bandeau bas · 1920 × 300", "Plein écran · 1920 × 1080", "Taille libre"]);
  assert.ok(!JSON.stringify(page).includes(`?k=${k}&size`), "the address is not shown until asked (it must never be on screen)");
  const copies = page.filter((b) => b.type === "copy");
  assert.deepEqual(copies.map((c) => [c.label, c.text]), [[fr.widthObs, "1920"], [fr.heightObs, "300"]]);
  const frame = page.find((b) => b.type === "html").html;
  assert.match(frame, /aspect-ratio:1920\/300/);
  assert.match(frame, new RegExp(`src="/overlays/${ctx.instance.key}\\?size=band&amp;demo=1&amp;lang=fr"`));
  assert.ok(!JSON.stringify(page).includes(k), "the secret is nowhere in the page source while the address is hidden (the preview needs none)");
  const shown = await A.panel(ctx, { query: { size: "col", show: "1" } });
  assert.equal(shown.find((b) => b.type === "copy").text, `https://atelier.example/overlays/${ctx.instance.key}?k=${k}&size=col`);
  const free = await A.panel(ctx, { query: { size: "free", w: "800", h: "99999" } });
  assertAdminPageErgonomics(free);
  const form = free.find((b) => b.type === "adminForm" && b.action === "freeSize");
  assert.deepEqual(form.fields.map((f) => [f.name, f.value]), [["w", "800"], ["h", "720"]], "a wrong value in the address falls back");
  assert.deepEqual(await A.actions.freeSize(ctx, { w: "1600", h: "200" }), { redirect: "?size=free&w=1600&h=200" });
  const bad = await A.actions.freeSize(ctx, { w: "abc", h: "5000" });
  assert.deepEqual(Object.keys(bad.errors), ["w", "h"]);
  assert.match(bad.errors.w, /par exemple 1280/);
  assertAdminPageErgonomics(free, { errors: Object.values(bad.errors) });
});

test("administration: the phone page is off by default (a switch, no address); on, its address appears", async () => {
  const { ctx } = world();
  await secretOf(ctx);
  const off = await A.panel(ctx, { query: {} });
  const sw = off.find((b) => b.type === "table").rows[0][1].switch;
  assert.equal(sw.on, false);
  assert.ok(!off.some((b) => b.type === "copy" && b.label === fr.pubAddress));
  await A.actions.setPublic(ctx, { enabled: "1" });
  const on = await A.panel(ctx, { query: {} });
  assert.equal(on.find((b) => b.type === "copy" && b.label === fr.pubAddress).text, `https://atelier.example/m/${ctx.instance.key}/chat`);
  assertAdminPageErgonomics(on);
});

test("administration: a new secret address in two steps; the old one stops at once", async () => {
  resetLimits();
  const { ctx } = world();
  const old = await secretOf(ctx);
  const ask = await A.panel(ctx, { query: { renew: "1" } });
  assert.equal(ask.find((b) => b.type === "banner").text, fr.renewWarning);
  assert.ok(ask.some((b) => b.type === "adminForm" && b.action === "newAddress" && b.cancelHref));
  assert.deepEqual(await A.actions.newAddress(ctx), { ok: fr.renewDone, redirect: "?show=1" });
  const now = await S.currentSecret(ctx);
  assert.notEqual(now, old);
  S.forgetConfig();
  assert.equal((await get(ctx, "feed", `?k=${old}`)).status, 404);
  assert.equal((await get(ctx, "feed", `?k=${now}`)).status, 200);
  resetLimits();
});

test("hooks: a new instance has its secret at once; a deleted one forgets it", async () => {
  const { ctx } = world();
  await def.hooks.onInstanceCreate(ctx);
  assert.ok(await S.currentSecret(ctx));
  await def.hooks.onInstanceDelete(ctx);
  assert.equal(await S.currentSecret(ctx), null);
});

/* ───────────── (twitch-bot 1.26.1) The state of the sharing comes from `chat.status` ───────────── */

const st = (state, reason = "", over = {}) => [{ ts: iso(Date.now()), sharing: state !== "off", state, reason, ...over }];

test("chat.status: the four states of the bot become the module's state, in plain words, with the way to the bot page (R33)", async () => {
  const off = await A.panel(world({ status: st("off") }).ctx, { query: {} });
  assert.deepEqual([conn(off).state, conn(off).reason, conn(off).primary.href], ["notConfigured", fr.status_off, BOT.adminPath]);
  const configured = await A.panel(world({ status: st("configured") }).ctx, { query: {} });
  assert.equal(conn(configured).state, "configured", "configured even before the first message");
  const degraded = await A.panel(world({ status: st("degraded", "no_message") }).ctx, { query: {} });
  assert.deepEqual([conn(degraded).state, conn(degraded).reason, conn(degraded).primary.href], ["degraded", fr.status_no_message, BOT.adminPath]);
  const notConfigured = await A.panel(world({ status: st("not_configured", "chat_not_connected") }).ctx, { query: {} });
  assert.deepEqual([conn(notConfigured).state, conn(notConfigured).reason], ["notConfigured", fr.status_chat_not_connected]);
  assertConnectionStates({ notConfigured, configured, degraded }, { skip: ["R33f"] });
  assertConnectionStates({ notConfigured: off, configured, degraded }, { skip: ["R33f"] });
  for (const code of ["no_message", "waiting_twitch", "permission_missing", "refused", "twitch_down", "twitch_busy", "chat_not_connected", "unknown"]) {
    assert.ok(fr[`status_${code}`] && en[`status_${code}`], code);
    const p = await A.panel(world({ status: st("degraded", code) }).ctx, { query: {} });
    assert.equal(conn(p).reason, fr[`status_${code}`]);
    assert.ok(!JSON.stringify(conn(p)).includes(code), "no code is shown");
  }
});

test("chat.status: no false state: the status wins over the absence of messages, an unknown reason reads « unknown », a malformed record is ignored", async () => {
  // sharing off, but old messages still in the buffer: the bot says off, the page says off
  assert.equal(conn(await A.panel(world({ status: st("off"), messages: [msg("m1")] }).ctx, { query: {} })).state, "notConfigured");
  // degraded with a reason outside the contract
  const odd = await A.panel(world({ status: st("degraded", "<b>boom</b>") }).ctx, { query: {} });
  assert.equal(conn(odd).reason, fr.status_unknown);
  // a state outside the contract: as if the topic were absent (an older bot): a message received is a fact
  assert.equal(conn(await A.panel(world({ status: st("on fire"), messages: [msg("m1")] }).ctx, { query: {} })).state, "configured");
  assert.equal(conn(await A.panel(world({ status: st("on fire") }).ctx, { query: {} })).reason, fr.sourceUpdate);
  // the newest record wins
  const two = [{ ts: iso(Date.now() - 60_000), sharing: true, state: "degraded", reason: "refused" }, { ts: iso(Date.now()), sharing: true, state: "configured", reason: "" }];
  assert.equal(conn(await A.panel(world({ status: two }).ctx, { query: {} })).state, "configured");
  // an older bot that has sent messages: configured, as before
  assert.equal(conn(await A.panel(world({ messages: [msg("m1")] }).ctx, { query: {} })).state, "configured");
});

test("non-regression (D-029): the feed, the removals, the public page and the sizes do not read chat.status and answer exactly as before", async () => {
  resetLimits();
  const now = Date.now();
  const records = () => ({ messages: [msg("m1", { ts: iso(now - 3000) }), msg("m2", { who: "lune_douce", display: "lune_douce", ts: iso(now - 2000) })], removes: [{ id: "m9", key: "", ts: iso(now - 1000) }] });
  const without = world(records()), withStatus = world({ ...records(), status: st("degraded", "refused") });
  const answers = [];
  for (const w of [without, withStatus]) {
    const k = await secretOf(w.ctx);
    const body = await (await get(w.ctx, "feed", `?k=${k}&since=0`)).json();
    delete body.now;
    answers.push(body);
    assert.ok(!w.ctx.calls.topics.some(([t]) => t === "chat.status"), "the feed never reads chat.status");
  }
  assert.deepEqual(answers[1], answers[0]);
  assert.deepEqual(answers[0], {
    msgs: [
      { i: "m1", t: now - 3000, n: "Camille", c: "#ff4500", b: ["m"], f: [["t", "Salut tout le monde"]] },
      { i: "m2", t: now - 2000, n: "lune_douce", c: "#ff4500", b: ["m"], f: [["t", "Salut tout le monde"]] },
    ],
    rm: ["m9"], clear: 0,
  });
  assert.deepEqual(A.dimsOf({ size: "band" }), { size: "band", w: 1920, h: 300 });
  assert.equal((await get(withStatus.ctx, "chat")).status, 404, "the public page stays off by default");
  resetLimits();
});
