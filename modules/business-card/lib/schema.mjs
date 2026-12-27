// The recipe of a business card (what the studio draws from) and the row that keeps it.
// STRICT: unknown keys are refused at every level, every choice is a closed list, texts are at most 80 characters, and a whole row is at most 4096 bytes.
// The browser never decides anything here: the studio sends a recipe, the server re-reads it with parseRecipe() and keeps nothing else.
import { randomBytes } from "node:crypto";

export const LIMITS = Object.freeze({
  text: 80,              // characters per text field
  card: 4096,            // bytes of one stored row
  recipeBody: 8 * 1024,  // bytes of the request that carries a recipe
  imageBody: 1_600_000,  // bytes of the request that carries a PNG (the PNG itself is checked at 1.5 MB by validatePng)
  perPerson: 20,         // cards per person
  perSite: 300,          // cards per site
  siteBytes: 300_000_000 // bytes of images for the whole site: THIS counter is the one that counts
});

/** The closed lists. scripts/studio.js offers the same choices; tests/business-card-module.test.mjs compares both. */
export const ENUMS = Object.freeze({
  template: ["classic", "centered", "band", "poster"],
  size: ["s", "m", "l"],
  font: ["heading", "text", "system"],
  pos: ["auto", "tl", "tr", "bl", "br"],            // "auto": the corner the layout itself has chosen (new in 1.1.0)
  back: ["plain", "gradient", "band", "site"],      // "site": the look of the site behind a veil (new in 1.1.0)
  theme: ["site", "ivory", "ink", "sage", "ocean", "plum", "white", "graphite", "rose", "custom"], // new in 1.1.0 (the colours stay in `colors`)
  pair: ["site", "editorial", "clean", "poster"],   // the font pairing, new in 1.1.0
  sides: ["front", "both"],
  format: ["pdf", "png"]
});

const HEX = /^#[0-9a-fA-F]{6}$/;
const BAD_CHARS = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** The recipe a new card starts from: a good-looking card without touching anything. The studio takes the colours and the fonts of the site ("site" theme and pairing);
 *  the colours written here are those of the first ready-made theme, kept for the day the site gives none. */
export function defaultRecipe({ name = "", phrase = "" } = {}) {
  return {
    v: 1, name, role: "", sub: "", phrase,
    template: "classic",
    colors: { bg: "#f6f1e7", fg: "#1d1b18", accent: "#a8481f" },
    fonts: { title: "heading", text: "text", size: "m", pair: "site" },
    logo: { show: true, size: "s", pos: "auto" },
    back: "plain",
    qr: { on: true, pos: "auto" },
    print: { sides: "front", bleed: true, format: "pdf" },
    theme: "site"
  };
}

/** What an older version wrote has no `theme`, no `fonts.pair`; what it means is told by this table (the studio fills the blanks the same way). */
export const ABSENT = Object.freeze({ theme: "custom", pair: "site" });

const text = (v) => {
  if (typeof v !== "string") return "type";
  const s = v.trim();
  if (Array.from(s).length > LIMITS.text) return "long";
  if (BAD_CHARS.test(s)) return "chars";
  return null;
};
const oneOf = (list) => (v) => (list.includes(v) ? null : typeof v === "string" ? "enum" : "type");
const hex = (v) => (typeof v !== "string" ? "type" : HEX.test(v) ? null : "hex");
const bool = (v) => (typeof v === "boolean" ? null : "type");

/** A leaf that may be absent (a card kept by version 1.0 has none of the keys added by 1.1). */
const optional = (check) => Object.assign((v) => check(v), { optional: true });

