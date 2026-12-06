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
 * @param lines    [{ productId, unitCents, qty, taxRate }]  taxRate: hundredths of a percent, 0 when none
 * @param promo    null | the promo shape above
 * @param shipping null | { priceCents, includedTaxCents }  (what the shipping quote answers: copied, never recomputed)
 * @returns { lines: [{ sumCents, discountCents, includedTaxCents }], subtotalCents, discountCents, shippingCents, totalCents, includedTaxCents }
 * Rules: the discount is rounded DOWN, is never above the total of the targeted lines, and is shared between those lines in proportion to their sums
 * (the leftover cents, fewer than one per line, go to the first lines): the tax of a line is then taken on what is left to pay for it. The total is never negative.
 */
export function priceOrder(lines, promo = null, shipping = null) {
  if (!Array.isArray(lines)) bad("lines");
  const rows = lines.map((l) => {
    if (!isCents(l?.unitCents) || !Number.isInteger(l?.qty) || l.qty < 1 || l.qty > 1000) bad("line");
    const taxRate = l.taxRate ?? 0;
    if (!Number.isInteger(taxRate) || taxRate < 0 || taxRate > 10_000) bad("taxRate");
    return { productId: l.productId, sum: l.unitCents * l.qty, taxRate, discount: 0 };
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
      discount = Math.min(wanted, base);
      let left = discount;
      for (const r of targeted) { r.discount = Number((BigInt(discount) * BigInt(r.sum)) / BigInt(base)); left -= r.discount; }
      for (const r of targeted) { if (left <= 0) break; if (r.discount < r.sum) { r.discount += 1; left -= 1; } }
    }
  }

  const out = rows.map((r) => ({ sumCents: r.sum, discountCents: r.discount, includedTaxCents: includedTax(r.sum - r.discount, r.taxRate) }));
  const total = Math.max(0, subtotal - discount + ship.priceCents);
  return {
    lines: out, subtotalCents: subtotal, discountCents: discount, shippingCents: ship.priceCents, totalCents: total,
    includedTaxCents: out.reduce((s, r) => s + r.includedTaxCents, 0) + (ship.includedTaxCents ?? 0),
  };
}
