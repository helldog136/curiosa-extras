// Shop (beta): NEVER AT A LOSS. A product of this shop made by a paired workshop is priced from the workshop's FROZEN QUOTE (netcatalog.mjs asks it), and its
// floor is the lowest price that still covers the workshop price, the workshop's shipping, the worst-case payment fees and the VAT this shop owes, discounts included.
// The arithmetic is money.mjs `floorCents` (pure, integers, rounded up). This file reads a quote by its known fields and applies this shop's own settings:
//  - the fees: the setting `paymentFeesWorstCase`, typed by the seller, EMPTY by default; empty = no floor = nothing made by a workshop can be sold;
//  - the VAT: none when the seller said the shop does not charge VAT, else the product's own rate (also while the seller's identity is not complete: the worst case).
// Where the floor is applied: saving the product (admin.mjs, under the price field), every new quote (netcatalog.mjs: a rise pauses the product), the cart and the
// checkout (`floorCents` on the line: `priceOrder` never discounts below it), and the checkout again against the frozen quote with the customer's country.
// Conservative on purpose: the fixed fee and the workshop's shipping are counted on every line, and the worst delivered zone while the country is not known.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Money = await import(`./money.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const Net = await import(`./net.mjs${v}`);

/** Domain of the signature of a quote: it can never be valid as a message, nor a message as a quote. */
export const QUOTE_DOMAIN = "curiosa:shop:net:quote:v1";
export const VAT_STATUSES = ["charged", "notCharged"];
const QID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const PID = /^[a-z2-7]{16}$/;
const CURRENCY = /^[A-Z]{3}$/;
const isCents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000_000;

/**
 * The signed part of a quote, rebuilt from its known fields only (anything else is dropped, so it can never change the digest), or null when a field is missing or out of
 * bounds. Fields: quoteId (random), client and workshop (the two pairing ids), productId and variantId (the workshop's), unitCents and currency (the workshop's
 * currency: an amount never travels without it), shipFrom (the workshop's own country for its zones, "" for one price everywhere), shipCents { home, europe, world }
 * (null = not delivered there), vatStatus, termsVersion, issuedAt, validUntil.
 */
export function quoteBody(q) {
  if (!q || typeof q !== "object" || Array.isArray(q)) return null;
  const s = q.shipCents && typeof q.shipCents === "object" ? q.shipCents : null;
  const b = {
    quoteId: q.quoteId, client: q.client, workshop: q.workshop, productId: q.productId, variantId: q.variantId, unitCents: q.unitCents, currency: q.currency, shipFrom: q.shipFrom,
    shipCents: s ? { home: s.home ?? null, europe: s.europe ?? null, world: s.world ?? null } : null, vatStatus: q.vatStatus, termsVersion: q.termsVersion, issuedAt: q.issuedAt, validUntil: q.validUntil,
  };
  const ok = QID.test(String(b.quoteId)) && PID.test(String(b.client)) && PID.test(String(b.workshop)) && L.idOk(b.productId) && L.idOk(b.variantId) && isCents(b.unitCents) && b.unitCents > 0 && CURRENCY.test(String(b.currency))
    && (b.shipFrom === "" || Ship.isCountry(b.shipFrom)) && b.shipCents !== null && Ship.ZONES.every((z) => b.shipCents[z] === null || isCents(b.shipCents[z]))
    && VAT_STATUSES.includes(b.vatStatus) && Number.isSafeInteger(b.termsVersion) && b.termsVersion >= 1 && Number.isSafeInteger(b.issuedAt) && Number.isSafeInteger(b.validUntil) && b.validUntil > b.issuedAt;
  return ok ? b : null;
}
/** The text the workshop signs for a quote. */
export const quoteSignedText = (body) => `${QUOTE_DOMAIN}|${Net.digestOf(body)}`;
/** The most the workshop charges to send it to a zone it delivers (null: it delivers nowhere). */
export function worstShip(b) {
  const xs = Ship.ZONES.map((z) => b.shipCents[z]).filter((x) => x !== null);
  return xs.length ? Math.max(...xs) : null;
}
/** What the workshop charges to send it to one country (its own zones), or null when it does not deliver there. */
export const shipTo = (b, country) => (Ship.isCountry(country) ? b.shipCents[Ship.zoneOf({ homeCountry: b.shipFrom }, country)] ?? null : null);

