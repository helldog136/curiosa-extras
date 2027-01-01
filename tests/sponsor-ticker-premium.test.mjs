// Sponsor ticker 1.9.0: the "Premium partners" overlay element. A small constant frame that cycles through the premium partners: logo, tagline, chat command; the share of each partner sets how
// OFTEN it comes round. Invented names only (etoile_nord, lune_douce, Camille); no network: the topics are faked, the page runs in Chromium with a fake clock.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const tk = (await import("../modules/sponsor-ticker/index.mjs")).default;
const PM = await import("../modules/sponsor-ticker/premium.mjs");
const { weightedPick, rotationPick } = await import("../modules/sponsor-ticker/rotation.mjs");

const HOOK45 = "Light tents for long clear nights, outdoors.";
const P = (id, title, over = {}) => ({ id, title, tier: "premium", ...over });
const PARTNERS = [P("p1", "Etoile Nord", { hook: "Light tents for clear nights", command: "!etoile_nord", share: 50 }), P("p2", "Lune Douce", { hook: "Slow mornings", share: 30 }), P("p3", "Camille Outdoor", { share: 20, logo: "/uploads/camille.png" })];
const CARDS = [{ id: "c2", partner: "p2", logo: "https://img.example.test/lune.png" }, { id: "c3", partner: "p3" }, { id: "c9", name: "no partner" }];
const COMMANDS = [{ sponsorId: "c2", name: "!lune_douce" }, { sponsorId: "c3", name: "!camille" }];
const make = (topics = {}, settings = {}) => fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, settings, topics: { "sponsor.card": CARDS, "core.entry": [], "partnership.partner": PARTNERS, "sponsor.command": COMMANDS, ...topics } });
const data = async (ctx, q = "") => (await tk.routes["premium/data"](new Request(`https://x.test/m/ticker/premium/data?${q}`), ctx)).json();

/* ───────────── manifest: what is consumed (exact), the element, the settings, the tool ───────────── */

test("manifest: 1.10.1, valid, no new core needed, the three topics read with their exact schemas", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.minCore], ["1.10.1", "0.57.0"]);
  const schema = (t) => manifest.consumes.find((c) => c.topic === t)?.schema?.map((f) => `${f.key}:${f.type}${f.required ? "!" : ""}`);
  assert.deepEqual(schema("partnership.partner"), ["id:string!", "title:string!", "tier:string!", "logo:string", "hook:string", "command:string", "share:number"]);
  assert.deepEqual(schema("sponsor.command"), ["sponsorId:string!", "name:string!"]);
  assert.ok(schema("sponsor.card").includes("partner:string"), "sponsor.card.partner (Sponsors 1.3.0)");
  assert.ok(schema("sponsor.card").includes("logo:url"));
  for (const c of manifest.consumes) assert.ok(c.label.en && c.label.fr);
  assert.ok(manifest.consumes.length <= 10);
});

test("manifest: the premium element (320x88, follows the style, TV scale, test mode) and its options (5 simple, nothing required)", () => {
  const el = manifest.overlayElements.find((e) => e.id === "premium");
  assert.deepEqual([el.fit, el.size, el.followsStyle, el.tvScale, el.demo], ["scale", { width: 320, height: 88 }, true, true, true]);
  assert.deepEqual(el.options.map((o) => o.id), ["rhythm", "arrival", "pulse", "plate"]);
  assert.deepEqual(el.options[0].choices.map((c) => c.value), ["calm", "normal", "fast"]);
  assert.deepEqual(el.options[1].choices.map((c) => c.value), ["fade", "slide"]);
  assert.deepEqual(el.options.map((o) => o.default), ["normal", "fade", true, "skin"]);
  assert.deepEqual(Object.keys(tk.overlayElements).sort(), manifest.overlayElements.map((e) => e.id).sort());
  for (const o of el.options) { assert.ok(o.label.en.length <= 60 && !/:\s*$/.test(o.label.en) && !/:\s*$/.test(o.label.fr)); if (o.help) assert.ok(o.help.en.length <= 60 && o.help.fr.length <= 60); }
});

test("manifest: the page durations are folded settings (4 / 6 / 5 s, the command never under 5 s)", () => {
  const s = Object.fromEntries(manifest.settings.filter((x) => /^premium/.test(x.key)).map((x) => [x.key, x]));
  assert.deepEqual(Object.keys(s), ["premiumLogoSeconds", "premiumHookSeconds", "premiumCommandSeconds"]);
  assert.deepEqual(Object.values(s).map((x) => [x.default, x.min, x.rare]), [[4, 2, true], [6, 2, true], [5, 5, true]]);
});

test("manifest: the assistant tool is a read, live theme, in both languages", () => {
  const t = manifest.mcp.find((m) => m.name === "premium_carousel_read");
  assert.deepEqual([t.readOnly, t.right, manifest.mcpCategory], [true, "open", "live"]);
  assert.ok(t.label.en && t.label.fr && manifest.i18n.fr["mcp.premium_carousel_read"]);
  assert.equal(typeof tk.mcp.premium_carousel_read, "function");
});

test("texts: the new messages exist in English and French with the same keys", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  for (const k of ["premiumDemoName", "premiumDemoHook", "premiumDemoCommand"]) assert.ok(en[k] && fr[k]);
});