// A tree of checks: a function for a leaf, an object for a level. Every key is required unless marked optional(), nothing else is allowed.
const SHAPE = {
  v: (v) => (v === 1 ? null : "version"),
  name: text, role: text, sub: text, phrase: text,
  template: oneOf(ENUMS.template),
  colors: { bg: hex, fg: hex, accent: hex },
  fonts: { title: oneOf(ENUMS.font), text: oneOf(ENUMS.font), size: oneOf(ENUMS.size), pair: optional(oneOf(ENUMS.pair)) },
  logo: { show: bool, size: oneOf(ENUMS.size), pos: oneOf(ENUMS.pos) },
  back: oneOf(ENUMS.back),
  qr: { on: bool, pos: oneOf(ENUMS.pos) },
  print: { sides: oneOf(ENUMS.sides), bleed: bool, format: oneOf(ENUMS.format) },
  theme: optional(oneOf(ENUMS.theme))
};

function walk(shape, raw, path, out) {
  if (!isObject(raw)) return { field: path || "recipe", code: "type" };
  for (const key of Object.keys(raw)) if (!Object.hasOwn(shape, key)) return { field: path ? `${path}.${key}` : key, code: "unknown" };
  for (const [key, rule] of Object.entries(shape)) {
    const at = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(raw, key)) { if (rule.optional) continue; return { field: at, code: "missing" }; }
    if (typeof rule === "function") {
      const code = rule(raw[key]);
      if (code) return { field: at, code };
      out[key] = typeof raw[key] === "string" && rule === text ? raw[key].trim() : typeof raw[key] === "string" && rule === hex ? raw[key].toLowerCase() : raw[key];
    } else {
      out[key] = {};
      const bad = walk(rule, raw[key], at, out[key]);
      if (bad) return bad;
    }
  }
  return null;
}

/** { ok: true, value } with a clean copy of the recipe, or { ok: false, field, code }. Never throws. */
export function parseRecipe(raw) {
  try {
    const value = {};
    const bad = walk(SHAPE, raw, "", value);
    return bad ? { ok: false, ...bad } : { ok: true, value };
  } catch {
    return { ok: false, field: "recipe", code: "type" };
  }
}

const RECIPE_KEYS = Object.keys(SHAPE);
const ROW_KEYS = ["owner", "status", "slug", "published", "createdAt", "updatedAt"];

/** The row of a card: the recipe plus who owns it and its state. A new card is a draft and not published; publishing (data.mjs) flips `published` and `status` together. */
export function makeCard({ owner, recipe, slug, now }) {
  return { ...recipe, owner, status: "draft", slug, published: false, createdAt: now, updatedAt: now };
}

/** The recipe part of a stored row. */
export const recipeOf = (card) => Object.fromEntries(RECIPE_KEYS.filter((k) => card[k] !== undefined).map((k) => [k, card[k]]));

/** True when `row` is a well-formed stored card (a row written by another version, or by hand, is not). */
export function isCard(row) {
  if (!isObject(row)) return false;
  const { owner, status, slug, published, createdAt, updatedAt, ...rest } = row;
  const extra = Object.keys(row).filter((k) => !RECIPE_KEYS.includes(k) && !ROW_KEYS.includes(k));
  return extra.length === 0 && typeof owner === "string" && owner !== "" && owner.length <= 100 && typeof published === "boolean" && status === (published ? "published" : "draft")
    && typeof slug === "string" && SLUG.test(slug) && Number.isFinite(createdAt) && Number.isFinite(updatedAt) && parseRecipe(rest).ok
    && cardBytes(row) <= LIMITS.card;
}

export const cardBytes = (row) => Buffer.byteLength(JSON.stringify(row));

// ───────── the readable address of a card: a name, then 6 letters and digits nobody can guess ─────────
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z2-9]{6}$/;
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"; // 32 signs, no l, o, 0, 1

/** "Camille Étoile" -> "camille-etoile" (24 characters at most, "card" when nothing is left). */
export function slugBase(name) {
  const s = String(name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/g, "");
  return s || "card";
}

/** A fresh address: readable part + 6 random signs (30 bits, from crypto.randomBytes). */
export function makeSlug(name) {
  const bytes = randomBytes(6);
  let tail = "";
  for (const b of bytes) tail += ALPHABET[b & 31];
  return `${slugBase(name)}-${tail}`;
}

export const isSlug = (v) => typeof v === "string" && v.length <= 40 && SLUG.test(v);
