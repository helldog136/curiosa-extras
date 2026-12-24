// Everything the module keeps, in the store of its instance. Five collections:
//   cards     one row per card, named by its address (slug): the recipe + owner + state (schema.mjs, 4096 bytes at most)
//   images    one row per card, SEPARATE from the card: { cardId, draft: { front, back? }, published, bytes, updatedAt }; the PNG files are kept as base64 text
//   counters  one row "site": { cards, bytes }. The byte counter is the one that counts for the quota of the site (300 MB); it moves atomically (compare-and-set)
//   tokens    the keys of the studio, named by the SHA-256 of the key: the key itself is never kept
//   tickets   the one-time hand-over from the administration page to the studio link (60 seconds)
// A save of the studio writes `draft` only. `published` is copied as it was read and never changed here: there is no publication in this first version.
import { createHash, randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { LIMITS, isCard, makeCard, makeSlug, cardBytes } = await import(`./schema.mjs${v}`);

export const MINUTE = 60_000;
export const TOKEN_TTL = 30 * MINUTE;  // a studio key lives 30 minutes
export const TOKEN_SAVES = 10;         // 10 saves at most per key
export const TOKEN_IMAGES = 20;        // and 20 pictures (a front and a back for each save, with some room)
export const TICKET_TTL = MINUTE;
const PER_PERSON_TOKENS = 5;

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const rows = (ctx, collection) => ctx.api.store.list(collection, { limit: 10_000 });
const b64Bytes = (b64) => (typeof b64 === "string" ? Buffer.from(b64, "base64").length : 0);

// ───────── counters (compare-and-set, never read-then-write) ─────────

const COUNTER = "site";
async function counterRow(ctx) {
  await ctx.api.store.addIfAbsent("counters", COUNTER, { cards: 0, bytes: 0 });
  return ctx.api.store.getWithVersion("counters", COUNTER);
}

/** Moves the counters by `delta` ({ cards?, bytes? }). A move up is refused above the site limits ({ ok: false, reason }); a move down always works and never goes below 0. */
export async function adjust(ctx, delta, caps = { cards: LIMITS.perSite, bytes: LIMITS.siteBytes }) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const cur = await counterRow(ctx);
    const next = { cards: Math.max(0, cur.value.cards + (delta.cards ?? 0)), bytes: Math.max(0, cur.value.bytes + (delta.bytes ?? 0)) };
    if ((delta.cards ?? 0) > 0 && next.cards > caps.cards) return { ok: false, reason: "site-cards" };
    if ((delta.bytes ?? 0) > 0 && next.bytes > caps.bytes) return { ok: false, reason: "site-bytes" };
    const res = await ctx.api.store.updateIf("counters", COUNTER, cur.version, next);
    if (res.ok) return { ok: true, counters: next };
  }
  return { ok: false, reason: "busy" };
}

export async function readCounters(ctx) { return (await counterRow(ctx)).value; }

// ───────── cards ─────────

/** Every well-formed card: [{ rowId, card }]. A row that is not a card (another version, a hand edit) is left out. */
export async function listCards(ctx) {
  return (await rows(ctx, "cards")).filter((r) => isCard(r.data)).map((r) => ({ rowId: r.id, card: r.data }));
}

export async function getCard(ctx, id) {
  if (typeof id !== "string" || id.length > 40) return null;
  const r = await ctx.api.store.getWithVersion("cards", id);
  return r && isCard(r.value) ? { card: r.value, version: r.version } : null;
}

/** Creates a card for `owner`. { ok: true, card } or { ok: false, reason: "person-limit" | "site-cards" | "busy" }. */
export async function createCard(ctx, { owner, recipe, now = Date.now() }) {
  const mine = (await listCards(ctx)).filter((c) => c.card.owner === owner).length;
  if (mine >= LIMITS.perPerson) return { ok: false, reason: "person-limit" };
  const reserved = await adjust(ctx, { cards: 1 });
  if (!reserved.ok) return reserved;
  for (let i = 0; i < 6; i++) {
    const card = makeCard({ owner, recipe, slug: makeSlug(recipe.name), now });
    if (cardBytes(card) > LIMITS.card) break;
    if (await ctx.api.store.addIfAbsent("cards", card.slug, card)) return { ok: true, card };
  }
  await adjust(ctx, { cards: -1 });
  return { ok: false, reason: "busy" };
}

/** Writes the recipe of a card (and nothing else of it): compare-and-set, owner / address / state are copied from what was read. */
export async function saveRecipe(ctx, id, recipe, now = Date.now()) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await getCard(ctx, id);
    if (!cur) return { ok: false, reason: "gone" };
    const { owner, status, slug, published, createdAt } = cur.card;
    const next = { ...recipe, owner, status, slug, published, createdAt, updatedAt: now };
    if (!isCard(next)) return { ok: false, reason: "invalid" };
    const res = await ctx.api.store.updateIf("cards", id, cur.version, next);
    if (res.ok) return { ok: true, card: next };
    if (res.reason === "not-found") return { ok: false, reason: "gone" };
  }
  return { ok: false, reason: "busy" };
}

/** Removes a card, its pictures and what they weigh on the counters. */
export async function removeCard(ctx, id) {
  const card = (await listCards(ctx)).find((c) => c.card.slug === id);
  if (!card) return { ok: false, reason: "gone" };
  const img = (await rows(ctx, "images")).find((r) => r.data?.cardId === id);
  await ctx.api.store.remove(card.rowId);
  if (img) await ctx.api.store.remove(img.id);
  await adjust(ctx, { cards: -1, bytes: -(Number(img?.data?.bytes) || 0) });
  return { ok: true };
}

// ───────── pictures ─────────

export async function getImages(ctx, id) {
  const r = await ctx.api.store.getWithVersion("images", id);
  return r ? { row: r.value, version: r.version } : null;
}

