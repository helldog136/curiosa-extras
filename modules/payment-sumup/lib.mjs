// SumUp payments (beta, trial only): small shared tools. No storage and no network here.
import crypto from "node:crypto";

/** An address a provider can reach: https, a real domain name (no IP address, no localhost, no internal name), default port. Same rule as the Mollie module. */
export function isPublicSite(url) {
  let u;
  try { u = new URL(String(url)); } catch { return false; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  if (!h.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h.startsWith("[")) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(h);
}
/** 1250 → 12.5 (integer arithmetic, then one parse). SumUp wants a decimal number in the major unit for a checkout. */
export const toAmount = (cents) => Number(`${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`);
/** 12.5 → 1250, or null (not a finite positive number with at most two decimals). */
export function fromAmount(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 100_000) return null;
  const c = Math.round(v * 100);
  return Math.abs(c / 100 - v) < 1e-9 ? c : null;
}
export const MAX_AMOUNT = 10_000_000;
/** Version 1 takes euros only (creators in Belgium and France). */
export const CURRENCY = "EUR";
/** The names under which the two codes are kept sealed (ctx.api.secrets). */
export const KEY_NAME = "sumupAccess";
export const MERCHANT_NAME = "sumupMerchant";
export const clean = (v, max) => String(v ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
// UNVERIFIED: SumUp documents no format for the access code, the merchant code or the checkout id. These checks only keep out whitespace, control characters and nonsense.
export const accessCodeOk = (v) => typeof v === "string" && /^[\x21-\x7e]{8,200}$/.test(v);
export const merchantCodeOk = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{3,40}$/.test(v);
export const checkoutId = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{6,80}$/.test(v) ? v : null);
/** `checkout_reference` (64 characters at most): the shop's own request key (order + attempt) when it fits, else a short digest of it. */
export const referenceOf = (key) => (/^[A-Za-z0-9:_.-]{1,64}$/.test(key) ? key : `c${crypto.createHash("sha256").update(key).digest("hex").slice(0, 40)}`);
/** Customer details for an alternative payment method: first name, last name, country, nothing else. Only a Belgian customer qualifies (France: not found in SumUp's documents). */
export function bancontactCustomer(c) {
  if (!c || typeof c !== "object") return null;
  const firstName = clean(c.firstName, 60), lastName = clean(c.lastName, 60), country = String(c.country ?? "").trim().toUpperCase();
  return country === "BE" && firstName && lastName ? { firstName, lastName, country } : null;
}

/** One at a time per key, inside this process (shared across module reloads through globalThis): protects the "same checkout asked twice". */
const LOCKS = (globalThis[Symbol.for("curiosa.payment-sumup.locks")] ??= new Map());
export async function withLock(key, fn) {
  const prev = LOCKS.get(key) ?? Promise.resolve();
  let release;
  const tail = prev.then(() => new Promise((r) => { release = r; }));
  LOCKS.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (LOCKS.get(key) === tail) LOCKS.delete(key); }
}
