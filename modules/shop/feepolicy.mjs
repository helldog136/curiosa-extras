// Shop (beta): the RULE of the directory, as a signed document. A pure library: no screen, no route, no storage, no network. The default is NO RULE: with no document,
// nothing is due and nothing is asked of anyone. This file holds no number of any real rule: every figure comes from a document the directory signed.
//
// The document (one per version, the directory's key signs it; the shop PINS that key when it registers and never reads a key from a document):
//   { version, issuedAt, previous, base { rateBp, thresholdCents, currency, tz }, periods [ { id, name, start, end, rateBp?, thresholdCents?, scope } ], notice }
//   version   whole number that only grows; `previous` = fingerprint (SHA-256 of the canonical document) of the version before, null for the first: a chain.
//   rateBp    hundredths of a percent of the workshop's price (a whole number, 0 to 10000). thresholdCents: the part of a month that is free, in minor units of `currency`.
//   periods   a period always has an end; `start` and `end` are local days of `tz` (both included); it carries a rate, a threshold, or both; its `scope` is
//             { kind: "all" } | { kind: "new", months: n } (a workshop in its first n civil months, the month it registered counting as the first) | { kind: "one", workshop: id }.
//   notice    text of the announcement when the rule becomes harder (shown, never interpreted).
// What the shop does with a version: keeps all of them, refuses one that is lower than the newest it holds, one that is not signed by the pinned key, one that breaks the
// chain; a version HARDER than what the workshop accepted is kept and shown, but the rule never goes beyond what was accepted (fees.mjs applies that bound).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Net = await import(`./net.mjs${v}`);
const T = await import(`./feetime.mjs${v}`);

/** Domain of the signature of a rule: it can never be valid as a message of the network, nor as a quote. */
export const POLICY_DOMAIN = "curiosa:shop:fees:policy:v1";
export const MAX_PERIODS = 64;
export const MAX_RATE_BP = 10_000;
export const MAX_CENTS = 10_000_000_000;
export const MAX_VERSION = 1_000_000;
const PERIOD_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const WORKSHOP_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const CURRENCY = /^[A-Z]{3}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const onlyKeys = (o, keys) => Object.keys(o).every((k) => keys.includes(k));
const cents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS;
const text = (s, max) => typeof s === "string" && s.length <= max && s === s.normalize("NFC") && !/[\u0000-\u001f\u007f]/.test(s);

function scopeOf(s) {
  if (!isObj(s)) return null;
  if (s.kind === "all" && onlyKeys(s, ["kind"])) return { kind: "all" };
  if (s.kind === "new" && onlyKeys(s, ["kind", "months"]) && Number.isSafeInteger(s.months) && s.months >= 1 && s.months <= 120) return { kind: "new", months: s.months };
  if (s.kind === "one" && onlyKeys(s, ["kind", "workshop"]) && WORKSHOP_ID.test(String(s.workshop))) return { kind: "one", workshop: s.workshop };
  return null;
}
function periodOf(p, tzDates) {
  if (!isObj(p) || !onlyKeys(p, ["id", "name", "start", "end", "rateBp", "thresholdCents", "scope"])) return null;
  const hasRate = "rateBp" in p, hasThreshold = "thresholdCents" in p;
  if (!hasRate && !hasThreshold) return null;
  if (hasRate && !(Number.isSafeInteger(p.rateBp) && p.rateBp >= 0 && p.rateBp <= MAX_RATE_BP)) return null;
  if (hasThreshold && !cents(p.thresholdCents)) return null;
  const scope = scopeOf(p.scope);
  if (!PERIOD_ID.test(String(p.id)) || !text(p.name, 80) || !p.name || !tzDates(p.start) || !tzDates(p.end) || p.start > p.end || !scope) return null;
  return { id: p.id, name: p.name, start: p.start, end: p.end, ...(hasRate ? { rateBp: p.rateBp } : {}), ...(hasThreshold ? { thresholdCents: p.thresholdCents } : {}), scope };
}
/**
 * A document read with bounds: known fields only (anything else refuses it, so nothing unsigned can ride along), whole numbers only, real dates, every period with an end.
 * → the document rebuilt in canonical field order, or null.
 */
