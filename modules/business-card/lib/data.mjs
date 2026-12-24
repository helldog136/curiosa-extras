// Everything the module keeps, in the store of its instance. Five collections:
//   cards     one row per card, named by its address (slug): the recipe + owner + state (schema.mjs, 4096 bytes at most)
//   images    one row per card, SEPARATE from the card and named by the address of the card: { cardId, draft: { front, back? }, published, bytes, updatedAt }; the PNG files are
//             kept as base64 text, so a row can weigh 4 MB: it is only ever read by its name (never listed), except by the daily clean-up, a few rows at a time.
//             The store removes a named row only through its internal id, which a module cannot know: a deleted card EMPTIES its row ({ cardId, gone: true }, about 50 bytes,
//             the pictures are erased at once) and the daily clean-up removes the empty rows.
//   counters  one row "site": { cards, bytes }. The byte counter is the one that counts for the quota of the site (300 MB); it moves atomically (compare-and-set)
//   tokens    the keys of the studio, named by the SHA-256 of the key: the key itself is never kept
//   tickets   the one-time hand-over from the administration page to the studio link (60 seconds)
//   misses    one row per visitor fingerprint: how many unknown addresses it asked for lately (public.mjs, the limit of 30 in 10 minutes)
// A save of the studio writes `draft` only. `published` is copied as it was read: ONLY publishCard / unpublishCard (administration actions, right checked again) write it.
// A published picture is { front, at, name, role, phrase }: the PNG as it was when it was published and the words the public sees with it (the alternative text is built from them).
import { createHash, randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { LIMITS, isCard, makeCard, makeSlug, cardBytes } = await import(`./schema.mjs${v}`);
const { validatePng } = await import(`./png.mjs${v}`);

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

/**
 * Removes a card, erases its pictures and gives back what they weighed on the counters. Nothing is listed from `images`: the row of the pictures is read and emptied by its name.
 * The card goes first, so that no key of the studio can save into it any more.
 */
export async function removeCard(ctx, id) {
  const card = (await listCards(ctx)).find((c) => c.card.slug === id);
  if (!card) return { ok: false, reason: "gone" };
  await ctx.api.store.remove(card.rowId);
  const freed = await emptyImages(ctx, id); // null: too busy to empty it now; the daily clean-up removes a row whose card is gone and puts the counters right
  await adjust(ctx, { cards: -1, bytes: -(freed ?? 0) });
  return { ok: true };
}

/** Empties the row of the pictures of a card with a compare-and-set. Returns the bytes it weighed (0 when there is none), or null when it could not be done. */
async function emptyImages(ctx, id) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await readImages(ctx, id);
    if (!cur || cur.row.gone) return 0;
    const res = await ctx.api.store.updateIf("images", id, cur.version, { cardId: id, gone: true });
    if (res.ok) return Number(cur.row.bytes) || 0;
    if (res.reason === "not-found") return 0;
  }
  return null;
}

// ───────── pictures ─────────

const readImages = async (ctx, id) => {
  const r = await ctx.api.store.getWithVersion("images", id);
  return r ? { row: r.value, version: r.version } : null;
};

/** The row of the pictures of a card, read by its name; null when there is none or when the card was deleted. */
export async function getImages(ctx, id) {
  const r = await readImages(ctx, id);
  return r && !r.row.gone ? r : null;
}

/**
 * Keeps one side of the DRAFT of a card. `bytes` is a Uint8Array already checked by validatePng.
 * The quota of the site is reserved on the counter FIRST, then the row is written; a lost race gives the reservation back and starts again.
 * `published` is copied exactly as it was read.
 */
export async function saveDraftImage(ctx, id, side, bytes, now = Date.now()) {
  if (side !== "front" && side !== "back") return { ok: false, reason: "side" };
  const blank = { cardId: id, draft: {}, published: null, bytes: 0, updatedAt: now };
  await ctx.api.store.addIfAbsent("images", id, blank);
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await readImages(ctx, id);
    if (!cur) return { ok: false, reason: "busy" };
    const base = cur.row.gone ? blank : cur.row; // an emptied row of a deleted card with the same address starts again from nothing
    const delta = bytes.length - b64Bytes(base.draft?.[side]);
    const reserved = await adjust(ctx, { bytes: delta });
    if (!reserved.ok) return reserved;
    const next = { cardId: id, draft: { ...base.draft, [side]: Buffer.from(bytes).toString("base64") }, published: base.published, bytes: Math.max(0, base.bytes + delta), updatedAt: now };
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
  const quiet = (d) => !(Number(d.from) + MISS_WINDOW > now) && !(Number(d.until) > now);
  for (const [collection, dead] of [["tokens", (d) => !(d.exp > now)], ["tickets", (d) => !(d.exp > now) || d.used], ["misses", quiet]]) {
    for (const r of await rows(ctx, collection)) if (dead(r.data ?? {})) { await ctx.api.store.remove(r.id); gone++; }
  }
  return gone;
}