/* ───────────── what is read: premium only, optional topics, the command, the logo ───────────── */

test("premiumItems: only the premium partners; the command of the file wins, else the bot's command of the linked entry; the logo falls back to the entry's", () => {
  const items = PM.premiumItems({ partners: [...PARTNERS, { id: "p4", title: "Marque Grise" }, { id: "p5", title: "Autre", tier: "gold" }], cards: CARDS, commands: COMMANDS });
  assert.deepEqual(items.map((i) => i.id), ["p1", "p2", "p3"], "a partner without tier premium is never taken");
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.deepEqual([by.p1.command, by.p1.commandFrom], ["!etoile_nord", "partner"]);
  assert.deepEqual([by.p2.command, by.p2.commandFrom, by.p2.logo], ["!lune_douce", "bot", "https://img.example.test/lune.png"]);
  assert.deepEqual([by.p3.command, by.p3.logo], ["!camille", "/uploads/camille.png"], "the file's own logo wins over the entry's");
  const alone = PM.premiumItems({ partners: [P("p1", "Etoile Nord")] });
  assert.deepEqual([alone[0].logo, alone[0].hook, alone[0].command, alone[0].share], [null, null, null, null], "no card, no command topic: nothing invented");
});

test("premiumItems: hostile or broken input is cleaned, never thrown", () => {
  assert.deepEqual(PM.premiumItems({}), []);
  assert.deepEqual(PM.premiumItems({ partners: "x", cards: 3, commands: null }), []);
  const [i] = PM.premiumItems({ partners: [null, 5, P("a", "  Etoile\u202e  Nord  ", { hook: "x".repeat(200), command: "!a b\u200bc", logo: "javascript:alert(1)", share: 140 }), P("a", "twice")] });
  assert.equal(i.name, "Etoile Nord");
  assert.equal(i.hook.length, PM.LIMITS.hook);
  assert.equal(i.command, "!abc");
  assert.equal(i.logo, null, "only https or /uploads images");
  assert.equal(i.share, null, "a share out of 0 to 100 is ignored");
  assert.equal(PM.premiumItems({ partners: Array.from({ length: 50 }, (_, n) => P(`p${n}`, `n${n}`)) }).length, PM.LIMITS.partners);
});

test("data route: the page receives name, logo, tagline, command and share, nothing else; no premium partner: an empty list", async () => {
  const d = await data(make());
  assert.deepEqual(d.items.map((i) => Object.keys(i).sort().join()), Array(3).fill("command,hook,id,logo,name,share"));
  assert.deepEqual(d.items[1], { id: "p2", name: "Lune Douce", logo: "https://img.example.test/lune.png", hook: "Slow mornings", command: "!lune_douce", share: 30 });
  const secret = make({ "partnership.partner": [P("p1", "Etoile Nord", { url: "https://secret.example.test/deal", status: "accepte", benefits: "never", brief: "never" })] });
  assert.ok(!JSON.stringify(await data(secret)).match(/secret|accepte|never/), "a link, a status or a note never reaches the page");
  for (const topics of [{ "partnership.partner": [] }, { "partnership.partner": [{ id: "x", title: "Marque Grise" }] }]) assert.deepEqual((await data(make(topics))).items, []);
});

test("data route: a partner at 0 % never reaches the public page (name, logo, tagline, command), unless everyone is at 0 % (then all are equal and shown)", async () => {
  const hidden = P("b", "Marque Cachee", { hook: "NE PAS MONTRER", command: "!cachee", share: 0, logo: "/uploads/cachee.png" });
  const out = JSON.stringify(await data(make({ "partnership.partner": [P("a", "Etoile Nord", { hook: "Clear nights", share: 100 }), hidden] })));
  assert.ok(out.includes("Etoile Nord"));
  for (const word of ["NE PAS MONTRER", "Marque Cachee", "!cachee", "cachee.png"]) assert.ok(!out.includes(word), `${word} stays on the server`);
  const all0 = await data(make({ "partnership.partner": [P("a", "Etoile Nord", { share: 0 }), hidden] }));
  assert.deepEqual(all0.items.map((i) => i.id), ["a", "b"], "all at 0 %: equal, so all shown");
  assert.deepEqual(PM.showable(PM.premiumItems({ partners: [P("a", "A", { share: 70 }), P("b", "B", { share: 0 }), P("c", "C")] })).map((i) => i.id), ["a", "c"], "a partner without a share is not at 0 %");
  const tool = await tk.mcp.premium_carousel_read(make({ "partnership.partner": [P("a", "Etoile Nord", { share: 100 }), hidden] }));
  assert.deepEqual(tool.partners.map((p) => [p.id, p.shown]), [["a", true], ["b", false]], "the assistant tool (behind a right) still lists it, as not shown");
});

test("data route: every topic is optional (a module that is absent gives an empty element, not an error)", async () => {
  for (const topics of [{ "partnership.partner": [] }, { "sponsor.card": [], "sponsor.command": [] }, { "sponsor.command": [] }]) {
    const d = await data(make(topics));
    assert.ok(Array.isArray(d.items));
  }
  const noCards = await data(make({ "sponsor.card": [], "sponsor.command": [] }));
  assert.deepEqual(noCards.items.map((i) => [i.id, i.command]), [["p1", "!etoile_nord"], ["p2", null], ["p3", null]], "without the bot or the entries only the file's own command is left");
  const broken = make(); broken.api.topics.collect = async () => { throw new Error("provider down"); };
  assert.deepEqual((await data(broken)).items, []);
});

