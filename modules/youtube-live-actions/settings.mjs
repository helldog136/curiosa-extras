// Les réglages, lus avec prudence : la valeur d'un réglage n'est pas garantie (un nombre peut arriver en texte). Chacun est converti, borné, et retombe sur son défaut.
const int = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : def; };

/**
 * Fixed values (1.5.0): `intervalSec`, `budgetPercent` and `maxAgeSec` were advanced settings up to 1.4.0. They are now `legacySettings`: never shown, never
 * rewritten, but a value saved by an older version is still read (`readSettings`) and wins, within these bounds; otherwise the default (`def`) applies.
 * The guards do not move: at most one chat read every N seconds, a share of YouTube's daily limit, and a donation older than N seconds is never replayed.
 */
export const BOUNDS = {
  intervalSec: { min: 5, max: 60, def: 15 },       // au plus une lecture du chat toutes les N secondes (YouTube peut demander plus lent : on obéit)
  budgetPercent: { min: 5, max: 90, def: 50 },     // part de la limite du jour de YouTube que ce module peut utiliser
  maxAgeSec: { min: 30, max: 600, def: 120 },      // un don plus ancien que cela (page ouverte en cours de direct) n'est pas rejoué
};
export const DEFAULT_THANKS = "Merci pour votre soutien !";
/** La limite du jour accordée par YouTube à une clé gratuite (unités). */
export const DAILY_UNITS = 10_000;

export const LEGACY_KEYS = Object.freeze(Object.keys(BOUNDS));
/** The values saved by an older version (`ctx.legacy`), or {} (nothing saved, an older core without `ctx.legacy`). Never throws. */
export async function storedOf(ctx) {
  const out = {};
  for (const k of LEGACY_KEYS) {
    try { const v = await ctx.legacy?.get(k); if (v !== null && v !== undefined && v !== "") out[k] = v; } catch { /* not declared: the fixed value */ }
  }
  return out;
}
/** The settings, with the values saved by an older version: what the engine, the page and the tools read. */
export const readSettings = async (ctx) => settingsOf(ctx, await storedOf(ctx));

/** `stored`: the values saved by an older version (see `storedOf`); a key that is missing or out of bounds gives the fixed value. */
export function settingsOf(ctx, stored = {}) {
  const thanks = String(ctx.setting("thanks") ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return {
    readChat: ctx.setting("readChat") !== false,
    modsStop: ctx.setting("modsStop") !== false,
    shareAlerts: ctx.setting("shareAlerts") !== false,
    readWithoutHouse: ctx.setting("readWithoutHouse") === true,
    ifRefused: ctx.setting("ifRefused") === "thanks" ? "thanks" : "silent",
    thanks: thanks || DEFAULT_THANKS,
    extraCurrencies: String(ctx.setting("extraCurrencies") ?? "").slice(0, 200),
    channel: String(ctx.setting("channel") ?? "").trim().slice(0, 200),
    intervalMs: int(stored.intervalSec, BOUNDS.intervalSec.min, BOUNDS.intervalSec.max, BOUNDS.intervalSec.def) * 1000,
    budgetPercent: int(stored.budgetPercent, BOUNDS.budgetPercent.min, BOUNDS.budgetPercent.max, BOUNDS.budgetPercent.def),
    maxAgeMs: int(stored.maxAgeSec, BOUNDS.maxAgeSec.min, BOUNDS.maxAgeSec.max, BOUNDS.maxAgeSec.def) * 1000,
  };
}
/** Unités de limite que le module peut dépenser aujourd'hui. */
export const budgetUnits = (s) => Math.round((DAILY_UNITS * s.budgetPercent) / 100);
