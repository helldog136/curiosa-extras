const v = new URL(import.meta.url).search; // la version du module se propage aux fichiers voisins (sinon l'ancien code resterait en cache après une mise à jour)
const { parseHosts } = await import(`./urlfetch.mjs${v}`);
const { memoryOf } = await import(`./state.mjs${v}`);
// Les réglages, lus avec prudence : la valeur d'un réglage n'est pas garantie (un nombre peut arriver en texte). Chacun est converti, borné, et retombe sur son défaut.
const int = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : def; };

/** Les caractères permis pour le préfixe : de la ponctuation, pas de lettre ni de chiffre, jamais « / », « . » ou « \ » (réservés par Twitch). 1 à 3 caractères. */
export function prefixOf(ctx) {
  const v = String(ctx.setting("prefix") ?? "").trim();
  return /^[^\p{L}\p{N}\s/.\\]{1,3}$/u.test(v) ? v : "!";
}
export const validPrefix = (v) => /^[^\p{L}\p{N}\s/.\\]{1,3}$/u.test(String(v ?? "").trim());

/** Les noms de bots connus (en plus de ceux que l'on ajoute) : leurs messages ne déclenchent jamais de commande. */
export const KNOWN_BOTS = ["nightbot", "streamelements", "streamlabs", "moobot", "fossabot", "wizebot", "soundalerts", "commanderroot", "sery_bot", "streamlootsbot", "pretzelrocks", "lurxx", "tangiabot"];

const zones = new Map();   // time zone name → valid? (building an Intl.DateTimeFormat is costly: each name is checked once)
const validZone = (tz) => { let ok = zones.get(tz); if (ok === undefined) { try { new Intl.DateTimeFormat("en", { timeZone: tz }); ok = true; } catch { ok = false; } if (zones.size > 50) zones.clear(); zones.set(tz, ok); } return ok; };

/**
 * Fixed values (1.28.0). Up to 1.27.0 these were advanced settings; they are now `legacySettings`: never shown, never rewritten nor cleared, but a value saved by an
 * older version is still read (`readSettings`) and wins, within the same bounds as before. The guards stay: the age limit of a message from Twitch (anti-replay),
 * the cap of answers per 30 s, the cap of automatic answers (words) per minute, the default waits of a command (each command can still have its own).
 * `toleranceMinutes` is fixed at its maximum (10): a lower saved value (a stricter guard) is still applied.
 */
export const FIXED = Object.freeze({ cooldownGlobal: 20, cooldownUser: 60, maxPer30s: 12, wordsPerMinute: 6, toleranceMinutes: 10 });
/** Each former setting: [field of `settingsOf`, min, max], the bounds of 1.27.0. */
const SAVED = { cooldownGlobal: ["cdGlobal", 0, 3600], cooldownUser: ["cdUser", 0, 3600], maxPer30s: ["maxPerWindow", 1, 18], wordsPerMinute: ["wordsPerMinute", 1, 30], toleranceMinutes: ["toleranceMin", 1, 10] };
export const LEGACY_KEYS = Object.keys(FIXED);
const FIXED_FIELDS = Object.fromEntries(LEGACY_KEYS.map((k) => [SAVED[k][0], FIXED[k]]));
/** A saved value is read again at most once a minute (they never change: no page writes them); the chat path does not query the database for each message. */
export const SAVED_MS = 60_000;

/**
 * The five values in force, as `settingsOf` fields: a value saved by an older version if there is one (bounded as before), else the fixed value.
 * Kept in the memory of the instance (`memoryOf`, cleared by `resetMemory`). Without `ctx.legacy` (older core) or if a read fails: the fixed values. Never throws.
 */
export async function limitsOf(ctx) {
  const m = memoryOf(ctx), now = Date.now();
  if (m.limits && now - m.limits.at < SAVED_MS) return m.limits.values;
  if (typeof ctx.legacy?.get !== "function") return { ...FIXED_FIELDS };
  try {
    const raw = await Promise.all(LEGACY_KEYS.map((k) => ctx.legacy.get(k)));
    const values = { ...FIXED_FIELDS };
    LEGACY_KEYS.forEach((k, i) => { const [field, min, max] = SAVED[k]; if (raw[i] !== null && raw[i] !== undefined && raw[i] !== "") values[field] = int(raw[i], min, max, FIXED[k]); });
    m.limits = { at: now, values };
    return values;
  } catch {
    return { ...FIXED_FIELDS };   // not kept: read again next time
  }
}

/** `settingsOf` with the five fixed values read first (a value saved by an older version wins). Use it wherever an answer can go out or a message from Twitch is checked. */
export async function readSettings(ctx) {
  const limits = await limitsOf(ctx);
  return { ...settingsOf(ctx), ...limits };
}

export function settingsOf(ctx) {
  const extra = String(ctx.setting("ignoredBots") ?? "").toLowerCase().split(/[\s,;]+/).map((s) => s.replace(/^@/, "")).filter((s) => /^[a-z0-9_]{2,25}$/.test(s));
  const tz = String(ctx.setting("timezone") ?? "").trim();
  let timeZone = "UTC";
  if (tz && validZone(tz)) timeZone = tz;   // unknown time zone: UTC
  return {
    prefix: prefixOf(ctx),
    replyAs: ctx.setting("replyAs") === "bot" ? "bot" : "own",
    channel: String(ctx.setting("channel") ?? "").trim().slice(0, 200),   // l'id d'une instance de Ma Chaîne Twitch (ou un pseudo tapé avant le choix) : voir channel.mjs
    // (1.28.0) fixed values; the ones read last (`limitsOf`) when this instance already read them, a value saved by an older version included. Read them first with `readSettings`.
    ...FIXED_FIELDS, ...(memoryOf(ctx).limits?.values ?? {}),   // cdGlobal, cdUser, maxPerWindow, wordsPerMinute (the safety valve of the automatic answers), toleranceMin
    // Récompenses (points de chaîne) : message de remboursement dans le chat, modérateurs désignés pour !stop, attente maximale d'un résultat, clés d'action ajoutées à la main
    rewardsNotice: ctx.setting("rewardsNotice") === true,
    stopMods: new Set(String(ctx.setting("stopMods") ?? "").toLowerCase().split(/[\s,;]+/).map((x) => x.replace(/^@/, "")).filter((x) => /^[a-z0-9_]{2,25}$/.test(x)).slice(0, 20)),
    rewardWaitSec: int(ctx.setting("rewardWaitSeconds"), 30, 600, 120),
    extraActions: String(ctx.setting("extraActions") ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean).slice(0, 20),   // ancien réglage : toujours lu (voir actions.mjs)
    showKeys: ctx.setting("showKeys") === true,   // mode avancé : montrer et pouvoir écrire la clé technique des actions
    chatShare: ctx.setting("chatShare") === true,   // (1.26.0) the chat is readable by other modules (off until the person wants it: nothing is subscribed, nothing is kept)
    sponsorPromo: ctx.setting("sponsorPromo") === true,   // (1.26.0) tell the sponsors overlay when a partner's command is posted (off by default)
    chatManage: ctx.setting("chatManage") === true,   // !addcom, !editcom, !delcom, !commands pour l'équipe de modération (éteint tant que la personne ne l'a pas voulu)
    fetchHosts: parseHosts(ctx.setting("fetchHosts")).hosts,   // sites que {urlfetch} peut interroger (vide = éteint)
    bots: new Set([...KNOWN_BOTS, ...extra]),
    timeZone,
  };
}