test("data route: test mode shows an invented sample when there is no premium partner, never otherwise", async () => {
  const none = make({ "partnership.partner": [] });
  const d = await data(none, "demo=1");
  assert.deepEqual(d.items.map((i) => [i.name, i.command]), [["Etoile Nord", "!etoile_nord"]]);
  assert.equal((await data(make(), "demo=1")).items.length, 3, "real partners win over the sample");
  assert.deepEqual((await data(none)).items, [], "outside test mode: nothing");
});

/* ───────────── the pages of a partner ───────────── */

test("pagesOf: logo, tagline, command in that order; an empty page is skipped; a command is shown even without a tagline", () => {
  const full = { hook: "a", command: "!a" };
  assert.deepEqual(PM.pagesOf(full, true), ["logo", "hook", "command"]);
  assert.deepEqual(PM.pagesOf({ hook: "a", command: null }, true), ["logo", "hook"]);
  // The bug of the persistent frame of a sponsor that has a chat command but no tagline: the command page was skipped, so the frame stayed on the logo for ever.
  assert.deepEqual(PM.pagesOf({ hook: null, command: "!a" }), ["logo", "command"], "no tagline: the logo, then the command");
  assert.deepEqual(PM.pagesOf({ hook: null, command: "!a" }, true), ["logo", "command"], "an old caller that still passes the removed option gets the same answer");
  assert.deepEqual(PM.pagesOf({ hook: null, command: null }),  ["logo"], "the first page always exists: the name is written out when there is no logo");
});

test("durations: 4 / 6 / 5 s by default, the pace scales them, the command is never under 5 s, bad values fall back", () => {
  assert.deepEqual(PM.durations(), { logo: 4000, hook: 6000, command: 5000 });
  assert.deepEqual(PM.durations({}, "calm"), { logo: 5000, hook: 7500, command: 6250 });
  assert.deepEqual(PM.durations({}, "fast"), { logo: 3200, hook: 4800, command: 5000 }, "fast: still 5 s for the command");
  assert.equal(PM.durations({ command: 1 }, "fast").command, 5000);
  assert.equal(PM.durations({ command: 1 }).command, 5000);
  assert.deepEqual(PM.durations({ logo: "x", hook: -3, command: 999 }), { logo: 4000, hook: 6000, command: 30000 });
  assert.deepEqual(PM.durations({ logo: 3, hook: 8, command: 7 }), { logo: 3000, hook: 8000, command: 7000 });
  assert.deepEqual(PM.durations({}, "unknown"), PM.durations());
});

/* ───────────── the draw: shares set how often a partner comes round ───────────── */

const run = (items, n, from = 0, guard = false) => { const ids = items.map((i) => i.id), w = PM.weightsOf(items); let k = from, last = null; const out = []; for (let t = 0; t < n; t++) { const r = PM.nextTurn(k, last, ids, w, guard); out.push(r.id); k = r.k; last = r.id; } return out; };
const count = (seq) => seq.reduce((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});
const shared = (...shares) => shares.map((s, i) => ({ id: `p${i + 1}`, share: s }));

test("draw: over N turns a partner comes exactly as often as its share (rounds of 100), from any starting turn", () => {
  const items = shared(50, 30, 20);
  for (const from of [0, 1, 37, 99_999, 123_457]) assert.deepEqual(count(run(items, 100, from)), { p1: 50, p2: 30, p3: 20 }, `from ${from}`);
  assert.deepEqual(count(run(items, 1000, 12)), { p1: 500, p2: 300, p3: 200 });
  assert.deepEqual(PM.frequency(items.map((i) => ({ ...i })), 100), { p1: 50, p2: 30, p3: 20 });
});

test("draw: never the same partner twice in a row while none is above 50 %", () => {
  for (const shares of [[50, 30, 20], [40, 40, 20], [34, 33, 33], [50, 50], [45, 45, 10], [10, 10, 80].map((x) => x)]) {
    const seq = run(shared(...shares), 600, 5), top = Math.max(...shares);
    const repeats = seq.filter((id, i) => i && id === seq[i - 1]).length;
    if (top <= 50) assert.equal(repeats, 0, `${shares}`); else assert.ok(repeats > 0, `${shares}: above 50 % a repeat cannot be avoided`);
  }
});

test("draw: 0 % is never shown; all at 0 % is equal; a single premium partner stays on; equal shares are the plain rotation", () => {
  assert.ok(!run(shared(70, 30, 0), 400).includes("p3"));
  assert.deepEqual(count(run(shared(70, 30, 0), 100)), { p1: 70, p2: 30 });
  assert.deepEqual(count(run(shared(0, 0, 0), 300)), { p1: 100, p2: 100, p3: 100 }, "all at 0 %: equal");
  assert.deepEqual(new Set(run(shared(100), 50)), new Set(["p1"]), "a single partner: no rotation, always the same");
  assert.deepEqual(new Set(run(shared(0), 50)), new Set(["p1"]), "a single partner at 0 % stays on screen");
  assert.deepEqual(new Set(run(shared(100, 0), 50)), new Set(["p1"]), "one live partner among two: it stays");
  const ids = ["p1", "p2", "p3"];
  for (let k = 0; k < 300; k++) assert.equal(PM.nextTurn(k, null, ids, null, false).id, rotationPick(ids, k), "no share known: the plain rotation");
  assert.equal(PM.nextTurn(0, null, [], null, false).id, null);
});

