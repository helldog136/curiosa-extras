// On-screen chat, in a REAL Chromium (skipped, said loud, where Playwright or Chromium is missing): the OBS page at 400×900, 1920×300 and 1920×1080, the phone page at 390×844.
// Checked at each size: no message cut in half (every shown message lies inside the frame), no scroll bar, a readable text size, the newest anchored to the chosen edge;
// then live removals, hostile messages (never markup, never a script), the freeze button. The module's own routes are served by a tiny local server.
// SHOTS_DIR=/some/folder: also writes one picture per size.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";

const DIR = new URL("../modules/chat-overlay", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), fr = readJson("locales/fr.json");
const mod = await import("../modules/chat-overlay/index.mjs");
const def = mod.default;
const S = await import("../modules/chat-overlay/state.mjs");
const A = await import("../modules/chat-overlay/admin.mjs");

const pw = await browser();
const SHOTS = process.env.SHOTS_DIR || "";
const iso = (ms) => new Date(ms).toISOString();
const PEOPLE = [["Camille", "#ff4500", ["moderator"]], ["etoile_nord", "#1e90ff", ["subscriber"]], ["lune_douce", "#0000ff", []], ["nuage_vif", "#9acd32", ["vip"]], ["pixel_renard", "#2e8b57", ["subscriber", "vip"]], ["Basile", "#ff69b4", ["broadcaster"]]];
const TEXTS = ["Salut tout le monde", "Quel beau décor, bravo", "On attend la suite avec impatience", "Le niveau 3 était vraiment dur", "Merci pour le stream, bonne soirée", "Qui a trouvé le passage secret ?", "Première fois ici, super ambiance", "La musique est top, c'est quoi ?"];
const LONG = "Je regarde depuis le début et la dernière heure était vraiment réussie : le passage du pont, puis la discussion sur les cartes. À demain pour la suite de l'aventure, et pensez à boire un peu d'eau entre deux niveaux.";
let n = 0;
const rec = (k, text, over = {}) => { const [display, color, badges] = PEOPLE[k % PEOPLE.length]; return { id: `m${++n}`, ts: iso(Date.now() - 1000), key: `k-${display}`, login: display.toLowerCase(), display, color, badges, frags: [`t:${text}`], ...over }; };

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#ffd23f" stroke="#a57800" stroke-width="2"/><circle cx="11" cy="13" r="2"/><circle cx="21" cy="13" r="2"/><path d="M9 19c3 6 11 6 14 0z" fill="#fff" stroke="#000"/></svg>';

/** The module's overlay and routes on a free local port, for the context `ctx`. */
async function serve(ctx) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname === "/overlay") {
        const out = await def.overlay(ctx, { query: url.searchParams });
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${out.css ?? ""}</style></head><body>${out.html}${out.script ? `<script>${out.script}</script>` : ""}</body></html>`);
        return;
      }
      const m = /^\/m\/[^/]+\/(feed|chat)$/.exec(url.pathname);
      if (!m) { res.writeHead(404); res.end(); return; }
      const r = await def.routes[m[1]](new Request(`https://x.test${url.pathname}${url.search}`, { headers: { "x-forwarded-for": "198.51.100.7" } }), ctx);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { res.writeHead(500); res.end(String(e?.message ?? e)); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}

async function world(settings = {}) {
  const feed = { "chat.message": [], "chat.remove": [], "chat.clear": [] };
  const ctx = fakeCtx({ key: `chatb-${Math.random().toString(36).slice(2, 8)}`, locale: "fr", messages: fr, settings, topics: Object.fromEntries(Object.keys(feed).map((t) => [t, () => feed[t]])), instances: [], permissions: manifest.permissions, theme: { bg: "#faf7f2", fg: "#2b2622", surface: "#ffffff", line: "#ebe4d9", muted: "#6a6057", accent: "#6c5ce7", warning: "#fdf0d8", warningFg: "#6b4300" } });
  await def.hooks.onInstanceCreate(ctx);
  const k = await S.currentSecret(ctx);
  const srv = await serve(ctx);
  return { ctx, feed, k, srv };
}
async function open(page, url) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); // nothing else leaves the machine (the route added last wins: the emote pictures below)
  await page.route("https://static-cdn.jtvnw.net/**", (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG }));
  await page.goto(url);
}
const settle = (page, ms = 2200) => page.waitForTimeout(ms);

