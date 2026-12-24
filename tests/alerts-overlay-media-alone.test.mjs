// Alerts overlay: what the PAGE draws for a reaction, proven in a REAL Chromium when one is available (skipped with a reason otherwise).
// A picture, a GIF or a video of the site stands ALONE (no title, no sentence, no viewer text); a text alert shows its title and sentence; a placed text is drawn in its own frame.
// Why it is pinned: the sentence of a media reaction is still read aloud and used as alternative text, but it is never written on screen.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { world as evWorld } from "./helpers/eventsWorld.mjs";

const DIR = new URL("../modules/alerts-overlay", import.meta.url).pathname;
const def = (await import("../modules/alerts-overlay/index.mjs")).default;
const tw = await import("../modules/alerts-overlay/twitch.mjs");
const rx = await import("../modules/alerts-overlay/reaction.mjs");
const cp = await import("../modules/alerts-overlay/compose.mjs");
const messages = JSON.parse(fs.readFileSync(`${DIR}/locales/en.json`, "utf8"));
const U = (n, ext) => `/uploads/${String(n).padStart(8, "0")}-0123-4567-89ab-0123456789ab.${ext}`;
const GIF = U(1, "gif"), VID = U(3, "webm");

let pw = null;
try {
  const core = path.resolve(process.env.CURIOSA_DIR ?? process.cwd());
  const lib = await import(pathToFileURL(path.join(core, "scripts/visual/lib/playwright.mjs")).href);
  pw = { chromium: lib.loadPlaywright().chromium, path: lib.chromiumPath(), args: lib.CHROMIUM_ARGS };
} catch { pw = null; }

/** The alert the module builds for a follow with this reaction (the real `alertFor`). */
function alertOf(types) {
  const config = tw.normaliseConfig({ types: { follow: { ...types } } });
  const r = tw.alertFor({ id: "a", type: "follow", name: "Camille", at: new Date().toISOString(), test: true }, { config, text: (k) => messages[`tw_text_${k}`] ?? k, title: () => "", pick: () => 0 });
  return r.alert;
}
const feedPage = async (ctx, alert, { clearAfterMs = 0 } = {}) => {
  const o = await def.overlay(ctx, { query: new URLSearchParams({ "ov-w": "640", "ov-h": "360", "ov-fit": "scale", "ov-lang": "en" }) });
  const stub = `<script>window.fetch=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve({cursor:1,events:${clearAfterMs ? `(window.__t0=window.__t0||Date.now(),Date.now()-window.__t0>${clearAfterMs}?[{control:"clear",queued:false}]:(window.__sent?[]:(window.__sent=1,[${JSON.stringify(alert)}])))` : `[${JSON.stringify(alert)}]`},ctl:{}})}})};</script>`;
  return `<!doctype html><meta charset="utf-8"><style>${o.css}</style>${stub}${o.html}<script>${o.script}</script>`;
};