test("draw: after the list changed, the partner just shown is not shown again at once", () => {
  const ids = ["p1", "p2", "p3"], w = { p1: 34, p2: 33, p3: 33 };
  for (let k = 0; k < 200; k++) for (const last of ids) { const r = PM.nextTurn(k, last, ids, w, true); assert.notEqual(r.id, last); assert.equal(weightedPick(w, ids, r.k - 1), r.id, "the count moved to the turn it used"); }
  assert.equal(PM.nextTurn(0, "p1", ["p1"], null, true).id, "p1", "a single partner has no other to give way to");
});

test("draw: the page runs the same function as the server (the text in the page is the tested code)", async () => {
  const html = (await tk.routes.premium(new Request("https://x.test/m/ticker/premium?lang=en"), make())).text ? await (await tk.routes.premium(new Request("https://x.test/m/ticker/premium?lang=en"), make())).text() : "";
  for (const f of [PM.nextTurn, PM.pagesOf, weightedPick, rotationPick]) assert.ok(html.includes(f.toString()), f.name);
});

/* ───────────── the assistant tool ───────────── */

test("premium_carousel_read: who comes round and how often, what each turn shows, where each command comes from", async () => {
  const r = await tk.mcp.premium_carousel_read(make());
  assert.deepEqual([r.state, r.equal], ["rotating", false]);
  assert.deepEqual(r.partners.map((p) => [p.name, p.share, p.per100Turns]), [["Etoile Nord", 50, 50], ["Lune Douce", 30, 30], ["Camille Outdoor", 20, 20]]);
  const lune = r.partners[1];
  assert.deepEqual(lune.pages.map((p) => [p.page, p.seconds]), [["logo", 4.4], ["hook", 6.4], ["command", 5.4]], "seconds on screen with the 220 ms in and out; the command is the bot's");
  assert.deepEqual(r.partners[2].pages.map((p) => p.page), ["logo", "command"], "no tagline but a command: the logo, then the command");
  assert.deepEqual([lune.commandFrom, r.partners[0].commandFrom], ["bot", "partner"]);
});

test("a sponsor with a chat command and NO tagline: the frame goes from its logo to its command (the persistent frame stayed on the logo for ever)", async () => {
  const r = await tk.mcp.premium_carousel_read(make({ "sponsor.card": [{ id: "c1", name: "Etoile Nord", tier: "premium", share: 100, hook: "", command: "" }], "sponsor.command": [{ sponsorId: "c1", name: "!etoilenord" }], "partnership.partner": [] }));
  assert.equal(r.state, "single");
  assert.deepEqual([r.partners[0].hasTagline, r.partners[0].command], [false, "!etoilenord"]);
  assert.deepEqual(r.partners[0].pages.map((p) => p.page), ["logo", "command"], "the logo, then the command people type from");
  // the page plays the same pages: its own copy of pagesOf answers the same
  const html = await pageHtml("opt-logoOnly=1");
  const copy = html.match(/function pagesOf\(item[^)]*\)\s*\{[\s\S]*?return pages;\s*\}/)[0];
  assert.deepEqual(new Function(`${copy}; return pagesOf({ hook: null, command: "!etoilenord" });`)(), ["logo", "command"]);
});

test("premium_carousel_read: hidden without a premium partner, single with one, a partner at 0 % is listed but never shown", async () => {
  assert.deepEqual([(await tk.mcp.premium_carousel_read(make({ "partnership.partner": [] }))).state, (await tk.mcp.premium_carousel_read(make({ "partnership.partner": [] }))).partners], ["hidden", []]);
  assert.equal((await tk.mcp.premium_carousel_read(make({ "partnership.partner": [P("p1", "Etoile Nord", { share: 100 })] }))).state, "single");
  const r = await tk.mcp.premium_carousel_read(make({ "partnership.partner": [P("p1", "Etoile Nord", { share: 100 }), P("p2", "Lune Douce", { share: 0 })] }));
  assert.deepEqual([r.state, r.partners[1].shown, r.partners[1].per100Turns], ["single", false, 0]);
});

/* ───────────── the page: sizes, motion, reduced motion (CSS) ───────────── */

const pageHtml = async (q = "", ctx = make()) => (await tk.routes.premium(new Request(`https://x.test/m/ticker/premium?lang=en&ov-w=320&ov-h=88&ov-fit=scale&ov-tv=1&${q}`), ctx)).text();
const lum = (r, g, b) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const over = ([r, g, b, a], bg) => [r, g, b].map((v, i) => v * a + bg * (1 - a));
const ratio = (x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);

