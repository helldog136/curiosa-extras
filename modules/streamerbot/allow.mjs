// The allow list: the ONLY names of Streamer.bot actions the site may ask Streamer.bot to run. Nothing else ever leaves the site: no code, no free name.
//   - the owner's names, added on the page of this module (50 at most);
//   - the names of the "Run a Streamer.bot action" rewards of the Twitch bot (topic `streamerbot.actions`, optional): the owner created them there, the bot only publishes them.
// The topic is read at most every 30 s (15 s after a failure), in 1.5 s at most, and cleaned HERE as well (never trust another module's text).
const v = new URL(import.meta.url).search; // the module version is passed on to neighbour files (otherwise an update would keep the old code in cache)
const { actionName, nameKey } = await import(`./clean.mjs${v}`);

export const TOPIC = "streamerbot.actions";
export const FROM_BOT = { max: 50, ttlMs: 30_000, retryMs: 15_000, waitMs: 1500 };

const state = new Map();   // instance → { at, failAt, items } (memory only)
export const resetAllow = () => state.clear();
const of = (ctx) => { const k = ctx.instance.key; if (!state.has(k)) state.set(k, { at: 0, failAt: 0, items: [] }); return state.get(k); };

function within(p, ms, fallback) {
  let t;
  return Promise.race([Promise.resolve().then(() => p).catch(() => fallback), new Promise((r) => { t = setTimeout(() => r(fallback), ms); t.unref?.(); })]).finally(() => clearTimeout(t));
}

/** The names received from the Twitch bot, cleaned, without duplicates, 50 at most. */
export function cleanFromBot(raw) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(raw) ? raw : []) {
    if (out.length >= FROM_BOT.max) break;
    const n = actionName(x && typeof x === "object" ? x.name : "");
    if (!n.ok || seen.has(nameKey(n.text))) continue;
    seen.add(nameKey(n.text));
    out.push(n.text);
  }
  return out;
}

/** The names the Twitch bot publishes now (cached). Never throws. */
export async function fromBot(ctx, now = Date.now()) {
  const st = of(ctx);
  if (now - st.at < FROM_BOT.ttlMs || now - st.failAt < FROM_BOT.retryMs) return st.items;
  const raw = await within(ctx.api.topics?.collect?.(TOPIC, { limit: FROM_BOT.max }), FROM_BOT.waitMs, null);
  if (!Array.isArray(raw)) { st.failAt = now; return st.items; }
  st.items = cleanFromBot(raw);
  st.at = now;
  return st.items;
}

/** The whole list: [{ name, from: "owner" | "bot" }], the owner's first; a name in both lists is the owner's. */
export async function allowList(ctx, core, now = Date.now()) {
  const own = (core.allowed ?? []).map((a) => a?.name).filter((n) => typeof n === "string" && n);
  const seen = new Set(own.map(nameKey));
  const bot = (await fromBot(ctx, now)).filter((n) => !seen.has(nameKey(n)));
  return [...own.map((name) => ({ name, from: "owner" })), ...bot.map((name) => ({ name, from: "bot" }))];
}

/** The allowed name that matches `raw` (same name, case and accents ignored), written as it is in the list, or null. */
export async function allowedName(ctx, core, raw, now = Date.now()) {
  const n = actionName(raw);
  if (!n.ok) return null;
  const hit = (await allowList(ctx, core, now)).find((a) => nameKey(a.name) === nameKey(n.text));
  return hit ? hit.name : null;
}
