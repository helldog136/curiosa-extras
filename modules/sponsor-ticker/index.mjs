// Overlay sponsors (OBS) — module communautaire de Curiosa. Porté du bandeau « lower third » de
// Un bandeau existant : carte à découpe diagonale qui glisse depuis la droite, légère flottaison, QR code.
//
// Il ne connaît aucun module : il digère le sujet « sponsor.card » (fourni par le module Sponsors)
// ou « core.entry » (n'importe quelle liste de codes promo / d'articles). Les QR codes sont générés par
// le cœur (ctx.api.qr).
// Neighbour file: dynamic, versioned import (docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { ovTransition, transitionConfig } = await import(new URL(`./transition.mjs${v}`, import.meta.url).href);
const { rotationPick, weightedPick, slotMs, scheduledId } = await import(new URL(`./rotation.mjs${v}`, import.meta.url).href);
const { normalizeShares, parseShares, isEven, applyChanges } = await import(new URL(`./shares.mjs${v}`, import.meta.url).href);
const { PROMO, promoMs, ingest, readFrom, promoView, promoState, forgetPromo } = await import(new URL(`./promo.mjs${v}`, import.meta.url).href);
const PM = await import(new URL(`./premium.mjs${v}`, import.meta.url).href);
const color = (v, def) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
const num = (v, def, min, max) => Math.min(max, Math.max(min, Number(v) || def));
const safeImage = (v) => (typeof v === "string" && /^(https?:\/\/|\/uploads\/)/.test(v) ? v : null);

// Mode développeur : ?dev=1&seed=N — ignoré tant que le réglage n'est pas activé.
function devOptions(query) {
  const seed = query.get("seed");
  return { fast: query.get("dev") === "1", seed: seed !== null && Number.isFinite(Number(seed)) ? Math.trunc(Number(seed)) : null };
}

// ── Motion constants (audit: docs/SPONSOR-MOTION-AUDIT.md) ───────────────────────────────────────
/** Entrance: fast start, ~4 % overshoot (as before), then velocity 0 on the last frame (the old curve ended at -0.22 x the mean speed, a visible snap). */
export const ENTER_CURVE = "cubic-bezier(.3,1.35,.5,1)";
/** Exit: soft start, crisp end (ease-in). The old exit replayed the entrance curve, so it left at full speed and bounced back while invisible. */
export const EXIT_CURVE = "cubic-bezier(.5,0,.75,.4)";
/** Idle loops start once the card has landed (one hero motion at a time) and are decoupled: 4.6 s float, 11 s shine (one 3 s sweep per period). `backwards` keeps the first keyframe during the delay. */
export const FLOAT = "tickerFloat 4.6s ease-in-out var(--tr-ms,.58s) infinite backwards";
export const SHINE = "tickerShine 11s ease-in-out calc(var(--tr-ms,.58s) + .5s) infinite backwards";
/** Stagger of the card content after the plate: [selector, delay ms, travel]. The plate is the hero, the content follows it by about 2 frames each (QR: opacity only, it must stay pixel-aligned). */
export const STAGGER = [[".ticker-logo", 40, 1], [".ticker-text-col", 80, 1], [".ticker-qr,.ticker-qr-wrap", 120, 0]];

/** Neon halo: a STATIC sibling of the card (never animated, never repainted per frame: it is part of the slider's layer, which only moves and fades). Its `::before` is the card's shape in the accent colour,
 *  the element is blurred, then clipped to the OUTSIDE of the card (even-odd hole) so a see-through surface never shows it through. The shape lists must match the card's clip-path. */
export const GLOW_BASE = "3.5% 0,100% 0,96.5% 100%,0 100%";
export const GLOW_QR = "var(--tk-sk) 0,100% 0,calc(100% - var(--tk-sk)) 100%,0 100%";
export const GLOW_BLUR = 12;
/** polygon() that keeps everything but the card's shape: a big outer frame, then the shape, with a doubled seam so no hairline is drawn. */
export const glowOutside = (shape) => { const pts = shape.split(","), o = "-64px -64px,calc(100% + 64px) -64px,calc(100% + 64px) calc(100% + 64px),-64px calc(100% + 64px)"; return `polygon(evenodd,${o},-64px -64px,${pts.join(",")},${pts[0]})`; };

// ── Aides pures (aussi recopiées dans le script de la page : voir `script` plus bas) ──────────────
/** Taille du titre. `natural` = largeur du titre sur UNE ligne à 22 px, `maxW` = largeur de la colonne de texte.
 *  Il tient → 22 px ; sinon on le réduit jusqu'à 18 px sur une ligne ; sinon 2 lignes (réduites jusqu'à 16 px) ; au-delà, points de suspension. */
export function fitTitle(natural, maxW) {
  if (!(natural > 0) || !(maxW > 0) || natural <= maxW) return { size: 22, lines: 1 };
  const one = Math.floor(((22 * maxW) / natural) * 2) / 2;
  if (one >= 18) return { size: one, lines: 1 };
  const two = Math.floor(((22 * 1.7 * maxW) / natural) * 2) / 2;
  return { size: Math.min(22, Math.max(16, two)), lines: 2 };
}
/** Échelle de la carte pour qu'elle tienne dans la source navigateur (marge de 2 % de chaque côté) ; jamais plus de 1. */
export function fitScale(cardW, cardH, viewW, viewH) {
  if (!(cardW > 0) || !(cardH > 0) || !(viewW > 0) || !(viewH > 0)) return 1;
  return Math.max(0.05, Math.floor(Math.min(1, (viewW * 0.96) / cardW, (viewH * 0.96) / cardH) * 1000) / 1000);
}
/** Légende du QR : nom de domaine lisible, sans « www. » ; trop long (> max), coupé au milieu en gardant le début et la fin (« .com »). */
export function shortDomain(url, max = 22) {
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./i, ""); } catch (e) { return ""; }
  if (host.length <= max) return host;
  const tail = 9;
  return host.slice(0, max - tail - 1) + "\u2026" + host.slice(-tail);
}

/** What the QR code encodes: the link itself, never another one. Only redundant parts go (a lone trailing slash after the host, an upper-case scheme/host, a default port),
 *  so a shorter payload may fit a smaller QR version (bigger modules on screen). Path, query string (tracking included) and `www.` are kept: they may matter to the sponsor. The shorter of the two spellings wins. */
export function qrPayload(url) {
  const raw = String(url ?? "").trim();
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return raw;
    let n = u.href;
    if (u.pathname === "/" && !u.search && !u.hash && n.endsWith("/")) n = n.slice(0, -1);
    return Buffer.byteLength(n) <= Buffer.byteLength(raw) ? n : raw;
  } catch (e) { return raw; }
}

/** Quiet zone of the QR plate, in modules (the QR standard asks 4; 2 on a white plate flush with a dark card still decodes, see tests/sponsor-ticker-qr-decode.test.mjs). */
export const QR_QUIET = 2;

/** Whole-pixel geometry of the QR plate. `h`: the height the card has without the QR; `N`: modules per side including the quiet zone; `lim`: the most height the frame allows.
 *  The plate is `ppm` px per module (a whole number, the smallest that reaches `h`, or the largest that fits `lim`) and at least `h` high; `whole` is false only when the frame is so low that whole pixels would mean modules under 3 px
 *  (the plate then keeps the height `h` and the modules get a fractional size); with 3 px or more and no room to grow, the code is centred and the margin takes the spare pixels. Runs in the overlay page as well (injected with toString), so it stays self-contained. */
