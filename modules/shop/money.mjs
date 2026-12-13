// Shop (EXPERIMENTAL prototype): the one place that prices an order. Pure: no storage, no network, no clock.
// SERVER SIDE ONLY. Prices come from the stored products, never from the browser; this function only does the arithmetic.
// Everything is an integer number of cents (the smallest currency unit). A tax rate is in hundredths of a percent, as the products store it (21 % = 2100).
// Included tax is information only: prices already include it, so it never changes a total.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { includedTax } = await import(`./lib.mjs${v}`);

const MAX_CENTS = 10_000_000_000;   // far above any real cart: only a guard against absurd input
const isCents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS;
const bad = (what) => { throw new RangeError(`priceOrder: ${what}`); };

/**
 * What a discount code asks for (the code engine arrives later; the shape is fixed now).
 *   { kind: "percent", valueBp, minOrderCents?, productIds? }   valueBp in hundredths of a percent: 2000 = 20 %, at most 10000
 *   { kind: "fixed",   cents,   minOrderCents?, productIds? }
 * `productIds: null` (or absent) targets every line. `minOrderCents` is compared with the goods total before any discount.
 */
function checkPromo(p) {
  if (p.kind !== "percent" && p.kind !== "fixed") bad("promo kind");
  if (p.kind === "percent" && !(Number.isInteger(p.valueBp) && p.valueBp >= 0 && p.valueBp <= 10_000)) bad("promo valueBp");
  if (p.kind === "fixed" && !isCents(p.cents)) bad("promo cents");
  if (p.minOrderCents != null && !isCents(p.minOrderCents)) bad("promo minOrderCents");
  if (p.productIds != null && !Array.isArray(p.productIds)) bad("promo productIds");
}

/**
 * Price an order.
 * @param lines    [{ productId, unitCents, qty, taxRate, floorCents? }]  taxRate: hundredths of a percent, 0 when none. `floorCents` (a line of a product made by a
 *                 workshop): what the line must still bring in after any discount (see `floorCents` below); the discount on that line never takes it lower.
 * @param promo    null | the promo shape above
 * @param shipping null | { priceCents, includedTaxCents }  (what the shipping quote answers: copied, never recomputed)
 * @returns { lines: [{ sumCents, discountCents, includedTaxCents }], subtotalCents, discountCents, shippingCents, totalCents, includedTaxCents }
 * Rules: the discount is rounded DOWN, is never above the total of the targeted lines, and is shared between those lines in proportion to their sums
 * (the leftover cents, fewer than one per line, go to the first lines): the tax of a line is then taken on what is left to pay for it. The total is never negative.
 * NEVER AT A LOSS: a line with `floorCents` takes at most `sum - floorCents` of discount (0 when its price is already at or below the floor). The discount is first
 * shared as above, each line held to its room; what a held line could not take goes to the other targeted lines that still have room, in order. A code of 100 % or
 * a fixed amount larger than the margin is therefore capped, never refused here.
 */
export function priceOrder(lines, promo = null, shipping = null) {
  if (!Array.isArray(lines)) bad("lines");
  const rows = lines.map((l) => {
    if (!isCents(l?.unitCents) || !Number.isInteger(l?.qty) || l.qty < 1 || l.qty > 1000) bad("line");
    const taxRate = l.taxRate ?? 0;
    if (!Number.isInteger(taxRate) || taxRate < 0 || taxRate > 10_000) bad("taxRate");
    const floor = l.floorCents ?? null;
    if (floor !== null && !isCents(floor)) bad("floorCents");
    const sum = l.unitCents * l.qty;
    return { productId: l.productId, sum, taxRate, discount: 0, room: floor === null ? sum : Math.max(0, sum - floor) };
  });
  const ship = shipping ?? { priceCents: 0, includedTaxCents: 0 };
  if (!isCents(ship.priceCents) || !isCents(ship.includedTaxCents ?? 0)) bad("shipping");
  const subtotal = rows.reduce((s, r) => s + r.sum, 0);

  let discount = 0;
  if (promo) {
    checkPromo(promo);
    const targeted = rows.filter((r) => r.sum > 0 && (promo.productIds == null || promo.productIds.includes(r.productId)));
    const base = targeted.reduce((s, r) => s + r.sum, 0);
    if (base > 0 && subtotal >= (promo.minOrderCents ?? 0)) {
      const wanted = promo.kind === "percent" ? Number((BigInt(base) * BigInt(promo.valueBp)) / 10_000n) : promo.cents;   // BigInt division rounds down
      discount = Math.min(wanted, base, targeted.reduce((s, r) => s + r.room, 0));   // the floor of each line caps the whole discount
      let left = discount;
      for (const r of targeted) { r.discount = Math.min(r.room, Number((BigInt(discount) * BigInt(r.sum)) / BigInt(base))); left -= r.discount; }
      for (const r of targeted) { if (left <= 0) break; if (r.discount < r.room) { r.discount += 1; left -= 1; } }
      for (const r of targeted) { if (left <= 0) break; const more = Math.min(left, r.room - r.discount); r.discount += more; left -= more; }   // only when a line was held to its floor
    }
  }

  const out = rows.map((r) => ({ sumCents: r.sum, discountCents: r.discount, includedTaxCents: includedTax(r.sum - r.discount, r.taxRate) }));
  const total = Math.max(0, subtotal - discount + ship.priceCents);
  return {
    lines: out, subtotalCents: subtotal, discountCents: discount, shippingCents: ship.priceCents, totalCents: total,
    includedTaxCents: out.reduce((s, r) => s + r.includedTaxCents, 0) + (ship.includedTaxCents ?? 0),
  };
}

