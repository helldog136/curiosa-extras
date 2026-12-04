// The settings this module keeps itself: the hash of the secret OBS address and the phone page switch. The secret itself is sealed (ctx.api.secrets) so that the
// administration can show the address again; a request is checked against the hash only. Read through a 2-second memory (every poll of every page reads it).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const SECRET_NAME = "overlaySecret";
export const SECRET_RE = /^[A-Za-z0-9_-]{32}$/;
const COLLECTION = "config";
const sha = (s) => createHash("sha256").update(String(s)).digest();

const cache = new Map(); // instance key → { at, value: { id, data } }
export const forgetConfig = (instanceKey) => { if (instanceKey === undefined) cache.clear(); else cache.delete(instanceKey); };

async function readRow(ctx) {
  return (await ctx.api.store.getByKey(COLLECTION, "main")) ?? null;
}
/** { secretHash, public } (never the secret). */
export async function config(ctx, { now = Date.now(), fresh = false } = {}) {
  const c = cache.get(ctx.instance.key);
  if (!fresh && c && now - c.at < 2000 && now >= c.at) return c.value.data;
  const row = await readRow(ctx);
  const data = { secretHash: typeof row?.data?.secretHash === "string" ? row.data.secretHash : "", public: row?.data?.public === true };
  cache.set(ctx.instance.key, { at: now, value: { id: row?.id ?? null, data } });
  return data;
}
async function write(ctx, patch) {
  const row = await readRow(ctx);
  const data = { secretHash: typeof row?.data?.secretHash === "string" ? row.data.secretHash : "", public: row?.data?.public === true, ...patch };
  if (row) await ctx.api.store.update(row.id, data, { key: "main" });
  else await ctx.api.store.add(COLLECTION, data, { key: "main" });
  forgetConfig(ctx.instance.key);
  return data;
}

/** A new secret address (the previous one stops working at once). Returns the secret, or null when it cannot be sealed. */
export async function newSecret(ctx) {
  const secret = randomBytes(24).toString("base64url");
  const sealed = await ctx.api.secrets?.set?.(SECRET_NAME, secret);
  if (!sealed?.ok) return null;
  await write(ctx, { secretHash: sha(secret).toString("hex") });
  return secret;
}
/** The secret to show in the administration, or null (none yet, or sealed on another server: the page offers a new one). */
export async function currentSecret(ctx) {
  const c = await config(ctx, { fresh: true });
  if (!c.secretHash) return null;
  const s = await ctx.api.secrets?.get?.(SECRET_NAME);
  return typeof s === "string" && SECRET_RE.test(s) && secretMatches(c, s) ? s : null;
}
/** The given secret matches (constant time; an empty or malformed one never does). */
export function secretMatches(c, given) {
  if (typeof given !== "string" || !SECRET_RE.test(given) || !/^[0-9a-f]{64}$/.test(c?.secretHash ?? "")) return false;
  return timingSafeEqual(sha(given), Buffer.from(c.secretHash, "hex"));
}
export const setPublic = (ctx, on) => write(ctx, { public: on === true });
