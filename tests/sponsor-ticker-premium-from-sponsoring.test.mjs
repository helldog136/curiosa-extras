// Sponsor ticker 1.10.0: the premium carousel reads the sponsor cards first (tier, hook, command, share, logo of the card) and falls back to the Partnerships files only while no card is premium.
// Invented names only (Etoile Nord, Lune Douce, Camille); no network: the topics are faked.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), en = readJson("locales/en.json");
const tk = (await import("../modules/sponsor-ticker/index.mjs")).default;
const PM = await import("../modules/sponsor-ticker/premium.mjs");

const FILE_LOGO = "/uploads/partner-file-logo.png", CARD_LOGO = "/uploads/card-logo.png";
// BEFORE the move: the partner file is premium, its sponsor card has no tier.
const FILE = { id: "p1", title: "Etoile Nord", tier: "premium", hook: "Light tents for clear nights", command: "!etoile_nord", share: 100, logo: FILE_LOGO };
const PLAIN_CARD = { id: "c1", name: "Etoile Nord", partner: "p1", logo: CARD_LOGO };
// AFTER the move: the card carries the premium level itself.
const PREMIUM_CARD = { ...PLAIN_CARD, tier: "premium", hook: "Light tents for clear nights", command: "!etoile_nord", share: 100 };
const make = (topics = {}) => fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, topics: { "sponsor.card": [], "core.entry": [], "partnership.partner": [], "sponsor.command": [], ...topics } });
const data = async (ctx) => (await tk.routes["premium/data"](new Request("https://x.test/m/ticker/premium/data"), ctx)).json();
const shape = (i) => [i.name, i.hook, i.command, i.share];

test("manifest: 1.10.0, valid, minCore kept, sponsor.card schema carries the premium fields", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.minCore], ["1.10.0", "0.57.0"]);
  const card = manifest.consumes.find((c) => c.topic === "sponsor.card").schema.map((f) => `${f.key}:${f.type}`);
  for (const f of ["tier:string", "hook:string", "command:string", "share:number", "logo:url", "partner:string"]) assert.ok(card.includes(f), f);
  assert.ok(manifest.consumes.some((c) => c.topic === "partnership.partner"), "the fallback topic is still read");
});

test("before the move: a premium file and a card without tier give what they always gave", () => {
  const [i, ...rest] = PM.premiumItems({ partners: [FILE], cards: [PLAIN_CARD], commands: [] });
  assert.equal(rest.length, 0);
  assert.deepEqual(shape(i), ["Etoile Nord", "Light tents for clear nights", "!etoile_nord", 100]);
  assert.deepEqual([i.logo, i.commandFrom, i.source], [FILE_LOGO, "partner", "partnerships"]);
});

test("after the move: same name, tagline, command and share, now from the card; the logo is the CARD's even when the file has another", () => {
  const [i, ...rest] = PM.premiumItems({ partners: [FILE], cards: [PREMIUM_CARD], commands: [] });
  assert.equal(rest.length, 0);
  assert.deepEqual(shape(i), ["Etoile Nord", "Light tents for clear nights", "!etoile_nord", 100]);
  assert.deepEqual([i.logo, i.commandFrom, i.source, i.id], [CARD_LOGO, "card", "sponsoring", "c1"]);
  assert.notEqual(i.logo, FILE_LOGO);
});

test("during the move: no mix, no double count, the shares add up to 100", () => {
  const lune = { id: "c2", name: "Lune Douce", tier: "premium", share: 0, partner: "p2" };
  // The old file of Lune Douce is premium too but its card is not: Partnerships is ignored entirely once a card is premium.
  const items = PM.premiumItems({ partners: [FILE, { id: "p2", title: "Lune Douce", tier: "premium", share: 100 }], cards: [PREMIUM_CARD, lune, { id: "c3", name: "Camille", partner: "p3" }] });
  assert.deepEqual(items.map((i) => [i.id, i.source]), [["c1", "sponsoring"], ["c2", "sponsoring"]]);
  assert.equal(items.reduce((n, i) => n + i.share, 0), 100);
  assert.equal(PM.premiumItems({ partners: [FILE], cards: [PREMIUM_CARD] }).length, 1, "the same sponsor is never counted twice");
});

test("a card that is not premium never appears; 0 % is never sent unless every one is at 0 %", () => {
  const cards = [PREMIUM_CARD, { id: "c4", name: "Camille", tier: "standard", share: 30 }, { id: "c5", name: "Lune Douce", share: 20 }, { id: "c6", name: "Zero", tier: "premium", share: 0 }];
  const items = PM.premiumItems({ cards });
  assert.deepEqual(items.map((i) => i.id), ["c1", "c6"]);
  assert.deepEqual(PM.showable(items).map((i) => i.id), ["c1"]);
  const all0 = PM.premiumItems({ cards: [{ id: "a", name: "A", tier: "premium", share: 0 }, { id: "b", name: "B", tier: "premium", share: 0 }] });
  assert.deepEqual(PM.showable(all0).map((i) => i.id), ["a", "b"]);
});

