// Curriculum vitae : petits outils de texte et de dates, sans état. Tout ce qui vient d'un formulaire ou d'une sauvegarde est traité comme non fiable.

export const LIMITS = { rows: 200, title: 120, org: 120, place: 120, text: 1500, level: 40, url: 300, label: 80, name: 80, headline: 80, email: 120, phone: 30, summary: 400, group: 40, tech: 200, techItem: 40, techItems: 15 };

/** Nettoie un texte venu de l'extérieur : retire les caractères de contrôle (et ceux qui inversent le sens de lecture), borne la taille. */
export function clean(value, max, multiline = false) {
  let text = String(value ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "");
  text = multiline ? text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n") : text.replace(/\s+/g, " ");
  return text.trim().slice(0, max);
}

const LOCALE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;
export const isLocale = (l) => typeof l === "string" && LOCALE.test(l);

/** Une adresse de lien : http ou https seulement, sans espace ; sinon chaîne vide. */
export function hrefOf(value) {
  const text = clean(value, 1200);
  if (!text || /\s/.test(text)) return "";
  try { const u = new URL(text); return u.protocol === "https:" || u.protocol === "http:" ? u.href : ""; } catch { return ""; }
}
/** The same address, only when it fits (an address is never cut: a cut address is a broken one). */
export function safeUrl(value) {
  const href = hrefOf(value);
  return href && href.length <= LIMITS.url ? href : "";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const real = (s) => DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Une période de CV : « début/fin » ou « début/ » (sans fin : emploi ou formation en cours). Renvoie { from, to } ou null.
 * Refuse la fin seule, la période « chaque année » (« MM-JJ/MM-JJ ») et une fin avant le début.
 */
export function parsePeriod(value) {
  const text = String(value ?? "").trim();
  const m = /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})?$/.exec(text);
  if (!m) return null;
  const [, from, to = ""] = m;
  if (!real(from) || (to && (!real(to) || to < from))) return null;
  return { from, to };
}
export const periodText = (p) => (p ? `${p.from}/${p.to}` : "");

/** « mars 2019 – août 2022 » ou « Depuis mars 2019 » : le mois et l'année, jamais le jour. */
export function periodLabel(p, locale, since) {
  if (!p) return "";
  const fmt = new Intl.DateTimeFormat(locale || "fr", { month: "long", year: "numeric", timeZone: "UTC" });
  const at = (s) => fmt.format(new Date(`${s}T00:00:00Z`));
  return p.to ? `${at(p.from)} – ${at(p.to)}` : `${since} ${at(p.from)}`;
}

/**
 * Les deux bouts d'une période, prêts à être écrits : { from, to } (`to` vide : en cours ; `same` : début et fin la même année, un seul bout suffit en mode « years »).
 * Mode « years » : l'année seule (« 2018 », « 2021 »). Mode « dates » : le mois abrégé et l'année (« sept. 2018 », « févr. 2021 »).
 */
export function periodParts(p, locale, mode) {
  if (!p) return null;
  const fmt = new Intl.DateTimeFormat(locale || "fr", { month: "short", year: "numeric", timeZone: "UTC" });
  const at = (s) => (mode === "dates" ? fmt.format(new Date(`${s}T00:00:00Z`)) : s.slice(0, 4));
  const from = at(p.from), to = p.to ? at(p.to) : "";
  return { from, to, same: !!p.to && mode !== "dates" && from === to };
}

/** Le nombre de mois entiers d'une période (fin comprise ; en cours : jusqu'à `now`), au moins 1. */
export function monthsOf(p, now = new Date()) {
  if (!p) return 0;
  const [fy, fm, fd] = p.from.split("-").map(Number);
  const end = p.to ? new Date(Date.parse(`${p.to}T00:00:00Z`) + 86400000) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let m = (end.getUTCFullYear() - fy) * 12 + (end.getUTCMonth() + 1 - fm);
  if (end.getUTCDate() < fd) m -= 1;
  return Math.max(1, m);
}

/** La durée en toutes lettres, dans la langue de la page : « 2 ans 6 mois », « 2 years 6 months », « 4 mois ». */
export function durationLabel(p, locale, now = new Date()) {
  const m = monthsOf(p, now);
  const unit = (n, u) => new Intl.NumberFormat(locale || "fr", { style: "unit", unit: u, unitDisplay: "long" }).format(n);
  const y = Math.floor(m / 12), r = m % 12;
  return [y && unit(y, "year"), r && unit(r, "month")].filter(Boolean).join(" ");
}

/** Une liste de technologies écrite « Java, Spring Boot » : des éléments propres, sans doublon, bornés. */
export function techList(value) {
  const seen = new Set(), out = [];
  for (const part of String(value ?? "").split(",")) {
    const item = clean(part, LIMITS.techItem);
    const key = item.toLowerCase();
    if (item && !seen.has(key)) { seen.add(key); out.push(item); }
  }
  return out.slice(0, LIMITS.techItems);
}

/** The kind of a job as it is stored: "study", "volunteer", or "" (professional, the default, also for a missing or unknown value). */
export const kindOf = (value) => (value === "study" || value === "volunteer" ? value : "");

// ── Coordonnées : elles ne passent jamais par les outils des assistants IA ───────────────
const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g;
const PHONE = /(?:\+\d|\b0\d)[\d\s().-]{7,}\d/g;
/** Le texte contient-il un courriel ou un numéro de téléphone ? */
export const hasContact = (value) => { const t = String(value ?? ""); return new RegExp(EMAIL.source).test(t) || new RegExp(PHONE.source).test(t); };
/** Le même texte sans courriel ni numéro de téléphone (remplacés par « … »). */
export const maskContact = (value) => String(value ?? "").replace(EMAIL, "…").replace(PHONE, "…");

// ── L'identité et les coordonnées de la personne (une seule fiche) ───────────────────────

/** Où une coordonnée apparaît : sur la page et dans le PDF, sur la page seulement, ou nulle part (le départ : jamais écrite dans le code de la page). */
export const STATES = ["both", "page", "hidden"];
export const stateOf = (value) => (STATES.includes(value) ? value : "hidden");

const EMAIL_OK = /^[^\s@<>()"',;:\\?#&=%]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;   // no query (« ?subject= »): the mailto link carries the address only
/** Un courriel complet (un seul, sans espace ni guillemet) ; sinon chaîne vide. */
export function emailOf(value) {
  const text = clean(value, LIMITS.email + 1);
  return text.length <= LIMITS.email && EMAIL_OK.test(text) ? text : "";
}
/** Un numéro de téléphone : chiffres, espaces, « + ( ) . - », de 6 à 15 chiffres ; sinon chaîne vide. */
export function phoneOf(value) {
  const text = clean(value, LIMITS.phone + 1);
  const digits = text.replace(/\D/g, "");
  return text.length <= LIMITS.phone && /^[+\d][\d\s().-]*$/.test(text) && digits.length >= 6 && digits.length <= 15 ? text : "";
}
/** L'adresse `tel:` d'un numéro déjà validé. */
export const phoneHref = (phone) => `tel:${phone.startsWith("+") ? "+" : ""}${phone.replace(/\D/g, "")}`;

/** Un texte écrit en références de caractères (&#x63;…) : le navigateur le lit comme avant, un programme qui cherche « …@… » dans le code de la page ne le trouve pas. */
export const encodeChars = (value) => Array.from(String(value ?? ""), (c) => `&#x${c.codePointAt(0).toString(16)};`).join("");