/** What the eye sees: every shown message inside the frame, no scroll, the text size, the order. */
const measure = (page) => page.evaluate(() => {
  const ch = document.querySelector(".ch"), r = ch.getBoundingClientRect();
  const shown = [...document.querySelectorAll(".ch-msg")].filter((li) => !li.hidden && getComputedStyle(li).display !== "none");
  const cut = shown.filter((li) => { const b = li.getBoundingClientRect(); return b.top < r.top - 0.5 || b.bottom > r.bottom + 0.5 || b.left < r.left - 0.5 || b.right > r.right + 0.5; }).map((li) => li.textContent);
  const clipped = shown.filter((li) => { const b = li.querySelector(".ch-body"); return !b.classList.contains("clamp") && b.scrollHeight > b.clientHeight + 1; }).length;
  const se = document.scrollingElement;
  return {
    shown: shown.length, cut, clipped, names: shown.map((li) => li.querySelector(".ch-name").textContent),
    font: parseFloat(getComputedStyle(document.querySelector(".ch-list")).fontSize),
    scroll: { h: se.scrollHeight > innerHeight + 1, w: se.scrollWidth > innerWidth + 1 },
    lastBottom: shown.length ? r.bottom - shown.at(-1).getBoundingClientRect().bottom : null, firstTop: shown.length ? shown[0].getBoundingClientRect().top - r.top : null,
  };
});

const SIZES = [["col", 400, 900], ["band", 1920, 300], ["full", 1920, 1080]];

test("OBS page at 400×900, 1920×300 and 1920×1080: nothing cut, no scroll bar, readable, newest at the bottom", { skip: pw ? false : "Chromium or playwright not found", timeout: 120000 }, async () => {
  const w = await world();
  w.feed["chat.message"] = [...TEXTS.map((t, i) => rec(i, t)), rec(2, LONG), rec(3, "Bravo", { frags: ["t:Bravo ", "e:25:Kappa"] }), rec(4, "", { frags: ["e:25:Kappa", "e:25:Kappa"] })];
  for (const [size, W, H] of SIZES) {
    const page = await pw.newPage({ viewport: { width: W, height: H } });
    await open(page, `${w.srv.base}/overlay?k=${w.k}&size=${size}`);
    await settle(page);
    const m = await measure(page);
    assert.ok(m.shown >= 1, `${size}: messages shown`);
    assert.deepEqual(m.cut, [], `${size}: a message is cut by the frame`);
    assert.equal(m.clipped, 0, `${size}: a message hides some of its lines`);
    assert.deepEqual(m.scroll, { h: false, w: false }, `${size}: scroll bar`);
    assert.ok(m.font >= 10, `${size}: text size ${m.font}`);
    assert.ok(m.lastBottom >= 0 && m.lastBottom < 0.05 * H + 8, `${size}: the newest is anchored at the bottom (${m.lastBottom}px from it)`);
    assert.equal(m.names.at(-1), "pixel_renard", `${size}: the newest message is last`);
    const bg = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor]);
    assert.deepEqual(bg, ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"], `${size}: transparent background`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `overlay-${size}-${W}x${H}.png`), omitBackground: true });
    console.log(`# ${size} ${W}×${H}: ${m.shown} messages, text ${m.font.toFixed(1)} px`);
    await page.close();
  }
  await w.srv.close();
});

test("OBS page: « new at the top » anchors the newest at the top; one huge message alone is cut to whole lines", { skip: pw ? false : "Chromium or playwright not found", timeout: 60000 }, async () => {
  const w = await world({ direction: "down", lines: 1 });
  w.feed["chat.message"] = [rec(0, "Premier"), rec(1, LONG + " " + LONG + " " + "Superlongmotsansaucunespacepourtesterlacoupure".repeat(4))];
  const page = await pw.newPage({ viewport: { width: 400, height: 160 } });
  await open(page, `${w.srv.base}/overlay?k=${w.k}&size=col`);
  await settle(page);
  const m = await measure(page);
  assert.equal(m.shown, 1);
  assert.deepEqual(m.cut, []);
  assert.ok(m.firstTop >= 0 && m.firstTop < 12, `anchored at the top (${m.firstTop})`);
  const clamp = await page.evaluate(() => { const b = document.querySelector(".ch-msg:not([hidden]) .ch-body"); return { on: b.classList.contains("clamp"), lines: Number(b.style.webkitLineClamp) }; });
  assert.ok(clamp.on && clamp.lines >= 1, "cut to whole lines with « … »");
  assert.deepEqual(m.scroll, { h: false, w: false });
  await page.close(); await w.srv.close();
});

