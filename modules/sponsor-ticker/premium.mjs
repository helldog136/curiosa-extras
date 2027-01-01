// The "Premium partners" overlay element (sponsor-ticker 1.9.0): a small constant frame that cycles through the premium partners, one at a time:
// logo, then tagline, then chat command. Pure rules here (what is shown, in which order, for how long) and the page of the element; index.mjs only wires them.
//
// It reads three optional topics, all of them may be missing (the element is then empty and shows nothing). Since 1.10.0 the sponsor card is the source:
//   `sponsor.card`        { id, name, logo?, tier?, hook?, command?, share?, partner? }  `tier`, `hook`, `command` and `share` come on premium cards only (Sponsors 1.4.0); `share` is the whole percent
//                         that sets how OFTEN a partner comes round. The card also gives the name and the logo: the logo is always the card's, never a file of Partnerships.
//   `sponsor.command`     { sponsorId, name }                                            the public chat command of that card (the key is the card id), used when the card has none
//   `partnership.partner` { id, title, logo?, tier, hook?, command?, share? }            read for one version, only for the premium files that have no sponsor card
// Cards and files together, never twice: a premium file that has a sponsor card (linked, or the one card of the same name) is replaced by that card once the card is premium or the takeover put the file onto it (then unticking the card removes it); a premium file
// without a card stays on screen the old way. When both groups are present the shares are scaled to a total of 100.
// Nothing else leaves the server: the page receives the name, the logo, the tagline, the command and the share. Never a link, a status or a note.
//
// Neighbour file: dynamic, versioned import (docs/HOT-UPDATE.md). `nextTurn`, `pagesOf` and `fitStep` are also copied as text into the page (Function.prototype.toString),
// so each one stays self-contained: no import, no reference to anything outside its body but `weightedPick` and `rotationPick` (the page gets both, see rotation.mjs).
const v = new URL(import.meta.url).search;
const { rotationPick, weightedPick } = await import(new URL(`./rotation.mjs${v}`, import.meta.url).href);

/** The three pages of one partner, in order. */
export const PAGES = ["logo", "hook", "command"];
/** Seconds each page stays fully visible, by default and in bounds (the command always stays at least 5 s: it is the page people type from). */
export const SECONDS = { logo: 4, hook: 6, command: 5 };
export const BOUNDS = { logo: [2, 30], hook: [2, 30], command: [5, 30] };
/** The pace multiplies the times; the command never drops under its own minimum. */
export const RHYTHMS = { calm: 1.25, normal: 1, fast: 0.8 };
export const ARRIVALS = ["fade", "slide"];
/** Entrance and exit of a page, in ms (the brief: 200 to 250). A slide moves at most SLIDE_PX canvas pixels (16 at most), by opacity and transform only. */
export const MOTION_MS = 220;
export const SLIDE_PX = 12;
/** The single pulse of the command when it appears: once, 280 ms at most, 3 % at most. Never a loop. */
export const PULSE = { ms: 280, scale: 1.03 };
/** The plate under the panel: at least 80 % opaque whatever the person chose for the background, so the text reads over any scene. Dark by default (a logo drawn in white stays readable);
 *  light only by the element option. `fg` is the text colour on that plate (a skin or the appearance kit may still set its own on the text parts). */
export const PLATE = { dark: { bg: "rgba(16,18,24,.88)", fg: "#ffffff" }, light: { bg: "rgba(250,250,247,.88)", fg: "#111111" } };
export const PLATES = ["skin", "dark", "light"];
/** What comes in and goes out of the frame. */
export const LIMITS = { partners: 30, hook: 60, name: 80, command: 40, poll: 30_000 };

const CTRL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
/** One line of plain text: no control or direction characters, spaces collapsed, cut at `max`. */
export const cleanText = (s, max) => String(s ?? "").replace(CTRL, " ").replace(/\s+/g, " ").trim().slice(0, max);
const safeImage = (s) => (typeof s === "string" && /^(https?:\/\/|\/uploads\/)/.test(s) ? s : null);
/** A chat command: no space inside, 40 characters at most. */
export const cleanCommand = (s) => cleanText(s, LIMITS.command).replace(/\s+/g, "");
const clamp = (x, [lo, hi], def) => Math.min(hi, Math.max(lo, Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : def));

