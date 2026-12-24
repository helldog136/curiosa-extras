// The next stream, announced while nobody is live. It comes from the OPTIONAL service `planning.next` (Stream schedule); this module never reads a calendar itself.
// A visitor sees the banner on every page, so the answer is kept 60 seconds per instance (one question at a time, shared), a visitor never waits more than 2.5 seconds,
// and nothing runs in the background. Without the Stream schedule module, `callAll` answers at once with no provider: nothing is kept, nothing is shown.
// Same "version" as this file (see index.mjs): a bare import would pick up the OLD source.mjs left in memory after an update.
const { askAll } = await import(new URL(`./source.mjs${new URL(import.meta.url).search}`, import.meta.url).href);

export const SERVICE = "planning.next";
/** Milliseconds, in an object so that tests can shorten them. */
export const timing = { keepMs: 60_000, waitMs: 2_500 };

const cache = new Map();     // instance key → { until, value }
const pending = new Map();   // instance key → the question in progress (shared)
export const resetNext = () => { cache.clear(); pending.clear(); };

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const validZone = (tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return typeof tz === "string" && tz.length > 0; } catch { return false; } };

/** The answers of the service → the next stream still to come, or null. A stream that has already started is never announced. Never throws. */
export function readNext(answers, now = Date.now()) {
  let best = null;
  for (const a of Array.isArray(answers) ? answers : []) {
    const n = a?.value?.ok === true ? a.value.next : null;
    if (!n || typeof n !== "object") continue;
    const start = typeof n.start === "string" ? new Date(n.start) : null;
    const title = clean(n.title, 100);
    if (!start || Number.isNaN(start.getTime()) || !title) continue;
    const allDay = n.allDay === true;
    // A whole-day stream stays announced during its own day: it starts at midnight of the display zone.
    if (allDay ? start.getTime() + 86_400_000 <= now : start.getTime() <= now) continue;
    const game = clean(n.game, 60);
    const next = { title, start, allDay, game, timeZone: validZone(n.timeZone) ? n.timeZone : "UTC" };
    if (!best || start < best.start) best = next;
  }
  return best;
}

async function ask(ctx) {
  try { return readNext(await askAll(ctx, "next", {}, SERVICE)); } catch { return null; }
}

/** The next stream to announce ({ title, start (Date), allDay, game, timeZone }) or null. Never throws, never waits more than `timing.waitMs`. */
export async function nextStream(ctx, now = Date.now()) {
  const key = ctx.instance?.key ?? "live-status";
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.value && (hit.value.allDay ? hit.value.start.getTime() + 86_400_000 > now : hit.value.start.getTime() > now) ? hit.value : null;
  let q = pending.get(key);
  if (!q) {
    q = ask(ctx).then((value) => {
      cache.set(key, { until: Date.now() + timing.keepMs, value });
      while (cache.size > 20) cache.delete(cache.keys().next().value);
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, q);
  }
  let t;
  const late = new Promise((r) => { t = setTimeout(() => r(null), timing.waitMs); });
  try { return await Promise.race([q, late]); } finally { clearTimeout(t); }
}

/** « jeudi 24 décembre, 20:00 UTC+1 » (« jeudi 24 décembre » for a whole-day stream): the language of the visitor, the display zone of the schedule, its name included. */
export function whenLabel(next, locale) {
  const o = { weekday: "long", day: "numeric", month: "long", timeZone: next.timeZone, ...(next.allDay ? {} : { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) };
  try { return new Intl.DateTimeFormat(locale || "en", o).format(next.start); } catch { return new Intl.DateTimeFormat("en", o).format(next.start); }
}
