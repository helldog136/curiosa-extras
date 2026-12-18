// Shop (EXPERIMENTAL prototype): the cart. A piece is reserved as soon as it enters the cart; the cart expires after
// `cartMinutes` (5) without payment started, and the timer restarts on every change. All functions take `now` for tests.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, cartMs, hashToken, newToken, isToken, labelOf } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const S = await import(`./stock.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);   // never at a loss: the floor of a product made by a workshop
const Custom = await import(`./custom.mjs${v}`);   // the customer text of a product made by a workshop (only when the shop turned it on for that product)

const isLive = (cart, now) => cart && cart.status === "open" && cart.expiresAt > now;

/** Drop every reservation of a dead cart (idempotent). */
async function discard(ctx, cart) {
  for (const l of cart.lines ?? []) await S.release(ctx, l.rid);
  if (cart.promo?.useId) await Promo.release(ctx, cart.promo.useId);   // the use of a discount code goes back with the pieces
}

/** The customer text option of a product (custom.mjs), or null: only a product made by a workshop whose shop turned it on. */
export const customOptionOf = (product) => D.netOf(product)?.custom ?? null;

/**
 * Add `qty` of a variant. `token` is the visitor's cart token (cookie) or null. `custom`: the customer text typed for a product whose shop turned it on (one line,
 * its longest length checked HERE, never trusted from the browser); a text for a product without the option is refused.
 * Returns { ok, token, reason?, available?, errors? }; `token` is always the token to put (back) in the cookie. `errors.custom`: "long" | "line" (said under the field).
 */
export async function addToCart(ctx, token, { productId, variantId, qty, custom }, now = Date.now()) {
  const product = await D.getProduct(ctx, productId);
  const variant = product?.variants.find((v) => v.id === variantId);
  if (!product || product.status !== "published" || !variant) return { ok: false, reason: "unknown", token };
  const opt = customOptionOf(product);
  let text = "";
  if (custom !== undefined && custom !== null && custom !== "") {
    if (!opt) return { ok: false, reason: "invalid", token };   // no text field for this product: a crafted request
    const c = Custom.cleanText(custom, opt.max);
    if (!c.ok) return { ok: false, reason: "custom", errors: { custom: c.code === "line" ? "line" : "long" }, token };
    text = c.text;
  }
  if (!(await NP.sellable(ctx, product, variant.price, now))) return { ok: false, reason: "unknown", token };   // made by a workshop: paused, quote ended, or below its floor
  qty = Number.isInteger(qty) ? qty : 0;
  const perLine = variant.stockMode === "single" ? 1 : LIMITS.maxPerLine;
  if (qty < 1 || qty > perLine) return { ok: false, reason: "quantity", token };

  let cart = isToken(token) ? await D.findCart(ctx, token) : null;
  if (cart && !isLive(cart, now)) { if (cart.status === "open") await discard(ctx, cart); await ctx.api.store.remove(cart.id); cart = null; }
  if (!cart) { token = newToken(); cart = await D.createCart(ctx, token, now + cartMs(ctx), now); }

  const same = cart.lines.filter((l) => l.productId === productId && l.variantId === variantId).reduce((n, l) => n + l.qty, 0);
  if (same + qty > perLine) return { ok: false, reason: "quantity", token };
  if (cart.lines.length >= LIMITS.linesPerCart) return { ok: false, reason: "cart_full", token };
  if ((await S.heldCount(ctx, now)) >= LIMITS.heldGlobal) return { ok: false, reason: "busy", token };

  const expiresAt = now + cartMs(ctx);
  const r = await S.reserve(ctx, { cartId: cart.id, product, variant, qty, expiresAt, now });
  if (!r.ok) return { ok: false, reason: r.reason, available: r.available, token };
  cart.lines.push({ rid: r.id, productId, variantId, qty, ...(text ? { custom: text } : {}) });
  await restartTimer(ctx, cart, expiresAt, now);
  return { ok: true, token };
}

/** `rids`: the clicks the visitor saw in the line they removed (the cart page sends them). Without it, every click on the same item goes; with it, a click made since (another tab) stays. */
export async function removeLine(ctx, token, rid, now = Date.now(), rids = null) {
  const cart = isToken(token) ? await D.findCart(ctx, token) : null;
  if (!isLive(cart, now)) return { ok: false, reason: "expired" };
  const line = cart.lines.find((l) => l.rid === rid);
  if (!line) return { ok: false, reason: "unknown" };
  // Every click on the same item is a line of its own in the store; the visitor sees one line, so it goes away as one.
  const seen = Array.isArray(rids) ? new Set([rid, ...rids]) : null;
  const gone = cart.lines.filter((l) => (seen ? seen.has(l.rid) : l.productId === line.productId && l.variantId === line.variantId));
  for (const l of gone) await S.release(ctx, l.rid);
  cart.lines = cart.lines.filter((l) => !gone.includes(l));
  await restartTimer(ctx, cart, now + cartMs(ctx), now);
  return { ok: true };
}

/** Every change restarts the 5-minute timer, on the cart and on each of its reservations (never reviving a dead one). */
async function restartTimer(ctx, cart, expiresAt, now) {
  const kept = [];
  for (const l of cart.lines) if (await S.extend(ctx, l.rid, expiresAt, now)) kept.push(l);
  cart.lines = kept;
  cart.expiresAt = expiresAt;
  await D.saveCart(ctx, cart);
  if (cart.promo?.useId) await Promo.extend(ctx, cart.promo.useId, expiresAt, now);   // the use of a discount code expires with the cart's reservations
}