/** The time of each page in ms, from the settings (seconds) and the pace. The command is never under 5 s, the other two never under 1.5 s. */
export function durations(settings = {}, rhythm = "normal") {
  const f = RHYTHMS[rhythm] ?? 1;
  const ms = (page, floor) => Math.max(floor, Math.round(clamp(settings[page], BOUNDS[page], SECONDS[page]) * f * 1000));
  return { logo: ms("logo", 1500), hook: ms("hook", 1500), command: ms("command", BOUNDS.command[0] * 1000) };
}

/**
 * The premium partners as the element shows them, from what the three topics gave. Never throws, whatever the topics hold.
 * Sources: the premium sponsor cards, plus the premium partner files that no card stands for (see `supersededIds`); a file with a card is never counted twice. With both groups the shares are scaled to 100.
 * Each item says where it comes from (`source`: "sponsoring" or "partnerships") and where its command comes from (`commandFrom`: "card", "partner" or "bot").
 */
export function premiumItems(input) {
  const { partners = [], cards = [], commands = [] } = input && typeof input === "object" ? input : {};
  const cardList = Array.isArray(cards) ? cards.filter((c) => c && typeof c === "object") : [];
  const byCard = new Map();
  for (const c of Array.isArray(commands) ? commands : []) if (c && typeof c.sponsorId === "string" && !byCard.has(c.sponsorId)) { const n = cleanCommand(c.name); if (n) byCard.set(c.sponsorId, n); }
  const list = Array.isArray(partners) ? partners : [];
  const gone = supersededIds(list, cardList);
  const fromCard = fromCards(cardList, byCard);
  const fromFile = fromPartners(list.filter((p) => !(p && gone.has(p.id))), cardList, byCard);
  const taken = new Set(fromCard.map((i) => i.id));
  const out = [...fromCard, ...fromFile.filter((i) => !taken.has(i.id))].slice(0, LIMITS.partners);
  return fromCard.length && fromFile.length ? scaleShares(out) : out;
}
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * The premium partner files that a sponsor card stands for (same match as the takeover of the Sponsors module): the card whose `partner` is the file, else the ONE card whose name
 * (case, accents and spaces ignored) is the file's title. Two cards or none: the file is not replaced and is read as before. A card replaces its file once it is premium or once the file was taken over onto it (`taken`, Sponsors 1.4.0), whatever its level is afterwards: before the takeover has run, the file is still read as before, so the screen never goes blank.
 */
function supersededIds(partners, cards) {
  const pool = cards.filter((c) => typeof c.id === "string" && c.id && typeof c.name === "string");
  const gone = new Set();
  for (const p of partners) {
    if (!p || p.tier !== "premium" || typeof p.id !== "string" || !p.id) continue;
    const byLink = pool.filter((c) => c.partner === p.id), name = typeof p.title === "string" ? fold(p.title) : "";
    const found = byLink.length ? byLink : name ? pool.filter((c) => fold(c.name) === name) : [];
    if (found.length === 1 && (found[0].tier === "premium" || found[0].taken === true)) gone.add(p.id);
  }
  return gone;
}

/** Brings the shares of a mixed list (cards and files together) back to 100, whole numbers, largest remainder. A list without any share, or with only 0 %, is left alone. */
function scaleShares(items) {
  const have = items.filter((i) => i.share !== null), sum = have.reduce((n, i) => n + i.share, 0);
  if (!sum || sum === 100) return items;
  const raw = have.map((i) => (i.share * 100) / sum), base = raw.map(Math.floor);
  let left = 100 - base.reduce((n, x) => n + x, 0);
  raw.map((r, k) => [r - base[k], k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, k]) => { if (left > 0) { base[k]++; left--; } });
  const by = new Map(have.map((i, k) => [i.id, base[k]]));
  return items.map((i) => (by.has(i.id) ? { ...i, share: by.get(i.id) } : i));
}
const shareOf = (x) => (Number.isInteger(x) && x >= 0 && x <= 100 ? x : null);

