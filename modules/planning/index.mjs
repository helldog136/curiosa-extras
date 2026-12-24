// Planning des streams — module communautaire de Curiosa, porté d'un planning existant.
//
// UN rôle : AFFICHER les streams. Page publique jour par jour (au choix : liste, alternance, semaine, timeline, affiches…), morceaux d'accueil
// « Prochain stream » et « Prochains streams », image de la semaine, action MCP. Il ne lit AUCUN agenda lui-même : les streams lui viennent du sujet
// `planning.slot`, que fournissent les modules « calendrier » (Agenda en ligne, Streams saisis à la main…), sans qu'il sache lesquels.
// La logique pure (grille de jours, mise au format des créneaux) est exportée pour être testée ; le module lui-même est l'export par défaut.
//
// Jaquettes : pour chaque jeu d'un stream, la jaquette est demandée au module « Jaquettes de jeux » (service `game.cover`, besoin facultatif ; la clé se règle chez lui, ce module
// ne la voit jamais ; l'ancienne interface du cœur `ctx.api.rawg`, permission `rawg`, sert de repli) et montrée sur la page,
// les morceaux d'accueil, l'admin et l'image PNG de la semaine (`/m/<clé>/image`, pour un panneau Twitch). Au mieux : sans clé,
// clé refusée ou RAWG injoignable, on affiche simplement le nom du jeu. Le cache et la limite de demandes sont ceux du cœur.

/* ───────────────────────────── Fuseaux et dates de calendrier ───────────────────────────── */

const V = new URL(import.meta.url).search; // le cœur recharge index.mjs avec ?v=<version> : les fichiers voisins suivent, sinon une mise à jour à chaud mélangerait anciens et nouveaux fichiers
const { zonedTimeToUtc, wallDateNow, weekdayOf, addDaysToWall } = await import(`./dates.mjs${V}`);
export { zonedTimeToUtc, wallDateNow, weekdayOf, addDaysToWall };
const { MAX_GAMES_PER_STREAM, gamesOf, toSlots, displayZone, nextSlot } = await import(`./slots.mjs${V}`);
export { MAX_GAMES_PER_STREAM, gamesOf, toSlots, displayZone, nextSlot };
const { attachPartners, normalizeLogin, loginsOf, MAX_PARTNERS, stateOf, resetPartners } = await import(`./partners.mjs${V}`);
const Photos = await import(`./photos.mjs${V}`);
const Played = await import(`./played.mjs${V}`);
const Discord = await import(`./discord.mjs${V}`);
const { personHtml, avatarHtml, safePhoto } = await import(`./avatar.mjs${V}`);
export { attachPartners, normalizeLogin, loginsOf, MAX_PARTNERS };

/* ───────────────────────────── Grille de jours ───────────────────────────── */

/** `count` jours consécutifs à partir de `startWall`, chacun avec ses créneaux (début dans la journée, dans le fuseau). */
export function buildDays(startWall, count, events, timeZone) {
  const days = [];
  for (let i = 0; i < count; i++) {
    const wall = addDaysToWall(startWall.y, startWall.m, startWall.d, i);
    const dayStart = zonedTimeToUtc(wall.y, wall.m, wall.d, 0, 0, 0, timeZone);
    const dayEnd = zonedTimeToUtc(wall.y, wall.m, wall.d, 23, 59, 59, timeZone);
    days.push({ wall, streams: events.filter((s) => s.start >= dayStart && s.start <= dayEnd).sort((a, b) => a.start - b.start) });
  }
  return days;
}

/** Semaine lundi → dimanche contenant « aujourd'hui » (+ décalage en semaines, jamais négatif). */
export function getWeekRange(weekOffset, timeZone, now = new Date()) {
  const offset = Math.max(0, Math.floor(weekOffset));
  const today = wallDateNow(timeZone, now);
  const wd = weekdayOf(today.y, today.m, today.d);
  const monday = addDaysToWall(today.y, today.m, today.d, (wd === 0 ? -6 : 1 - wd) + offset * 7);
  const sunday = addDaysToWall(monday.y, monday.m, monday.d, 6);
  return { start: zonedTimeToUtc(monday.y, monday.m, monday.d, 0, 0, 0, timeZone), end: zonedTimeToUtc(sunday.y, sunday.m, sunday.d, 23, 59, 59, timeZone), startWall: monday, endWall: sunday };
}

/* ───────────────────────────── Garde-fous ───────────────────────────── */

/** Fuseau IANA valide ? (un nom inconnu ferait lever Intl) */
export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return typeof tz === "string" && tz.length > 0;
  } catch {
    return false;
  }
}

/* ───────────────────────────── Jaquettes (module « Jaquettes de jeux ») ───────────────────────────── */

const STATUS = { found: "found", none: "none", "no-key": "no_key", refused: "denied", unreachable: "down" };

/**
 * Le service de jaquettes est le module « Jaquettes de jeux » (service `game.cover`, besoin facultatif). À défaut du module, ou quand il n'a pas (encore) de clé, on retombe sur l'ancienne
 * interface du cœur (`ctx.api.rawg`, permission `rawg`, cale à retirer en 0.3.0) : un site dont le cœur garde encore la clé ne perd aucune jaquette entre deux mises à jour.
 */
const viaModule = async (ctx, method, args) => {
  try { return (await ctx.api.services.call("game.cover", method, args)) ?? null; } catch { return null; }
};

/** Une clé RAWG est-elle réglée sur le site ? Ne lève jamais. */
export async function hasKey(ctx) {
  const m = await viaModule(ctx, "status", {});
  if (m?.ok && m.value?.configured === true) return true;
  try { return !!(await ctx.api?.rawg?.configured?.()); } catch { return false; }
}

/** Une jaquette. Jamais d'exception ; https seulement. `status` : found · none · no_key · denied (clé refusée) · down (injoignable). */
export async function coverFor(ctx, title) {
  let r;
  const m = await viaModule(ctx, "cover", { title });
  if (m?.ok && m.value && m.value.status !== "no-key") r = m.value;                       // le module a répondu
  else if (m && !m.ok && m.reason === "failed") return { status: "down", url: null };    // le module est en panne : pas de repli, il garde la clé
  else {
    try { r = await ctx.api.rawg.cover(title); } catch { return { status: "down", url: null }; }
  }
  const url = typeof r?.url === "string" && /^https:\/\//.test(r.url) ? r.url : null;
  const status = STATUS[r?.status] ?? "down";
  if (status === "found" && !url) return { status: "none", url: null };
  // `ambiguous` : le jeu trouvé n'est peut-être pas le bon. Ajouté seulement quand il est vrai ; `name` : le jeu que RAWG a trouvé.
  return { status, url: status === "found" ? url : null, ...(status === "found" && r?.ambiguous === true ? { ambiguous: true, name: typeof r.name === "string" ? r.name.slice(0, 120) : "" } : {}) };
}

/** Où régler la clé : l'écran du module « Jaquettes de jeux » s'il est installé, sinon une proposition de l'installer (jamais installé sans un clic du propriétaire). */
async function keySetupBlocks(ctx) {
  let path = "";
  try { path = (await ctx.api.instances.list({ module: "game-covers" }))?.[0]?.adminPath ?? ""; } catch { path = ""; }
  return path
    ? [{ type: "markdown", text: ctx.t("coversNoKey", { link: path }) }]
    : [{ type: "markdown", text: ctx.t("coversNoKeyNoModule") }, { type: "suggestInstall", service: "game.cover", reason: ctx.t("coversSuggestReason") }];
}

export const SERVICE = "contact.book";
const MAX_LOOKUPS = 30;