test("real browser: a media reaction stands alone, a text reaction shows its sentence, a placed text is drawn in its own frame", { skip: pw ? false : "Chromium or playwright not found", timeout: 90000 }, async () => {
  tw.resetTwitchState(); cp.resetComposeCache();
  const ctx = evWorld({ locale: "en", uploads: [GIF, VID].map((url) => ({ url, by: "u1" })) }).ctx;
  // a reaction of the type "sub" with a placed text, saved through the real service
  assert.ok((await rx.set(ctx, "sub", { variants: [GIF], compositions: { [GIF]: { v: 1, backdrop: { src: GIF }, boxes: [{ id: "t1", content: { kind: "custom", text: "Merci {name}" } }] } } })).ok);
  const placed = tw.alertFor({ id: "b", type: "sub", name: "Camille", tier: "1", at: new Date().toISOString(), test: true }, { config: await tw.loadConfig(ctx), text: (k) => messages[`tw_text_${k}`] ?? k, title: () => "", pick: () => 0, compose: cp.composerOf(ctx, await cp.allByKey(ctx)) }).alert;
  assert.ok(placed.compose, "the module built a composition");
  const cases = {
    gif: alertOf({ present: "gif", image: GIF, template: "Thanks {name}" }),
    gifNoSentence: alertOf({ present: "gif", image: GIF }),
    variants: alertOf({ variants: [GIF], template: "Thanks {name}" }),
    video: alertOf({ variants: [VID], template: "Thanks {name}" }),
    text: alertOf({ template: "Thanks {name}" }),
    placed,
  };
  const pages = Object.fromEntries(await Promise.all(Object.entries(cases).map(async ([k, a]) => [k, await feedPage(ctx, a)])));
  const server = http.createServer((req, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(pages[req.url.slice(1)] ?? ""); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await pw.chromium.launch({ executablePath: pw.path, args: pw.args });
  const seen = {};
  try {
    const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
    for (const k of Object.keys(cases)) {
      await p.goto(`http://127.0.0.1:${server.address().port}/${k}`);
      await p.waitForSelector("#al-stage > *", { timeout: 8000 });
      await p.waitForTimeout(400);
      seen[k] = await p.evaluate(() => ({ media: document.querySelectorAll("#al-stage img, #al-stage video").length, msg: [...document.querySelectorAll('#al-stage [data-ov-part="message"], #al-stage .al-msg')].map((n) => n.textContent), kind: document.querySelectorAll('#al-stage [data-ov-part="kind"], #al-stage .al-kind').length, frame: document.querySelectorAll('#al-stage [data-ov-region="composition"]').length, text: document.getElementById("al-stage").innerText.replace(/\s+/g, " ").trim() }));
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${k}.png`) });
    }
  } finally { await browser.close(); server.close(); }
  console.log(JSON.stringify(seen));
  for (const k of ["gif", "gifNoSentence", "variants", "video"]) assert.deepEqual([seen[k].media, seen[k].msg, seen[k].kind, seen[k].text], [1, [], 0, ""], `${k}: the media alone`);
  assert.deepEqual([seen.text.media, seen.text.msg, seen.text.kind], [0, ["Thanks Camille"], 1]);
  assert.equal(seen.placed.kind, 0); assert.deepEqual(seen.placed.msg, []);
});

test("real browser: the sound waits `audioDelay` seconds after the card and goes with it; no delay plays at once", { skip: pw ? false : "Chromium or playwright not found", timeout: 90000 }, async () => {
  tw.resetTwitchState(); cp.resetComposeCache();
  const ctx = evWorld({ locale: "en", settings: { twitchSounds: true, soundVolume: 80 }, uploads: [{ url: GIF, by: "u1" }, { url: U(4, "mp3"), by: "u1" }] }).ctx;
  const sound = U(4, "mp3");
  assert.ok((await rx.set(ctx, "follow", { variants: [GIF], audio: sound })).ok);   // the page only carries the code of a sound file when a type of the site has one
  const mk = (cfg) => alertOf({ variants: [GIF], audio: sound, ...cfg });
  // "clear the queue" is read at the next poll (1.5 s), before the 3 s delay ends: the scene empties and the waiting sound must not play
  const clearing = await feedPage(ctx, mk({ audioDelay: 3 }), { clearAfterMs: 300 });
  const pages = { delayed: await feedPage(ctx, mk({ audioDelay: 1.5 })), now: await feedPage(ctx, mk({})), clearing };
  const server = http.createServer((req, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(pages[req.url.slice(1)] ?? ""); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await pw.chromium.launch({ executablePath: pw.path, args: pw.args });
  const seen = {};
  try {
    for (const k of Object.keys(pages)) {
      const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
      // a fake Audio that records when it is asked to play, in ms since the card appeared
      await p.addInitScript(() => { window.__plays = []; window.Audio = function (src) { this.src = src; this.volume = 1; this.play = () => { window.__plays.push(performance.now()); return Promise.resolve(); }; this.pause = () => {}; }; });
      await p.goto(`http://127.0.0.1:${server.address().port}/${k}`);
      await p.waitForSelector("#al-stage > *", { timeout: 8000 });
      const t0 = await p.evaluate(() => performance.now());
      await p.waitForTimeout(700);
      const early = await p.evaluate(() => window.__plays.length);
      await p.waitForTimeout(k === "clearing" ? 3200 : 1500);
      const late = await p.evaluate(() => window.__plays.slice());
      seen[k] = { early, plays: late.length, at: late.length ? Math.round(late[0] - t0) : null };
      await p.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log(JSON.stringify(seen));
  assert.equal(seen.delayed.early, 0, "nothing yet before the delay");
  assert.equal(seen.delayed.plays, 1, "played once after the delay");
  assert.ok(seen.delayed.at >= 1000 && seen.delayed.at <= 2300, `plays about 1.5 s after the card (${seen.delayed.at} ms)`);
  assert.equal(seen.clearing.plays, 0, "clear before the end of the delay: the waiting sound never plays");
  assert.equal(seen.now.plays, 1); assert.ok(seen.now.at < 700, "no delay: at once");
});
