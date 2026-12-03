// "Am I live?" The answer comes from the channel modules (optional services `twitch.live` AND `youtube.live`), never from a setting typed by hand.
// Rule: live is TRUE when ONE provider says live (Twitch OR YouTube). Without any source the module stays CLOSED (reason `not_live`): a manual
// "I am live" switch would be left on by mistake, and nothing must play outside a live. The only door open outside a live is the owner's test.
// Grace: after the end of a live, the door stays open GRACE_MS, counted from the last time the live was SEEN (`lastLiveAt`), without any timer.
// Saving: YouTube is asked only when Twitch does not say live; Streamer.bot's poll (every few seconds) never wakes YouTube when nothing waits.
// Same rule and same code as the Home Assistant connector (modules/home-assistant/live.mjs).

export const GRACE_MS = 5 * 60_000;
export const SERVICE = "twitch.live";
export const YOUTUBE_SERVICE = "youtube.live";
/** Milliseconds, in an object so that tests can shorten them. */
export const timing = { callMs: 2500, ttlMs: 10_000, unknownTtlMs: 3_000, youtubeOffTtlMs: 60_000, youtubeLiveTtlMs: 20_000, youtubeStaleMs: 10 * 60_000 };

const cache = new Map();   // "instance|source" → { until, value }
export const resetLive = () => cache.clear();

function within(p, ms, fallback) {
  let t;
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise((r) => { t = setTimeout(() => r(fallback), ms); })]).finally(() => clearTimeout(t));
}

/** One source: { state: "none" | "unknown" | "live" | "off" }. `none`: no module offers the service; `unknown`: no answer, error or "I do not know". */
async function ask(ctx, service, method, args, read) {
  try {
    if (typeof ctx.api.services?.callAll !== "function") return { state: "none" };
    const answers = await within(ctx.api.services.callAll(service, method, args), timing.callMs, null);
    if (!Array.isArray(answers)) return { state: "unknown" };
    if (answers.length === 0) return { state: "none" };
    const seen = answers.map((r) => (r?.ok && r.value && typeof r.value === "object" ? read(r.value) : "unknown"));
    if (seen.includes("live")) return { state: "live" };
    return { state: seen.includes("off") ? "off" : "unknown" };
  } catch { return { state: "unknown" }; }
}
const readTwitch = (v) => (v.known === true ? (v.live === true ? "live" : "off") : "unknown");
const readYoutube = (v) => (v.ok === true && typeof v.live === "boolean" ? (v.live ? "live" : "off") : "unknown");

async function cached(ctx, source, now, fetch, ttlOf, { passive = false } = {}) {
  const key = `${ctx.instance.key}|${source}`;
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.value;
  // Passive: no new network call, take the last answer (up to 10 minutes) if any, otherwise unknown ("skipped").
  if (passive) return hit && now - hit.at >= 0 && now - hit.at < timing.youtubeStaleMs ? hit.value : { state: "skipped" };
  const value = await fetch();
  cache.set(key, { until: now + ttlOf(value), at: now, value });
  if (cache.size > 400) for (const [k, c] of cache) if (c.until < now) cache.delete(k);
  return value;
}

/**
 * What the channels say: { source, live, known, twitch, youtube }. Never throws; each call is bounded by timing.callMs. Twitch first; YouTube only if Twitch does not say live.
 * `passive` (Streamer.bot's poll when nothing waits): YouTube is NOT called, its last answer (10 minutes at most) is reused.
 */
export async function liveNow(ctx, now = Date.now(), { passive = false } = {}) {
  const tw = await cached(ctx, "twitch", now, () => ask(ctx, SERVICE, "status", {}, readTwitch), (r) => (r.state === "unknown" ? timing.unknownTtlMs : timing.ttlMs));
  const yt = tw.state === "live"
    ? { state: "skipped" }
    : await cached(ctx, "youtube", now, () => ask(ctx, YOUTUBE_SERVICE, "current", {}, readYoutube), (r) => (r.state === "unknown" ? timing.unknownTtlMs : r.state === "live" ? timing.youtubeLiveTtlMs : timing.youtubeOffTtlMs), { passive });
  const states = [tw.state, yt.state];
  const live = states.includes("live");
  const known = live || states.includes("off");
  const installed = states.some((x) => x !== "none" && x !== "skipped") || tw.state === "live";
  let source;
  if (!installed) source = "none";
  else if (!known) source = "unknown";
  else {
    const who = (live ? [tw.state === "live" && "twitch", yt.state === "live" && "youtube"] : [tw.state === "off" && "twitch", yt.state === "off" && "youtube"]).filter(Boolean);
    source = who.length > 1 ? "both" : who[0];
  }
  return { source, live, known, twitch: tw.state, youtube: yt.state };
}

/** True when the door is open: live, or within the grace after the last live seen. */
export const isOpen = (live, lastLiveAt, now) => live.live === true || (lastLiveAt > 0 && now - lastLiveAt >= 0 && now - lastLiveAt < GRACE_MS);

/** To write into `lastLiveAt`: at most one write per minute during a live. */
export const shouldNoteLive = (live, lastLiveAt, now) => live.live === true && now - lastLiveAt >= 60_000;