// ── Never at a loss: the floor of a line of a product made by a workshop ─────────────────────────────────────────────
/**
 * The worst-case payment fees, as the seller typed them in the setting `paymentFeesWorstCase`: a fixed amount and a percentage, either alone or both ("0.30", "2 %",
 * "0.30 + 2 %", "2 % + 0.30"; a comma works as the decimal sign). Empty or unreadable → null: nothing made by a workshop can then be sold (no floor can be computed).
 * → { fixedCents, bp } (bp in hundredths of a percent, at most 5000 = 50 %) | null
 */
export function parseFees(text) {
  const s = String(text ?? "").trim();
  if (!s || s.length > 40) return null;
  let fixedCents = null, bp = null;
  for (const part of s.split("+").map((x) => x.trim())) {
    const pct = /^(\d{1,2})(?:[.,](\d{1,2}))?\s*%$/.exec(part);
    const amount = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(part);
    if (pct && bp === null) bp = Number(pct[1]) * 100 + Number((pct[2] ?? "").padEnd(2, "0") || 0);
    else if (amount && fixedCents === null) fixedCents = Number(amount[1]) * 100 + Number((amount[2] ?? "").padEnd(2, "0") || 0);
    else return null;
  }
  if ((bp ?? 0) > 5000) return null;
  return { fixedCents: fixedCents ?? 0, bp: bp ?? 0 };
}
/** The fees as the field shows them again: "0.30 + 2 %" (the parts that are not 0). */
export function feesText(f) {
  if (!f) return "";
  const amount = `${Math.floor(f.fixedCents / 100)}.${String(f.fixedCents % 100).padStart(2, "0")}`;
  const pct = `${Math.floor(f.bp / 100)}${f.bp % 100 ? `.${String(f.bp % 100).padStart(2, "0").replace(/0$/, "")}` : ""} %`;
  return [f.fixedCents ? amount : "", f.bp ? pct : ""].filter(Boolean).join(" + ") || "0";
}

/**
 * The lowest price (tax included, in cents) at which a line of a product made by a workshop loses nothing. PURE, integers only, rounded UP only.
 *   unit  what the workshop charges for the line (its unit price times the quantity)
 *   ship  what the workshop charges to send it (the worst delivered zone when the country is not known yet)
 *   fees  the worst-case payment fees { fixedCents, bp }; null (the setting is empty) → null: the line cannot be sold
 *   vat   the VAT rate this shop owes on the price, in hundredths of a percent (0 when the shop does not charge VAT)
 * The price P must cover the costs once the fees and the VAT included in P are taken out:
 *   P − fixed − P·bp/10000 − P·vat/(10000+vat) ≥ unit + ship
 *   ⇔ P ≥ (unit + ship + fixed) · 10000 · (10000+vat) / (10000·(10000−bp) − bp·vat)
 * Discounts are not an input: `priceOrder` keeps every discount above this floor. → integer cents | null (fees missing, or no price can cover them)
 */
export function floorCents({ unit, ship, fees, vat = 0 } = {}) {
  if (!isCents(unit) || !isCents(ship ?? 0)) bad("floor amounts");
  if (!Number.isInteger(vat) || vat < 0 || vat > 10_000) bad("floor vat");
  if (!fees) return null;
  if (!isCents(fees.fixedCents) || !Number.isInteger(fees.bp) || fees.bp < 0 || fees.bp > 10_000) bad("floor fees");
  const costs = BigInt(unit) + BigInt(ship ?? 0) + BigInt(fees.fixedCents);
  const den = 10_000n * (10_000n - BigInt(fees.bp)) - BigInt(fees.bp) * BigInt(vat);
  if (den <= 0n) return null;
  const num = costs * 10_000n * (10_000n + BigInt(vat));
  const floor = (num + den - 1n) / den;   // rounded up
  return floor <= BigInt(MAX_CENTS) ? Number(floor) : null;
}