/** The premium sponsor cards: name, logo, tagline, command and share all come from the card (the command of the card's own bot entry when it has none). */
function fromCards(cards, byCard) {
  const out = [], seen = new Set();
  for (const c of cards) {
    if (c.tier !== "premium" || typeof c.id !== "string" || !c.id || seen.has(c.id)) continue;
    const name = typeof c.name === "string" ? cleanText(c.name, LIMITS.name) : "";
    if (!name) continue;
    seen.add(c.id);
    const own = typeof c.command === "string" ? cleanCommand(c.command) : "", bot = byCard.get(c.id) ?? null;
    out.push({ id: c.id, name, logo: safeImage(c.logo), hook: (typeof c.hook === "string" ? cleanText(c.hook, LIMITS.hook) : "") || null, command: own || bot, commandFrom: own ? "card" : bot ? "bot" : null, share: shareOf(c.share), source: "sponsoring" });
    if (out.length >= LIMITS.partners) break;
  }
  return out;
}

/** The old way, for the premium files that no sponsor card stands for: the premium partner files. The command of the file wins; without one, the bot's command of its sponsor card (the card whose `partner` is this file). */
function fromPartners(partners, cards, byCard) {
  const byPartner = new Map();
  for (const c of cards) if (typeof c.partner === "string" && c.partner) byPartner.set(c.partner, [...(byPartner.get(c.partner) ?? []), c]);
  const out = [], seen = new Set();
  for (const p of Array.isArray(partners) ? partners : []) {
    if (!p || p.tier !== "premium" || typeof p.id !== "string" || !p.id || seen.has(p.id)) continue;
    const name = cleanText(p.title, LIMITS.name);
    if (!name) continue;
    seen.add(p.id);
    const linked = byPartner.get(p.id) ?? [];
    out.push({
      id: p.id, name,
      logo: safeImage(p.logo) ?? linked.map((c) => safeImage(c.logo)).find(Boolean) ?? null,
      hook: cleanText(p.hook, LIMITS.hook) || null,
      command: cleanCommand(p.command) || linked.map((c) => byCard.get(String(c.id))).find(Boolean) || null,
      commandFrom: cleanCommand(p.command) ? "partner" : null,
      share: shareOf(p.share),
      source: "partnerships",
    });
    if (out.length >= LIMITS.partners) break;
  }
  for (const i of out) if (i.command && !i.commandFrom) i.commandFrom = "bot";
  return out;
}

/**
 * What may leave the server for the PUBLIC page: a partner at 0 % is never shown, so it is not sent at all (name, logo, tagline and command stay private) as soon as another partner has a share
 * above 0. When every partner is at 0 % they come round equally, so all of them may be shown and are kept. The assistant tool lists every partner (it is behind a right), see `carousel`.
 */
export function showable(items) {
  return items.some((i) => i.share !== 0) ? items.filter((i) => i.share !== 0) : items;
}

/** `{ id: percent }` for the draw, or null when no partner has a share (every partner then comes round equally). */
export const weightsOf = (items) => {
  const w = {};
  for (const i of items) if (i.share !== null && i.share !== undefined) w[i.id] = i.share;
  return Object.keys(w).length ? w : null;
};

/**
 * The pages of one partner, in order. The first page always exists: the logo, or the name written out when there is no logo. A tagline or a command that is empty is skipped, never shown blank.
 * The command page depends on the command only, never on the tagline: a partner with a command and no tagline goes from its logo to its command (the page people type from).
 * (Until 1.10.0 a partner without a tagline stayed on its logo, whatever its command, unless an element option was switched off; that option is gone, and an address that still carries it is ignored.)
 */
export function pagesOf(item) {
  var pages = ["logo"];
  if (item.hook) pages.push("hook");
  if (item.command) pages.push("command");
  return pages;
}

/**
 * The next partner to show. `k` counts the turns; `weights` is `{ id: percent }` or null; `last` the partner just shown; `guard` is true after the list changed (a partner leaving or arriving
 * must not make the same partner come twice in a row). The order is the smoothed round of `weightedPick` (rotation.mjs): in every 100 turns a partner comes exactly as many times as its percent,
 * spread out, never twice in a row while none is above 50 %; 0 % never; all at 0 % equal; a single partner stays on. Returns `{ id, k }` (the new count), `id` null without partner.
 */
export function nextTurn(k, last, ids, weights, guard) {
  var n = ids.length;
  if (!n) return { id: null, k: k };
  function at(i) { return weights ? weightedPick(weights, ids, i) : rotationPick(ids, i); }
  var id = at(k);
  if (guard && id === last && n > 1) {
    for (var j = 1; j <= n * 2; j++) { var c = at(k + j); if (c !== id) { id = c; k = k + j; break; } }
  }
  return { id: id, k: k + 1 };
}

