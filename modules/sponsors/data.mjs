// Sponsors 1.4.0: the premium level of a sponsor card. One row per card (collection "cards", `entryId` = the id of the card): `tier` ("premium", absent otherwise),
// `hook` (45 characters), `command` and `share` (whole percent, 0 to 100, meaningful only on a premium card that is PUBLISHED). Nothing of this is a `fieldSchema`
// field of the content module: those fields would be printed on the public page. THE RULE: the shares of the published premium cards always add up to 100;
// a draft or an unpublished card holds none and takes an equal part when it is published.
export const HOOK_MAX = 45;
export const COLLECTION = "cards";
export const TAKEOVER = "takeover";
const LIST_MAX = 1000;

/** Error readable by the MCP agent (other errors are masked: never an internal detail). */
export const fail = (message) => Object.assign(new Error(message), { expose: true });

/** `ctx.can` does not exist on an old core (and stays false outside the administration): its absence counts as a refusal. */
export const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
export const PREMIUM_RIGHT = "premium.edit";

/** The hook: one line, 45 characters at most. `{ value }` or `{ error }` (the key of the message; nothing is cut silently). */
export function cleanHook(raw) {
  const value = String(raw ?? "").replace(/\s+/g, " ").trim();
  return value.length > HOOK_MAX ? { error: "hookTooLong" } : { value };
}
/** The command: "!word" (letters, digits, underscore; the "!" is added when missing). Empty is valid (the bot's own command is used). */
export function cleanCommand(raw) {
  let value = String(raw ?? "").trim();
  if (!value) return { value: "" };
  if (!value.startsWith("!")) value = `!${value}`;
  return /^![\p{L}\p{N}_]{1,30}$/u.test(value) ? { value } : { error: "commandInvalid" };
}

/** Spreads a whole `total` over `weights` in proportion, in whole numbers, by the largest remainder; all weights at 0: equal parts. Always adds up to `total`. */
export function spreadTotal(total, weights) {
  const n = weights.length;
  if (!n) return [];
  const w = weights.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (sum > 0 ? (total * x) / sum : total / n));
  const base = raw.map(Math.floor);
  const left = total - base.reduce((a, b) => a + b, 0);
  raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f || a.i - b.i).slice(0, left).forEach((o) => { base[o.i] += 1; });
  return base;
}

/** Moves one share to `value` and spreads the rest over the others in proportion (all others at 0: equal parts). Returns a new split. */
export function moveShare(split, id, value) {
  const others = Object.keys(split).filter((k) => k !== id);
  if (!others.length) return { [id]: 100 };
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const parts = spreadTotal(100 - v, others.map((k) => split[k]));
  return { [id]: v, ...Object.fromEntries(others.map((k, i) => [k, parts[i]])) };
}

// ── Reads ──────────────────────────────────────────────────────────────────────────────────────
/** The rows of the cards, `{ id, data }` (`id` = the row, `data.entryId` = the card). */
export async function rows(ctx) {
  return (await ctx.api.store.list(COLLECTION, { limit: LIST_MAX })).filter((r) => typeof r.data?.entryId === "string");
}
/** The published cards of this instance (a draft is never visible to a module). */
export async function published(ctx) {
  return (await ctx.api.entries.list({ limit: 200 })).filter((e) => e && typeof e.id === "string");
}
export const isPremium = (row) => row?.data?.tier === "premium";

/** The cards that count in the split: premium AND published. */
export const counted = (rowList, pubIds) => rowList.filter((r) => isPremium(r) && pubIds.has(r.data.entryId));

/** The split of the published premium cards, `{ <entryId>: whole percent }`, always adding up to 100 (empty when none). Pure read: nothing is written. */
export function premiumSplit(ctx, rowList, pubIds) {
  const premium = counted(rowList, pubIds);
  if (!premium.length) return {};
  const known = Object.fromEntries(premium.filter((r) => Number.isInteger(r.data.share) && r.data.share >= 0 && r.data.share <= 100).map((r) => [r.data.entryId, r.data.share]));
  return ctx.api.shares.normalize(premium.map((r) => r.data.entryId), JSON.stringify(known));
}

// ── Writes (one at a time: a switch, a window, a tool and the task can arrive together) ────────
let chain = Promise.resolve();
const serial = (fn) => { const run = chain.then(() => fn()); chain = run.then(() => {}, () => {}); return run; };