/** One line as `priceOrder` takes it. A product made by a workshop carries its floor: no discount takes the line below it. */
export async function pricingLine(ctx, product, variant, qty, now = Date.now()) {
  const floorCents = await NP.lineFloor(ctx, product, variant.price, qty, now);
  return { productId: product.id, unitCents: variant.price, qty, taxRate: product.taxRate ?? 0, ...(floorCents === undefined ? {} : { floorCents }) };
}
/** The cart's lines as `priceOrder` takes them, with the CURRENT prices of the stored products (never a price from the browser). */
async function pricingLines(ctx, cart, now = Date.now()) {
  const out = [];
  for (const l of cart.lines) {
    const product = await D.getProduct(ctx, l.productId);
    const variant = product?.variants.find((v) => v.id === l.variantId);
    if (product && variant) out.push(await pricingLine(ctx, product, variant, l.qty, now));
  }
  return out;
}

/**
 * Put a discount code on the cart (one code per order; typing another replaces it), or take it off when `rawCode` is empty. The use is reserved with the cart.
 * Returns { ok: true, code, discountCents } | { ok: true, removed: true } | { ok: false, reason: "expired" } (no live cart)
 * | { ok: false, reason: "promo", detail } (ONE answer for the customer whatever the cause; `detail` is for the journal and the tests, never for the browser).
 * `ip`: the visitor's salted fingerprint, for the limit of failed tries.
 */
export async function applyPromo(ctx, token, rawCode, { ip } = {}, now = Date.now()) {
  const cart = isToken(token) ? await D.findCart(ctx, token) : null;
  if (!isLive(cart, now)) return { ok: false, reason: "expired" };
  if (!String(rawCode ?? "").trim()) {
    if (cart.promo?.useId) await Promo.release(ctx, cart.promo.useId);
    if (cart.promo) { delete cart.promo; await D.saveCart(ctx, cart); }
    return { ok: true, removed: true };
  }
  if (!cart.lines.length) return { ok: false, reason: "promo", detail: "empty" };
  const r = await Promo.reserve(ctx, cart, rawCode, await pricingLines(ctx, cart, now), { ip }, now);
  if (!r.ok) return r;
  cart.promo = r.promo;
  await D.saveCart(ctx, cart);
  return { ok: true, code: r.promo.code, discountCents: r.discountCents };
}

/** What the visitor sees: live lines with snapshot-free current prices, total and seconds left. */
export async function viewCart(ctx, token, now = Date.now()) {
  const cart = isToken(token) ? await D.findCart(ctx, token) : null;
  if (!isLive(cart, now)) return { lines: [], total: 0, discount: 0, promoCode: "", secondsLeft: 0, expired: Boolean(cart) };
  const lines = [];
  let total = 0;
  const priced = [];
  for (const l of cart.lines) {
    const product = await D.getProduct(ctx, l.productId);
    const variant = product?.variants.find((v) => v.id === l.variantId);
    if (!product || !variant) continue;
    const sum = variant.price * l.qty;
    total += sum;
    priced.push(await pricingLine(ctx, product, variant, l.qty, now));
    // The same item added three times is one line "3 ×" (each click keeps its own stock reservation behind it); "Remove" takes the whole line away.
    // Two different customer texts are two lines: each one is made apart (its label is the product's own, read now).
    const text = typeof l.custom === "string" ? l.custom : "", opt = customOptionOf(product);
    const same = lines.find((x) => x.productId === l.productId && x.variantId === l.variantId && (x.custom?.text ?? "") === text);
    if (same) { same.qty += l.qty; same.sum += sum; same.rids.push(l.rid); }
    else lines.push({ rid: l.rid, rids: [l.rid], productId: l.productId, variantId: l.variantId, title: product.title, label: labelOf(ctx, variant), by: D.sourceOf(product)?.name ?? "", qty: l.qty, unit: variant.price, sum, ...(text && opt ? { custom: { label: opt.label, text } } : {}) });
  }
  const promo = await Promo.currentDiscount(ctx, cart, priced, now);   // `total` stays the goods before any discount
  return { lines, total, discount: promo.discountCents, promoCode: promo.code, secondsLeft: Math.max(0, Math.round((cart.expiresAt - now) / 1000)), expired: false };
}
/** Opening the payment page also restarts the timer (decision D10). */
export async function touch(ctx, token, now = Date.now()) {
  const cart = isToken(token) ? await D.findCart(ctx, token) : null;
  if (!isLive(cart, now)) return false;
  await restartTimer(ctx, cart, now + cartMs(ctx), now);
  return true;
}
export { isLive as cartIsLive, discard as discardCart };
export const cartKeyOf = (token) => hashToken("cart", token);

/** Housekeeping: dead carts and their old reservation documents. Idempotent, bounded. */
export async function sweepCarts(ctx, now = Date.now()) {
  const page = await ctx.api.store.page("carts", { order: "asc", limit: LIMITS.purgeBatch });
  let removed = 0;
  for (const r of page.items) {
    const c = r.data;
    if (c.status === "open" && c.expiresAt < now - 3_600_000) { await discard(ctx, { lines: c.lines, promo: c.promo }); await ctx.api.store.remove(r.id); removed++; }
    else if (c.status === "ordered" && c.at < now - 24 * 3_600_000) { await ctx.api.store.remove(r.id); removed++; }
  }
  return removed;
}