test("the command: the card's own wins, else the bot's command of THIS card, else none", () => {
  const cards = [{ id: "c1", name: "Etoile Nord", tier: "premium", command: "!own" }, { id: "c2", name: "Lune Douce", tier: "premium" }, { id: "c3", name: "Camille", tier: "premium" }];
  const by = Object.fromEntries(PM.premiumItems({ cards, commands: [{ sponsorId: "c1", name: "!bot1" }, { sponsorId: "c2", name: "!lune_douce" }, { sponsorId: "other", name: "!nope" }] }).map((i) => [i.id, [i.command, i.commandFrom]]));
  assert.deepEqual(by, { c1: ["!own", "card"], c2: ["!lune_douce", "bot"], c3: [null, null] });
});

test("the logo is the card's only: a card without a logo has none, whatever the partner file holds", () => {
  const [i] = PM.premiumItems({ partners: [FILE], cards: [{ id: "c1", name: "Etoile Nord", partner: "p1", tier: "premium" }] });
  assert.equal(i.logo, null);
  assert.equal(PM.premiumItems({ cards: [{ id: "c1", name: "A", tier: "premium", logo: "javascript:alert(1)" }] })[0].logo, null);
});

test("trapped data never throws and never leaks: wrong types, huge texts, control characters, duplicates, too many", () => {
  const trap = [null, 5, "x", [], { tier: "premium" }, { id: 7, name: "N", tier: "premium" }, { id: "t1", name: { a: 1 }, tier: "premium" },
    { id: "t2", name: "  Etoile\u202e  Nord ", tier: "premium", hook: "x".repeat(300), command: "!a b\u200bc", share: "50", logo: 3 }, { id: "t2", name: "twice", tier: "premium" }, { id: "t3", name: "Camille", tier: "premium", share: 140 }];
  const items = PM.premiumItems({ cards: trap, partners: "x", commands: 4 });
  assert.deepEqual(items.map((i) => i.id), ["t2", "t3"]);
  assert.equal(items[0].name, "Etoile Nord");
  assert.equal(items[0].hook.length, PM.LIMITS.hook);
  assert.deepEqual([items[0].command, items[0].share, items[0].logo, items[1].share], ["!abc", null, null, null]);
  for (const bad of [undefined, null, 3, "x", { cards: 5, partners: { a: 1 }, commands: [null] }]) assert.doesNotThrow(() => PM.premiumItems(bad));
  assert.equal(PM.premiumItems({ cards: Array.from({ length: 50 }, (_, n) => ({ id: `c${n}`, name: `n${n}`, tier: "premium" })) }).length, PM.LIMITS.partners);
});

test("the data route: after the move the page gets the card's values only, no source field, nothing from Partnerships", async () => {
  const d = await data(make({ "partnership.partner": [FILE], "sponsor.card": [PREMIUM_CARD] }));
  assert.deepEqual(d.items, [{ id: "c1", name: "Etoile Nord", logo: CARD_LOGO, hook: "Light tents for clear nights", command: "!etoile_nord", share: 100 }]);
  const before = await data(make({ "partnership.partner": [FILE], "sponsor.card": [PLAIN_CARD] }));
  assert.deepEqual(before.items.map((i) => [i.name, i.hook, i.command, i.share]), [["Etoile Nord", "Light tents for clear nights", "!etoile_nord", 100]]);
});

test("premium_carousel_read: says where the list comes from and where each command comes from", async () => {
  const after = await tk.mcp.premium_carousel_read(make({ "sponsor.card": [PREMIUM_CARD], "partnership.partner": [FILE] }));
  assert.deepEqual([after.source, after.state, after.partners[0].source, after.partners[0].commandFrom], ["sponsoring", "single", "sponsoring", "card"]);
  const before = await tk.mcp.premium_carousel_read(make({ "sponsor.card": [PLAIN_CARD], "partnership.partner": [FILE] }));
  assert.deepEqual([before.source, before.partners[0].source, before.partners[0].commandFrom], ["partnerships", "partnerships", "partner"]);
  const none = await tk.mcp.premium_carousel_read(make());
  assert.deepEqual([none.state, none.source, none.partners], ["hidden", null, []]);
  assert.match(manifest.mcp.find((m) => m.name === "premium_carousel_read").description, /sponsor card/);
});