test("page: motion constants (200 to 250 ms, slide 16 px at most, one pulse of 280 ms and 3 % at most) and what moves (opacity and transform only)", async () => {
  assert.ok(PM.MOTION_MS >= 200 && PM.MOTION_MS <= 250);
  assert.ok(PM.SLIDE_PX <= 16 && PM.PULSE.ms <= 280 && PM.PULSE.scale <= 1.03);
  const html = await pageHtml("opt-arrival=slide");
  assert.match(html, new RegExp(`--pm-ms:${PM.MOTION_MS}ms`));
  assert.match(html, new RegExp(`--pm-dy:calc\\(${PM.SLIDE_PX}\\*var\\(--pm-u\\)\\)`));
  assert.match(html, /transition:opacity var\(--pm-ms\) var\(--pm-ease\),transform var\(--pm-ms\) var\(--pm-ease\)/);
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.deepEqual([...css.matchAll(/transition:([^;}]+)/g)].map((m) => m[1].split(",").map((x) => x.trim().split(" ")[0]).filter((p) => !/^(opacity|transform|none)$/.test(p))).flat(), [], "only opacity and transform are animated");
  assert.ok(!/\binfinite\b/.test(css), "nothing loops");
  assert.deepEqual([...css.matchAll(/animation:([a-zA-Z]+) (\d+)ms ease-out ([^;}\s]+)/g)].map((m) => [m[1], +m[2], m[3]]), [["pmPulse", 280, "1"]], "one animation, once");
  assert.match(css, /@keyframes pmPulse\{0%\{transform:scale\(1\)\}45%\{transform:scale\(1\.03\)\}100%\{transform:scale\(1\)\}\}/);
  assert.match(css, /var\(--ov-ease-smooth,/, "the core's easing token");
  const fade = await pageHtml("opt-arrival=fade");
  assert.ok(!/class="pm-slide"/.test(fade) && /class="pm-slide"/.test(html), "fade: no slide at all");
});

test("page: the core's motion tokens are copied in when the core has them, and the page works without", async () => {
  const withKit = make(); withKit.overlay = { animateMotionCss: () => ":root{--ov-dur-fast:150ms;--ov-ease-smooth:cubic-bezier(.3,0,.2,1)}" };
  assert.match(await pageHtml("", withKit), /--ov-ease-smooth:cubic-bezier\(\.3,0,\.2,1\)/);
  assert.ok((await pageHtml("", make())).length > 1000);
});

test("page: the plate is at least 80 % opaque and keeps 4.5:1 with its text over a pure white and a pure black scene, dark and light", () => {
  for (const name of ["dark", "light"]) {
    const { bg, fg } = PM.PLATE[name], rgba = bg.match(/[\d.]+/g).map(Number), f = parseInt(fg.slice(1, 3), 16);
    assert.ok(rgba[3] >= 0.8, `${name}: ${rgba[3]}`);
    for (const scene of [0, 255]) { const [r, g, b] = over(rgba, scene); assert.ok(ratio(lum(r, g, b), lum(f, f, f)) >= 4.5, `${name} over ${scene}: ${ratio(lum(r, g, b), lum(f, f, f)).toFixed(1)}`); }
  }
});

test("page: the plate FOLLOWS THE SKIN by default (the text is the skin's, the dark plate is the starting point); dark and light are explicit choices; the panel carries the skin's part and the person's surface on top", async () => {
  for (const text of ["light", "dark"]) {
    const h = await pageHtml(`ov-text=${text}`);
    assert.ok(h.includes(`--pm-plate:${PM.PLATE.dark.bg};--pm-fg:var(--ov-fg,#ffffff)`), `ov-text=${text}: the skin's text on the dark plate to start with`);
    assert.ok(h.includes('"plate":"skin"') && h.includes(PM.PLATE.light.bg), `ov-text=${text}: the page script may switch to the light plate under dark text`);
    const d = await pageHtml(`ov-text=${text}&opt-plate=dark`);
    assert.ok(d.includes(`--pm-plate:${PM.PLATE.dark.bg};--pm-fg:#ffffff`), `ov-text=${text}: dark plate, white text by choice`);
  }
  assert.ok((await pageHtml("opt-plate=light")).includes(`--pm-plate:${PM.PLATE.light.bg};--pm-fg:#111111`), "the option");
  assert.ok((await pageHtml("opt-plate=blue")).includes(`--pm-plate:${PM.PLATE.dark.bg};--pm-fg:var(--ov-fg,#ffffff)`), "an unknown value takes the default");
  for (const h of [await pageHtml("ov-text=light"), await pageHtml("opt-plate=light")]) {
    assert.match(h, /data-ov-region="element"/);
    assert.match(h, /id="pm-panel" data-ov-part="panel"/);
    assert.ok(!/\.pm-panel\{[^}]*background/.test(h), "the page style never lightens the plate: only a skin or the appearance kit paints the panel part");
    assert.match(h, /color:var\(--pm-fg\)/);
    assert.match(h, /--ov-text-xs:calc\(24px\*var\(--ov-tv\)\)/);
    assert.match(h, /\.pm-hook\{font-size:var\(--ov-text-xs,24px\)/);
  }
  const script = (await pageHtml()).match(/<script>([\s\S]*)<\/script>/)[1];
  for (const part of ["logo", "title", "text", "code"]) assert.ok(script.includes(`"data-ov-part","${part}"`), part);
});

test("page: reduced motion is a 1 ms fade, no slide, no pulse, and the command stays; the pulse is marked calm for skins", async () => {
  const html = await pageHtml("opt-arrival=slide");
  const media = html.match(/@media \(prefers-reduced-motion:reduce\)\{([^]*?)\}\}/)?.[1] ?? html.match(/@media \(prefers-reduced-motion:reduce\)\{([\s\S]*?)\}<\/style>/)[1];
  assert.match(media, /--pm-ms:1ms/);
  assert.match(media, /\.pm-slide\{--pm-dy:0px\}/);
  assert.match(media, /\.pm-cmd\.pm-pulse\{animation:none\}/);
  assert.match(media, /transition-duration:1ms/);
  assert.ok(html.includes('"data-ov-calm"'), "data-ov-calm on the command");
  assert.match(html, /MS=calm\?1:c\.ms/, "the script waits 1 ms, not the motion time");
  assert.match(html, /c\.pulse&&!calm/, "no pulse under reduced motion");
});

