// Shop (not published): the two legal pages, "Legal notice" and "Terms of sale". They are WRITTEN from the seller's details and the shop settings (a draft template, in both languages),
// EDITED by the person who sells, and VERSIONED: every saved text is a version with an id and a time. The public pages show the current version; an order keeps the id of the terms that
// were accepted. Nothing here claims that a text complies with a law: the screens say it is a template to have checked.
//
// Storage (the shop's own store): collection "legalVersions" (one document per saved version: { doc, id, at, texts: { en, fr }, basis }), and the config row "legal" ({ notice, terms }: the current
// { id, at } of each page). The version documents stay as long as an order points to them; older ones beyond KEEP are removed.
import fs from "node:fs";
import { createHash } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, clean, esc, currencyOf, num, retentionDaysOf, formatMoney } = await import(`./lib.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);

/** The two pages: the id used in the store, the last part of the public address (`/m/<shop>/<slug>`), the title key. */
export const DOCS = ["notice", "terms"];
export const SLUG = { notice: "legal", terms: "terms" };
export const docOfSlug = (slug) => DOCS.find((d) => SLUG[d] === slug) ?? null;
export const LANGS = ["en", "fr"];
const KEEP = 30;   // versions kept per page, besides the ones an order points to

// ── The words (read from the language files directly: both languages are written at once) ─────────────────────
const dictionaries = new Map();
function dictionary(lang) {
  if (!dictionaries.has(lang)) {
    let loaded = {};
    try { loaded = JSON.parse(fs.readFileSync(new URL(`./locales/${lang}.json`, import.meta.url), "utf8")); } catch { loaded = {}; }
    dictionaries.set(lang, loaded);
  }
  return dictionaries.get(lang);
}
/** A translator for one language: `{variable}` replaced in one pass (a typed value is never read again as a template). Named `tr`, never `t`: the text-key check reads `t("…")` as a key of the module. */
export function translator(lang) {
  const own = dictionary(lang), fallback = dictionary("en");
  return (key, vars = {}) => String(own[key] ?? fallback[key] ?? key).replace(/\{(\w+)\}/g, (m, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : m));
}

// ── What the texts are written from ────────────────────────────────────────────────────────────────────────────
/** The facts of the shop the texts use: the seller's details, the way of delivery, the currency, the cart time, the days personal data is kept. Plain data, no store access besides the shipping row. */
export async function factsOf(ctx, identity) {
  const ship = await Ship.readConfig(ctx);
  return {
    identity,
    currency: currencyOf(ctx),
    cartMinutes: num(ctx.setting("cartMinutes"), 5, 1, 60),
    retentionDays: retentionDaysOf(ctx),   // the setting: the text always says the number in force, and a changed number marks the saved pages "Details changed"
    ship: { mode: ship.mode, flat: ship.flat, pickupInfo: ship.pickupInfo },
  };
}
/** A short fingerprint of the facts: when it differs from the one a version was written from, the saved text may be out of date. */
export const basisOf = (facts) => createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 12);

const oneLine = (s) => String(s ?? "").replace(/\s*\n+\s*/g, ", ").trim();
const BLANK = "[[";   // a marker left in a text ("[[to complete]]") opens with this: such a text is never published

/** The text of one page in one language, as plain text: `## Title` lines, paragraphs, `- ` list lines. */
export function generate(doc, lang, facts) {
  const tr = translator(lang), id = facts.identity, money = (c) => formatMoney(c, facts.currency, lang);
  const section = (title, ...parts) => `## ${tr(title)}\n\n${parts.flat().filter(Boolean).join("\n\n")}`;
  const list = (...lines) => lines.filter(Boolean).map((l) => `- ${l}`).join("\n");
  // The information a person receives when data is collected: who is responsible, why, who receives it, how long it is kept (the setting in force), the rights and how to use them, the right to complain.
  const data = section("lg_h_data",
    tr("lg_data_controller", { name: id.name, address: oneLine(id.address), email: id.email }),
    tr("lg_data_purposes"),
    tr(facts.ship.mode === "none" ? "lg_data_recipients_pickup" : "lg_data_recipients"),
    tr(facts.ship.mode === "zones" ? "lg_data_payment_country" : "lg_data_payment"),   // what the shop hands to the payment module (the names, and the delivery country only where the cart asks for one); whether it reaches the provider depends on the payment method, so the sentence says "depending on"
    tr("lg_data_summary", { days: facts.retentionDays }),
    tr("lg_data_rights", { email: id.email }),
    tr("lg_data_authority"),
    id.privacyUrl ? tr("lg_data_privacy", { url: id.privacyUrl }) : "");
  // The dispute-resolution body is the seller's own words (the body of the seller's country): the line exists only when something is written, and nothing is invented when it is empty.
  const body = String(id.mediation ?? "").trim();
  const complaints = section("lg_h_mediation", tr("lg_complaints", { email: id.email }), body ? tr("lg_dispute") : "", body);
  if (doc === "notice") {
    return [
      section("lg_h_seller", list(
        tr("lg_l_name", { name: id.name }),
        id.legalForm ? tr("lg_l_form", { form: id.legalForm }) : "",
        tr("lg_l_address", { address: oneLine(id.address) }),
        tr("lg_l_email", { email: id.email }),
        id.companyNumber ? tr("lg_l_company", { number: id.companyNumber }) : "",
        id.vatStatus === "subject" ? tr("lg_l_vat_subject", { number: id.vatNumber }) : tr("lg_l_vat_franchise"))),
      section("lg_h_contact", tr("lg_notice_contact", { email: id.email })),
      complaints,
      data,
    ].join("\n\n");
  }
  const delivery = facts.ship.mode === "flat" ? [tr("lg_t_ship_flat", { price: money(facts.ship.flat) }), tr("lg_t_ship_time")]
    : facts.ship.mode === "zones" ? [tr("lg_t_ship_zones"), tr("lg_t_ship_time")]
      : [tr("lg_t_ship_none", { info: facts.ship.pickupInfo ? oneLine(facts.ship.pickupInfo) : tr("lg_t_ship_none_info") })];
  return [
    section("lg_h_scope", tr("lg_t_scope", { name: id.name, email: id.email })),
    section("lg_h_prices", id.vatStatus === "subject" ? tr("lg_t_prices_vat", { currency: facts.currency }) : tr("lg_t_prices_free", { currency: facts.currency }), tr("lg_t_total")),
    section("lg_h_order", tr("lg_t_order", { minutes: facts.cartMinutes })),
    section("lg_h_payment", tr("lg_t_payment")),
    section("lg_h_delivery", delivery),
    section("lg_h_withdrawal", tr("lg_t_w1"), tr("lg_t_w2", { email: id.email }), tr("lg_t_w3"), tr("lg_t_w4"), tr("lg_t_w5"), tr("lg_t_wf_intro"), tr("lg_t_wf", { name: id.name, address: oneLine(id.address), email: id.email })),
    section("lg_h_returns", tr("lg_t_r1", { email: id.email }), tr("lg_t_r2"), tr("lg_t_r3")),
    section("lg_h_guarantee", tr("lg_t_g")),
    complaints,
    data,
  ].join("\n\n");
}
/** Both languages of one page. */
export const generateAll = (doc, facts) => Object.fromEntries(LANGS.map((l) => [l, generate(doc, l, facts)]));

// ── Checking what the person wrote ─────────────────────────────────────────────────────────────────────────────
/** The text as stored: normalised line ends, no control characters, bounded. Returns { value } or { error: "empty" | "long" | "blank" }. */
export function normaliseText(raw) {
  const text = clean(raw, LIMITS.legalText + 1, true);
  if (text.length < 20) return { error: "empty" };
  if (text.length > LIMITS.legalText) return { error: "long" };
  if (text.includes(BLANK)) return { error: "blank" };
  return { value: text };
}

// ── Versions ────────────────────────────────────────────────────────────────────────────────────────────────────
const row = (ctx, key) => ctx.api.store.getByKey("config", key);
const versionKey = (doc, id) => id;   // the id already starts with the page: `terms-3-1a2b3c4d`

/** The current version of a page: { id, at, texts: { en, fr }, basis } or null (never published, or a damaged document). */
export async function current(ctx, doc) {
  if (!DOCS.includes(doc)) return null;
  const pointer = (await row(ctx, "legal"))?.data?.[doc];
  if (!pointer || typeof pointer.id !== "string") return null;
  const r = await ctx.api.store.getByKey("legalVersions", versionKey(doc, pointer.id));
  const d = r?.data;
  if (!d || typeof d.texts?.en !== "string" || typeof d.texts?.fr !== "string") return null;
  return { id: d.id, at: d.at, texts: { en: d.texts.en, fr: d.texts.fr }, basis: d.basis ?? "" };
}
/** A page that was saved as a version, whatever it is today: used to show what an order accepted. */
export async function versionOf(ctx, doc, id) {
  const r = typeof id === "string" && id.startsWith(`${doc}-`) && /^[a-z0-9.-]{1,40}$/.test(id) ? await ctx.api.store.getByKey("legalVersions", versionKey(doc, id)) : null;
  return r?.data ? { id: r.data.id, at: r.data.at } : null;
}
/** The terms of sale to accept at the checkout: { id, at } or null. */
export async function termsState(ctx) {
  const c = await current(ctx, "terms");
  return c ? { id: c.id, at: c.at } : null;
}
/** The text of a page for the public, in the language asked (the site language, else English). */
export const pickText = (version, lang, fallback = "en") => version.texts[lang] ?? version.texts[fallback] ?? version.texts.en;

/** A version id: the page, a counter and a fingerprint of the texts, for example `terms-3-1a2b3c4d`. The counter only goes up. */
const idOf = (doc, seq, texts) => `${doc}-${seq}-${createHash("sha256").update(`${texts.en}\u0000${texts.fr}`).digest("hex").slice(0, 8)}`;

/**
 * Save and publish a new version of a page. Saying the same texts again changes nothing (a double click makes one version). `facts`: what the texts were written from.
 * Returns { ok: true, id, changed } or { ok: false }.
 */
export async function publish(ctx, doc, texts, facts, now = Date.now()) {
  if (!DOCS.includes(doc) || !LANGS.every((l) => typeof texts?.[l] === "string")) return { ok: false };
  const before = await current(ctx, doc);
  if (before && before.texts.en === texts.en && before.texts.fr === texts.fr) {
    if (before.basis === basisOf(facts)) return { ok: true, id: before.id, changed: false };
  }
  const pointers = (await row(ctx, "legal"))?.data ?? {};
  const seq = (Number.isInteger(pointers.seq?.[doc]) ? pointers.seq[doc] : 0) + 1;
  const id = idOf(doc, seq, texts);
  const at = new Date(now).toISOString();
  if (!(await ctx.api.store.add("legalVersions", { doc, id, at, texts: { en: texts.en, fr: texts.fr }, basis: basisOf(facts) }, { key: versionKey(doc, id) }))) return { ok: false };
  const next = { ...pointers, [doc]: { id, at }, seq: { ...(pointers.seq ?? {}), [doc]: seq } };
  const r = await row(ctx, "legal");
  const saved = r ? await ctx.api.store.update(r.id, next) : Boolean(await ctx.api.store.add("config", next, { key: "legal" }));
  if (!saved) return { ok: false };
  await prune(ctx, doc, id);
  return { ok: true, id, changed: true };
}

/** Removes the oldest versions of a page beyond KEEP, except the current one and the ones an order points to. Never throws. */
async function prune(ctx, doc, currentId) {
  try {
    const all = (await ctx.api.store.page("legalVersions", { order: "asc", limit: 500 })).items.filter((r) => r.data?.doc === doc);
    if (all.length <= KEEP) return;
    const used = new Set((await ctx.api.store.page("orders", { limit: 1000 })).items.map((o) => o.data?.terms?.id).filter(Boolean));
    for (const r of all.slice(0, all.length - KEEP)) if (r.data.id !== currentId && !used.has(r.data.id)) await ctx.api.store.remove(r.id);
  } catch { /* housekeeping: the next save tries again */ }
}

/** { doc: "published" | "changed" | "none" } for both pages: "changed" when the facts differ from the ones the saved text was written from (`facts` null: the details are not complete, nothing to compare). */
export async function states(ctx, facts) {
  const out = {};
  for (const d of DOCS) {
    const c = await current(ctx, d);
    out[d] = !c ? "none" : facts && c.basis !== basisOf(facts) ? "changed" : "published";
  }
  return out;
}
/** Both pages are published (whatever their age). */
export async function bothPublished(ctx) {
  return (await Promise.all(DOCS.map((d) => current(ctx, d)))).every(Boolean);
}

// ── The public rendering ───────────────────────────────────────────────────────────────────────────────────────
const linkify = (escaped) => escaped.replace(/https:\/\/[^\s<>"']+/g, (m) => {
  const tail = /[.,;:)]+$/.exec(m)?.[0] ?? "", url = tail ? m.slice(0, -tail.length) : m;
  return `<a href="${url}" rel="noopener noreferrer">${url}</a>${tail}`;
});
/** Plain text to safe HTML: `#` and `##` lines are headings (both h2: the page title is the h1), `- ` lines a list, blank lines separate paragraphs, a single line break stays a line break. Everything typed goes through esc(). */
export function renderText(text) {
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((x) => `<li>${linkify(esc(x))}</li>`).join("")}</ul>`); list = []; } };
  for (const block of String(text ?? "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    let para = [];
    const endPara = () => { if (para.length) { flush(); out.push(`<p>${para.map((l) => linkify(esc(l))).join("<br>")}</p>`); para = []; } };
    for (const line of lines) {
      const h = /^(#{1,2})\s+(.+)$/.exec(line);
      if (h) { endPara(); flush(); out.push(`<h2>${esc(h[2])}</h2>`); }
      else if (/^-\s+/.test(line)) { endPara(); list.push(line.replace(/^-\s+/, "")); }
      else { if (list.length) flush(); para.push(line); }
    }
    endPara(); flush();
  }
  return out.join("");
}