/** Writes `data` on the row of a card (created when missing); a row that holds nothing any more is removed. */
async function put(ctx, rowList, entryId, data) {
  const row = rowList.find((r) => r.data.entryId === entryId);
  const empty = !data.tier && !data.hook && !data.command && data.share === undefined;
  if (empty) { if (row) { await ctx.api.store.remove(row.id); rowList.splice(rowList.indexOf(row), 1); } return; }
  const clean = { entryId, ...Object.fromEntries(Object.entries(data).filter(([k, v]) => k !== "entryId" && v !== undefined && v !== "")) };
  if (row) { await ctx.api.store.update(row.id, clean); row.data = clean; }
  else { const id = await ctx.api.store.add(COLLECTION, clean); rowList.push({ id, data: clean }); }
}

/** Writes `split` on the published premium cards and removes any share from the others; only the rows that change are written. */
async function writeSplit(ctx, rowList, split) {
  for (const r of [...rowList]) {
    const want = r.data.entryId in split ? split[r.data.entryId] : undefined;
    if (r.data.share === want) continue;
    const { share: _old, ...rest } = r.data;
    await put(ctx, rowList, r.data.entryId, want === undefined ? rest : { ...rest, share: want });
  }
}
async function rebalanceNow(ctx) {
  const [rowList, pub] = [await rows(ctx), await published(ctx)];
  const split = premiumSplit(ctx, rowList, new Set(pub.map((e) => e.id)));
  await writeSplit(ctx, rowList, split);
  return split;
}
/** Brings the shares back to 100 on the published premium cards (after an unpublication or a deletion, for example). Returns the split. */
export const rebalance = (ctx) => serial(() => rebalanceNow(ctx));

/** Is this id a card this module may set? A published card, or one that already has a row (a draft set from the editor). Never a made-up id. */
export async function knownCard(ctx, id) {
  if (typeof id !== "string" || !id || id.length > 80) return false;
  if ((await rows(ctx)).some((r) => r.data.entryId === id)) return true;
  return (await published(ctx)).some((e) => e.id === id);
}

/**
 * Turns a card premium or not, then re-balances: a new premium card arrives at its equal part and the others give in proportion; one that leaves gives its part back.
 * `hook` and `command` (already cleaned; `undefined` = unchanged, "" = removed) and `share` are written in the same step. A draft can be premium: it takes its part once published.
 * Returns `{ split }`.
 */
export function setPremium(ctx, entryId, premium, { hook, command, share } = {}) {
  return serial(async () => {
    const rowList = await rows(ctx);
    const row = rowList.find((r) => r.data.entryId === entryId);
    const next = { ...(row?.data ?? {}), entryId };
    if (premium) next.tier = "premium"; else { delete next.tier; delete next.share; }
    for (const [k, v] of [["hook", hook], ["command", command]]) if (v !== undefined) { if (v) next[k] = v; else delete next[k]; }
    await put(ctx, rowList, entryId, next);
    let split = await rebalanceNow(ctx);
    if (premium && share !== undefined && entryId in split) {
      split = moveShare(split, entryId, share);
      await writeSplit(ctx, await rows(ctx), split);
    }
    return { split };
  });
}

/** Saves what the "On screen" window sends: the hook and the command of one card, and (when the premium cards are shared) the split posted by the shares field. */
export function saveOnScreen(ctx, entryId, { hook, command, split }) {
  return serial(async () => {
    const rowList = await rows(ctx);
    const row = rowList.find((r) => r.data.entryId === entryId);
    const next = { ...(row?.data ?? {}), entryId };
    for (const [k, v] of [["hook", hook], ["command", command]]) { if (v) next[k] = v; else delete next[k]; }
    await put(ctx, rowList, entryId, next);
    if (split !== undefined && row && isPremium(row)) {
      const [list, pub] = [await rows(ctx), await published(ctx)];
      const ids = counted(list, new Set(pub.map((e) => e.id))).map((r) => r.data.entryId);
      await writeSplit(ctx, list, ctx.api.shares.normalize(ids, split));
    }
  });
}