/**
 * Keeps one side of the DRAFT of a card. `bytes` is a Uint8Array already checked by validatePng.
 * The quota of the site is reserved on the counter FIRST, then the row is written; a lost race gives the reservation back and starts again.
 * `published` is copied exactly as it was read.
 */
export async function saveDraftImage(ctx, id, side, bytes, now = Date.now()) {
  if (side !== "front" && side !== "back") return { ok: false, reason: "side" };
  await ctx.api.store.addIfAbsent("images", id, { cardId: id, draft: {}, published: null, bytes: 0, updatedAt: now });
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await getImages(ctx, id);
    if (!cur) return { ok: false, reason: "busy" };
    const delta = bytes.length - b64Bytes(cur.row.draft?.[side]);
    const reserved = await adjust(ctx, { bytes: delta });
    if (!reserved.ok) return reserved;
    const next = { cardId: id, draft: { ...cur.row.draft, [side]: Buffer.from(bytes).toString("base64") }, published: cur.row.published, bytes: Math.max(0, cur.row.bytes + delta), updatedAt: now };
    const res = await ctx.api.store.updateIf("images", id, cur.version, next);
    if (res.ok) return { ok: true, bytes: next.bytes };
    await adjust(ctx, { bytes: -delta }); // lost the race: give the reservation back
  }
  return { ok: false, reason: "busy" };
}

// ───────── studio keys and tickets ─────────

const RAW = /^[0-9a-f]{32}$/;
const RAW_TICKET = /^[0-9a-f]{24}$/;
export const looksLikeToken = (v) => typeof v === "string" && RAW.test(v);

/** A new key for the studio: 128 random bits as hex. Only its hash is kept. Older keys of the same person and card are dropped, and a person keeps 5 at most. */
export async function issueToken(ctx, { personId, cardId, now = Date.now() }) {
  const all = await rows(ctx, "tokens");
  const mine = all.filter((r) => r.data?.personId === personId).sort((a, b) => a.data.createdAt - b.data.createdAt);
  const drop = [...mine.filter((r) => r.data.cardId === cardId || r.data.exp <= now)];
  const kept = mine.filter((r) => !drop.includes(r));
  while (kept.length >= PER_PERSON_TOKENS) drop.push(kept.shift());
  for (const r of drop) await ctx.api.store.remove(r.id);
  const raw = randomBytes(16).toString("hex");
  await ctx.api.store.addIfAbsent("tokens", sha256(raw), { personId, cardId, exp: now + TOKEN_TTL, uses: 0, images: 0, createdAt: now });
  return raw;
}

/** The record of a key, or null (unknown, malformed or expired: the caller cannot tell which, and neither can the answer). */
export async function findToken(ctx, raw, now = Date.now()) {
  if (!looksLikeToken(raw)) return null;
  const hash = sha256(raw);
  const r = await ctx.api.store.getWithVersion("tokens", hash);
  if (!r || !(r.value.exp > now)) return null;
  return { hash, ...r.value, version: r.version };
}

/** Counts one use of a key ("save" or "image"). { ok: false, reason: "tired" } when the key has done its share. */
export async function useToken(ctx, hash, kind) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await ctx.api.store.getWithVersion("tokens", hash);
    if (!cur) return { ok: false, reason: "gone" };
    const field = kind === "save" ? "uses" : "images";
    if (cur.value[field] >= (kind === "save" ? TOKEN_SAVES : TOKEN_IMAGES)) return { ok: false, reason: "tired" };
    const res = await ctx.api.store.updateIf("tokens", hash, cur.version, { ...cur.value, [field]: cur.value[field] + 1 });
    if (res.ok) return { ok: true };
  }
  return { ok: false, reason: "busy" };
}

/** A ticket: the one-time hand-over between the action of the administration page (which checks the right) and the page that shows the studio link. */
export async function issueTicket(ctx, { personId, cardId, now = Date.now() }) {
  const raw = randomBytes(12).toString("hex");
  await ctx.api.store.addIfAbsent("tickets", sha256(raw), { personId, cardId, exp: now + TICKET_TTL, used: false });
  return raw;
}

/** Uses a ticket ONCE ({ personId, cardId } or null): the mark "used" is written with a compare-and-set, so two readers cannot both win. */
export async function redeemTicket(ctx, raw, now = Date.now()) {
  if (typeof raw !== "string" || !RAW_TICKET.test(raw)) return null;
  const hash = sha256(raw);
  const cur = await ctx.api.store.getWithVersion("tickets", hash);
  if (!cur || cur.value.used || !(cur.value.exp > now)) return null;
  const res = await ctx.api.store.updateIf("tickets", hash, cur.version, { ...cur.value, used: true });
  return res.ok ? { personId: cur.value.personId, cardId: cur.value.cardId } : null;
}

/** Daily clean-up of what has expired. Returns how many rows went. */
export async function sweepExpired(ctx, now = Date.now()) {
  let gone = 0;
  for (const [collection, dead] of [["tokens", (d) => !(d.exp > now)], ["tickets", (d) => !(d.exp > now) || d.used]]) {
    for (const r of await rows(ctx, collection)) if (dead(r.data ?? {})) { await ctx.api.store.remove(r.id); gone++; }
  }
  return gone;
}

/** Puts the counters back in line with what is really stored (after a crash between two writes). */
export async function recount(ctx) {
  const cards = (await listCards(ctx)).length;
  let bytes = 0;
  for (const r of await rows(ctx, "images")) bytes += Number(r.data?.bytes) || 0;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await counterRow(ctx);
    if ((await ctx.api.store.updateIf("counters", COUNTER, cur.version, { cards, bytes })).ok) return { cards, bytes };
  }
  return null;
}

export { rows as allRows };