/** How many times each partner comes round in `turns` consecutive turns from `from` (the count the tests and the assistant tool report). */
export function frequency(items, turns = 100, from = 0) {
  const ids = items.map((i) => i.id), weights = weightsOf(items), counts = Object.fromEntries(ids.map((id) => [id, 0]));
  for (let t = 0; t < turns; t++) { const id = nextTurn(from + t, null, ids, weights, false).id; if (id !== null) counts[id]++; }
  return counts;
}

/**
 * The next size of a text that must fit: `sizes` is the list of token names from the biggest to the smallest. Returns the index to try next, or -1 when `i` was the last one.
 * (A tiny pure step so the page loop is the same code the tests run.)
 */
export function fitStep(i, count) {
  return i + 1 < count ? i + 1 : -1;
}

/** What the assistant tool reports: who is in the carousel, how often each comes, and what its turn shows. `d`: durations from `durations()`. */
export function carousel(items, { d = durations() } = {}) {
  const weights = weightsOf(items), counts = frequency(items, 100);
  const partners = items.map((i) => {
    const pages = pagesOf(i).map((p) => ({ page: p, seconds: Math.round((d[p] + 2 * MOTION_MS) / 100) / 10 }));
    return { id: i.id, name: i.name, share: i.share, per100Turns: counts[i.id] ?? 0, shown: (counts[i.id] ?? 0) > 0, pages, hasLogo: !!i.logo, hasTagline: !!i.hook, command: i.command, commandFrom: i.commandFrom, source: i.source ?? null };
  });
  const live = partners.filter((p) => p.shown).length;
  const kinds = new Set(items.map((i) => i.source));
  return { source: kinds.size > 1 ? "mixed" : items[0]?.source ?? null, state: !items.length ? "hidden" : live <= 1 ? "single" : "rotating", equal: !weights || new Set(items.map((i) => i.share)).size <= 1, partners };
}

/**
 * The page of the element (a whole HTML document). Only what is shown is ever sent to it by the data route; it draws one partner at a time in a fixed frame.
 * `o`: { dataUrl, tokens (the `:root{--ov-…}` rules), motion (the core's `--ov-dur-*`/`--ov-ease-*` rules, may be empty), plate ("skin", "dark" or "light"), arrival, pulse, d (durations), demo, k0, locale }.
 */