/** What a row of pictures really weighs: its draft and its public pictures, counted from the pictures themselves (the `bytes` of the row is only a note of it). */
const weigh = (d) => ["front", "back"].reduce((n, k) => n + b64Bytes(d?.draft?.[k]), 0) + b64Bytes(d?.published?.front);

const IMAGE_PAGE = 10; // rows of pictures read at a time by the clean-up: a row can weigh 4 MB

/**
 * Puts the counters back in line with what is really stored (after a crash between two writes) and removes the rows of pictures that belong to no card
 * (emptied by a deletion, or left by a crash). The pictures are read a few rows at a time, never all together. Returns { cards, bytes }, or null when the counters were too busy.
 */
export async function recount(ctx) {
  const seen = []; // what each row says about itself, never its pictures
  let page = await ctx.api.store.page("images", { limit: IMAGE_PAGE });
  for (;;) {
    for (const r of page.items) seen.push({ id: r.id, cardId: r.data?.cardId, gone: r.data?.gone === true, bytes: weigh(r.data), public: r.data?.published != null });
    if (!page.next) break;
    page = await ctx.api.store.page("images", { limit: IMAGE_PAGE, cursor: page.next });
  }
  const cards_ = await listCards(ctx); // listed AFTER the pictures: a card made while we read is never taken for a missing one
  const live = new Set(cards_.map((c) => c.card.slug));
  const open = new Set(cards_.filter((c) => c.card.published).map((c) => c.card.slug));
  let bytes = 0;
  for (const r of seen) {
    if (r.gone || !live.has(r.cardId)) { await ctx.api.store.remove(r.id); continue; }
    // A picture that is "published" while its card is not (a crash between the two writes of an unpublishing): it was never served, and it goes now.
    const freed = r.public && !open.has(r.cardId) ? await dropPublished(ctx, r.cardId) : 0;
    bytes += Math.max(0, r.bytes - freed);
  }
  const cards = live.size;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await counterRow(ctx);
    if ((await ctx.api.store.updateIf("counters", COUNTER, cur.version, { cards, bytes })).ok) return { cards, bytes };
  }
  return null;
}



// ───────── publication ─────────
// The card row says WHETHER a card is public (`published`, so that the list never reads a picture); the row of the pictures keeps WHAT is public (`published`).
// Publishing writes the picture first and the flag second, unpublishing the flag first and the picture second: whatever happens between the two writes, nothing is served
// (the public route needs both).

/** Sets the flag of a card with a compare-and-set. { ok: true } or { ok: false, reason: "gone" | "busy" }. */
async function setFlag(ctx, id, flag) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await getCard(ctx, id);
    if (!cur) return { ok: false, reason: "gone" };
    if (cur.card.published === flag) return { ok: true };
    const next = { ...cur.card, published: flag, status: flag ? "published" : "draft" };
    const res = await ctx.api.store.updateIf("cards", id, cur.version, next);
    if (res.ok) return { ok: true };
    if (res.reason === "not-found") return { ok: false, reason: "gone" };
  }
  return { ok: false, reason: "busy" };
}

/** The draft of the front of a card as checked bytes: { ok: true, bytes, b64 } or { ok: false, reason: "no-draft" | "bad-draft" }. The PNG is checked AGAIN here, whatever was checked when it was saved. */
export function draftFront(images) {
  const b64 = images?.row?.draft?.front;
  if (typeof b64 !== "string" || b64 === "" || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, reason: "no-draft" };
  const bytes = new Uint8Array(Buffer.from(b64, "base64"));
  return validatePng(bytes).ok ? { ok: true, bytes, b64 } : { ok: false, reason: "bad-draft" };
}