export function qrPlan(h, N, lim) {
  const up = Math.ceil(h / N);
  const ppm = up * N <= lim ? up : Math.max(1, Math.floor(h / N));
  const side = Math.max(h, ppm * N);
  return { ppm, side, whole: ppm * N === side || ppm >= 3 };
}

/** True for an address that is only reachable from the machine itself (the core's default `http://localhost:3000` when the site address is not set). */
const isLocalHost = (h) => h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "[::1]" || /^127\./.test(h) || h === "0.0.0.0";

/** What a QR code must lead to: the page of THIS site that presents the sponsor (never the referral link, which the visitor reaches from that page).
 *  `page`: an absolute address on the site, or a site path; `site`: the public address of the site. Returns the shortest form (scheme and host in lower case, path only: no query string, no fragment),
 *  or null when the site address is unknown (local default) or `page` is not on the site: then NO QR is shown rather than a wrong one. */
export function qrTarget(page, site) {
  try {
    const base = new URL(String(site ?? ""));
    if ((base.protocol !== "https:" && base.protocol !== "http:") || isLocalHost(base.hostname)) return null;
    const raw = String(page ?? "").trim();
    if (!raw) return null;
    const u = new URL(raw.startsWith("/") && !raw.startsWith("//") ? base.origin + raw : raw);
    if (u.origin !== base.origin) return null;
    return qrPayload(u.origin + u.pathname);
  } catch (e) { return null; }
}

/** Texte posé sur la couleur d'accent : noir ou blanc, le plus contrasté (utile quand l'accent est choisi à la main, donc hors thème). */
export function onAccent(hex) {
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const l = lum(hex);
  return (l + 0.05) / (0.0056 + 0.05) >= 1.05 / (l + 0.05) ? "#111111" : "#ffffff";
}

/** Ce que la page reçoit quand elle sert un ÉLÉMENT de page d'overlay : `ov-w`, `ov-h`, `ov-demo` et l'option `opt-qr` (réservés au cœur), revalidés ici. Sinon null : l'overlay habituel. */
export function elementRequest(query) {
  if (!query?.has?.("ov-w")) return null;
  return { tv: tvOf(query), demo: query.get("ov-demo") === "1", qr: query.get("opt-qr") !== "0", transitionIn: query.get("opt-transitionIn"), transitionOut: query.get("opt-transitionOut") };
}

/** The TV factor `ov-tv` of the core (px of the 1080 canvas -> px of this window): a number above 0 and below 20, else 1. */
export const tvOf = (query) => { const t = Number(query.get("ov-tv")); return t > 0 && t < 20 ? t : 1; };
/** The TV type scale (core 0.11.0): the px are px of the 1080 canvas, `--ov-tv` brings them to this window. Nothing on screen goes under `xs`. */
export const tvTokens = (tv) => `--ov-tv:${tv};--ov-text-xs:calc(24px*var(--ov-tv));--ov-text-sm:calc(28px*var(--ov-tv));--ov-text-md:calc(32px*var(--ov-tv));--ov-text-lg:calc(40px*var(--ov-tv));--ov-text-xl:calc(56px*var(--ov-tv));--ov-text-2xl:calc(72px*var(--ov-tv));`;

/** Jetons --ov-* du style commun (valeurs de docs/OVERLAY-ELEMENTS.md), avec repli ; jamais le thème ni le skin du site. */
function elementTokens(query) {
  const light = query.get("ov-text") !== "dark";
  const soft = query.get("ov-surface") === "soft";
  return `--ov-fg:${light ? "#ffffff" : "#111111"};--ov-surface:${soft ? (light ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.7)") : "transparent"};--ov-radius:${query.get("ov-corners") === "square" ? "0px" : "12px"};--ov-border:${soft ? (light ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.18)") : "transparent"}`;
}

const safeLink = (v) => (typeof v === "string" && /^(https?:\/\/|\/(?!\/))/i.test(v.trim()) ? v.trim() : null);

/** The items the overlay can show right now (shared by the `items` route and the topic `home.info`): ids `s:<id>` (sponsor.card) and `e:<path>` (core.entry). */
async function currentItems(ctx) {
  const site = ctx.api.siteUrl;
  const [cards, entries] = await Promise.all([ctx.api.topics.collect("sponsor.card", { limit: 60 }), ctx.api.topics.collect("core.entry", { limit: 60 })]);
  return [
    ...cards.map((c) => ({ id: `s:${c.id ?? c.name}`, name: String(c.name), text: String(c.text ?? ""), url: safeLink(c.url), page: c.page ?? null, code: c.code ?? null, logo: safeImage(c.logo), publishedAt: c.publishedAt ?? null })),
    // Les entrées sans code ni lien ne sont pas des sponsors : on ne garde que ce qui a de quoi être montré.
    ...entries.filter((e) => e.code || e.url).map((e) => ({ id: `e:${e.path}`, name: String(e.title), text: String(e.summary ?? ""), url: safeLink(e.url) ?? `${site}${e.path}`, page: e.path ? `${site}${e.path}` : null, code: e.code ?? null, logo: safeImage(e.cover), publishedAt: e.publishedAt ?? null })),
  ];
}

/** The display period and the hold time in seconds, clamped like the overlay does. */
const schedule = (ctx) => [num(ctx.setting("periodSeconds"), 90, 5, 3600), num(ctx.setting("holdSeconds"), 10, 3, 120)];

// ── How often each sponsor appears (T-039) ──────────────────────────────────────────────────────────
// Saved in the module's own store (a module cannot write its settings): one row `shares` / `main` = `{ weights: { "<item id>": <whole percent> }, locked: ["<item id>"] }`, written by the admin field and by the
// assistant tools, never shown as a raw field. No row = equal shares and the rotation of before, unchanged. `weights` is read by `weightedPick` (rotation.mjs) on the server and in the page; `locked` is the
// "keep this share" state of the assistant tools (the admin field shows no locks: saving from the screen clears them).
const SHARES = "shares", ITEM_ID_MAX = 64;
// The core's neutral words say "item"; this screen says "sponsor" (already translated: the core does not translate `words`). `never` and `warn` stay neutral.
const shareWords = (ctx) => Object.fromEntries([["search", "Search"], ["noMatch", "NoMatch"], ["zeroT", "ZeroT"], ["zeroB", "ZeroB"], ["oneT", "OneT"], ["oneB", "OneB"], ["restHint", "RestHint"]].map(([k, n]) => [k, ctx.t(`sharesWord${n}`)]));

/** What is saved: `{ weights, locked }` (`weights`: `{}` when nothing is saved). Never throws. */
async function loadShares(ctx) {
  try {
    const row = await ctx.api.store.getByKey(SHARES, "main");
    const weights = parseShares(row?.data?.weights) ?? {};
    const locked = Array.isArray(row?.data?.locked) ? row.data.locked.filter((x) => typeof x === "string") : [];
    return { weights, locked };
  } catch (e) { return { weights: {}, locked: [] }; }
}
async function saveShares(ctx, weights, locked) {
  const row = await ctx.api.store.getByKey(SHARES, "main");
  const data = { weights, locked };
  if (row) await ctx.api.store.update(row.id, data); else await ctx.api.store.add(SHARES, data, { key: "main" });
}
/** The items whose share can be set (the field takes ids of 1 to 64 characters, 60 items at most). The others still take part in the rotation, as new sponsors (equal share). */
const shareable = (items) => items.filter((i) => i.id.length <= ITEM_ID_MAX).slice(0, 60);
/** The saved weights as the page and the topic read them: absent when nothing is saved (the rotation is then exactly the one of before). */
const weightsFor = (saved) => (Object.keys(saved.weights).length ? saved.weights : null);