export function policyOf(d) {
  if (!isObj(d) || !onlyKeys(d, ["version", "issuedAt", "previous", "base", "periods", "notice"])) return null;
  if (!Number.isSafeInteger(d.version) || d.version < 1 || d.version > MAX_VERSION || !Number.isSafeInteger(d.issuedAt) || d.issuedAt < 0) return null;
  if (!(d.previous === null || /^[0-9a-f]{64}$/.test(String(d.previous))) || (d.version === 1) !== (d.previous === null)) return null;
  const b = d.base;
  if (!isObj(b) || !onlyKeys(b, ["rateBp", "thresholdCents", "currency", "tz"]) || !Number.isSafeInteger(b.rateBp) || b.rateBp < 0 || b.rateBp > MAX_RATE_BP || !cents(b.thresholdCents)
    || !CURRENCY.test(String(b.currency)) || !T.tzOk(b.tz)) return null;
  if (!Array.isArray(d.periods) || d.periods.length > MAX_PERIODS || !text(d.notice, 500)) return null;
  const periods = d.periods.map((p) => periodOf(p, T.dateOk));
  if (periods.includes(null) || new Set(periods.map((p) => p.id)).size !== periods.length) return null;
  return { version: d.version, issuedAt: d.issuedAt, previous: d.previous, base: { rateBp: b.rateBp, thresholdCents: b.thresholdCents, currency: b.currency, tz: b.tz }, periods, notice: d.notice };
}
/** The fingerprint of a document: what the next version names as its `previous`. */
export const fingerprintOf = (doc) => Net.digestOf(doc);
/** The text that is signed. */
export const policySignedText = (doc) => `${POLICY_DOMAIN}|${fingerprintOf(doc)}`;
/** Sign a document (the directory's side; here for tests and for the contract of the central service). → { doc, sig } */
export function signPolicy(doc, privateKey) {
  const d = policyOf(doc);
  if (!d) throw new TypeError("signPolicy: not a valid document");
  return { doc: d, sig: Net.sign(privateKey, policySignedText(d)) };
}
/** Read and check a signed document against the PINNED key. → { ok: true, doc, fingerprint } | { ok: false, reason: "malformed" | "signature" } */
export function verifyPolicy(signed, pinnedKey) {
  if (!isObj(signed) || !onlyKeys(signed, ["doc", "sig"]) || typeof signed.sig !== "string" || typeof pinnedKey !== "string" || !pinnedKey) return { ok: false, reason: "malformed" };
  const doc = policyOf(signed.doc);
  if (!doc) return { ok: false, reason: "malformed" };
  if (!Net.verifySignature(pinnedKey, policySignedText(doc), signed.sig)) return { ok: false, reason: "signature" };
  return { ok: true, doc, fingerprint: fingerprintOf(doc) };
}

/**
 * May this signed document join the versions the shop holds? `held` = the documents already accepted, in any order ({ doc } or the document itself).
 * → { ok: true, add: true } (new, goes on the end of the chain) | { ok: true, add: false } (the same one again: nothing to do, safe to repeat)
 *   | { ok: false, reason: "malformed" | "signature" | "older" (lower than the newest we hold) | "conflict" (same version, other content) | "chain" (`previous` is not the newest we hold) | "time" (issued before the one it follows) }
 */
export function acceptPolicy(held, signed, pinnedKey) {
  const r = verifyPolicy(signed, pinnedKey);
  if (!r.ok) return r;
  const docs = (held ?? []).map((x) => x.doc ?? x).sort((a, b) => a.version - b.version);
  const last = docs[docs.length - 1] ?? null;
  const same = docs.find((x) => x.version === r.doc.version);
  if (same) return fingerprintOf(same) === r.fingerprint ? { ok: true, add: false } : { ok: false, reason: "conflict" };
  if (last && r.doc.version < last.version) return { ok: false, reason: "older" };
  if ((last?.version ?? null) === null ? r.doc.previous !== null : r.doc.previous !== fingerprintOf(last)) return { ok: false, reason: "chain" };
  if (last && r.doc.issuedAt < last.issuedAt) return { ok: false, reason: "time" };
  return { ok: true, add: true };
}
/** Is a whole stored chain sound (versions 1..n with no gap, each naming the one before, never issued before it)? Used when the shop reads its own history again. */
export function chainOk(held) {
  const docs = (held ?? []).map((x) => x.doc ?? x).sort((a, b) => a.version - b.version);
  return docs.every((d, i) => d.version === i + 1 && (i === 0 ? d.previous === null : d.previous === fingerprintOf(docs[i - 1]) && d.issuedAt >= docs[i - 1].issuedAt));
}
/** The newest version of a chain, or null (no rule at all). */
export const newest = (held) => (held ?? []).map((x) => x.doc ?? x).reduce((a, b) => (!a || b.version > a.version ? b : a), null);

/** What a workshop accepted: the figures of the base of one version. */
export const acceptedOf = (doc, at) => ({ version: doc.version, rateBp: doc.base.rateBp, thresholdCents: doc.base.thresholdCents, currency: doc.base.currency, at });
/** Is this accepted record readable? */
export const acceptedOk = (a) => isObj(a) && Number.isSafeInteger(a.version) && a.version >= 1 && Number.isSafeInteger(a.rateBp) && a.rateBp >= 0 && a.rateBp <= MAX_RATE_BP && cents(a.thresholdCents) && CURRENCY.test(String(a.currency));
/**
 * How a version compares with what the workshop accepted: "softer" (a lower rate and a threshold at least as high, or one of them better and none worse), "same", "harder"
 * (a higher rate, or a lower threshold, or another currency): a harder version waits for the workshop's agreement and never applies before it (fees.mjs keeps within `accepted`).
 */
export function compareToAccepted(doc, accepted) {
  if (!acceptedOk(accepted) || doc.base.currency !== accepted.currency) return "harder";
  const worseRate = doc.base.rateBp > accepted.rateBp, worseThreshold = doc.base.thresholdCents < accepted.thresholdCents;
  if (worseRate || worseThreshold) return "harder";
  return doc.base.rateBp < accepted.rateBp || doc.base.thresholdCents > accepted.thresholdCents ? "softer" : "same";
}