/**
 * Makes the DRAFT picture of the front the public one (the only place that writes `published`): the same call publishes and republishes.
 * The words kept with it are the ones of the card NOW (the public alternative text is built from them, so it always describes the picture it sits on).
 * { ok: true, republished, bytes } or { ok: false, reason: "gone" | "no-draft" | "bad-draft" | "site-bytes" | "busy" }.
 */
export async function publishCard(ctx, id, now = Date.now()) {
  const card = await getCard(ctx, id);
  if (!card) return { ok: false, reason: "gone" };
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await readImages(ctx, id);
    const draft = cur && !cur.row.gone ? draftFront(cur) : { ok: false, reason: "no-draft" };
    if (!draft.ok) return draft;
    const was = cur.row.published;
    const delta = draft.bytes.length - b64Bytes(was?.front);
    const reserved = await adjust(ctx, { bytes: delta });
    if (!reserved.ok) return reserved;
    const published = { front: draft.b64, at: now, name: card.card.name, role: card.card.role, phrase: card.card.phrase };
    const next = { ...cur.row, published, bytes: Math.max(0, (Number(cur.row.bytes) || 0) + delta) };
    const res = await ctx.api.store.updateIf("images", id, cur.version, next);
    if (!res.ok) { await adjust(ctx, { bytes: -delta }); continue; } // lost the race: give the reservation back and read again
    const flagged = await setFlag(ctx, id, true);
    if (!flagged.ok) { // the card went (or the store is busy): do not leave a public picture behind it
      const freed = await dropPublished(ctx, id);
      await adjust(ctx, { bytes: -freed });
      return flagged;
    }
    return { ok: true, republished: was != null, bytes: draft.bytes.length };
  }
  return { ok: false, reason: "busy" };
}

/** Takes the public picture off the row, in ONE write, with a compare-and-set. Returns the bytes it weighed (0 when there was none). The counters are the caller's to move. */
export async function dropPublished(ctx, id) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await readImages(ctx, id);
    if (!cur || cur.row.gone || cur.row.published == null) return 0;
    const freed = b64Bytes(cur.row.published.front);
    const next = { ...cur.row, published: null, bytes: Math.max(0, (Number(cur.row.bytes) || 0) - freed) };
    const res = await ctx.api.store.updateIf("images", id, cur.version, next);
    if (res.ok) return freed;
    if (res.reason === "not-found") return 0;
  }
  return 0;
}

/** The card stops being public at once (the flag), then its public picture is erased and the counters follow. { ok: true } or { ok: false, reason: "gone" | "busy" }. */
export async function unpublishCard(ctx, id) {
  const flagged = await setFlag(ctx, id, false);
  if (!flagged.ok) return flagged;
  const freed = await dropPublished(ctx, id);
  if (freed) await adjust(ctx, { bytes: -freed });
  return { ok: true };
}

// ───────── unknown addresses asked for on the public side ─────────

export const MISS_WINDOW = 10 * MINUTE; // the window in which unknown addresses are counted
export const MISS_LIMIT = 30;           // unknown addresses allowed in that window, then the visitor is slowed down for as long as the window
const MISS_ROWS = 5000;                 // rows kept: past that, a new visitor is not counted (the daily clean-up empties the table)

/** How long this visitor must wait before asking for another unknown address, in seconds: 0 when it may. Reads one row by its name. */
export async function missWait(ctx, fingerprint, now = Date.now()) {
  const r = await ctx.api.store.getWithVersion("misses", fingerprint);
  const until = Number(r?.value?.until) || 0;
  return until > now ? Math.max(1, Math.ceil((until - now) / 1000)) : 0;
}

/** Counts one unknown address for this visitor (compare-and-set, never read-then-write). The 30th starts the wait. */
export async function noteMiss(ctx, fingerprint, now = Date.now()) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await ctx.api.store.getWithVersion("misses", fingerprint);
    if (!cur) {
      if ((await ctx.api.store.count("misses")) >= MISS_ROWS) return;
      if (await ctx.api.store.addIfAbsent("misses", fingerprint, { n: 1, from: now, until: 0 })) return;
      continue;
    }
    const old = !(Number(cur.value.from) + MISS_WINDOW > now) && !(Number(cur.value.until) > now);
    const n = old ? 1 : (Number(cur.value.n) || 0) + 1;
    const next = { n, from: old ? now : Number(cur.value.from), until: n >= MISS_LIMIT ? now + MISS_WINDOW : 0 };
    if ((await ctx.api.store.updateIf("misses", fingerprint, cur.version, next)).ok) return;
  }
}