// ── Takeover of the premium partners of the Partnerships module ────────────────────────────────
// Until this version the premium level lived on the partner files. A premium partner is taken over ONCE, onto the sponsor card that stands for it: the card that links to it
// (`fields.partner`), else the only card whose title is the partner's name (exact, case, accents and spaces ignored). Several candidates, none, or a card claimed by two partners:
// nothing is copied and the partner is reported in the admin. A card that already has a row is never overwritten.
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * What the takeover would do: `{ copy: [{ partner, entry }], pending: [partner] }`. Pure. `done` = ids of the partners already taken over.
 * `entries` = the published cards of THIS instance; `all` = the published cards of EVERY sponsors instance of the site (`{ id, name, partner }`, own cards included):
 * the match must be unique on the whole site, so two instances that hold a card of the same name never both take the partner over. Only the instance that owns the matched card copies it;
 * a partner matched to a card of another instance is neither copied nor reported here (that instance does it).
 */
export function planTakeover(partners, entries, done, all) {
  const own = new Set(entries.map((e) => e.id));
  const cards = new Map(entries.map((e) => [e.id, { id: e.id, name: e.title, partner: e.fields?.partner }]));
  for (const c of Array.isArray(all) ? all : []) if (c && typeof c.id === "string" && !cards.has(c.id)) cards.set(c.id, { id: c.id, name: c.name, partner: c.partner });
  const pool = [...cards.values()];
  const todo = partners.filter((p) => p && p.tier === "premium" && typeof p.id === "string" && !done.has(p.id));
  const match = new Map();
  for (const p of todo) {
    const byLink = pool.filter((c) => c.partner === p.id);
    const name = fold(p.title);
    const found = byLink.length ? byLink : name ? pool.filter((c) => fold(c.name) === name) : [];
    match.set(p.id, found.length === 1 ? found[0] : null);
  }
  const claims = new Map();
  for (const c of match.values()) if (c) claims.set(c.id, (claims.get(c.id) ?? 0) + 1);
  const copy = [], pending = [];
  for (const p of todo) {
    const c = match.get(p.id);
    if (!c || claims.get(c.id) !== 1) pending.push(p);
    else if (own.has(c.id)) copy.push({ partner: p, entry: entries.find((e) => e.id === c.id) });
  }
  return { copy, pending };
}

const partnersOf = async (ctx) => {
  try { return await ctx.api.topics.collect("partnership.partner", { limit: 200 }); } catch { return []; }
};
/** The published cards of every sponsors instance (the topic of the cards), for the unique match across instances. Never throws. */
const allCards = async (ctx) => { try { return await ctx.api.topics.collect("sponsor.card", { limit: 500 }); } catch { return []; } };
export async function takenOver(ctx) {
  return new Set((await ctx.api.store.list(TAKEOVER, { limit: LIST_MAX })).map((r) => r.data?.partnerId).filter((x) => typeof x === "string"));
}
/** The ids of the cards a premium partner was taken over onto (the takeover is done for them, whatever their level is now). */
export async function takenCards(ctx) {
  return new Set((await ctx.api.store.list(TAKEOVER, { limit: LIST_MAX })).map((r) => r.data?.entryId).filter((x) => typeof x === "string"));
}
/** The premium partners nobody could be matched to a card for, for the admin. Pure read. */
export async function pendingPartners(ctx) {
  const [partners, pub, done, all] = await Promise.all([partnersOf(ctx), published(ctx), takenOver(ctx), allCards(ctx)]);
  return planTakeover(partners, pub, done, all).pending;
}

/** Runs the takeover (idempotent: a partner already taken over is skipped, an existing row is kept) and brings the shares back to 100. */
export function takeOver(ctx) {
  return serial(async () => {
    const [partners, pub, done, all] = await Promise.all([partnersOf(ctx), published(ctx), takenOver(ctx), allCards(ctx)]);
    const { copy, pending } = planTakeover(partners, pub, done, all);
    const rowList = await rows(ctx);
    for (const { partner, entry } of copy) {
      if (!rowList.some((r) => r.data.entryId === entry.id)) {
        const hook = cleanHook(partner.hook), command = cleanCommand(partner.command);
        await put(ctx, rowList, entry.id, {
          tier: "premium",
          ...(hook.value ? { hook: hook.value } : {}), ...(command.value ? { command: command.value } : {}),
          ...(Number.isInteger(partner.share) && partner.share >= 0 && partner.share <= 100 ? { share: partner.share } : {}),
        });
      }
      await ctx.api.store.add(TAKEOVER, { partnerId: partner.id, entryId: entry.id });
    }
    await rebalanceNow(ctx);
    return { copied: copy.length, pending: pending.length };
  });
}