test("live removals: one message, all the messages of a person, a cleared chat leave the screen without reloading", { skip: pw ? false : "Chromium or playwright not found", timeout: 60000 }, async () => {
  const w = await world({ duration: "0" });
  const a = rec(0, "Un"), b = rec(2, "Deux"), c = rec(2, "Trois"), d = rec(4, "Quatre");
  w.feed["chat.message"] = [a, b, c, d];
  const page = await pw.newPage({ viewport: { width: 400, height: 900 }, reducedMotion: "reduce" });
  await open(page, `${w.srv.base}/overlay?k=${w.k}&size=col`);
  await settle(page);
  assert.deepEqual((await measure(page)).names, ["Camille", "lune_douce", "lune_douce", "pixel_renard"]);
  w.feed["chat.message"] = [d];
  w.feed["chat.remove"] = [{ id: a.id, key: "", ts: iso(Date.now()) }, { id: "", key: "k-lune_douce", ts: iso(Date.now()) }];
  await settle(page, 2600);
  assert.deepEqual((await measure(page)).names, ["pixel_renard"]);
  w.feed["chat.message"] = [];
  w.feed["chat.clear"] = [{ ts: iso(Date.now()) }];
  await settle(page, 2600);
  assert.equal((await measure(page)).shown, 0);
  await page.close(); await w.srv.close();
});

test("hostile messages: markup, scripts, javascript: links, wrong colours and emote ids stay text; nothing runs", { skip: pw ? false : "Chromium or playwright not found", timeout: 60000 }, async () => {
  const w = await world({ duration: "0" });
  w.feed["chat.message"] = [
    rec(0, "", { display: "<img src=x onerror=window.__pwned=1>", frags: ["t:<script>window.__pwned=2</script><b>gras</b> &amp; javascript:window.__pwned=3"] }),
    rec(1, "", { color: "red;background:url(javascript:alert(1))", frags: ['e:25" onerror="window.__pwned=4:Kappa', "e:../../x:Evil", "t:https://exemple.org/" + "a".repeat(80)] }),
    rec(2, "", { display: "مرحبا", frags: ["t:مرحبا بالجميع، هذا اختبار"] }),
  ];
  const page = await pw.newPage({ viewport: { width: 1920, height: 1080 } });
  const dialogs = [];
  page.on("dialog", (dl) => { dialogs.push(dl.message()); dl.dismiss(); });
  await open(page, `${w.srv.base}/overlay?k=${w.k}&size=full`);
  await settle(page);
  const r = await page.evaluate(() => ({
    pwned: window.__pwned ?? null, scripts: document.querySelectorAll(".ch script, .ch b:not(.ch-name)").length, links: document.querySelectorAll(".ch a").length,
    imgs: [...document.querySelectorAll(".ch img")].map((i) => i.getAttribute("src")), text: document.querySelector(".ch").textContent,
    nameColors: [...document.querySelectorAll(".ch-name")].map((n) => n.style.color),
  }));
  assert.equal(r.pwned, null);
  assert.deepEqual(dialogs, []);
  assert.equal(r.scripts, 0, "no element made from the chat");
  assert.equal(r.links, 0);
  assert.ok(r.imgs.every((s) => s.startsWith("https://static-cdn.jtvnw.net/emoticons/v2/")), r.imgs.join(" "));
  assert.ok(r.text.includes("<img src=x onerror=window.__pwned=1>") && r.text.includes("<script>window.__pwned=2</script>"), "shown as text");
  assert.equal(r.nameColors[1], "", "an invalid colour is not used");
  assert.deepEqual((await measure(page)).cut, []);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "overlay-hostile-1920x1080.png"), omitBackground: true });
  await page.close(); await w.srv.close();
});