// ── Chat promotion (T-041, promo.mjs) ────────────────────────────────────────────────────────────────
// Off by default (setting `promoChat`). While it is off nothing here runs: no read of `sponsor.promo`, no `promo` key in the answers, the page script is the one of before, byte for byte.
const promoOn = (ctx) => ctx.setting("promoChat") === true;
/** The sponsor id of the bot (`sponsorId` of `sponsor.promo` = the `id` of its `sponsor.card`, i.e. the entry of the Sponsors module) as an item id of this overlay. */
export const promoItemId = (sponsorId) => `s:${sponsorId}`;
/** Reads what is new in `sponsor.promo` and answers `{ promo: { id, until } | null, shift }` at `now`, or null when the setting is off (the memory of the instance is then forgotten).
 *  `items`: the current items when the caller already has them. Never throws; without the Twitch bot (or before its 1.26.0) the topic is empty and nothing happens. */
async function promoNow(ctx, now, items) {
  const key = ctx.instance.id ?? ctx.instance.key;
  if (!promoOn(ctx)) { forgetPromo(key); return null; }
  const state = promoState(key), dur = promoMs(ctx.setting("promoSeconds"));
  const records = await ctx.api.topics.collect("sponsor.promo", { from: readFrom(state, now, dur), limit: PROMO.readMax }).catch(() => []);
  let ok = () => false;
  if (records.length || state.cur || state.queue.length) {
    const list = items ?? (await currentItems(ctx).catch(() => null));
    if (!list) return promoView(state, now);   // the sponsors could not be read: nothing new is decided now, the records are read again next time
    const ids = list.map((i) => i.id), weights = weightsFor(await loadShares(ctx));
    const shares = weights ? normalizeShares(ids, weights) : null;
    ok = (id) => ids.includes(id) && (!shares || shares[id] !== 0);   // retired or at 0 %: never shown
  }
  ingest(state, records, now, dur, ok, promoItemId);
  return promoView(state, now);
}


// ── Premium partners element (1.9.0, premium.mjs) ──────────────────────────────────────────────────────
// Three optional topics (a missing module just means nothing to show). Since 1.10.0 the premium sponsor cards (`sponsor.card`: tier, hook, command, share, logo) are the source, with the chat command
// of each card (`sponsor.command`); the premium partner files (`partnership.partner`) are read only for the premium partners that have no sponsor card. The page gets only name, logo, tagline, command and share.
const PREMIUM_DEMO = (ctx) => [{ id: "demo", name: ctx.t("premiumDemoName"), logo: null, hook: ctx.t("premiumDemoHook"), command: ctx.t("premiumDemoCommand"), commandFrom: "partner", share: null }];
async function premiumNow(ctx) {
  const read = (topic) => ctx.api.topics.collect(topic, { limit: 200 }).catch(() => []);
  const [partners, cards, commands] = await Promise.all([read("partnership.partner"), read("sponsor.card"), read("sponsor.command")]);
  return PM.premiumItems({ partners, cards, commands });
}
/** The length of each page, from the module settings (seconds) and the pace of the element. */
const premiumTimes = (ctx, rhythm) => PM.durations({ logo: ctx.setting("premiumLogoSeconds"), hook: ctx.setting("premiumHookSeconds"), command: ctx.setting("premiumCommandSeconds") }, rhythm);
/** The options of the element, read from its address and checked here (an unknown value takes the default). */
function premiumOptions(query) {
  const one = (id, allowed, def) => (allowed.includes(query.get(`opt-${id}`)) ? query.get(`opt-${id}`) : def);
  return { rhythm: one("rhythm", Object.keys(PM.RHYTHMS), "normal"), arrival: one("arrival", PM.ARRIVALS, "fade"), pulse: query.get("opt-pulse") !== "0", plate: one("plate", PM.PLATES, "skin") };
}

