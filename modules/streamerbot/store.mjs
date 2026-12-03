// The memory of the module: four bounded documents, read and written one operation after the other (never two writes at the same time for one instance).
//
//   sbCore     the state: cut switch, paired Streamer.bot (HASH of its token only), pending pairing code, cursor, last sign of life, last live seen,
//              the event address (HASH only), the allowed action names, the last signals received, the actions Streamer.bot said it does not know (20 at most)
//   sbQueue    the actions waiting for Streamer.bot (50 at most)
//   sbResults  what happened to the actions (done, refused, expired…) for the modules that asked for them (50 at most, 24 h)
//   sbLog      the log for the owner (100 lines at most, 7 days; the page shows 50)
//
// Nothing runs in the background: expiry and purge happen WHEN READING (`transact` does them before each operation). Same shape as the Home Assistant connector.
import { randomBytes } from "node:crypto";

export const LIMITS = { queue: 50, log: 100, logMs: 7 * 24 * 3600_000, results: 50, resultsMs: 24 * 3600_000, deliveries: 3, unmapped: 20, allowed: 50, signals: 20 };
export const COLLECTIONS = { core: "sbCore", queue: "sbQueue", results: "sbResults", log: "sbLog" };

const DEFAULTS = {
  core: () => ({ enabled: true, stoppedAt: null, stoppedBy: null, seq: 0, paired: null, pending: null, lastSeenAt: 0, lastLiveAt: 0, eventHash: null, eventAt: 0, allowed: [], signals: [], unmapped: [] }),
  queue: () => ({ items: [] }),
  results: () => ({ items: [] }),
  log: () => ({ lines: [] }),
};
const rec = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const normalize = (name, data) => {
  const d = { ...DEFAULTS[name](), ...rec(data) };
  for (const k of ["items", "lines", "allowed", "signals", "unmapped"]) if (k in DEFAULTS[name]() && !Array.isArray(d[k])) d[k] = [];
  return d;
};

/* ───────────── One operation after the other ───────────── */

const chains = new Map();
/** Runs `fn` once the previous operations of the same instance are over. An error of one operation does not block the next one. */
export function serial(ctx, fn) {
  const k = ctx.instance.key;
  const run = (chains.get(k) ?? Promise.resolve()).catch(() => {}).then(fn);
  chains.set(k, run);
  return run;
}

const first = async (ctx, name) => (await ctx.api.store.list(COLLECTIONS[name], { limit: 1 }))[0] ?? null;

/** Read-only view of a document (no purge): to check the token at each poll without waiting for the writes in progress. */
export async function peek(ctx, name) {
  const r = await first(ctx, name);
  return normalize(name, r?.data);
}

/**
 * A transaction: `fn(db)` reads the documents on demand (`await db.core()`, `db.queue()`, `db.results()`, `db.log()`) and changes them in place; the changed ones are written
 * at the end. Before `fn`, the expired actions are closed and old lines purged. If `fn` throws, nothing is written.
 */
export function transact(ctx, fn, { now = Date.now(), sweep = true } = {}) {
  return serial(ctx, async () => {
    const docs = new Map();
    const load = async (name) => {
      if (!docs.has(name)) {
        const r = await first(ctx, name);
        const data = normalize(name, r?.data);
        docs.set(name, { id: r?.id ?? null, data, before: JSON.stringify(data) });
      }
      return docs.get(name).data;
    };
    const db = { now, events: [], core: () => load("core"), queue: () => load("queue"), results: () => load("results"), log: () => load("log") };
    if (sweep) await closeExpired(db);
    const out = await fn(db);
    for (const [name, d] of docs) {
      if (JSON.stringify(d.data) === d.before) continue;
      if (d.id) await ctx.api.store.update(d.id, d.data); else await ctx.api.store.add(COLLECTIONS[name], d.data);
    }
    // Core history: written AFTER the documents (nothing if the transaction fails); `write` never throws. 5 lines at most per operation, never a username nor a message.
    for (const e of db.events.slice(0, 5)) await ctx.api.log?.write(e);
    return out;
  });
}

/** Keeps a line for the core history (written at the end of the transaction). */
export function noteEvent(db, action, data, level) {
  db.events.push({ action, ...(data ? { data } : {}), ...(level ? { level } : {}) });
}

/* ───────────── Log ───────────── */

export async function addLog(db, line) {
  const log = await db.log();
  const entry = { at: db.now, ...line };
  log.lines.unshift(entry);
  pruneLog(log, db.now);
  return entry;
}
function pruneLog(log, now) {
  log.lines = log.lines.filter((l) => l && now - (l.at ?? 0) < LIMITS.logMs).slice(0, LIMITS.log);
}
export async function updateLog(db, id, patch) {
  const log = await db.log();
  const line = log.lines.find((l) => l.id === id);
  if (line) Object.assign(line, patch);
  return line ?? null;
}

/* ───────────── Results ───────────── */

export async function addResult(db, item) {
  const results = await db.results();
  results.items.unshift({ at: db.now, ...item });
  results.items = results.items.filter((r) => db.now - (r.at ?? 0) < LIMITS.resultsMs).slice(0, LIMITS.results);
}

/* ───────────── Expiry when reading ───────────── */

/** Closes the actions whose delay is over: they leave the queue, the module that asked learns it (`expired`) and the log says it. */
export async function closeExpired(db) {
  const log = await db.log();
  pruneLog(log, db.now);
  const queue = await db.queue();
  if (!queue.items.some((a) => a.expiresAt <= db.now)) return 0;
  const keep = [], gone = [];
  for (const a of queue.items) (a.expiresAt <= db.now ? gone : keep).push(a);
  queue.items = keep;
  for (const a of gone) {
    await addResult(db, { id: a.id, ref: a.ref ?? null, status: "expired", code: "expired" });
    if (!a.test) noteEvent(db, "action.expired", { action: a.name }, "warn");
    await updateLog(db, a.id, { status: "expired", code: "expired", doneAt: a.expiresAt });
  }
  return gone.length;
}

export const newId = () => randomBytes(8).toString("hex");

/** Streamer.bot answered "no action with that name": the name waits to be created there (20 at most, the latest first). */
export function noteUnmapped(core, name, at) {
  core.unmapped = [{ name, at }, ...core.unmapped.filter((u) => u && u.name !== name)].slice(0, LIMITS.unmapped);
}
export function dropUnmapped(core, name) {
  if (core.unmapped.some((u) => u && u.name === name)) core.unmapped = core.unmapped.filter((u) => u && u.name !== name);
}