test("page: nothing is painted before there is something to show, and the data address is the page's own route", async () => {
  const html = await pageHtml("ov-demo=1");
  assert.match(html, /<div id="pm-stage" hidden/);
  assert.match(html, /"dataUrl":"\/m\/ticker\/premium\/data\?lang=en&demo=1"/);
  assert.ok(!(await pageHtml("")).includes("demo=1"));
  assert.match((await tk.routes.premium(new Request("https://x.test/m/ticker/premium"), make())).headers.get("content-security-policy"), /default-src 'none'.*connect-src 'self'/);
  assert.equal((await tk.overlayElements.premium(make(), { lang: "fr" })).url, "/m/ticker/premium?lang=fr");
});

test("page: the options come from the address and bad values take the default", async () => {
  const cfg = async (q) => JSON.parse((await pageHtml(q)).match(/var c=(\{.*?\}),stage/)[1]);
  assert.deepEqual((({ arrival, pulse, d }) => ({ arrival, pulse, d }))(await cfg("")), { arrival: "fade", pulse: true, d: { logo: 4000, hook: 6000, command: 5000 } });
  // the removed option "Logo alone without a tagline" is not read any more: an address that still carries it (the core stored it when the element was added) changes nothing
  assert.equal((await cfg("opt-logoOnly=1")).logoOnly, undefined);
  const o = await cfg("opt-arrival=slide&opt-pulse=0&opt-logoOnly=1&opt-rhythm=fast");
  assert.deepEqual([o.arrival, o.pulse, o.d.command, o.d.logo], ["slide", false, 5000, 3200]);
  const bad = await cfg("opt-arrival=spin&opt-rhythm=zzz&opt-pulse=maybe");
  assert.deepEqual([bad.arrival, bad.pulse, bad.d.logo], ["fade", true, 4000]);
  const set = await (async () => JSON.parse((await pageHtml("", make({}, { premiumLogoSeconds: 3, premiumHookSeconds: 8, premiumCommandSeconds: 2 }))).match(/var c=(\{.*?\}),stage/)[1]))();
  assert.deepEqual(set.d, { logo: 3000, hook: 8000, command: 5000 }, "the settings set the times, the command stays at 5 s at least");
});

/* ───────────── the page in a real browser, with a fake clock ───────────── */

// The repository's convention for Chromium (tests/helpers/dockBrowser.mjs): where Playwright or Chromium is missing (CI installs neither) the browser tests are skipped, with the reason written out;
// they never wait for it. Everything in the browser has its own time limit and the local server is always closed, so this file can never keep the process alive.
const b = await browser();
const NO_BROWSER = b ? false : "no Playwright/Chromium here (set CURIOSA_CHROMIUM or PLAYWRIGHT_BROWSERS_PATH)";
const BROWSER = { skip: NO_BROWSER, timeout: 90_000 };
after(closeBrowser);
test("browser: Chromium is available for the cycle tests", { skip: NO_BROWSER, timeout: 30_000 }, () => { assert.equal(b.newContext.name, "newContext"); });