export function premiumPage(o) {
  const cfg = { plate: PLATES.includes(o.plate) ? o.plate : "skin", dataUrl: o.dataUrl, arrival: ARRIVALS.includes(o.arrival) ? o.arrival : "fade", pulse: o.pulse !== false, d: o.d, ms: MOTION_MS, poll: LIMITS.poll, k0: Number.isFinite(o.k0) ? Math.trunc(o.k0) : 0, pulseMs: PULSE.ms, light: PLATE.light.bg };
  const json = JSON.stringify(cfg).replace(/</g, "\\u003c");
  const u = "var(--pm-u)";
  const css = `
${o.tokens || ""}${o.motion || ""}
:root{--pm-u:calc(1px*var(--ov-tv,1));--pm-ms:${MOTION_MS}ms;--pm-ease:var(--ov-ease-smooth,cubic-bezier(.2,0,0,1));--pm-dy:0px;--pm-plate:${PLATE[o.plate === "light" ? "light" : "dark"].bg};--pm-fg:${o.plate === "light" || o.plate === "dark" ? PLATE[o.plate].fg : "var(--ov-fg,#ffffff)"}}
.pm-slide{--pm-dy:calc(${SLIDE_PX}*${u})}
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",Arial,sans-serif;font-weight:600;letter-spacing:-.005em}
#pm-stage{position:fixed;inset:0}
/* The plate comes first and the panel (which a skin or the appearance kit paints) lies on top: the person's background only ever adds to it, so the text keeps 80 % of an opaque plate under it. */
.pm-plate,.pm-panel{position:absolute;inset:0;border-radius:var(--ov-radius,12px);box-sizing:border-box}
.pm-plate{background:var(--pm-plate);opacity:0;transition:opacity var(--pm-ms) var(--pm-ease)}
.pm-panel{border:1px solid var(--ov-border,transparent);color:var(--pm-fg);display:flex;align-items:center;justify-content:center;padding:calc(8*${u}) calc(12*${u});overflow:hidden;opacity:0;transition:opacity var(--pm-ms) var(--pm-ease)}
.pm-on .pm-plate,.pm-on .pm-panel{opacity:1}
.pm-view{width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.pm-page{box-sizing:border-box;width:100%;height:100%;max-height:100%;display:flex;align-items:center;justify-content:center;text-align:center;opacity:0;transform:translateY(var(--pm-dy));transition:opacity var(--pm-ms) var(--pm-ease),transform var(--pm-ms) var(--pm-ease);will-change:opacity,transform}
.pm-page.pm-in{opacity:1;transform:none}
.pm-page.pm-out{opacity:0;transform:translateY(calc(var(--pm-dy)*-1))}
/* The logo always fits whole in the room the panel leaves it (its padding and border are taken out): the page has a definite height, so the percentages are real. 72 units is only the cap on a roomy frame. */
.pm-logo{display:block;min-width:0;min-height:0;max-width:100%;max-height:min(100%,calc(72*${u}));object-fit:contain}
.pm-name,.pm-hook,.pm-cmd{display:block;max-width:100%;overflow-wrap:anywhere;line-height:1.12;text-shadow:0 1px 3px rgba(0,0,0,.35)}
.pm-name{font-size:var(--ov-text-lg,40px);font-weight:700}
.pm-hook{font-size:var(--ov-text-xs,24px)}
.pm-cmd{font:700 var(--ov-text-md,32px)/1.12 ui-monospace,"Cascadia Mono",Consolas,"DejaVu Sans Mono",monospace;letter-spacing:.01em;transform-origin:center}
.pm-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pm-cmd.pm-pulse{animation:pmPulse ${PULSE.ms}ms ease-out 1}
@keyframes pmPulse{0%{transform:scale(1)}45%{transform:scale(${PULSE.scale})}100%{transform:scale(1)}}
/* Reduced motion: a fade of 1 ms (the page still changes at the right moments), no slide, no pulse; the command stays on screen. */
@media (prefers-reduced-motion:reduce){:root{--pm-ms:1ms}.pm-slide{--pm-dy:0px}.pm-cmd.pm-pulse{animation:none}.pm-page,.pm-plate,.pm-panel{transition-duration:1ms}}`;
  return `<!doctype html><html data-ov-region="element"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head>
<body><div id="pm-stage" hidden${o.arrival === "slide" ? ' class="pm-slide"' : ""}><div class="pm-plate" id="pm-plate"></div><div class="pm-panel" id="pm-panel" data-ov-part="panel"><div id="pm-view" class="pm-view"></div></div></div>
<script>${script(json)}</script></body></html>`;
}