/** Le lien stable du cœur vers l'écran de correction d'une jaquette (administration seulement). Le titre est encodé, et les signes qui casseraient un lien Markdown aussi. */
export const wrongCoverHref = (title) => `/admin/settings/rawg-covers?titre=${encodeURIComponent(title).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;

/**
 * Jaquettes des jeux de ces créneaux. Renvoie { covers: Map(nom -> url), states: Map(nom -> status), ambiguous: Map(nom -> jeu trouvé) } (`ambiguous` : jaquettes douteuses).
 * Les événements « toute la journée » n'ont pas de jeu. Cache et cadence : ceux du cœur (au plus 30 jeux différents par appel).
 */
export async function coversForSlots(ctx, slots) {
  const names = [...new Set(slots.filter((s) => !s.allDay).flatMap((s) => gamesOf(s)))].slice(0, MAX_LOOKUPS);
  const covers = new Map(), states = new Map(), ambiguous = new Map();
  if (!names.length) return { covers, states, ambiguous };
  const configured = await hasKey(ctx);
  if (!configured) { for (const n of names) states.set(n, "no_key"); return { covers, states, ambiguous }; }
  await Promise.all(names.map(async (n) => { const r = await coverFor(ctx, n); states.set(n, r.status); if (r.url) covers.set(n, r.url); if (r.ambiguous) ambiguous.set(n, r.name ?? ""); }));
  return { covers, states, ambiguous };
}

/** Les jaquettes d'un créneau, dans l'ordre des jeux (ceux sans jaquette sont simplement omis). */
const coversOf = (slot, covers) => (slot.allDay ? [] : gamesOf(slot).map((n) => covers.get(n)).filter(Boolean));

/* ───────────────────────────── Lecture des streams (sujet `planning.slot`) ───────────────────────────── */

const DAY = 86_400_000;

/** Millisecondes, dans un objet pour que les tests puissent les raccourcir. collectMs : la lecture des streams (le cœur borne déjà les pages publiques à 6 s ; l'administration, l'image et MCP ne le sont pas). */
export const timing = { collectMs: 7000 };

/**
 * Les créneaux de la période, tels que les calendriers les donnent. Ne lève jamais et n'attend jamais sans fin : un calendrier qui ne répond pas
 * (ou une lecture en échec) donne `failed` et une liste vide ; le résultat tardif d'une lecture abandonnée n'est jamais utilisé.
 */
async function collectSlots(ctx, from, to) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ items: [], failed: true }), timing.collectMs); timer.unref?.(); });
  const read = Promise.resolve().then(() => ctx.api.topics.collect("planning.slot", { limit: 200, from, to })).then((items) => ({ items: Array.isArray(items) ? items : [], failed: false }), () => ({ items: [], failed: true }));
  try { return await Promise.race([read, late]); } finally { clearTimeout(timer); }
}

/**
 * Les streams des `days` prochains jours : en cours ou à venir (annulés seulement si `cancelled`), dans le fuseau d'affichage. Ne lève jamais :
 * sans calendrier, ou si aucun ne répond à temps, il n'y a simplement rien à montrer (le visiteur voit « pas de stream planifié »).
 */
async function loadSlots(ctx, days, { cancelled = false } = {}) {
  const now = Date.now(), windowEnd = new Date(now + days * DAY);
  const { items, failed } = await collectSlots(ctx, new Date(now - DAY), windowEnd);
  const timeZone = displayZone(ctx.setting("timezone"), items);
  const slots = toSlots(items, timeZone).filter((e) => (cancelled || !e.cancelled) && e.end.getTime() >= now && e.start.getTime() <= windowEnd.getTime());
  const partners = await attachPartners(ctx, slots);   // les noms des partenaires (Contacts) ; sans aucun pseudo, aucun appel
  Played.syncPlayed(ctx, { read: (from, to) => collectSlots(ctx, from, to), toSlots: (list) => toSlots(list, timeZone ?? "UTC") });   // réglage « Ajouter les jeux joués à la liste » : sans attendre, au plus toutes les 10 minutes ; rien sans le réglage
  return { slots, timeZone, failed, partners };
}

const clampDays = (v, def = 7) => Math.min(60, Math.max(1, Math.trunc(Number(v)) || def));

/* ───────────────────────────── Le module ───────────────────────────── */

const fmtTime = (d, locale, tz) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(d);
const fmtDay = (wall, locale, tz) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(zonedTimeToUtc(wall.y, wall.m, wall.d, 12, 0, 0, tz));
const escMd = (s) => String(s).replace(/([\\`*_[\]<>])/g, "\\$1");

/** « Avec Marie, Paul » : le nom de la fiche de Contacts, lié à sa chaîne. Seules les personnes à montrer sont dans `people` (voir partners.mjs). */
const peopleMd = (slot, ctx) => (slot.people?.length ? ` · ${escMd(ctx.t("withLabel"))} ${slot.people.map((p) => `[${escMd(p.name)}](${p.url})`).join(", ")}` : "");
// Un petit rond (photo gardée par le site, sinon initiales) devant le nom, sauf si le réglage « Afficher la photo des partenaires » est coupé. Jamais une ressource d'un autre site.
const personLink = (p, ctx) => (Photos.photosOn(ctx) ? personHtml({ name: p.name, url: p.url, photo: safePhoto(p.photo) }) : `<a style="color:inherit" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}</a>`);
const peopleHtml = (slot, ctx, cls) => (slot.people?.length ? `<${cls.tag} class="${cls.name}">${esc(ctx.t("withLabel"))} ${slot.people.map((p) => personLink(p, ctx)).join(", ")}</${cls.tag}>` : "");