test("phone page at 390×844: off → 404; on → the same chat full screen, nothing cut, no scroll, « Freeze » with 44 px", { skip: pw ? false : "Chromium or playwright not found", timeout: 60000 }, async () => {
  mod.resetLimits();
  const w = await world();
  w.feed["chat.message"] = [...TEXTS.map((t, i) => rec(i, t)), rec(2, LONG)];
  const page = await pw.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const off = await page.goto(`${w.srv.base}/m/${w.ctx.instance.key}/chat`);
  assert.equal(off.status(), 404);
  await A.actions.setPublic(w.ctx, { enabled: "1" });
  const errors = [];
  page.on("console", (msg) => { if (msg.type() === "error" && !/\/favicon\.ico$/.test(msg.location()?.url ?? "")) errors.push(msg.text()); }); // the test server has no icon
  await open(page, `${w.srv.base}/m/${w.ctx.instance.key}/chat`);
  await settle(page);
  const m = await measure(page);
  assert.ok(m.shown >= 3);
  assert.deepEqual(m.cut, []);
  assert.deepEqual(m.scroll, { h: false, w: false });
  assert.deepEqual(errors, [], "no error, the content policy lets the page script run");
  const btn = await page.locator("#ch-freeze").boundingBox();
  assert.ok(btn.height >= 44 && btn.width >= 44);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "public-390x844.png") }); // the colours of the site (its theme), not of the device
  // Freeze: a new message does not move the screen until the button is pressed again
  // The log keeps its lines: a new message adds one line, the others are the same elements (a screen reader does not read the whole chat again)
  await page.evaluate(() => { for (const li of document.querySelectorAll(".ch-msg")) li.__kept = true; });
  w.feed["chat.message"] = [...w.feed["chat.message"], rec(1, "Encore un")];
  await settle(page, 2600);
  const kept = await page.evaluate(() => [...document.querySelectorAll(".ch-msg")].map((li) => !!li.__kept));
  assert.equal(kept.at(-1), false, "the new line is new");
  assert.ok(kept.slice(0, -1).filter(Boolean).length >= kept.length - 2, `the other lines are kept (${kept.join(",")})`);
  const before = (await measure(page)).names;
  await page.click("#ch-freeze");
  assert.equal(await page.getAttribute("#ch-freeze", "aria-pressed"), "true");
  assert.equal((await page.textContent("#ch-freeze")).trim(), "Figer", "a fixed label");
  w.feed["chat.message"] = [...w.feed["chat.message"], rec(5, "Nouveau message")];
  await settle(page, 2600);
  assert.deepEqual((await measure(page)).names, before, "frozen: nothing moves");
  await page.click("#ch-freeze");
  assert.equal(await page.getAttribute("#ch-freeze", "aria-pressed"), "false");
  assert.equal((await page.textContent("#ch-freeze")).trim(), "Figer");
  await settle(page, 300);
  assert.equal((await measure(page)).names.at(-1), "Basile");
  await page.close(); await w.srv.close();
  mod.resetLimits();
});

test("phone page follows the phone's theme: light and dark colours of the design (text on page 14:1 light, 15.46:1 dark, the « 15.5 » of the design), the OBS page untouched", { skip: pw ? false : "Chromium or playwright not found", timeout: 60000 }, async () => {
  mod.resetLimits();
  const w = await world();
  w.feed["chat.message"] = TEXTS.slice(0, 4).map((t, i) => rec(i, t));
  await A.actions.setPublic(w.ctx, { enabled: "1" });
  const lum = (c) => { const v = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const seen = {};
  for (const scheme of ["light", "dark"]) {
    const page = await pw.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme });
    await open(page, `${w.srv.base}/m/${w.ctx.instance.key}/chat`);
    await settle(page);
    const c = await page.evaluate(() => {
      const li = document.querySelector(".ch-msg .ch-body"), msg = document.querySelector(".ch-msg");
      return { page: getComputedStyle(document.body).backgroundColor, text: getComputedStyle(document.body).color, bubble: getComputedStyle(msg).backgroundColor, line: getComputedStyle(li).color, names: [...document.querySelectorAll(".ch-name")].map((n) => getComputedStyle(n).color) };
    });
    seen[scheme] = c;
    assert.ok(ratio(c.text, c.page) >= (scheme === "light" ? 14 : 15.45), `${scheme}: text on page ${ratio(c.text, c.page).toFixed(2)}`);
    assert.ok(ratio(c.line, c.bubble) >= 14, `${scheme}: message text on its bubble ${ratio(c.line, c.bubble).toFixed(2)}`);
    for (const n of c.names) assert.ok(ratio(n, c.bubble) >= 4.5, `${scheme}: a coloured name on its bubble ${ratio(n, c.bubble).toFixed(2)}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `public-390x844-${scheme}.png`) });
    await page.close();
  }
  assert.notEqual(seen.light.page, seen.dark.page, "two themes");
  // the OBS page stays transparent whatever the scheme
  const obs = await pw.newPage({ viewport: { width: 400, height: 900 }, colorScheme: "light" });
  await open(obs, `${w.srv.base}/overlay?k=${w.k}&size=col`);
  await settle(obs);
  assert.deepEqual(await obs.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector(".ch-msg")).backgroundColor]), ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.55)"]);
  await obs.close(); await w.srv.close();
  mod.resetLimits();
});

test.after(async () => { await closeBrowser(); });
