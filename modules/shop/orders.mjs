// Shop: checkout with the manual payment provider, and the order life cycle.
// Online payment goes through a payment module (payments.mjs); with the manual provider, "paid" is set by the seller (bank transfer, cash on pickup).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, withLock, NEXT_STATES, manualHoldMs, currencyOf, clean, validEmail, newToken, isToken, labelOf, personName, hasNameParts } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const { priceOrder } = await import(`./money.mjs${v}`);
const S = await import(`./stock.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const { cartIsLive, pricingLine } = await import(`./cart.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);   // never at a loss: products made by a workshop
const Legal = await import(`./legal.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);   // the customer text of a product made by a workshop
// A paid order with products made by a workshop: the network orders (netorder.mjs). Read when needed: netorder → pairing → state → payments → this file.
const netOrders = () => import(`./netorder.mjs${v}`);

/** A line made by a workshop keeps a COPY of its frozen quote and the quote's currency, its visual and the declaration made when it was created (the network order sends them later; never computed again). */
const netCopy = (product) => { const n = D.netOf(product); return n ? { net: { pairing: n.pairing, productId: n.productId, variantId: n.variantId, currency: String(n.quote.currency ?? ""), quote: n.quote, visual: n.visual ?? "", ...(n.zone ? { zone: n.zone } : {}), ...(n.design?.key ? { design: n.design } : {}), rights: n.rights === true } } : {}; };
const event = (state, now, by = "system") => ({ s: state, at: new Date(now).toISOString(), by });
const newNumber = (now) => `N-${new Date(now).toISOString().slice(2, 10).replace(/-/g, "")}-${String(Math.floor(Math.random() * 9000) + 1000)}`;

/**
 * Turn a live cart into an order that waits for a manual payment. Prices are copied (snapshot) into the order lines.
 * Reservations are extended to the hold (24 h by default) and tied to the order.
 * Returns { ok, token, orderId } | { ok: false, errors } | { ok: false, reason }.
 */
export async function checkout(ctx, cartToken, form, now = Date.now(), { holdMs } = {}) {
  const cart = isToken(cartToken) ? await D.findCart(ctx, cartToken) : null;
  if (!cartIsLive(cart, now)) return { ok: false, reason: "expired" };
  if (!cart.lines.length) return { ok: false, reason: "empty" };
  // The terms of sale: no order without them being published, and none unless the person accepted THE version published now (the id came with the cart; a changed text must be read again).
  const terms = await Legal.termsState(ctx);
  if (!terms) return { ok: false, reason: "closed" };
  const errors = {};
  const accepted = clean(form.terms, 60);
  if (!accepted) errors.terms = "terms"; else if (accepted !== terms.id) errors.terms = "changed";
  const who = personName(form.firstName, form.lastName), email = clean(form.email, LIMITS.email).toLowerCase(), address = clean(form.address, LIMITS.address, true);   // first name and last name apart, one path for everyone
  Object.assign(errors, who.errors ?? {});
  if (!validEmail(email)) errors.email = "email";
  const cfg = await Ship.readConfig(ctx);
  const ship = Ship.quote(cfg, String(form.country ?? ""));
  if (!ship.ok) errors.country = ship.reason === "undelivered" ? "undelivered" : "country";
  if (!ship.pickup && address.length < 5) errors.address = "address";   // a pickup order needs no address
  if (Object.keys(errors).length) return { ok: false, errors };

  const found = [];
  for (const l of cart.lines) {
    const product = await D.getProduct(ctx, l.productId);
    const variant = product?.variants.find((v) => v.id === l.variantId);
    if (!product || !variant) return { ok: false, reason: "changed" };
    found.push({ l, product, variant });
  }
  // A product made by a workshop: its frozen quote must still hold, it must not be paused for a price change, the workshop must deliver to this country, and its price
  // must be at or above its floor. Checked BEFORE the discount code is taken, so a refusal here holds nothing.
  const country = Ship.isCountry(String(form.country ?? "")) ? String(form.country) : null;
  for (const { product, variant } of found) {
    const net = D.netOf(product);
    if (!net) continue;
    if (net.held) return { ok: false, reason: "changed" };
    const f = await NP.productFloor(ctx, product, { country, now });
    if (!f.ok && f.reason === "undelivered" && country) return { ok: false, errors: { country: "undelivered" } };
    if (!f.ok || variant.price < f.floor) return { ok: false, reason: "changed" };
  }
  // The customer text of each line, checked again against the product as it is NOW: the option still on, the text still within its longest length.
  const texts = [];
  for (const { l, product } of found) {
    const opt = D.netOf(product)?.custom ?? null;
    if (typeof l.custom !== "string" || !l.custom) { texts.push(null); continue; }
    const c = opt ? Custom.cleanText(l.custom, opt.max) : { ok: false };
    if (!c.ok || !c.text) return { ok: false, reason: "changed" };
    texts.push({ label: opt.label, text: c.text });
  }
  // Every amount comes from the stored products and the shipping setup, and is computed in one place (money.mjs): the browser only ever sent ids and quantities.
  const pricingLines = [];
  for (const { l, product, variant } of found) pricingLines.push(await pricingLine(ctx, product, variant, l.qty, now));
  // One discount code at most, checked again now against these very lines (dates, switch, limit of uses, one use per person); the customer reads the same sentence whatever the cause.
  const promo = cart.promo ? await Promo.finalize(ctx, cart, email, pricingLines, now) : { ok: true, none: true };
  if (!promo.ok) return { ok: false, errors: { promo: "promo" } };
  const priced = priceOrder(pricingLines, promo.none ? null : promo.pricing, { priceCents: ship.price, includedTaxCents: ship.tax });
  // A total of 0 cannot be paid through a payment module: the code is refused like any other refusal and its use goes back.
  if (!promo.none && priced.totalCents < 1) { await Promo.release(ctx, promo.useId); return { ok: false, errors: { promo: "promo" } }; }
  // The amount to pay is fixed here: every line made by a workshop is checked once more against its FROZEN quote, with the customer's country and its discount.
  for (const [i, { l, product }] of found.entries()) {
    if (!D.netOf(product)) continue;
    const f = await NP.productFloor(ctx, product, { qty: l.qty, country, now });
    if (!f.ok || priced.lines[i].sumCents - priced.lines[i].discountCents < f.floor) { if (!promo.none) await Promo.release(ctx, promo.useId); return { ok: false, reason: "changed" }; }
  }
  const lines = found.map(({ l, product, variant }, i) => ({ rid: l.rid, productId: product.id, variantId: variant.id, kind: product.kind, title: product.title, label: labelOf(ctx, variant), qty: l.qty, unit: variant.price, sum: priced.lines[i].sumCents, taxRate: product.taxRate ?? 0, includedTax: priced.lines[i].includedTaxCents, ...(D.sourceOf(product) ? { source: D.sourceOf(product) } : {}), ...netCopy(product), ...(texts[i] ? { custom: texts[i] } : {}) }));   // `source`: where a product of another shop comes from (« by <name> » on the order page and in the first e-mail); absent for the shop's own
  const shipping = { mode: ship.mode, zone: ship.zone ?? null, country: ship.country ?? "", pickup: ship.pickup, price: ship.price, includedTax: ship.tax };   // the price is copied: a later change of the shipping setup never touches this order
  const total = priced.totalCents, tax = priced.includedTaxCents;
  const holdUntil = now + (holdMs ?? manualHoldMs(ctx));
  const token = newToken();
  const orderId = await D.addOrder(ctx, {
    number: newNumber(now), state: "awaiting_payment", provider: "manual", currency: currencyOf(ctx), lines, shipping, total, includedTax: tax,
    customer: { ...who.value, email, address }, discountCents: priced.discountCents, promoCode: promo.none ? "" : promo.code, ...(promo.none ? {} : { promoUseId: promo.useId }), terms: { id: terms.id, at: new Date(now).toISOString() }, holdUntil, payment: null, flag: "", paidEventIds: [], tracking: "", privateNote: "", history: [event("awaiting_payment", now, "customer")], lang: ctx.locale,
  }, token);
  for (const l of lines) await S.extend(ctx, l.rid, holdUntil, now, { orderId });
  if (!promo.none) await Promo.attach(ctx, promo.useId, orderId, holdUntil, priced.discountCents);
  cart.status = "ordered";
  cart.lines = cart.lines.map(({ custom, ...l }) => l);   // the customer's text now lives on the order only (erased with it); the ordered cart keeps none
  await D.saveCart(ctx, cart);
  return { ok: true, token, orderId, order: await D.getOrder(ctx, orderId) };
}

/**
 * The seller confirms the manual payment (a real provider would call the same function from its verified event).
 * Idempotent per `eventId`. If the hold ended, the pieces are taken again only if they are still free;
 * otherwise the order becomes `paid_to_resolve` and a person decides (never an automatic refund).
 */
export async function markPaid(ctx, orderId, { eventId = "", amount, currency, by = "seller" } = {}, now = Date.now()) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return { ok: false, reason: "unknown" };
  if (eventId && order.paidEventIds.includes(eventId)) return { ok: true, already: true, state: order.state };
  if (order.state !== "awaiting_payment" && order.state !== "expired") return { ok: true, already: true, state: order.state };
  if ((amount !== undefined && amount !== order.total) || (currency !== undefined && currency !== order.currency)) return { ok: false, reason: "amount_mismatch" };

  const taken = [];
  let complete = true;
  for (const l of order.lines) {
    if (await S.markSold(ctx, l.rid, now)) { taken.push(l.rid); continue; }
    const product = await D.getProduct(ctx, l.productId);
    const variant = product?.variants.find((v) => v.id === l.variantId);
    const r = product && variant ? await S.reserve(ctx, { cartId: null, orderId, product, variant, qty: l.qty, expiresAt: now + 60_000, now }) : { ok: false };
    if (r.ok) { await S.markSold(ctx, r.id, now); l.rid = r.id; taken.push(r.id); } else { complete = false; break; }
  }
  if (!complete) for (const rid of taken) await S.release(ctx, rid);      // all or nothing: nothing stays half-reserved
  order.state = complete ? "paid" : "paid_to_resolve";
  if (!complete) order.lines.forEach((l) => { l.rid = null; });
  if (eventId) order.paidEventIds = [...order.paidEventIds, eventId].slice(-20);
  order.history = [...order.history, event(order.state, now, by)].slice(-30);
  await D.saveOrder(ctx, order);
  if (order.promoUseId) await Promo.confirm(ctx, order.promoUseId, now);   // the money is taken: the use of the code is final (idempotent: a replayed notification returned above)
  if (order.state === "paid") {
    await M.customerMail(ctx, order, "paid", {}, now); await M.noteOwner(ctx, order, "paid", now);
    const NO = await netOrders();
    if (await NO.onPaid(ctx, order.id, now)) NO.flushSoon(ctx);   // the products made by a workshop: their network orders leave now (a durable outbox)
  }
  else await M.noteOwner(ctx, order, "to_resolve", now);
  return { ok: true, state: order.state };
}

/** Seller moves an order forward (or cancels). Cancelling releases the pieces; money is never touched here. */
export async function setState(ctx, orderId, next, { tracking = "", note = "", by = "seller" } = {}, now = Date.now()) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return { ok: false, reason: "unknown" };
  if (!(NEXT_STATES[order.state] ?? []).includes(next)) return { ok: false, reason: "transition" };
  if (next === "cancelled") for (const l of order.lines) if (l.rid) await S.release(ctx, l.rid);
  if (next === "cancelled" && order.promoUseId) await Promo.release(ctx, order.promoUseId);   // only a use not yet paid goes back: a paid one goes back with its refund
  if (next === "shipped") order.tracking = clean(tracking, LIMITS.tracking);
  if (note) order.privateNote = clean(note, LIMITS.note, true);
  order.state = next;
  order.history = [...order.history, event(next, now, by)].slice(-30);
  await D.saveOrder(ctx, order);
  if (next === "shipped" || next === "cancelled") await M.customerMail(ctx, order, next, {}, now);
  return { ok: true, state: next };
}

/**
 * The team edits an order without changing its state: tracking number, private note, the customer's details (first name and last name, or the one name of an order placed
 * before 0.3.0; e-mail address, delivery address: a typo to fix) and the hold
 * for a dispute (`hold`: true puts it on hold, false lifts it; erasure waits while it is on). Nothing is saved when a detail is wrong: { ok: false, errors: { field: code } }.
 * An order whose details were erased takes no detail and no note any more.
 */
export function updateOrder(ctx, orderId, v, now = Date.now()) { return withLock(`${ctx.instance.key}|order|${orderId}`, () => updateNow(ctx, orderId, v, now)); }
async function updateNow(ctx, orderId, v, now) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return { ok: false, reason: "unknown" };
  const errors = {};
  if (!order.erased) {
    if (v.tracking !== undefined) order.tracking = clean(v.tracking, LIMITS.tracking);
    if (v.note !== undefined) order.privateNote = clean(v.note, LIMITS.note, true);
    if (v.details) {
      // An order placed from 0.3.0 on keeps the first name and the last name apart; an older order keeps its one name as it was written (never split by a guess).
      const parts = hasNameParts(order.customer);
      const who = parts ? personName(v.firstName, v.lastName) : { value: { name: clean(v.name, LIMITS.name) } };
      if (!parts && !who.value.name) errors.name = "name";
      Object.assign(errors, who.errors ?? {});
      const email = clean(v.email, LIMITS.email).toLowerCase(), address = clean(v.address, LIMITS.address, true);
      if (!validEmail(email)) errors.email = "email";
      if (!order.shipping?.pickup && address.length < 5) errors.address = "address";
      if (!Object.keys(errors).length) order.customer = { ...who.value, email, address };
    }
    if (v.hold === true && !order.hold) order.hold = { reason: "dispute", at: new Date(now).toISOString() };
    if (v.hold === false) delete order.hold;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  await D.saveOrder(ctx, order);
  return { ok: true };
}

/** Orders whose hold ended without payment become `expired`; their pieces are already free (a reservation stops counting by itself). */
export async function expireOrders(ctx, now = Date.now()) {
  let n = 0;
  for (const o of await D.listOrders(ctx)) {
    if (n >= LIMITS.purgeBatch) break;
    if (o.state !== "awaiting_payment" || o.holdUntil > now) continue;
    o.state = "expired";
    o.history = [...o.history, event("expired", now)].slice(-30);
    for (const l of o.lines) if (l.rid) await S.release(ctx, l.rid);
    if (o.promoUseId) await Promo.release(ctx, o.promoUseId);
    await D.saveOrder(ctx, o);
    n++;
  }
  return n;
}

/** After an order is placed (and its payment page asked for, if any): the customer's confirmation with the tracking link, a line for the owner's digest, a first try at sending. */
export async function afterPlaced(ctx, orderId, token, now = Date.now()) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return;
  await M.onPlaced(ctx, order, token, now);
  await M.noteOwner(ctx, order, "placed", now);
  M.flushSoon(ctx);
}

/**
 * The team sends the customer a NEW tracking link (the first message was lost): the old link dies, the new one goes out through the same outbox.
 * If the message cannot be written, the old link is given back, so the customer is never left with neither. At most 5 a day for one order.
 */
export async function resendLink(ctx, orderId, now = Date.now()) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return { ok: false, reason: "unknown" };
  const recent = (order.linkResends ?? []).filter((t) => now - t < 24 * 3_600_000);
  if (recent.length >= LIMITS.linkResendsPerDay) return { ok: false, reason: "limit" };
  const token = newToken();
  const rotated = await D.rotateOrderToken(ctx, { ...order, linkResends: [...recent, now] }, token);
  if (!rotated) return { ok: false, reason: "unknown" };
  const queued = await M.customerMail(ctx, order, "link", { token, key: `link:${order.id}:${now}` }, now);
  if (!queued.ok) { await D.saveOrder(ctx, order); await D.restoreOrderKey(ctx, order.id, rotated.oldKey); return { ok: false, reason: "mail" }; }   // the old link and the old count come back
  M.flushSoon(ctx);
  return { ok: true };
}