/** The script of the page: the draw (`nextTurn`), the pages (`pagesOf`) and the loop, in a closure. */
function script(json) {
  return `(function(){var c=${json},stage=document.getElementById("pm-stage"),view=document.getElementById("pm-view"),list=[],sig="",k=c.k0,last=null,fresh=true,running=false,gen=0,visible=false;
${rotationPick.toString()}
${weightedPick.toString()}
${nextTurn.toString()}
${pagesOf.toString()}
${fitStep.toString()}
/* "Follows the skin": the text is the skin's, and the plate under it is the skin's solid panel when it has one, else the dark plate under light text and the light plate under dark text (the text must stay readable over any scene). */
if(c.plate==="skin"){try{var cs=getComputedStyle(document.documentElement),solid=cs.getPropertyValue("--ov-surface-solid").trim(),fgv=cs.getPropertyValue("--ov-fg").trim(),g=document.createElement("canvas").getContext("2d");g.fillStyle=fgv||"#ffffff";g.fillRect(0,0,1,1);var px=g.getImageData(0,0,1,1).data;if(solid)document.documentElement.style.setProperty("--pm-plate",solid);else if((0.2126*px[0]+0.7152*px[1]+0.0722*px[2])/255<0.5)document.documentElement.style.setProperty("--pm-plate",c.light)}catch(e){}}
var calm=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,MS=calm?1:c.ms;
function sleep(ms){return new Promise(function(r){setTimeout(r,ms)})}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function weightsOf(items){var w={},any=false;items.forEach(function(i){if(typeof i.share==="number"){w[i.id]=i.share;any=true}});return any?w:null}
// A text that must fit: the biggest size first, the next smaller token while it does not fit in the height of the frame; the last size may cut with an ellipsis (the full text in the title).
function fit(n,sizes,max,full){n.title=full||"";var i=0;for(;;){n.style.fontSize="var("+sizes[i]+")";n.classList.remove("pm-clamp");if(n.getBoundingClientRect().height<=max+1||fitStep(i,sizes.length)<0)break;i=fitStep(i,sizes.length)}
  if(n.getBoundingClientRect().height>max+1)n.classList.add("pm-clamp");else n.removeAttribute("title")}
function build(page,p){var n;
  if(page==="logo"){if(p.logo){n=el("img","pm-logo");n.alt=p.name;n.src=p.logo;n.addEventListener("error",function(){var t=el("span","pm-name",p.name);t.setAttribute("data-ov-part","title");n.replaceWith(t);fit(t,["--ov-text-lg","--ov-text-md","--ov-text-sm","--ov-text-xs"],view.clientHeight||1e4,p.name)});n.setAttribute("data-ov-part","logo")}
    else{n=el("span","pm-name",p.name);n.setAttribute("data-ov-part","title")}}
  else if(page==="hook"){n=el("span","pm-hook",p.hook);n.setAttribute("data-ov-part","text")}
  else{n=el("span","pm-cmd",p.command);n.setAttribute("data-ov-part","code");n.setAttribute("data-ov-calm","")}
  return n}
function fitPage(node,page,p){var max=view.clientHeight||stage.clientHeight||1e4;
  if(page==="command")fit(node,["--ov-text-md","--ov-text-sm","--ov-text-xs"],max,p.command);
  else if(page==="hook")fit(node,["--ov-text-xs"],max,p.hook);
  else if(!p.logo)fit(node,["--ov-text-lg","--ov-text-md","--ov-text-sm","--ov-text-xs"],max,p.name)}
function has(id){return list.some(function(i){return i.id===id})}
function put(page,p){var box=el("div","pm-page"),n=build(page,p);box.append(n);view.replaceChildren(box);fitPage(n,page,p);void box.offsetWidth;box.classList.add("pm-in");
  if(page==="command"&&c.pulse&&!calm){n.classList.add("pm-pulse");setTimeout(function(){n.classList.remove("pm-pulse")},c.pulseMs+60)}return box}
function out(box){if(!box)return Promise.resolve();box.classList.remove("pm-in");box.classList.add("pm-out");return sleep(MS+20)}
function frame(on){if(on===visible)return Promise.resolve();visible=on;
  if(on){stage.hidden=false;void stage.offsetWidth;stage.classList.add("pm-on");return sleep(MS+20)}
  stage.classList.remove("pm-on");return sleep(MS+20).then(function(){if(!visible){view.replaceChildren();stage.hidden=true}})}
async function turn(p,my){var pages=pagesOf(p),box=null;
  for(var i=0;i<pages.length&&my===gen;i++){if(!has(p.id))break;if(box)await out(box);if(my!==gen)return;box=put(pages[i],p);await sleep(MS+c.d[pages[i]]);}
  if(box&&my===gen)await out(box)}
async function run(){running=true;var my=++gen;await frame(true);
  while(my===gen&&list.length){var ids=list.map(function(i){return i.id}),t=nextTurn(k,last,ids,weightsOf(list),fresh);fresh=false;k=t.k;last=t.id;var p=list.filter(function(i){return i.id===t.id})[0];if(!p)break;await turn(p,my)}
  if(my===gen){running=false;if(!list.length)await frame(false)}}
function apply(d){var items=d&&Array.isArray(d.items)?d.items:[],s=JSON.stringify(items.map(function(i){return[i.id,i.share,i.hook,i.command,i.logo,i.name]}));
  list=items;if(s!==sig){sig=s;fresh=true}if(items.length&&!running)run();else if(!items.length&&!running)frame(false)}
function load(){return fetch(c.dataUrl,{credentials:"omit",cache:"no-store"}).then(function(r){return r.json()}).then(apply).catch(function(){}).then(function(){setTimeout(load,c.poll)})}
load()})();`;
}