/**
 * PURE: the floor of `qty` units bought on this quote. `country` null = not known yet (the worst delivered zone).
 * → { ok: true, floor } | { ok: false, reason: "fees" (the setting is empty) | "undelivered" | "impossible" (the fees take everything) }
 */
export function floorOf(b, { qty = 1, fees, vat = 0, country = null } = {}) {
  if (!fees) return { ok: false, reason: "fees" };
  const ship = country === null ? worstShip(b) : shipTo(b, country);
  if (ship === null) return { ok: false, reason: "undelivered" };
  const floor = Money.floorCents({ unit: b.unitCents * qty, ship, fees, vat });
  return floor === null ? { ok: false, reason: "impossible" } : { ok: true, floor };
}

/** The worst-case payment fees of this shop (the setting), or null while it is empty or unreadable. */
export const feesOf = (ctx) => Money.parseFees(ctx.setting("paymentFeesWorstCase"));
/** The VAT this shop owes on the price of a product: 0 when the seller said the shop does not charge VAT, else the product's rate (also while that is not said: the worst case). */
// The seller's answer is read from its document (`config/seller`, written by state.mjs), not through state.mjs: state.mjs → payments → orders → cart → this file.
export async function vatRateOf(ctx, product) {
  if ((await ctx.api.store.getByKey("config", "seller"))?.data?.vatStatus === "franchise") return 0;
  return Number.isInteger(product?.taxRate) && product.taxRate >= 0 && product.taxRate <= 10_000 ? product.taxRate : 0;
}

/**
 * Can a quote be used by this shop today? Its currency must be this shop's currency (an amount in another currency is never compared with a price here), and it must
 * have been issued under the terms version this shop ACCEPTED for the pairing, and no newer terms may wait for review (a quote under newer terms, or any quote while
 * newer terms wait, is not used until a person accepts them in "Paired shops": saving a price never accepts them silently).
 * The pairing is read from the store directly (pairing.mjs imports nothing of this file's neighbours, and must not).
 * → null when it can, else the reason: "currency" | "terms"
 */
export async function quoteRefusal(ctx, b, pairingId) {
  if (b.currency !== L.currencyOf(ctx)) return "currency";
  const p = (await ctx.api.store.getByKey("pairings", String(pairingId)))?.data;
  if (!p || Number(p.termsVersionAccepted) !== b.termsVersion) return "terms";
  if (Number(p.termsVersionSeen ?? 0) > Number(p.termsVersionAccepted)) return "terms";   // newer terms wait for a person: nothing is sold on the old ones meanwhile
  return null;
}

/**
 * The floor of a product of this shop, from its frozen quote and the settings of today. A product that is not made by a workshop: { ok: true, floor: null }.
 * → { ok: true, floor } | { ok: false, reason: "quote" (damaged) | "expired" | "currency" | "terms" | "fees" | "undelivered" | "impossible" }
 */
export async function productFloor(ctx, product, { qty = 1, country = null, now = Date.now() } = {}) {
  const net = D.netOf(product);
  if (!net) return { ok: true, floor: null };
  const b = quoteBody(net.quote);
  if (!b || b.productId !== net.productId || b.variantId !== net.variantId) return { ok: false, reason: "quote" };
  if (b.validUntil <= now) return { ok: false, reason: "expired" };
  const refused = await quoteRefusal(ctx, b, net.pairing);
  if (refused) return { ok: false, reason: refused };
  return floorOf(b, { qty, fees: feesOf(ctx), vat: await vatRateOf(ctx, product), country });
}
/** Can this product be put in a cart at this price? Its own products always; a product made by a workshop only when not paused for a price change and at or above its floor. */
export async function sellable(ctx, product, priceCents, now = Date.now()) {
  const net = D.netOf(product);
  if (!net) return true;
  if (net.held) return false;
  const f = await productFloor(ctx, product, { now });
  return f.ok && priceCents >= f.floor;
}
/** The `floorCents` of a cart line for `priceOrder`: none for the shop's own products; the line's floor; its whole sum (no discount at all) when no floor can be computed. */
export async function lineFloor(ctx, product, unitCents, qty, now = Date.now()) {
  if (!D.netOf(product)) return undefined;
  const f = await productFloor(ctx, product, { qty, now });
  return f.ok ? f.floor : unitCents * qty;
}