export default {
  routes: {
    // The page of the "Premium partners" element (an overlay page frame) and the list it draws from. Both are public like the overlay itself: only what is shown on screen is sent.
    async premium(request, ctx) {
      const query = new URL(request.url).searchParams, o = premiumOptions(query);
      const html = PM.premiumPage({
        dataUrl: `/m/${ctx.instance.key}/premium/data?lang=${encodeURIComponent(ctx.locale)}${query.get("ov-demo") === "1" ? "&demo=1" : ""}`,
        tokens: `:root{${elementTokens(query)};${tvTokens(tvOf(query))}}`, motion: ctx.overlay?.animateMotionCss?.() ?? "", plate: o.plate,
        arrival: o.arrival, pulse: o.pulse, d: premiumTimes(ctx, o.rhythm), k0: Math.floor(Date.now() / 1000) % 100_000,
      });
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'" } });
    },
    async "premium/data"(request, ctx) {
      let items = PM.showable(await premiumNow(ctx));   // a partner at 0 % is never shown: it never leaves the server
      if (!items.length && new URL(request.url).searchParams.get("demo") === "1") items = PREMIUM_DEMO(ctx);   // test mode: a sample with an invented brand, so the frame can be placed
      return Response.json({ items: items.map(({ id, name, logo, hook, command, share }) => ({ id, name, logo, hook, command, share })), serverTime: Date.now() }, { headers: { "cache-control": "no-store" } });
    },
    // JSON rafraîchi par la page de l'overlay : l'état courant, rien n'est mis en cache côté serveur.
    async items(request, ctx) {
      // The light poll of the page while "Chat promotion" is on (every 3 s): the promotion and the shift only, no sponsor list, no QR code.
      if (new URL(request.url).searchParams.get("promo") === "1") {
        const now = Date.now(), p = await promoNow(ctx, now);
        return Response.json({ serverTime: now, ...(p ? { promo: p.promo, shift: p.shift } : {}) }, { headers: { "cache-control": "no-store" } });
      }
      const site = ctx.api.siteUrl;
      const raw = await currentItems(ctx);
      // Mode test d'une page d'overlay (?demo=1) : sans aucun sponsor, une carte d'exemple pour voir le bandeau.
      if (!raw.length && new URL(request.url).searchParams.get("demo") === "1") raw.push({ id: "demo", name: ctx.t("demoName"), text: ctx.t("demoText"), url: "https://example.com/promo", page: `${site}/`, code: "CODE10", logo: null, publishedAt: null });
      // The QR leads to the page of this site that presents the sponsor, never straight to the referral link (`url`): the visitor meets the presentation first and follows the link from there.
      const items = await Promise.all(raw.map(async ({ page, ...i }) => { const qrUrl = qrTarget(page, site); return { ...i, qrUrl, qrSvg: qrUrl ? await ctx.api.qr(qrUrl) : null }; }));
      const weights = weightsFor(await loadShares(ctx));   // only when the person chose how often each sponsor appears: otherwise the answer is the one of before
      const p = await promoNow(ctx, Date.now(), raw);   // only when "Chat promotion" is on: otherwise no `promo` key, as before
      return Response.json({ items, serverTime: Date.now(), ...(weights ? { weights } : {}), ...(p ? { promo: p.promo, shift: p.shift } : {}) }, { headers: { "cache-control": "no-store" } });
    },
  },

  // ADMIN: the page "Appearance frequency" (a tab of the module, placed with the settings): one `shares` field, one button. The action saves the split in the store (see loadShares).
  async adminPanel(ctx) {
    const items = shareable(await currentItems(ctx).catch(() => []));
    const ids = items.map((i) => i.id);
    const split = normalizeShares(ids, (await loadShares(ctx)).weights);
    return [{
      type: "adminForm", action: "saveShares", tab: "frequency", submitLabel: ctx.t("sharesSave"),
      fields: [{ name: "split", kind: "shares", label: ctx.t("sharesFieldTitle"), words: shareWords(ctx), addHref: "/admin/community/partners/sponsors", value: JSON.stringify(split),
        shares: items.map((i) => ({ id: i.id, label: i.name, ...(i.logo ? { image: { src: i.logo, alt: i.name } } : {}) })) }],
    }];
  },
  adminActions: {
    async saveShares(ctx, values) {
      const posted = String(values.split ?? "");
      if (posted.trim() && parseShares(posted) === null) return { errors: { split: ctx.t("sharesInvalid") } };
      const ids = shareable(await currentItems(ctx)).map((i) => i.id);
      await saveShares(ctx, normalizeShares(ids, posted), []);   // the screen shows no locks: what it saves has none
      return { ok: ctx.t("sharesSaved") };
    },
  },

  // ASSISTANT TOOLS: the same rules as the field (shares.mjs). Reading is granted by default, writing is not; nothing here changes a sponsor itself (name, logo, text), and no sponsor is ever removed.
  mcp: {
    async sponsor_shares_read(ctx) {
      const items = shareable(await currentItems(ctx));
      const saved = await loadShares(ctx);
      const locked = saved.locked.filter((id) => items.some((i) => i.id === id));
      const split = normalizeShares(items.map((i) => i.id), saved.weights);
      const even = isEven(split, locked);
      return { state: even ? "equal" : "custom", stateLabel: ctx.t(even ? "sharesEqualState" : "sharesCustomState"), total: 100, sponsors: items.map((i) => ({ id: i.id, name: i.name, share: split[i.id] ?? 0, locked: locked.includes(i.id) })) };
    },
    async sponsor_shares_set(ctx, args) {
      const refuse = (key, params) => Object.assign(new Error(ctx.t(key, params)), { expose: true });
      const items = shareable(await currentItems(ctx));
      const ids = items.map((i) => i.id);
      const saved = await loadShares(ctx);
      const current = normalizeShares(ids, saved.weights);
      const changes = args?.id !== undefined || args?.share !== undefined || args?.locked !== undefined ? [{ id: String(args.id ?? ""), share: args.share, locked: args.locked }] : [];
      if (!changes.length && !args?.equalize) throw refuse("sharesNothing");
      const done = applyChanges(ids, current, saved.locked.filter((id) => ids.includes(id)), changes, args?.equalize === true);
      if (!done.ok) {
        if (done.code === "unknown") throw refuse("sharesUnknown", { id: String(done.id).slice(0, 80) });
        if (done.code === "range") throw refuse("sharesErrRange", { max: done.max, example: Math.min(done.max, 25) });
        if (done.code === "cap") throw refuse("sharesErrCap", { max: done.max, locked: done.locked });
        throw refuse("sharesAllLocked");
      }
      await saveShares(ctx, done.values, done.locked);
      return { total: 100, sponsors: items.map((i) => ({ id: i.id, name: i.name, share: done.values[i.id] ?? 0, locked: done.locked.includes(i.id) })), adjusted: done.adjusted };
    },
    // What the premium carousel holds right now: who comes round, how often, and what each turn shows (with the default options of the element). Read only; a partner changes in Partnerships.
    async premium_carousel_read(ctx) {
      return PM.carousel(await premiumNow(ctx), { d: premiumTimes(ctx, "normal") });
    },
  },

  // The topic `home.info` (optional, read by the Home Assistant connector): the sponsor the server schedules on the OBS overlay now (see rotation.mjs: the page computes the same answer from the same clock).
  // `value` is the sponsor name during its display time, null between two displays or when there is no sponsor.
  exports: {
    "home.info": async (ctx) => {
      let name = null;
      try {
        const items = await currentItems(ctx);
        const now = Date.now(), p = await promoNow(ctx, now, items);   // a chat promotion on screen wins; afterwards the rotation goes on from where it stood (shift)
        const id = p?.promo ? p.promo.id : scheduledId(items.map((i) => i.id), now, ...schedule(ctx), weightsFor(await loadShares(ctx)), p?.shift);
        name = items.find((i) => i.id === id)?.name ?? null;
      } catch (e) { name = null; }
      return [{ key: `sponsor-ticker.${ctx.instance.key}`, label: ctx.t("homeInfoLabel"), value: name }];
    },
  },

  // ÉLÉMENT DE PAGE D'OVERLAY (cœur 0.5.0) : on réutilise l'overlay ci-dessous, tel quel ; le cœur ajoute la taille du cadre, le style commun (ov-text…) et l'option opt-qr.
  // Aucun secret à ajouter : l'overlay de ce module n'en a pas (`/overlays/<clé>`). Il ne retient rien d'un lecteur : plusieurs pages peuvent montrer le même bandeau.
  overlayElements: {
    sponsors: (ctx, request) => ({ url: `/overlays/${ctx.instance.key}?lang=${encodeURIComponent(request?.lang ?? ctx.locale)}` }),
    // The premium partners frame: its own page (a route), like every element that is not the standalone overlay.
    premium: (ctx, request) => ({ url: `/m/${ctx.instance.key}/premium?lang=${encodeURIComponent(request?.lang ?? ctx.locale)}` }),
  },

  overlay(ctx, { query }) {
    const dev = ctx.setting("devMode") ? devOptions(query) : null;
    const element = elementRequest(query); // dans une page d'overlay : le bandeau remplit son cadre, la place et la taille propres à l'overlay n'existent pas ; sinon, l'overlay habituel, inchangé
    const cfg = {
      itemsUrl: `/m/${ctx.instance.key}/items?lang=${ctx.locale}${element?.demo ? "&demo=1" : ""}`,
      period: element?.demo ? 3602 : dev?.fast ? 4 : num(ctx.setting("periodSeconds"), 90, 5, 3600),
      hold: element?.demo ? 3600 : dev?.fast ? 2.5 : num(ctx.setting("holdSeconds"), 10, 3, 120),
      startDelay: element?.demo ? 0.4 : dev?.fast ? 0.5 : 5,
      // "Follows the skin" is the look of a page element (a skin only ever reaches an element); the module's own page has no skin, it keeps the neon look it always had.
      visual: (() => { const v = ["skin", "neon", "cine", "broadcast"].includes(ctx.setting("visual")) ? ctx.setting("visual") : "skin"; return v === "skin" && !element ? "neon" : v; })(),
      showQr: ctx.setting("showQr") !== false && (!element || element.qr),
      // Entrée / sortie : l'option de l'élément (si elle n'est pas « comme le module »), sinon le réglage ; « auto » = le glissement depuis la droite d'avant.
      tr: transitionConfig({ inOpt: element?.transitionIn, inSetting: ctx.setting("transitionIn"), outOpt: element?.transitionOut, outSetting: ctx.setting("transitionOut"), seconds: ctx.setting("transitionSeconds") }, 250),
      seed: dev?.seed ?? null,
      ...(element ? { tv: true } : {}),
      badge: ctx.t("badge"),
      isNew: ctx.t("new"),
      // Test page (demo), fast developer mode and seeded developer mode choose at random in the browser, as before; otherwise the server clock decides (rotation.mjs).
      ...(element?.demo || dev?.fast || dev?.seed != null ? { free: true } : {}),
      // Chat promotion (T-041): only on the clock-driven page and only when the setting is on; otherwise the config is the one of before.
      ...(promoOn(ctx) && !(element?.demo || dev?.fast || dev?.seed != null) ? { promo: 1 } : {}),
    };
    // The person's own accent is an exception; a value equal to the site's accent (the default "follow the site") or an empty one follows the skin (`--ov-accent`, core 0.69.0: the accent of the site when no skin says otherwise).
    const chosen = color(ctx.setting("accentColor"), null);
    const custom = element ? (chosen && chosen.toLowerCase() !== String(ctx.theme.accent).toLowerCase() ? chosen : null) : chosen;
    const accent = custom ?? (element ? `var(--ov-accent,${ctx.theme.accent})` : ctx.theme.accent);
    // Les couleurs de la carte suivent le thème du site (fond, texte, texte atténué, texte sur l'accent).
    const t = ctx.theme;
    // `<` échappé : la config est insérée dans un <script>, aucun réglage ne doit pouvoir en sortir.
    const json = JSON.stringify(cfg).replace(/</g, "\\u003c");
    // Élément : texte, fond et arrondis viennent des jetons du style commun, jamais du thème du site ; l'accent reste celui du module.
    const vars = element
      ? `--ticker-accent:${accent};--tk-bg:var(--ov-surface,transparent);--tk-fg:var(--ov-fg,#fff);--tk-muted:color-mix(in srgb,var(--ov-fg,#fff) 72%,transparent);--tk-on-accent:${custom ? onAccent(custom) : `var(--ov-accent-fg,${onAccent(ctx.theme.accent)})`}`
      : `--ticker-accent:${accent};--tk-bg:${t.surface};--tk-fg:${t.fg};--tk-muted:${t.muted};--tk-on-accent:${custom ? onAccent(custom) : t.accentFg}`;
    const elementCss = element ? `
        ${ctx.overlay?.tokens?.(query) ?? `:root{${elementTokens(query)}}`}
        :root{${tvTokens(element.tv)}}
        /* TV type scale: the card fills the window, the text sizes are tokens, nothing is scaled down (the page script drops the least useful lines instead). */
        .ticker-slider{width:100%}
        .ticker-card{box-sizing:border-box;width:100%}
        /* "Follows the skin": no slanted cut and no accent stripe of the module's own (the stripe stays as an empty margin: the QR frames rely on its width): the panel is the skin's (its radius, its border, its frame). The command and the "new" tag sit on the accent with ITS text colour (a pair the skin has checked; the accent alone is not a text colour on a dark card); the halo of the pill takes no room, the card keeps its size. */
        .ticker-card.ticker-card--skin{clip-path:none;border-radius:var(--ov-radius,12px)}
        .ticker-card--skin .ticker-bar{background:transparent;box-shadow:none}
        .ticker-card--skin .ticker-code,.ticker-card--skin .ticker-new{color:var(--tk-on-accent);background:var(--ticker-accent);border-color:transparent;border-radius:.3em;box-shadow:0 0 0 .2em var(--ticker-accent)}
        .ticker-text-col{flex:1 1 auto;min-width:0;max-width:none}
        .ticker-badge{font-size:var(--ov-text-xs,24px);letter-spacing:.1em}
        .ticker-new{font-size:var(--ov-text-xs,24px);padding:0 8px}
        .ticker-name{font-size:var(--ov-text-lg,40px)}
        .ticker-code{font-size:var(--ov-text-sm,28px)}
        .ticker-blurb{font-size:var(--ov-text-xs,24px)}
        .ticker-domain{font-size:var(--ov-text-xs,24px);max-width:calc(150px*var(--ov-tv,1))}
        .tv-a .ticker-blurb,.tv-c .ticker-eyebrow{display:none}
        .tv-b .ticker-name{-webkit-line-clamp:1}
        .ticker-card--cine,.ticker-card--neon{backdrop-filter:blur(10px)}
        [data-ov-part="logo"],[data-ov-part="qr"]{border-radius:min(var(--ov-radius,8px),8px)}
        [data-ov-part="panel"]{border:1px solid var(--ov-border,transparent)}
        [data-ov-part="title"],[data-ov-part="text"],[data-ov-part="code"],[data-ov-part="label"]{text-shadow:0 1px 3px rgba(0,0,0,.35)}` : "";
    // QR code shown: it fills the FULL HEIGHT of the card (a square, flush with the top and bottom edges, white quiet zone inside it, crisp whole-pixel modules).
    // QR code off: none of this is emitted, the page is byte for byte what it was.
    const showQr = cfg.showQr;
    const qrCss = showQr ? `
        /* Full-height QR: the card is as high as its text, the QR is a square of that height at the right end; the diagonal cut is a fixed size so it never eats the QR or the text. */
        .ticker-card{--tk-sk:calc(22px*var(--ov-tv,1));clip-path:polygon(var(--tk-sk) 0,100% 0,calc(100% - var(--tk-sk)) 100%,0 100%);padding-right:var(--tk-sk)}
        ${element ? ".ticker-card{border:1px solid var(--ov-border,transparent)}\n        " : ""}.ticker-card--qr{animation:none}
        .ticker-card--qr .ticker-qr{position:relative;z-index:1;align-self:stretch;flex:none;width:auto;height:auto;padding:0;border-radius:0;overflow:hidden;margin-left:calc(16px*var(--ov-tv,1))}
        .ticker-card--qr .ticker-qr svg{position:absolute;display:block;shape-rendering:crispEdges}
        .ticker-card--qr .ticker-text-col{min-width:0}
        .ticker-glow{--tk-sk:calc(22px*var(--ov-tv,1));clip-path:${glowOutside(GLOW_QR)}}
        .ticker-glow::before{clip-path:polygon(${GLOW_QR})}
        .tv-d .ticker-logo{display:none}` : "";
    const qrBuild = showQr
      ? `if(c.showQr&&s.qrUrl&&s.qrSvg){card.classList.add("ticker-card--qr");var q=el("div","ticker-qr"),mm=/viewBox="0 0 (\\d+) \\d+"/.exec(s.qrSvg),dm=shortDomain(s.qrUrl);q.innerHTML=s.qrSvg;if(mm)q.setAttribute("data-n",mm[1]);q.setAttribute("role","img");if(dm)q.setAttribute("aria-label",dm);card.append(q);col.querySelectorAll(".ticker-name,.ticker-blurb,.ticker-code").forEach(function(n){n.title=n.textContent})}`
      : `if(c.showQr&&s.url&&s.qrSvg){card.append(el("div","ticker-divider"));var w=el("div","ticker-qr-wrap"),q=el("div","ticker-qr");q.innerHTML=s.qrSvg;w.append(q);var dm=shortDomain(s.url);if(dm)w.append(el("div","ticker-domain",dm));card.append(w)}`;
    // Sizing of the QR plate. The plate is a square as high as the card (flush with its top and bottom edges), the quiet zone is exactly QR_QUIET modules, every module is a whole number of px,
    // and the card is made just high enough (never above 96 % of the frame) to hold that plate: no spare white margin, no fractional module. The svg is then moved to a whole device pixel
    // (the slider is centred, so its own position is usually fractional, which blurs the modules). If the frame is too low for a whole-pixel plate, the plate keeps the card height and the modules get a fractional size (still the same quiet zone, edges kept crisp by crispEdges).
    const qrSize = showQr ? `var QZ=${QR_QUIET};function snapQr(q,sv,off){var sl=document.getElementById("tk-slider");if(!sl||(parseFloat(sl.style.getPropertyValue("--tk-s"))||1)!==1)return;var t=sl.style.transform,tr=sl.style.transition,d=window.devicePixelRatio||1;sl.style.transition="none";sl.style.transform="none";var r=q.getBoundingClientRect();sl.style.transform=t;void getComputedStyle(sl).transform;sl.style.transition=tr;var x=r.left+off,y=r.top+off;sv.style.left=(off+Math.round(x*d)/d-x)+"px";sv.style.top=(off+Math.round(y*d)/d-y)+"px"}
        function sizeQr(card){var q=card.querySelector(".ticker-qr"),sv=q&&q.firstChild,n=q?+q.getAttribute("data-n"):0;if(!n||!sv||sv.nodeType!==1)return true;
          var N=n+2*QZ,bb=getComputedStyle(card).boxSizing==="border-box"?card.offsetHeight-card.clientHeight:0,lim=c.tv?Math.floor(window.innerHeight*.96)-bb:1e9,ok=false,k=0,ppm=1,side=0,whole=true;
          card.style.minHeight="";q.style.width="0px";var H=card.clientHeight;
          function plan(h){var r=qrPlan(h,N,lim);ppm=r.ppm;side=r.side;whole=r.whole}
          while(k++<8){plan(H);card.style.minHeight=side+bb+"px";q.style.width=side+"px";var h2=card.clientHeight;if(h2===side){ok=true;break}H=h2;if(H>lim)break}
          if(!ok){card.style.minHeight="";q.style.width="0px";var hh=card.clientHeight,t=0,h3;while(t++<6){q.style.width=hh+"px";h3=card.clientHeight;if(h3===hh)break;hh=h3}side=hh;ppm=Math.max(1,Math.floor(side/N));whole=ppm>=3}
          var px=whole?ppm*n:side*n/N,off=whole?Math.floor((side-px)/2):side*QZ/N;sv.style.cssText="width:"+px+"px;height:"+px+"px;left:"+off+"px;top:"+off+"px";snapQr(q,sv,off);return ok}
        ` : "";
    // Les morceaux de la carte reçoivent leur data-ov-part au fur et à mesure (la page reste celle de l'overlay, une seule source).
    const elementScript = element ? `
        (function(){var map={"ticker-card":"panel","ticker-name":"title","ticker-blurb":"text","ticker-code":"code","ticker-badge":"label","ticker-logo":"logo","ticker-qr":"qr","ticker-domain":"caption"},root=document.getElementById("tk-slider");
        function tag(n){if(n.nodeType!==1)return;var c=n.classList;for(var k in map)if(c.contains(k))n.setAttribute("data-ov-part",map[k]);for(var i=0;i<n.children.length;i++)tag(n.children[i])}
        new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(tag)})}).observe(root,{childList:true,subtree:true})})();` : "";
    // Chat promotion (T-041), emitted only when the setting is on. The same slots as above, counted from `server time - shift` (S: the shift this run of `sync` uses); `gen` cancels a run.
    // A promotion on screen (`pr`, read with every load and by a light poll every 3 s) shows its sponsor at once until `until`, the rotation waits; at its end the page asks again
    // (the next promotion of the queue starts right then) or takes the rotation back with the new shift, from the very point where it stood. The light poll gives up after 2.5 s. Nothing is sent to the server.
    const promoScript = `var pr=null,sh=0,S=null,gen=0,pv=null,pe=0,pl=0;
        function poll(){var t0=Date.now(),ac=typeof AbortController==="function"?new AbortController():null,to=setTimeout(function(){if(ac)ac.abort()},2500);return fetch(c.itemsUrl+"&promo=1",{cache:"no-store",signal:ac?ac.signal:undefined}).then(function(r){return r.json()}).then(function(d){if(typeof d.serverTime==="number")off=d.serverTime-(t0+Date.now())/2;take(d)}).catch(function(){}).then(function(){clearTimeout(to)})}
        function take(d){if(!("promo" in d))return;var q=d.promo;pr=q&&typeof q.id==="string"&&typeof q.until==="number"?q:null;sh=typeof d.shift==="number"&&isFinite(d.shift)?d.shift:0;check()}
        function resume(){gen++;S=sh;clearTimeout(hold);sync(Date.now()+off)}
        function check(){var n=Date.now()+off,s=null,i;
          if(pr&&pr.until>n){for(i=0;i<items.length;i++)if(items[i].id===pr.id)s=items[i];
            if(!s){if(!pl){pl=1;load().then(function(){pl=0})}return}
            if(pv!==pr.id){pv=pr.id;gen++;clearTimeout(hold);cur=build(s);put(cur);fit(cur);go("in")}
            clearTimeout(pe);pe=setTimeout(function(){poll().then(check)},pr.until-n);return}
          if(pv!==null){pv=null;clearTimeout(pe);go("out");resume();return}
          if(S!==null&&sh!==S)resume()}
        function sync(t){var g=gen,Z=S,P=slotMs(c.period,c.hold),p=plan(t-Z,P),A=p.at+Z,w=A-(Date.now()+off);setTimeout(function(){if(g!==gen)return;load().then(function(){if(g!==gen)return;setTimeout(function(){if(g!==gen)return;var s=at(p.k);if(s){cur=build(s);put(cur);fit(cur);go("in");clearTimeout(hold);hold=setTimeout(function(){go("out")},p.rem)}sync(p.k*P+P+Z)},Math.max(0,A-(Date.now()+off)))})},Math.max(0,w-3000))}
        (function tick(){setTimeout(function(){poll().then(tick)},3000)})();
        load().then(function(){if(pv===null){S=sh;sync(Date.now()+off+c.startDelay*1000)}})`;
    return {
      title: ctx.instance.name,
      html: `<div id="tk-stage"${element ? ' data-ov-region="element"' : ""} style="${vars}"><div class="ticker-slider" id="tk-slider"></div></div>`,
      css: `
        html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:system-ui,"Segoe UI",sans-serif}
        #tk-stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:2vh 2vw;box-sizing:border-box}
        .ticker-slider{position:relative;flex:none;transform:translateX(135%) scale(var(--tk-s,1));opacity:0;transition:transform var(--tr-ms,.58s) ${EXIT_CURVE},opacity calc(var(--tr-ms,.58s)*.7) cubic-bezier(.4,0,1,1) calc(var(--tr-ms,.58s)*.3);will-change:transform}
        .ticker-slider.on{transform:translateX(0) scale(var(--tk-s,1));opacity:1;transition:transform var(--tr-ms,.58s) ${ENTER_CURVE},opacity var(--tr-fade,.45s) ease}
        .ticker-glow{position:absolute;inset:0;z-index:-1;pointer-events:none;filter:blur(${GLOW_BLUR}px);clip-path:${glowOutside(GLOW_BASE)}}
        .ticker-glow::before{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--ticker-accent) 55%,transparent);clip-path:polygon(${GLOW_BASE})}
        .ticker-slider.tk-idle .ticker-card,.ticker-slider.tk-idle .ticker-shine{animation-play-state:paused}
        .ticker-card{position:relative;display:flex;align-items:center;overflow:hidden;min-height:96px;padding-right:26px;clip-path:polygon(3.5% 0,100% 0,96.5% 100%,0 100%)}
        ${element ? `.ticker-card--skin{background:var(--tk-bg)}
        .ticker-card--cine,.ticker-card--neon{background:linear-gradient(100deg,var(--tk-bg),color-mix(in srgb,var(--tk-bg) 88%,var(--tk-fg)));animation:${FLOAT}}` : `.ticker-card--cine{background:linear-gradient(100deg,color-mix(in srgb,var(--tk-bg) 96%,#000),color-mix(in srgb,var(--tk-bg) 88%,#fff));animation:${FLOAT}}
        .ticker-card--neon{background:linear-gradient(100deg,color-mix(in srgb,var(--tk-bg) 96%,#000),color-mix(in srgb,var(--tk-bg) 88%,#fff));animation:${FLOAT}}`}
        .ticker-card--broadcast{background:var(--ticker-accent)}
        .ticker-card--broadcast .ticker-badge,.ticker-card--broadcast .ticker-name,.ticker-card--broadcast .ticker-blurb{color:var(--tk-on-accent)}
        .ticker-card--broadcast .ticker-blurb{opacity:.75}
        .ticker-card--broadcast .ticker-bar{background:var(--tk-on-accent);box-shadow:none}
        .ticker-card--broadcast .ticker-new{color:var(--tk-on-accent);background:color-mix(in srgb,var(--tk-on-accent) 12%,transparent);border-color:color-mix(in srgb,var(--tk-on-accent) 40%,transparent)}
        .ticker-card--broadcast .ticker-divider{background:color-mix(in srgb,var(--tk-on-accent) 22%,transparent)}
        .ticker-card--broadcast .ticker-domain{color:var(--tk-on-accent);opacity:.75}
        .ticker-bar{width:9px;align-self:stretch;flex:none;margin-right:22px;background:var(--ticker-accent);box-shadow:0 0 16px color-mix(in srgb,var(--ticker-accent) 60%,transparent)}
        .ticker-logo{width:60px;height:60px;object-fit:contain;flex:none;margin-right:18px;border-radius:8px}
        .ticker-text-col{display:flex;flex-direction:column;gap:5px;flex:none;max-width:430px;padding:10px 0}
        .ticker-eyebrow{display:flex;align-items:center;gap:8px}
        .ticker-badge{font-weight:700;font-size:12px;letter-spacing:.18em;color:var(--tk-muted);text-transform:uppercase}
        .ticker-new{font-weight:700;font-size:10.5px;letter-spacing:.1em;color:var(--ticker-accent);background:color-mix(in srgb,var(--ticker-accent) 14%,transparent);border:1px solid color-mix(in srgb,var(--ticker-accent) 50%,transparent);border-radius:3px;padding:1px 6px}
        .ticker-name{font-weight:700;font-size:22px;letter-spacing:.02em;color:var(--tk-fg);line-height:1.05;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
        .ticker-code{display:inline-block;max-width:100%;overflow-wrap:anywhere;font:700 13px ${element ? "var(--ov-font-mono,ui-monospace,monospace)" : "ui-monospace,monospace"};letter-spacing:.08em;color:var(--ticker-accent)}
        .ticker-card--broadcast .ticker-code{color:var(--tk-on-accent)}
        .ticker-blurb{font-weight:500;font-size:13px;line-height:1.28;color:var(--tk-muted);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
        .ticker-divider{width:1px;height:60px;background:rgba(255,255,255,.14);margin:0 20px;flex:none}
        .ticker-qr-wrap{display:flex;flex-direction:column;align-items:center;gap:4px;flex:none}
        .ticker-qr{width:62px;height:62px;background:#fff;border-radius:8px;padding:5px;box-sizing:border-box}
        .ticker-qr svg{width:100%;height:100%;display:block}
        .ticker-domain{font-size:9.5px;letter-spacing:.04em;color:var(--tk-muted);max-width:150px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .ticker-shine{position:absolute;top:0;left:0;width:26%;height:100%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.10),transparent);animation:${SHINE};pointer-events:none}
        .ticker-card--broadcast .ticker-shine${element ? ",.ticker-card--skin .ticker-shine" : ""}{display:none}
        @keyframes tickerFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
        @keyframes tickerShine{0%{transform:translateX(-160%)}27.3%,100%{transform:translateX(430%)}}
        @media (prefers-reduced-motion:reduce){.ticker-card,.ticker-shine{animation:none}.ticker-slider,.ticker-slider.on{transform:scale(var(--tk-s,1))}.ticker-slider{transition:opacity calc(var(--tr-ms,.58s)*.7) cubic-bezier(.4,0,1,1)}.ticker-slider.on{transition:opacity var(--tr-fade,.45s) ease}}${elementCss}${qrCss}`,
      script: `(function(){var c=${json},slider=document.getElementById("tk-slider"),items=[],weights=null,last=null,hold;
        // Hasard : Math.random, ou un petit générateur à graine en mode développeur (?seed=N).
        var rnd=Math.random;if(c.seed!==null){var a=c.seed>>>0;rnd=function(){a=(a+0x6d2b79f5)>>>0;var t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
        function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
        ${fitTitle.toString()}
        ${fitScale.toString()}
        ${shortDomain.toString()}
        ${rotationPick.toString()}
        ${weightedPick.toString()}
        ${slotMs.toString()}
        ${showQr ? qrPlan.toString() + "\n        " : ""}${ovTransition.toString()}
        if(c.tr.ms!==600){slider.style.setProperty("--tr-ms",c.tr.ms+"ms");slider.style.setProperty("--tr-fade",Math.round(c.tr.ms*.78)+"ms")}
        var calm=typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,idle=0,EN=${JSON.stringify(ENTER_CURVE)},ST=${JSON.stringify(STAGGER)};
        // Entrance / exit curves of the explicit modes (the shared ovTransition keeps its own, used by the other overlays): an entrance ends with velocity 0, a fade uses its whole length, a wobble turns smoothly (ease-in-out on every key) and its last step of an exit is an ease-in.
        function tune(phase,mode){var a=slider._ovTr;if(calm||!a||!a.effect||!a.effect.updateTiming)return;try{var inn=phase==="in";
          if(mode==="fade")a.effect.updateTiming({easing:inn?"cubic-bezier(.2,0,0,1)":"cubic-bezier(.4,0,1,1)"});
          else if(mode==="jiggle"){var kf=a.effect.getKeyframes();kf.forEach(function(k,i){k.easing=inn&&i===0?"cubic-bezier(.25,.8,.35,1)":!inn&&i===kf.length-2?"cubic-bezier(.4,0,1,1)":"ease-in-out"});a.effect.setKeyframes(kf);a.effect.updateTiming({easing:"linear"})}
          else if(inn)a.effect.updateTiming({easing:EN})}catch(e){}}
        // Follow-through: the content of the card comes in about 2 frames after the plate, one piece at a time, trailing on the side the card comes from. With reduced motion: opacity only.
        function follow(card){var m=c.tr.in;if(m==="none"||!card||typeof card.querySelector!=="function")return;var d=m==="slideLeft"?[-1,0]:m==="slideTop"?[0,-1]:m==="slideBottom"?[0,1]:m==="auto"||m==="slide"||m==="slideRight"?[1,0]:[0,0];
          ST.forEach(function(r){var n=card.querySelector(r[0]);if(!n||!n.animate)return;var k=calm||!r[2]?0:14;n.animate([{opacity:0,transform:"translate("+d[0]*k+"px,"+d[1]*k+"px)"},{opacity:1,transform:"none"}],{duration:calm?160:260,delay:calm?0:r[1],easing:"cubic-bezier(.2,0,0,1)",fill:"backwards"})})}
        function go(phase){var m=phase==="in"?c.tr.in:c.tr.out;clearTimeout(idle);
          if(phase==="in"){slider.classList.remove("tk-idle");follow(cur)}
          else idle=setTimeout(function(){if(!slider.classList.contains("on"))slider.classList.add("tk-idle")},c.tr.ms*1.3+80);
          var p=ovTransition(slider,phase,m,{ms:c.tr.ms,side:"right",base:"scale("+(slider.style.getPropertyValue("--tk-s")||1)+")"});tune(phase,m);return p}
        var off=0;
        function load(){var t0=Date.now();return fetch(c.itemsUrl,{cache:"no-store"}).then(function(r){return r.json()}).then(function(d){if(Array.isArray(d.items))items=d.items;weights=d.weights&&typeof d.weights==="object"?d.weights:null;if(typeof d.serverTime==="number")off=d.serverTime-(t0+Date.now())/2${cfg.promo ? ";take(d)" : ""}}).catch(function(){})}
        var turn=c.seed!==null?c.seed>>>0:Math.floor(rnd()*100);
        function pick(){if(!items.length)return null;if(items.length===1)return items[0];
          if(weights){var w=weightedPick(weights,items.map(function(i){return i.id}),turn++);for(var q=0;q<items.length;q++)if(items[q].id===w)return items[q]}
          var s=items[Math.floor(rnd()*items.length)],g=0;while(s.id===last&&g++<8)s=items[Math.floor(rnd()*items.length)];return s}
        function build(s){
          var card=el("div","ticker-card ticker-card--"+c.visual);card.append(el("div","ticker-bar"));
          if(s.logo){var img=el("img","ticker-logo");img.src=s.logo;img.alt="";card.append(img)}
          var col=el("div","ticker-text-col"),eb=el("div","ticker-eyebrow");eb.append(el("span","ticker-badge",c.badge));
          if(s.publishedAt&&Date.now()-Date.parse(s.publishedAt)<14*864e5)eb.append(el("span","ticker-new",c.isNew));
          col.append(eb,el("div","ticker-name",s.name));
          if(s.code)col.append(el("div","ticker-code","CODE "+s.code));
          if(s.text)col.append(el("div","ticker-blurb",s.text));
          card.append(col);
          ${qrBuild}
          card.append(el("div","ticker-shine"));return card}
        // La carte doit toujours tenir dans la source navigateur : on essaie 3 largeurs de texte et on garde celle qui laisse le titre le plus lisible une fois mise à l'échelle.
        var cur=null;function put(card){if(c.visual==="neon")slider.replaceChildren(card,el("div","ticker-glow"));else slider.replaceChildren(card)}
        ${qrSize}${element ? (showQr ? `function fitTv(card){var lim=window.innerHeight*.96,tvf=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ov-tv"))||1,col=card.querySelector(".ticker-text-col"),i=0,st=["tv-a","tv-b","tv-c","tv-d"];card.classList.remove.apply(card.classList,st);function chk(){return !sizeQr(card)||card.offsetHeight>lim||col.clientWidth<150*tvf}while(i<st.length&&chk())card.classList.add(st[i++]);slider.style.setProperty("--tk-s","1");sizeQr(card)}
        ` : `function fitTv(card){var lim=window.innerHeight*.96,i=0,st=["tv-a","tv-b","tv-c"];card.classList.remove.apply(card.classList,st);while(i<st.length&&card.offsetHeight>lim)card.classList.add(st[i++]);slider.style.setProperty("--tk-s","1")}
        `) : ""}function fit(card){${element ? "if(c.tv)return fitTv(card);" : ""}var col=card.querySelector(".ticker-text-col"),nm=card.querySelector(".ticker-name"),best=null,vw=window.innerWidth,vh=window.innerHeight;
          function apply(w){col.style.maxWidth=w+"px";nm.style.cssText="white-space:nowrap;font-size:22px";var t=fitTitle(nm.scrollWidth,w);nm.style.cssText=t.size===22?"":"font-size:"+t.size+"px";${showQr ? "sizeQr(card);" : ""}return {w:w,t:t,s:fitScale(card.offsetWidth,card.offsetHeight,vw,vh)}}
          [430,330,250].forEach(function(w){if(best&&best.s>=1)return;var r=apply(w);r.score=r.t.size*r.s;if(!best||r.score>best.score*1.03)best=r});
          apply(best.w);slider.style.setProperty("--tk-s",best.s<1?String(best.s):"1")${showQr ? ";sizeQr(card)" : ""}}
        window.addEventListener("resize",function(){if(cur)fit(cur)});
        function cycle(){load().then(function(){var s=pick();if(s){last=s.id;cur=build(s);put(cur);fit(cur);go("in");clearTimeout(hold);hold=setTimeout(function(){go("out")},c.hold*1000)}
          setTimeout(cycle,Math.max(c.period,c.hold+2)*1000)})}
        // The server clock decides (rotation.mjs): slot = floor(server time / slot length), the sponsor of a slot is on screen during its first c.hold seconds. Nothing is sent to the server.
        function at(k){var id=weightedPick(weights,items.map(function(i){return i.id}),k);for(var i=0;i<items.length;i++)if(items[i].id===id)return items[i];return null}
        function plan(t,P){var k=Math.floor(t/P),rem=c.hold*1000-(t-k*P);if(rem>=2000)return{k:k,at:t,rem:rem};k++;return{k:k,at:k*P,rem:c.hold*1000}}
        ${cfg.promo ? promoScript : `function sync(t){var P=slotMs(c.period,c.hold),p=plan(t,P),w=p.at-(Date.now()+off);setTimeout(function(){load().then(function(){setTimeout(function(){var s=at(p.k);if(s){cur=build(s);put(cur);fit(cur);go("in");clearTimeout(hold);hold=setTimeout(function(){go("out")},p.rem)}sync(p.k*P+P)},Math.max(0,p.at-(Date.now()+off)))})},Math.max(0,w-3000))}
        if(c.free)load().then(function(){setTimeout(cycle,c.startDelay*1000)});else load().then(function(){sync(Date.now()+off+c.startDelay*1000)})`}})();${elementScript}`,
    };
  },
};