function slotLine(slot, ctx, tz) {
  const when = slot.allDay ? ctx.t("allDay") : fmtTime(slot.start, ctx.locale, tz);
  const games = gamesOf(slot);
  return `**${when}** — ${escMd(slot.title)}${games.length ? ` · _${games.map(escMd).join(", ")}_` : ""}${peopleMd(slot, ctx)}`;
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const coverImg = (url) => `<img src="${esc(url)}" alt="" loading="lazy" width="44" height="58" style="width:44px;height:58px;object-fit:cover;border-radius:6px;flex-shrink:0">`;

/** Un créneau avec ses jaquettes (petites, à gauche) : comme sur la page de l'ancien site. */
function slotHtml(slot, ctx, tz, covers, prefix = "", vis = null) {
  const when = slot.allDay ? ctx.t("allDay") : fmtTime(slot.start, ctx.locale, tz);
  const games = gamesOf(slot);
  const imgs = covers.length ? `<span style="display:flex;gap:4px;flex-shrink:0">${covers.map(coverImg).join("")}</span>` : vis ? placeholderHtml(vis, true) : "";
  return `<div style="display:flex;gap:12px;align-items:center;margin:8px 0">${imgs}<div style="min-width:0;overflow-wrap:anywhere">${prefix ? `<span style="color:var(--v-muted)">${esc(prefix)} · </span>` : ""}<strong>${esc(when)}</strong> — ${esc(slot.title)}` +
    `${games.length ? `<div style="color:var(--v-muted);font-style:italic;font-size:.9em">${games.map(esc).join(", ")}</div>` : ""}${slot.people?.length ? `<div style="color:var(--v-muted);font-size:.9em">${peopleHtml(slot, ctx, { tag: "span", name: "cpl-with" })}</div>` : ""}</div></div>`;
}
const anyCover = (slots, covers) => slots.some((s) => coversOf(s, covers).length > 0);

/* ───────────────────────────── Cartes de l'accueil (« prochain stream », « prochains streams ») ─────────────────────────────
 * HTML + classes `cpl-*` du module, uniquement avec les variables de thème du cœur (--v-*) : clair, sombre, avec ou sans couleur
 * secondaire. Les valeurs entre parenthèses de var() ne sont qu'un secours si le thème n'est pas chargé. La mise en page
 * s'adapte à la largeur de la case (container query), pas à celle de l'écran. Aucune animation sans prefers-reduced-motion. */

const CARD_CSS = `
.cpl{container-type:inline-size;width:100%;font-family:var(--v-font,inherit);color:var(--v-fg,inherit)}
.cpl *{box-sizing:border-box}
.cpl p,.cpl h3,.cpl ul{margin:0;padding:0}
.cpl ul{list-style:none}
.cpl-card,.cpl-list{position:relative;overflow:hidden;background:var(--v-surface,#1c1c1f);border:1px solid var(--v-line,#333);border-radius:1rem;box-shadow:0 1px 2px color-mix(in srgb,var(--v-fg,#000) 12%,transparent),0 10px 28px -14px color-mix(in srgb,var(--v-fg,#000) 35%,transparent)}
.cpl-card::before,.cpl-list::before{content:"";position:absolute;inset:0 0 auto 0;height:4px;background:var(--v-gradient,var(--v-accent,#e8a23b))}
.cpl-card{display:flex;gap:1rem;align-items:flex-start;padding:1.25rem 1rem 1rem}
.cpl-covers{display:flex;flex:0 0 auto;padding-left:.75rem}
.cpl-covers img{display:block;width:5.25rem;aspect-ratio:3/4;object-fit:cover;border-radius:.6rem;border:2px solid var(--v-surface,#1c1c1f);box-shadow:0 4px 12px -4px color-mix(in srgb,var(--v-fg,#000) 45%,transparent);background:var(--v-line,#333);margin-left:-.75rem}
.cpl-covers img+img{margin-left:-2.5rem}
.cpl-body{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:.4rem;overflow-wrap:anywhere}
.cpl-ph{--cpl-twitch:#9146ff;--cpl-on:#fff;position:relative;display:flex;flex:0 0 auto;align-items:center;justify-content:center;width:5.25rem;aspect-ratio:3/4;overflow:hidden;border-radius:.6rem;border:2px solid var(--v-surface,#1c1c1f);color:var(--cpl-on);font-weight:800;font-size:2.25rem;line-height:1;background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--cpl-on) 7%,transparent) 0 .5rem,transparent .5rem 1rem),linear-gradient(160deg,var(--cpl-twitch),color-mix(in srgb,var(--cpl-twitch) 72%,black))}
.cpl-ph img{display:block;width:72%;height:auto;max-height:72%;object-fit:contain}
.cpl-ph-disc{display:flex;align-items:center;justify-content:center;width:70%;aspect-ratio:1;border-radius:50%;background:var(--cpl-on);padding:12%}
.cpl-ph-disc img{width:100%;max-height:100%}
.cpl-ph-s{width:2.5rem;border-radius:.4rem;border-width:0;font-size:1.1rem}
.cpl-badge{display:inline-block;padding:.15rem .6rem;border-radius:999px;background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);font-size:.78rem;font-weight:700;letter-spacing:.02em;line-height:1.4}
[data-accent2] .cpl-badge{background:var(--v-accent2,#e8a23b);color:var(--v-accent2-fg,#111)}
.cpl-title{font-size:1.25rem;font-weight:700;line-height:1.25}
.cpl-when{display:flex;flex-wrap:wrap;align-items:baseline;gap:.1rem .75rem}
.cpl-hour{font-size:1.75rem;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
.cpl-day{color:var(--v-muted,#aaa);font-size:1rem}
.cpl-games,.cpl-also{color:var(--v-muted,#aaa);font-size:.9rem}
.cpl-btn,.cpl-link{display:inline-flex;align-items:center;gap:.4rem;font-weight:600;text-decoration:none}
.cpl-btn{margin-top:.35rem;padding:.55rem 1rem;border-radius:.65rem;background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);min-height:2.75rem}
[data-accent2] .cpl-btn{background:var(--v-accent2,#e8a23b);color:var(--v-accent2-fg,#111)}
.cpl-link{color:var(--v-fg,inherit);text-decoration:underline;text-underline-offset:.2em}
.cpl-btn:focus-visible,.cpl-link:focus-visible{outline:2px solid var(--v-fg,currentColor);outline-offset:3px}
@media (prefers-reduced-motion:no-preference){.cpl-btn{transition:transform .15s ease,filter .15s ease}.cpl-btn:hover{transform:translateY(-1px);filter:brightness(1.08)}}
.cpl-empty{display:block;padding:1.5rem 1rem 1.25rem;border-style:dashed;text-align:center}
.cpl-empty-t{font-size:1.1rem;font-weight:700}
.cpl-empty-s{color:var(--v-muted,#aaa);margin:.25rem 0 1rem}
.cpl-list{padding-top:4px}
.cpl-row{display:flex;gap:.75rem;align-items:center;padding:.75rem 1rem}
.cpl-row+.cpl-row{border-top:1px solid var(--v-line,#333)}
.cpl-tile{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;width:3.25rem;padding:.3rem 0;border:1px solid var(--v-line,#333);border-radius:.6rem;background:color-mix(in srgb,var(--v-fg,#fff) 6%,var(--v-surface,#1c1c1f));line-height:1.15}
.cpl-tw{font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;color:var(--v-muted,#aaa)}
.cpl-td{font-size:1.25rem;font-weight:800}
.cpl-thumb{flex:0 0 auto;width:2.5rem;aspect-ratio:3/4;object-fit:cover;border-radius:.4rem;background:var(--v-line,#333)}
.cpl-info{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:.15rem;overflow-wrap:anywhere}
.cpl-row .cpl-title{font-size:1rem}
.cpl-meta{color:var(--v-muted,#aaa);font-size:.9rem}
.cpl-meta time{color:var(--v-fg,inherit);font-weight:700}
.cpl-foot{padding:.75rem 1rem;border-top:1px solid var(--v-line,#333)}
@container (min-width:30rem){.cpl-card{gap:1.5rem;padding:1.5rem 1.5rem 1.25rem}.cpl-covers img,.cpl-ph:not(.cpl-ph-s){width:7.5rem}.cpl-ph:not(.cpl-ph-s){font-size:3rem}.cpl-covers img+img{margin-left:-3.5rem}.cpl-title{font-size:1.5rem}.cpl-hour{font-size:2.25rem}.cpl-row{padding:.85rem 1.25rem}.cpl-foot{padding:.75rem 1.25rem}}
`.replace(/\n/g, "");

const { relativeLabel } = await import(`./relative.mjs${V}`);
const { appearanceBlocks, wantsCancelled, weekStartOf, previewBlocks, densify } = await import(`./appearances/entry.mjs${V}`);   // apparences au choix : voir appearances/
export { relativeLabel };

const isoOf = (slot, tz) => { if (!slot.allDay) return slot.start.toISOString(); const w = wallDateNow(tz, slot.start); return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`; };
const gameCovers = (slot, covers) => (slot.allDay ? [] : gamesOf(slot).map((name) => ({ name, url: covers.get(name) })).filter((g) => g.url));
const safeHttps = (v) => { const u = String(v ?? "").trim(); return /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null; };
const planningHref = (ctx) => { const b = ctx.instance?.basePath; return b === null || b === undefined ? null : b ? `/${b}` : "/"; };
const wrapCards = (inner) => `<div class="cpl"><style>${CARD_CSS}</style>${inner}</div>`;

/** Le logo du site à poser sur le mauve Twitch : la variante « fond sombre » (logo clair) si elle existe, sinon le logo principal sur un disque blanc. */
const logoUrl = (v) => (typeof v === "string" && /^(https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]*)$/.test(v.trim()) ? v.trim() : null);
export async function brandVisual(ctx) {
  let b = null;
  try { b = await ctx.api.brand(ctx.locale); } catch { b = null; }
  const logos = Array.isArray(b?.logos) ? b.logos : [];
  const of = (kind) => logoUrl(logos.find((l) => l?.kind === kind)?.src);
  const light = of("squareDark") ?? of("wideDark");
  const plain = logoUrl(b?.logo) ?? of("square") ?? of("wide");
  const name = String(b?.name ?? "").trim();
  return { src: light ?? plain, light: !!light, initial: (name ? [...name][0].toUpperCase() : "▶") };
}

/** Visuel de repli d'un stream sans jeu : mêmes proportions que la jaquette. Décoratif (le titre dit déjà tout). */
function placeholderHtml(vis, small = false) {
  const inner = vis?.src
    ? (vis.light ? `<img src="${esc(vis.src)}" alt="" loading="lazy" width="120" height="120">` : `<span class="cpl-ph-disc"><img src="${esc(vis.src)}" alt="" loading="lazy" width="120" height="120"></span>`)
    : `<span>${esc(vis?.initial ?? "▶")}</span>`;
  return `<span class="cpl-ph${small ? " cpl-ph-s" : ""}" aria-hidden="true">${inner}</span>`;
}

function badgeHtml(label) { return label ? `<p><span class="cpl-badge">${esc(label)}</span></p>` : ""; }

/**
 * Le lien de la chaîne Twitch : c'est le bouton Twitch que la Chaîne Twitch fournit déjà (sujet `social.link`) — une donnée, un propriétaire.
 * Repli : l'ancien réglage « Lien de votre chaîne », pour les sites sans Chaîne Twitch.
 */
async function channelLink(ctx) {
  try {
    const items = await ctx.api.topics.collect("social.link", { limit: 20 });
    const twitch = safeHttps(items.find((i) => i.icon === "twitch")?.url);
    if (twitch) return twitch;
  } catch { /* sujet indisponible : on retombe sur le réglage */ }
  return safeHttps(ctx.setting("channelUrl"));
}

/** La grande carte du prochain stream. `others` : les autres créneaux du même jour. */
function nextCardHtml(slot, others, ctx, tz, covers, now, vis, channelHref) {
  const t = ctx.t;
  const gc = gameCovers(slot, covers).slice(0, 3);
  const games = gamesOf(slot);
  const day = new Intl.DateTimeFormat(ctx.locale, { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(slot.start);
  const hour = slot.allDay ? t("allDay") : fmtTime(slot.start, ctx.locale, tz);
  const channel = channelHref;
  const imgs = !gc.length ? placeholderHtml(vis) : `<span class="cpl-covers">${gc.map((g) => `<img src="${esc(g.url)}" alt="${esc(t("coverAlt", { game: g.name }))}" loading="lazy" width="120" height="160">`).join("")}</span>`;
  const also = others.length ? `<p class="cpl-also">${esc(t("alsoToday"))} ${others.map((o) => `<time datetime="${esc(isoOf(o, tz))}">${esc(o.allDay ? t("allDay") : fmtTime(o.start, ctx.locale, tz))}</time> ${esc(o.title)}`).join(" · ")}</p>` : "";
  return wrapCards(`<article class="cpl-card">${imgs}<div class="cpl-body">${badgeHtml(relativeLabel(slot, now, tz, t))}` +
    `<h3 class="cpl-title">${esc(slot.title)}</h3>` +
    `<p class="cpl-when"><time class="cpl-hour" datetime="${esc(isoOf(slot, tz))}">${esc(hour)}</time><span class="cpl-day">${esc(day)}</span></p>` +
    `${games.length ? `<p class="cpl-games">${esc(t("gamesLabel"))} ${games.map(esc).join(", ")}</p>` : ""}${peopleHtml(slot, ctx, { tag: "p", name: "cpl-games cpl-with" })}${also}` +
    `${channel ? `<a class="cpl-btn" href="${esc(channel)}" target="_blank" rel="noopener noreferrer">${esc(t("watch"))}</a>` : ""}` +
    `</div></article>`);
}

/** Une liste de créneaux à venir (une ligne par stream : jour, jaquette, titre, heure). */
function upcomingListHtml(slots, ctx, tz, covers, now, vis) {
  const t = ctx.t;
  const href = planningHref(ctx);
  const rows = slots.map((s) => {
    const wd = new Intl.DateTimeFormat(ctx.locale, { weekday: "short", timeZone: tz }).format(s.start);
    const dn = new Intl.DateTimeFormat(ctx.locale, { day: "numeric", timeZone: tz }).format(s.start);
    const gc = gameCovers(s, covers)[0];
    const games = s.allDay ? [] : gamesOf(s);
    const hour = s.allDay ? t("allDay") : fmtTime(s.start, ctx.locale, tz);
    const rel = relativeLabel(s, now, tz, t);
    return `<li class="cpl-row"><time class="cpl-tile" datetime="${esc(isoOf(s, tz))}"><span class="cpl-tw">${esc(wd)}</span><span class="cpl-td">${esc(dn)}</span></time>` +
      `${gc ? `<img class="cpl-thumb" src="${esc(gc.url)}" alt="${esc(t("coverAlt", { game: gc.name }))}" loading="lazy" width="40" height="54">` : placeholderHtml(vis, true)}` +
      `<div class="cpl-info"><span class="cpl-title">${esc(s.title)}</span><span class="cpl-meta"><time datetime="${esc(isoOf(s, tz))}">${esc(hour)}</time>${games.length ? ` · ${games.map(esc).join(", ")}` : ""}${s.people?.length ? ` · ${esc(t("withLabel"))} ${s.people.map((p) => (Photos.photosOn(ctx) ? `${avatarHtml({ name: p.name, photo: safePhoto(p.photo) }, 20)} ${esc(p.name)}` : esc(p.name))).join(", ")}` : ""}</span></div>` +
      `${rel ? `<span class="cpl-badge">${esc(rel)}</span>` : ""}</li>`;
  }).join("");
  return wrapCards(`<div class="cpl-list"><ul>${rows}</ul>${href ? `<div class="cpl-foot"><a class="cpl-link" href="${esc(href)}">${esc(t("fullPlanning"))}</a></div>` : ""}</div>`);
}

function emptyCardHtml(ctx) {
  const t = ctx.t;
  const href = planningHref(ctx);
  return wrapCards(`<div class="cpl-card cpl-empty"><p class="cpl-empty-t">${esc(t("noStream"))}</p><p class="cpl-empty-s">${esc(t("noStreamHint"))}</p>${href ? `<a class="cpl-link" href="${esc(href)}">${esc(t("fullPlanning"))}</a>` : ""}</div>`);
}

/** Une semaine (lundi → dimanche) de créneaux, passés compris : pour l'image à partager. */
async function loadWeek(ctx, weekOffset) {
  const now = Date.now();
  const { items, failed } = await collectSlots(ctx, new Date(now - 8 * DAY), new Date(now + (weekOffset + 2) * 7 * DAY));
  if (failed) return null;   // sans calendrier ou sans stream, l'image dit « rien de prévu » : un panneau Twitch ne doit jamais montrer une image cassée
  const timeZone = displayZone(ctx.setting("timezone"), items);
  const range = getWeekRange(weekOffset, timeZone);
  const slots = toSlots(items, timeZone).filter((e) => !e.cancelled && e.end >= range.start && e.start <= range.end);
  await attachPartners(ctx, slots);
  return { timeZone, range, days: buildDays(range.startWall, 7, slots, timeZone) };
}

/**
 * L'arborescence de l'image « semaine du X au Y » (voir ctx.api.png) : 900 px de large, mêmes couleurs que le site, une ligne par jour
 * en zigzag, au plus 2 streams par jour, jaquettes (3 au plus par stream) à gauche de l'heure et du titre — comme l'image de l'ancien site.
 * Un stream sans jaquette garde le nom de son jeu en petit sous le titre. `covers` : Map(nom du jeu -> adresse https).
 */
export function weekImage(ctx, week, site, covers = new Map()) {
  const c = ctx.theme, tz = week.timeZone;
  const box = (style, ...children) => ({ type: "div", props: { style: { display: "flex", ...style }, children } });
  const day = (d) => new Intl.DateTimeFormat(ctx.locale, { weekday: "long", timeZone: tz }).format(zonedTimeToUtc(d.wall.y, d.wall.m, d.wall.d, 12, 0, 0, tz));
  const short = (d) => new Intl.DateTimeFormat(ctx.locale, { day: "numeric", month: "short", timeZone: tz }).format(zonedTimeToUtc(d.wall.y, d.wall.m, d.wall.d, 12, 0, 0, tz));
  const label = `${short({ wall: week.range.startWall })} – ${short({ wall: week.range.endWall })}`;
  const empty = week.days.every((d) => d.streams.length === 0);
  const WIDTH = 900, PAD = 32, HEADER = 100, GAP = 16, LABEL = 170, INNER_GAP = 14, ROW_GAP = 10, PAD_X = 20, PAD_Y = 14, STREAM_GAP = 14, COVER_GAP = 6, COVER_ROW_GAP = 14, FOOTER = 50, EMPTY = 220;
  const BOX_WIDTH = WIDTH - PAD * 2 - LABEL - INNER_GAP;
  const ROW = Math.max(1, ...week.days.map((d) => Math.min(2, d.streams.length))) >= 2 ? 270 : 150;
  const height = empty ? PAD * 2 + HEADER + GAP + EMPTY + FOOTER + 24 : PAD * 2 + HEADER + GAP + week.days.length * ROW + (week.days.length - 1) * ROW_GAP + FOOTER + 24;
  const page = typeof ctx.instance.basePath === "string" && ctx.instance.basePath ? `/${ctx.instance.basePath}` : "";
  const footer = `${String(ctx.api.siteUrl ?? "").replace(/^https?:\/\//, "")}${page}`.slice(0, 80);

  const stream = (s, coverH) => {
    const list = coversOf(s, covers).slice(0, MAX_GAMES_PER_STREAM);
    const coverW = Math.round(coverH * (40 / 54));
    const textW = BOX_WIDTH - PAD_X * 2 - (list.length ? list.length * coverW + (list.length - 1) * COVER_GAP + COVER_ROW_GAP : 0);
    const games = list.length || s.allDay ? "" : gamesOf(s).join(", ");
    const withLine = !s.allDay && s.people?.length ? `${ctx.t("withLabel")} ${s.people.map((p) => p.name).join(", ")}`.slice(0, 60) : "";   // texte seul : aucune photo, aucun lien
    return box({ alignItems: "center", gap: COVER_ROW_GAP },
      ...(list.length ? [box({ gap: COVER_GAP, flexShrink: 0 }, ...list.map((src) => ({ type: "img", props: { src, width: coverW, height: coverH, style: { borderRadius: 6, objectFit: "cover" } } })))] : []),
      box({ flexDirection: "column", justifyContent: "center", gap: 2, width: textW, ...(list.length ? { height: coverH } : {}) },
        box({ fontSize: 24, color: c.accent, fontWeight: 700 }, s.allDay ? ctx.t("allDay") : fmtTime(s.start, ctx.locale, tz)),
        box({ fontSize: 32, color: c.fg, lineHeight: 1.25, height: 32 * 1.25 * (withLine ? 1 : 2), overflow: "hidden" }, String(s.title).slice(0, withLine ? 45 : 90)),
        ...(games ? [box({ fontSize: 22, color: c.muted }, games.slice(0, 60))] : []),
        ...(withLine ? [box({ fontSize: 22, color: c.muted, height: 22 * 1.3, overflow: "hidden" }, withLine)] : [])));
  };
  const rows = week.days.map((d, i) => {
    const content = ROW - PAD_Y * 2;
    const shown = d.streams.slice(0, 2);
    const coverH = Math.round(shown.length === 2 ? (content - STREAM_GAP) / 2 : content);
    const label_ = box({ flexDirection: "column", justifyContent: "center", width: LABEL, height: ROW, flexShrink: 0 }, box({ fontSize: 34, color: c.fg, fontWeight: 700 }, day(d)), box({ fontSize: 24, color: c.muted }, short(d)));
    const card = box({ width: BOX_WIDTH, height: ROW, overflow: "hidden", alignItems: "center", backgroundColor: c.surface, borderRadius: 20, padding: `${PAD_Y}px ${PAD_X}px` },
      shown.length ? box({ flexDirection: "column", gap: STREAM_GAP, width: "100%" }, ...shown.map((s) => stream(s, coverH))) : box({ fontSize: 28, color: c.muted }, ctx.t("none")));
    return box({ gap: INNER_GAP, alignItems: "center" }, ...(i % 2 === 0 ? [label_, card] : [card, label_]));
  });
  const logo = site.logo ? [{ type: "img", props: { src: site.logo, width: 56, height: 56, style: { borderRadius: 28, objectFit: "cover" } } }] : [];
  const tree = box({ width: "100%", height: "100%", flexDirection: "column", backgroundColor: c.bg, padding: PAD },
    box({ justifyContent: "space-between", alignItems: "flex-start", height: HEADER },
      box({ flexDirection: "column" }, box({ fontSize: 60, fontWeight: 700, color: c.fg }, ctx.t("imageTitle")), box({ fontSize: 28, color: c.accent, marginTop: 4 }, label)),
      box({ alignItems: "center", gap: 14 }, box({ fontSize: 30, fontWeight: 700, color: c.fg }, String(site.name).slice(0, 30)), ...logo)),
    empty
      ? box({ flexDirection: "column", alignItems: "center", justifyContent: "center", height: EMPTY, marginTop: GAP, backgroundColor: c.surface, borderRadius: 20, gap: 10 }, box({ fontSize: 32, color: c.fg, fontWeight: 700 }, ctx.t("imageEmpty")), box({ fontSize: 24, color: c.muted }, ctx.t("imageEmptyHint")))
      : box({ flexDirection: "column", gap: ROW_GAP, marginTop: GAP }, ...rows),
    box({ marginTop: "auto", paddingTop: 24, fontSize: 22, color: c.accent, fontWeight: 700 }, footer));
  return { width: WIDTH, height, tree };
}

/** « Avec qui vous streamez » : ce que le planning fera de chaque pseudo écrit dans vos streams. Rien n'est affiché tant qu'aucun pseudo n'est écrit. */
async function partnersAdminBlocks(ctx, info) {
  if (info.book === "none") return [];
  const t = ctx.t, blocks = [{ type: "heading", text: t("adminWith") }];
  if (info.book === "absent") {
    blocks.push({ type: "markdown", text: t("adminWithNoBook") }, { type: "suggestInstall", service: SERVICE, min: 2, reason: t("adminWithSuggest") });
    return blocks;
  }
  if (info.book === "busy") blocks.push({ type: "markdown", text: t("adminWithBusy") });
  let contacts = "";
  try { contacts = (await ctx.api.instances.list({ module: "contacts" }))?.[0]?.adminPath ?? ""; } catch { contacts = ""; }
  const lines = [...info.states].slice(0, 30).map(([login, state]) => {
    const who = `**${escMd(login)}**`;
    if (state === "shown") return `- ${who} : ${t("adminWithShown", { name: escMd(info.names.get(login) ?? "") })}${photoLine(ctx, info.photos?.get(login))}`;
    if (state === "hidden") return `- ${who} : ${t("adminWithHidden")}`;
    if (state === "unknown") return `- ${who} : ${t("adminWithUnknown")}${contacts ? ` [${t("adminWithAdd")}](${contacts}?new=person)` : ""}`;
    return `- ${who} : ${t("adminWithWait")}`;
  });
  blocks.push({ type: "markdown", text: lines.join("\n") });
  if ([...info.states.values()].includes("unknown")) blocks.push({ type: "markdown", text: t("adminWithAddHelp") });
  // One small button, only when a photo is still missing: it clears the failure marks and tries again right now (the answer appears next to the button).
  if ([...(info.photos?.values() ?? [])].some((p) => p.state === "pending" || p.state === "failed")) blocks.push({ type: "adminForm", action: "retryPhotos", submitLabel: t("adminPhotoRetry"), fields: [] });
  return blocks;
}

/** "3 min" · "2 h" · "less than a minute": the wait before the next try of a photo. */
function whenText(ctx, ms) {
  if (!(ms > 60_000)) return ctx.t("adminWhenSoon");
  return ms < 90 * 60_000 ? ctx.t("adminWhenMin", { n: Math.round(ms / 60_000) }) : ctx.t("adminWhenHour", { n: Math.round(ms / 3_600_000) });
}
/** What the admin page says about the photo of a shown partner, in plain words (" — Photo copied"), or "" when the photo setting is off. */
function photoLine(ctx, p) {
  if (!p) return "";
  const t = ctx.t;
  if (p.state === "copied") return ` — ${t("adminPhotoCopied")}`;
  if (p.state === "pending") return ` — ${t("adminPhotoPending", { when: whenText(ctx, p.nextMs) })}`;
  if (p.state === "failed") return ` — ${t("adminPhotoFailed", { reason: t(`adminPhotoWhy_${p.reason}`), when: whenText(ctx, p.nextMs) })}`;
  return ` — ${t(p.why === "address" ? "adminPhotoNone_address" : "adminPhotoNone_missing")}`;
}

/** « Jeux joués » : l'état de l'autre côté (Suggestions de jeux), seulement quand le réglage est oui. */
async function playedAdminBlocks(ctx) {
  if (!Played.playedOn(ctx)) return [];
  const t = ctx.t, blocks = [{ type: "heading", text: t("adminPlayed") }];
  const has = await Played.hasList(ctx);
  if (has === true) blocks.push({ type: "markdown", text: t("adminPlayedOk") });
  else if (has === false) blocks.push({ type: "markdown", text: t("adminPlayedNone") }, { type: "suggestInstall", service: Played.SERVICE, reason: t("adminPlayedSuggest") });
  else blocks.push({ type: "markdown", text: t("adminPlayedBusy") });
  return blocks;
}

/** L'état des streams et les prochains créneaux (haut du panneau d'admin). Quand il n'y a rien à montrer, dit POURQUOI et quoi faire. */
async function adminStatusBlocks(ctx) {
    const t = ctx.t;
    const days = clampDays(ctx.setting("days"));
    const blocks = [{ type: "heading", text: t("adminStatus") }];
    const { slots, timeZone, partners } = await loadSlots(ctx, Math.max(days, 14), { cancelled: false });
    const tz = timeZone ?? "UTC";
    if (!slots.length) return [...blocks, { type: "markdown", text: t("adminNoSlots") }];
    blocks.push({ type: "markdown", text: t("adminOk", { n: slots.filter((s) => s.start.getTime() <= Date.now() + days * 86_400_000).length, days }) });
    blocks.push({ type: "heading", text: t("adminNext") });
    blocks.push({ type: "table", columns: [t("date"), t("time"), t("slot"), t("games")], rows: slots.slice(0, 20).map((s) => [new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(s.start), s.allDay ? t("allDay") : fmtTime(s.start, ctx.locale, tz), s.title, gamesOf(s).join(", ")]) });
    blocks.push(...(await partnersAdminBlocks(ctx, partners)));
    blocks.push(...(await playedAdminBlocks(ctx)));
    // Jaquettes : un message clair plutôt qu'un manque silencieux (clé absente, refusée, RAWG injoignable, jeux inconnus de RAWG).
    const next = slots.slice(0, 20);
    const { covers, states, ambiguous } = await coversForSlots(ctx, next);
    if (states.size) {
      const all = [...states.entries()];
      const has = (st) => all.some(([, v]) => v === st);
      const lost = all.filter(([n, v]) => v === "none" && !covers.has(n)).map(([n]) => n);
      blocks.push({ type: "heading", text: t("coversTitle") });
      if (has("no_key")) blocks.push(...(await keySetupBlocks(ctx)));
      else if (has("denied")) blocks.push({ type: "markdown", text: `⚠️ ${t("coversDenied")}` });
      else if (has("down") && !covers.size) blocks.push({ type: "markdown", text: `⚠️ ${t("coversDown")}` });
      else blocks.push({ type: "markdown", text: t("coversOk", { found: covers.size, total: states.size }) });
      if (lost.length) blocks.push({ type: "markdown", text: t("coversNone", { games: lost.map(escMd).join(", ") }) });
      // Administration seulement : pour chaque jaquette douteuse, le lien vers l'écran du cœur qui permet de choisir le bon jeu.
      if (ambiguous.size) blocks.push({ type: "markdown", text: [t("coversAmbiguous"), ...[...ambiguous.entries()].map(([game, found]) => `- ${escMd(game)}${found ? ` (${t("coverSeen", { found: escMd(found) })})` : ""} : [${t("coverWrong")}](${wrongCoverHref(game)})`)].join("\n") });
      const withCovers = next.filter((s) => coversOf(s, covers).length > 0);
      if (withCovers.length) blocks.push({ type: "html", html: withCovers.map((s) => slotHtml(s, ctx, tz, coversOf(s, covers), new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(s.start))).join("") });
    }
    return blocks;
}

/** Clé de graine : un court hachage de l'adresse (jamais l'adresse en clair), stable d'une exécution à l'autre. Pas de secret en jeu : l'adresse a un jeton long et aléatoire. */
export function seedKeyOf(url) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (const ch of `planning-ics:${String(url).trim()}`) {
    const c = ch.codePointAt(0);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `ical-${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/** Reprise de l'ancienne adresse d'agenda vers « Agenda en ligne » (voir `migrations`). Ne montre, ne journalise ni ne renvoie jamais l'adresse. */
async function carryOverCalendar(ctx) {
  const url = String((await ctx.legacy?.get("icsUrl")) ?? "").trim();
  if (!url) return;
  const tr = (k, fallback) => { const v = ctx.t(k); return typeof v === "string" && v && v !== k ? v : fallback; };
  const chosen = String(ctx.setting("timezone") ?? "").trim();
  await ctx.seedInstance("calendar-ical", {
    nickname: tr("seedNickname", "Agenda en ligne"),
    settings: { url, timezone: isValidTimeZone(chosen) ? chosen : "UTC" },
    seedKey: seedKeyOf(url),
  });
  await ctx.legacy.clear("icsUrl");   // seulement après le semis (créé, ou déjà semé)
}

/** Éléments des pages d'overlay (cœur 0.5.0) : voir overlay.mjs. Lecture partagée entre tous les lecteurs ; aucun secret (les streams sont déjà publics). */
const overlay = await import(`./overlay.mjs${V}`);
const overlayDeps = { loadSlots, coversForSlots, brandVisual, wantsCancelled };

const NO_PHOTO = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
async function photoResponse(request, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" } });
  try {
    if (!Photos.photosOn(ctx)) return NO_PHOTO();
    // Le cœur ne donne qu'un segment libre, TOUJOURS sous le nom `slug` (route « …/:slug », voir docs/MODULES.md) : aucun autre nom n'existe.
    const id = ctx.params?.slug;
    const copy = await Photos.copyOf(ctx, id);
    if (!copy) return NO_PHOTO();
    const state = await stateOf(ctx, copy.login);
    if (state === "hidden" || state === "unknown") await Photos.forget(ctx, id);
    if (state !== "shown") return NO_PHOTO();
    return new Response(request.method === "HEAD" ? null : copy.bytes, { headers: { "Content-Type": copy.type, "Content-Length": String(copy.bytes.length), "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
  } catch { return NO_PHOTO(); }
}

/** Discord (optional): the state of "Post the week's planning", only when the option is on. One line, plus the way to fix it when it is stuck. */
async function discordAdminBlocks(ctx) {
  if (!Discord.discordOn(ctx)) return [];
  const t = ctx.t, blocks = [{ type: "heading", text: t("adminDiscord") }];
  const providers = await Promise.resolve(ctx.api.services.providers(Discord.SERVICE)).catch(() => []);
  if (!Array.isArray(providers) || !providers.length) return [...blocks, { type: "markdown", text: t("adminDiscordNone") }, { type: "suggestInstall", service: Discord.SERVICE, reason: t("adminDiscordSuggest") }];
  if (!Discord.channelOf(ctx)) return [...blocks, { type: "markdown", text: t("adminDiscordNoChannel") }];
  const last = await Discord.lastResult(ctx);
  if (!last) return [...blocks, { type: "markdown", text: t("adminDiscordWaiting") }];
  const when = new Intl.DateTimeFormat(ctx.locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(last.at));
  const reason = ["forbidden", "forbidden_channel", "not_found", "not_member", "rate_limited", "unavailable", "not_configured", "no_connector"].includes(last.reason) ? last.reason : "failed";
  const retry = !last.ok && last.retryAt && last.retryAt > Date.now() ? ` ${t("adminDiscordRetry", { when: new Intl.DateTimeFormat(ctx.locale, { timeStyle: "short" }).format(new Date(last.retryAt)) })}` : "";
  return [...blocks, { type: "markdown", text: last.ok ? t("adminDiscordOk", { when }) : `${t("adminDiscordFail", { when, reason: t(`discordReason_${reason}`) })}${retry}` }];
}

export default {
  // Background pass, every minute: the schedule of the week in the chosen Discord channel (see discord.mjs). Does nothing while the option is off.
  tasks: {
    discord: { everyMinutes: 1, run: (ctx) => Discord.syncDiscord(ctx, { read: (from, to) => collectSlots(ctx, from, to), toSlots, displayZone, weekStart: weekStartOf, showCancelled: wantsCancelled }) },
  },

  overlayElements: Object.fromEntries(overlay.ELEMENTS.map((id) => [id, (ctx, request) => overlay.elementAddress(ctx, id, request)])),

  // Image PNG de la semaine (aussi pour une extension de panneau Twitch) : /m/<clé>/image?week=0 (0 = cette semaine, jusqu'à 8).
  routes: {
    "element/:slug": (request, ctx) => overlay.elementResponse(request, ctx, overlayDeps),   // la page d'un élément d'overlay (week, next), fragment avec ?frag=1

    // La photo d'un partenaire, servie par le site lui-même (copie gardée par photos.mjs). Le repère (16 caractères) ne désigne qu'une copie déjà faite ; la photo n'est rendue que si la fiche
    // est TOUJOURS affichable à cet instant (sinon 404 identique, et la copie est effacée). Ni cookie, ni paramètre, ni adresse donnée par la personne qui visite.
    "photo/:slug": (request, ctx) => photoResponse(request, ctx),

    async image(request, ctx) {
      const offset = Math.min(8, Math.max(0, Math.trunc(Number(new URL(request.url).searchParams.get("week"))) || 0));
      const week = await loadWeek(ctx, offset);
      if (!week) return new Response("Calendar not available", { status: 404 });
      const site = await ctx.api.site(ctx.locale);
      const shown = week.days.flatMap((d) => d.streams.slice(0, 2));
      const { covers } = await coversForSlots(ctx, shown);
      let res;
      // Une jaquette que le générateur d'images n'arrive pas à charger ne doit pas coûter l'image entière : on la refait sans jaquettes.
      try { res = await ctx.api.png(weekImage(ctx, week, site, covers)); } catch (e) { if (!covers.size) throw e; res = await ctx.api.png(weekImage(ctx, week, site)); }
      res.headers.set("Cache-Control", "public, max-age=300");
      return res;
    },
  },

  services: {
    "planning.next": {
      /**
       * The next stream, for a module that only announces it (Live status): { ok: true, next: null } or { ok: true, next: { title, start (ISO), allDay, game?, timeZone } }.
       * Same rule as the home card (`nextSlot`): not cancelled, not started, duplicates merged. Public data only: title and first game, never partners, notes or links.
       * Never throws; a calendar that does not answer in time gives `next: null`. No side effect (no partner lookup, no "played" sync).
       */
      async next(ctx) {
        try {
          const now = Date.now();
          const { items } = await collectSlots(ctx, new Date(now), new Date(now + 30 * DAY));
          const timeZone = displayZone(ctx.setting("timezone"), items);
          const s = nextSlot(toSlots(items, timeZone), new Date(now), timeZone);
          if (!s) return { ok: true, next: null };
          const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
          const game = clean(gamesOf(s)[0], 60);
          return { ok: true, next: { title: clean(s.title, 100), start: s.start.toISOString(), allDay: s.allDay, ...(game ? { game } : {}), timeZone } };
        } catch { return { ok: true, next: null }; }
      },
    },
  },

  async page(ctx) {
    const days = clampDays(ctx.setting("days"));
    const { slots, timeZone } = await loadSlots(ctx, days, { cancelled: wantsCancelled(ctx) });
    const tz = timeZone ?? "UTC";
    const blocks = [];
    blocks.push({ type: "markdown", text: ctx.t("intro", { days, tz }) });
    const custom = await appearanceBlocks(ctx, "page", { slots, tz, days, covers: async () => (await coversForSlots(ctx, slots)).covers, brand: () => brandVisual(ctx) });
    if (custom) return { title: ctx.t("title"), blocks: [...blocks, ...custom] };   // apparence choisie par le propriétaire ; sinon le rendu d'origine ci-dessous
    const { covers } = await coversForSlots(ctx, slots);
    let vis;   // logo du site : chargé seulement si un jour mêle streams avec et sans jaquette
    for (const day of buildDays(wallDateNow(tz), days, slots, tz)) {
      blocks.push({ type: "heading", text: fmtDay(day.wall, ctx.locale, tz) });
      const mixed = anyCover(day.streams, covers) && day.streams.some((s) => !coversOf(s, covers).length);
      if (mixed) vis ??= await brandVisual(ctx);
      // Un jour avec des partenaires passe en HTML (pour le petit rond devant le nom, que le Markdown ne sait pas dessiner) ; les autres jours restent une liste simple comme avant.
      const rich = anyCover(day.streams, covers) || (Photos.photosOn(ctx) && day.streams.some((s) => s.people?.length));
      blocks.push(rich
        ? { type: "html", html: (mixed ? `<style>${CARD_CSS}</style>` : "") + day.streams.map((s) => slotHtml(s, ctx, tz, coversOf(s, covers), "", mixed ? vis : null)).join("") }
        : { type: "markdown", text: day.streams.length ? day.streams.map((s) => `- ${slotLine(s, ctx, tz)}`).join("\n") : `*${ctx.t("none")}*` });
    }
    return { title: ctx.t("title"), blocks };
  },

  sections: {
    // Le prochain stream, seul : une carte (jaquette, heure, indication relative, bouton vers la chaîne). Calendrier lisible mais vide : carte « rien de prévu ».
    async next(ctx) {
      const { slots, timeZone } = await loadSlots(ctx, 30);
      const heading = { type: "heading", text: ctx.t("nextUp") };
      const tz = timeZone ?? "UTC", now = new Date();
      const s = nextSlot(slots, now, tz);   // a stream that has already started is never the next one
      if (!s) return [heading, { type: "html", html: emptyCardHtml(ctx) }];
      const sameDay = (o) => { const a = wallDateNow(tz, s.start), b = wallDateNow(tz, o.start); return a.y === b.y && a.m === b.m && a.d === b.d; };
      const others = slots.filter((o) => o !== s && o.start.getTime() >= s.start.getTime()).filter(sameDay).slice(0, 4);
      const { covers } = await coversForSlots(ctx, [s]);
      const vis = gameCovers(s, covers).length ? null : await brandVisual(ctx);
      return [heading, { type: "html", html: densify(ctx, nextCardHtml(s, others, ctx, tz, covers, now, vis, await channelLink(ctx))) }];
    },

    // Miniature des X prochains jours : un jour par ligne, les créneaux à la suite.
    async days(ctx, options) {
      const count = Math.min(7, Math.max(1, Math.trunc(Number(options.count)) || 3));
      const { slots, timeZone } = await loadSlots(ctx, count);
      const tz = timeZone ?? "UTC";
      const rows = buildDays(wallDateNow(tz), count, slots, tz).map((day) => {
        const label = new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", timeZone: tz }).format(zonedTimeToUtc(day.wall.y, day.wall.m, day.wall.d, 12, 0, 0, tz));
        return `- **${label}** · ${day.streams.length ? day.streams.map((s) => slotLine(s, ctx, tz)).join(" · ") : ctx.t("noneToday")}`;
      });
      return [{ type: "heading", text: ctx.t("daysTitle") }, { type: "markdown", text: rows.join("\n") }];
    },

    async upcoming(ctx, options) {
      const count = Math.min(20, Math.max(1, Math.trunc(Number(options.count)) || 5));
      const { slots, timeZone } = await loadSlots(ctx, 30);
      const heading = { type: "heading", text: ctx.t("nextTitle") };
      const custom = await appearanceBlocks(ctx, "upcoming", { slots, tz: timeZone ?? "UTC", count, override: options.appearance, covers: async () => (await coversForSlots(ctx, slots.slice(0, count))).covers, brand: () => brandVisual(ctx) });
      if (custom) return [heading, ...custom];
      if (slots.length === 0) return [heading, { type: "html", html: emptyCardHtml(ctx) }];
      const tz = timeZone ?? "UTC";
      const shown = slots.slice(0, count);
      const { covers } = await coversForSlots(ctx, shown);
      const vis = shown.some((x) => !gameCovers(x, covers).length) ? await brandVisual(ctx) : null;
      return [heading, { type: "html", html: upcomingListHtml(shown, ctx, tz, covers, new Date(), vis) }];
    },
  },

  /**
   * MIGRATION TEMPORAIRE — à retirer en 0.3.0 (reprise des sites créés avant la 2.0.0, comme les autres migrations de ce genre).
   * Avant la 2.0.0, le Planning gardait lui-même l'adresse de l'agenda (réglage `icsUrl`, aujourd'hui dans `legacySettings` : jamais affiché). Désormais c'est le module
   * « Agenda en ligne » qui la garde et la lit.
   * Cette migration demande au cœur de créer UNE instance d'« Agenda en ligne » (le module est installé depuis le catalogue s'il manque) avec la MÊME adresse et
   * le MÊME fuseau (celui que le Planning utilisait pour lire les heures : valeur choisie, sinon UTC), puis efface l'ancienne valeur (`ctx.legacy.clear`) — seulement après le semis.
   * Résultat pour la créatrice : rien à faire, le planning montre les mêmes streams. Idempotente : la graine (un hachage de l'adresse, jamais l'adresse) ne sème qu'une
   * fois, même si la migration est rejouée ; sans adresse enregistrée, elle ne fait rien. Si le semis échoue, le cœur remet tout comme avant et la migration peut être réessayée.
   * La version 3 des données rejoue la même reprise : un site dont les données étaient déjà en version 2 mais qui a gardé une adresse (sauvegarde restaurée) la voit reprise aussi.
   */
  migrations: {
    2: carryOverCalendar,
    3: carryOverCalendar,
  },

  adminActions: {
    /** "Retry photos": forgets the failure marks and the remembered answers, then copies the missing photos again right now (a few passes at most, each bounded). */
    async retryPhotos(ctx) {
      const t = ctx.t;
      if (!Photos.photosOn(ctx)) return { error: t("adminPhotoRetryOff") };
      Photos.clearFailures(ctx); resetPartners();
      const days = clampDays(ctx.setting("days"));
      let photos = new Map();
      for (let pass = 0; pass < 3; pass++) {
        photos = (await loadSlots(ctx, Math.max(days, 14), { cancelled: false })).partners.photos ?? new Map();
        if (![...photos.values()].some((p) => p.state === "pending" || p.state === "failed")) break;
      }
      const left = [...photos.values()].filter((p) => p.state === "pending" || p.state === "failed").length;
      const copied = [...photos.values()].filter((p) => p.state === "copied").length;
      return { ok: t("adminPhotoRetryDone", { copied, missing: left }) };
    },
  },

  async adminPanel(ctx) {
    const blocks = await adminStatusBlocks(ctx);
    const tz = isValidTimeZone(ctx.setting("timezone")) ? ctx.setting("timezone") : "UTC";
    return [...blocks, ...(await discordAdminBlocks(ctx)), ...(await previewBlocks(ctx, tz))];
  },

  mcp: {
    async planning_upcoming(ctx, args) {
      const days = clampDays(args.days);
      const { slots } = await loadSlots(ctx, days);
      // `partners` (ajout, seulement pour un stream qui a des pseudos) : seulement les personnes que le planning montre (nom + chaîne) ; `partnersNotShown` : combien de pseudos écrits ne le sont pas (inconnus de Contacts, fiche à relire ou cachée). Jamais d'autre donnée de la fiche.
      return slots.map((s) => ({ title: s.title, start: s.start.toISOString(), end: s.end.toISOString(), allDay: s.allDay, games: gamesOf(s), ...(s.partners?.length ? { partners: (s.people ?? []).map((p) => ({ name: p.name, url: p.url })), partnersNotShown: s.partners.length - (s.people ?? []).length } : {}) }));
    },
  },
};