async function live(ctx, { query = "", reduced = false } = {}) {
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://127.0.0.1"), name = u.pathname.replace(/^\/m\/ticker\//, "");
    const h = tk.routes[name];
    if (!h) { res.writeHead(404); res.end("no"); return; }
    const r = await h(new Request(`https://x.test${u.pathname}${u.search}`), ctx);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let context = null;
  try {
  context = await b.newContext({ viewport: { width: 320, height: 88 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.clock.install({ time: 0 });
  await page.goto(`http://127.0.0.1:${server.address().port}/m/ticker/premium?lang=en&ov-w=320&ov-h=88&ov-fit=scale&ov-tv=1&ov-text=light&ov-surface=soft&${query}`, { timeout: 15_000 });
  const sample = () => page.evaluate(() => { const box = document.querySelector(".pm-page"), n = box?.firstElementChild; return { text: n?.textContent ?? null, shown: !!box?.classList.contains("pm-in"), pulse: !!n?.classList.contains("pm-pulse"), part: n?.getAttribute("data-ov-part") ?? null, display: document.getElementById("pm-stage").hidden ? "none" : "", on: document.getElementById("pm-stage").classList.contains("pm-on"), anims: document.getAnimations().map((a) => ({ kind: a.constructor.name, name: a.animationName ?? a.transitionProperty, dur: a.effect.getTiming().duration, iter: a.effect.getTiming().iterations, kf: a.effect.getKeyframes().map((k) => ({ transform: k.transform ?? null, opacity: k.opacity ?? null })) })) }; });
  /** Advances the page clock by `ms` in steps of 50 and returns what was on screen at each step. */
  const watch = async (ms, step = 50) => { const log = []; for (let t = 0; t < ms; t += step) { await page.clock.runFor(step); await new Promise((r) => setTimeout(r, 2)); log.push({ t: t + step, ...(await sample()) }); } return log; };
  return { page, sample, watch, close: async () => { await context.close(); server.close(); } };
  } catch (e) { await context?.close().catch(() => {}); server.close(); throw e; }
}
/** The sequence of texts, consecutive duplicates folded, with how long (ms) each stayed. */
const runs = (log, step = 50) => log.reduce((out, s) => { if (s.text === null) return out; const last = out[out.length - 1]; if (last && last.text === s.text) last.ms += step; else out.push({ text: s.text, ms: step, part: s.part }); return out; }, []);

test("browser: a partner shows its logo (the name when there is none), then its tagline, then its command; the command stays 5 s; then the next partner", BROWSER, async () => {
  const ctx = make({ "partnership.partner": [P("p1", "Etoile Nord", { hook: "Clear nights", command: "!etoile_nord", share: 50 }), P("p2", "Lune Douce", { hook: "Slow mornings", share: 50 })], "sponsor.card": [], "sponsor.command": [] });
  const L = await live(ctx);
  try {
    const seq = runs(await L.watch(36_000));
    const first = seq.slice(0, 3);
    const names = ["Etoile Nord", "Lune Douce"];
    const which = names.indexOf(first[0].text);
    assert.ok(which >= 0, `starts with a name: ${first[0].text}`);
    if (which === 0) assert.deepEqual(first.map((r) => r.text), ["Etoile Nord", "Clear nights", "!etoile_nord"]);
    else assert.deepEqual(first.map((r) => r.text), ["Lune Douce", "Slow mornings", "Etoile Nord"], "Lune Douce has no command: its tagline is followed by the next partner");
    assert.deepEqual(first.map((r) => r.part).slice(0, 2), ["title", "text"]);
    const cmd = seq.find((r) => r.part === "code");
    assert.ok(cmd.ms >= 5000, `the command stays ${cmd.ms} ms`);
    const logoRun = seq[0].ms, hookRun = seq[1].ms;
    assert.ok(logoRun >= 4000 && logoRun <= 4000 + 600, `logo page ${logoRun} ms`);
    assert.ok(hookRun >= 6000 && hookRun <= 6000 + 600, `tagline page ${hookRun} ms`);
    const turns = seq.filter((r) => names.includes(r.text)).map((r) => r.text);
    assert.ok(turns.length >= 2 && turns.every((n, i) => !i || n !== turns[i - 1]), `partners alternate: ${turns}`);
  } finally { await L.close(); }
});

test("browser: no premium partner, nothing is painted; a partner appearing later shows up; one leaving makes the frame go", BROWSER, async () => {
  const topics = { "partnership.partner": [] };
  const ctx = make(topics);
  const L = await live(ctx, { query: "" });
  try {
    await L.watch(1000);
    assert.deepEqual([(await L.sample()).display, (await L.sample()).text], ["none", null], "hidden and empty");
    topics["partnership.partner"] = [P("p1", "Etoile Nord", { hook: "Clear nights", command: "!etoile_nord", share: 100 })];
    ctx.api.topics.collect = async (t) => (t === "partnership.partner" ? topics["partnership.partner"] : t === "sponsor.card" ? [] : []);
    await L.watch(31_000);
    assert.ok((await L.sample()).display !== "none", "after the next look at the list the frame is on");
    topics["partnership.partner"] = [];
    const log = await L.watch(40_000);
    assert.equal(log[log.length - 1].display, "none", "no premium partner left: the frame is gone");
    assert.equal(log[log.length - 1].text, null);
  } finally { await L.close(); }
});

test("browser: the command pulses once when it appears, and a partner with nothing but a name still shows", BROWSER, async () => {
  const L = await live(make({ "partnership.partner": [P("p1", "Etoile Nord", { hook: "Clear nights", command: "!etoile_nord", share: 100 })], "sponsor.command": [] }));
  try {
    const log = await L.watch(16_000);
    const cmd = log.filter((s) => s.part === "code");
    const pulsing = cmd.filter((s) => s.pulse);
    assert.ok(pulsing.length >= 1 && pulsing.length * 50 <= 400, `pulse during ${pulsing.length * 50} ms of the ${cmd.length * 50} ms the command is on`);
    assert.ok(cmd[0].pulse, "the pulse starts with the page");
    assert.ok(!cmd.slice(8).some((s) => s.pulse), "never again while it stays");
  } finally { await L.close(); }
  const alone = await live(make({ "partnership.partner": [P("p1", "Camille Outdoor")], "sponsor.command": [] }));
  try { const seq = runs(await alone.watch(13_000)); assert.equal(seq[0].text, "Camille Outdoor"); assert.ok(seq.every((r) => r.text === "Camille Outdoor"), "name only, over and over"); } finally { await alone.close(); }
});

/** What the browser really ran: every animation and transition seen while the page cycled, with its measured timing and keyframes. */
const measured = (log) => log.flatMap((x) => x.anims ?? []);
const tyOf = (t) => { if (!t || t === "none") return 0; const m = /matrix\(([^)]*)\)/.exec(t); if (m) return Math.abs(Number(m[1].split(",")[5])); const y = /translateY\((-?[\d.]+)px\)/.exec(t); return y ? Math.abs(Number(y[1])) : 0; };
const scaleOf = (t) => { if (!t || t === "none") return 1; const m = /matrix\(([^)]*)\)/.exec(t); if (m) return Number(m[1].split(",")[0]); const y = /scale\(([\d.]+)\)/.exec(t); return y ? Number(y[1]) : 1; };
const PARTNER = P("p1", "Etoile Nord", { hook: "Clear nights", command: "!etoile_nord", share: 100 });

test("browser, measured: pages come and go in 200 to 250 ms by opacity and transform only; the pulse runs once, 280 ms at most, 3 % at most; a fade does not move", BROWSER, async () => {
  const L = await live(make({ "partnership.partner": [PARTNER], "sponsor.command": [] }), { query: "opt-arrival=fade" });
  try {
    const seen = measured(await L.watch(17_000)), moves = seen.filter((a) => a.kind === "CSSTransition");
    assert.ok(moves.length >= 6, `${moves.length} transitions seen`);
    assert.deepEqual([...new Set(moves.map((a) => a.name))].sort(), ["opacity", "transform"], "only opacity and transform");
    for (const a of moves) assert.ok(a.dur >= 200 && a.dur <= 250, `${a.name}: ${a.dur} ms`);
    for (const a of moves.filter((x) => x.name === "transform")) for (const k of a.kf) assert.ok(tyOf(k.transform) === 0, `a fade does not travel (${k.transform})`);
    const pulses = seen.filter((a) => a.kind === "CSSAnimation");
    assert.ok(pulses.length >= 1 && pulses.every((a) => a.name === "pmPulse"), "the pulse is the only animation");
    for (const a of pulses) { assert.equal(a.iter, 1, "iteration count 1"); assert.ok(a.dur <= 280, `${a.dur} ms`); assert.ok(Math.max(...a.kf.map((k) => scaleOf(k.transform))) <= 1.03 + 1e-9, "scale 1.03 at most"); assert.ok(Math.max(...a.kf.map((k) => scaleOf(k.transform))) > 1, "and it does grow"); }
  } finally { await L.close(); }
});

test("browser, measured: a slide travels 16 px at most (12) and stays within 200 to 250 ms", BROWSER, async () => {
  const L = await live(make({ "partnership.partner": [PARTNER], "sponsor.command": [] }), { query: "opt-arrival=slide" });
  try {
    const moves = measured(await L.watch(17_000)).filter((a) => a.kind === "CSSTransition" && a.name === "transform");
    assert.ok(moves.length >= 4, `${moves.length} slides seen`);
    const travel = Math.max(...moves.flatMap((a) => a.kf.map((k) => tyOf(k.transform))));
    assert.ok(travel > 0 && travel <= 16, `travel ${travel} px`);
    for (const a of moves) assert.ok(a.dur >= 200 && a.dur <= 250, `${a.dur} ms`);
  } finally { await L.close(); }
});

test("browser, measured: with reduced motion not one animation or transition runs longer than 1 ms, the pulse never starts, nothing travels", BROWSER, async () => {
  const L = await live(make({ "partnership.partner": [PARTNER], "sponsor.command": [] }), { reduced: true, query: "opt-arrival=slide" });
  try {
    const log = await L.watch(17_000), seen = measured(log);
    assert.deepEqual(seen.filter((a) => a.kind === "CSSAnimation"), [], "no animation at all");
    assert.deepEqual(seen.filter((a) => a.dur > 1).map((a) => `${a.name} ${a.dur}`), [], "nothing longer than the 1 ms fade");
    for (const a of seen) for (const k of a.kf) assert.equal(tyOf(k.transform), 0, "no travel");
    assert.ok(log.some((x) => x.part === "code" && x.shown), "the command is on screen");
  } finally { await L.close(); }
});

test("browser: with reduced motion nothing pulses or slides, the page still changes at the right moments and the command stays 5 s", BROWSER, async () => {
  const L = await live(make({ "partnership.partner": [P("p1", "Etoile Nord", { hook: "Clear nights", command: "!etoile_nord", share: 100 })], "sponsor.command": [] }), { reduced: true, query: "opt-arrival=slide" });
  try {
    const log = await L.watch(16_000);
    assert.ok(!log.some((s) => s.pulse), "no pulse");
    const seq = runs(log);
    assert.deepEqual(seq.slice(0, 3).map((r) => r.text), ["Etoile Nord", "Clear nights", "!etoile_nord"]);
    assert.ok(seq[2].ms >= 5000, "the command stays on screen");
    const css = await L.page.evaluate(() => [getComputedStyle(document.querySelector(".pm-page")).transitionDuration, getComputedStyle(document.getElementById("pm-stage")).getPropertyValue("--pm-dy").trim()]);
    assert.deepEqual(css, ["0.001s", "0px"], "a 1 ms fade and no travel");
  } finally { await L.close(); }
});

