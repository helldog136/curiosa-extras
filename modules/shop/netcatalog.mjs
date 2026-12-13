// Shop (beta): the CATALOGUE of a workshop and its FROZEN QUOTES, between two paired shops. Read with pairing.mjs (the checks every signed message goes through)
// and netprice.mjs (the shape of a quote and the floor). The routes `net/catalog` and `net/quote` (netroutes.mjs) give these handlers to pairing.mjs `onSigned`.
//
// On the WORKSHOP (the shop that makes):
//  - `catalog.list` answers one page (CATALOG_PAGE at most) of the products it offers to other shops (supplier.mjs "For other shops" on): title, options with their
//    FINAL price in cents, the template image, the print zone, the product sheet, the terms version and what the workshop states about VAT. NEVER a cost, a margin,
//    a stock count or anything about a customer: each item is built from a fixed list of fields.
//  - `quote.ask` answers a SIGNED quote for one option (see netprice.mjs quoteBody), valid QUOTE_TTL_MS. The workshop keeps the DIGEST of every quote it issued
//    (collection `netQuotes`, key = quoteId) until validUntil + QUOTE_KEEP_MS. A quote is one order: `consumeQuote` (called when an order arrives, later) reads that
//    digest, refuses a quote of another pairing, a changed one, an expired one, and a second use.
//  - Kill switches: the shop paused or the pairing suspended (pairing.mjs, before any of this), the workshop mode off, the product not offered (its "For other shops"
//    off is the product's pause): fixed answers only.
// On the SHOP THAT SELLS:
//  - `fetchCatalog` and `askQuote` send the signed questions and read the answers by their fields only. A quote must be signed with the workshop's pinned key, name
//    both pairing ids and be still valid.
//  - `applyQuote` keeps the new quote on the product. When the workshop's price, its shipping or its terms went UP, or the price is now below the floor, the product is
//    PAUSED (off sale, `net.held = "price"`): the dashboard says "Workshop price changed" until a person saves a price at or above the new floor.
//  - `refreshQuotes` (a scheduled task) asks again for the quotes that end soon, a few per run.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Sup = await import(`./supplier.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);

/** Products in one catalogue page, at most. */
export const CATALOG_PAGE = 50;
/** A catalogue page stays under this size (a signed body may be larger, but the shop that asks reads at most Pair.MAX_ANSWER_BYTES). */
const PAGE_BYTES = 200 * 1024;
/** How long a quote holds. */
export const QUOTE_TTL_MS = 14 * L.DAY;
/** The shop that sells asks again for a quote that ends within this time. */
export const QUOTE_REFRESH_MS = 7 * L.DAY;
/** The workshop keeps the digest of a quote this long after it ends (an order that arrives late is still checked against it). */
export const QUOTE_KEEP_MS = 30 * L.DAY;
/** Quotes one pairing may ask a workshop per day: each one is a row kept QUOTE_TTL_MS + QUOTE_KEEP_MS. */
export const QUOTES_PER_DAY = 200;
/** Quotes asked again per run of the task. */
export const REFRESH_BATCH = 10;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const sameDigest = (a, b) => typeof a === "string" && /^[0-9a-f]{64}$/.test(a) && a === b;   // a digest is not a secret: a plain comparison
const no = (code, abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });
const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });
const siteOf = (ctx) => String(ctx.api.siteUrl ?? "").replace(/\/+$/, "");

// ── Workshop side ─────────────────────────────────────────────────────────────────────────────────────────────
/** A product open to the network: offered, with its template and zone (supplier.mjs). Its "For other shops" off is its pause. */
export const offeredOf = (p) => { const s = Sup.supplierOf(p); return s?.offered && s.templateUrl && s.zone ? s : null; };
/** The print zone in hundredths of a percent (whole numbers only travel: net.mjs canonicalJson). */
export const zoneBp = (z) => ({ x: Math.round(z.x * 100), y: Math.round(z.y * 100), w: Math.round(z.w * 100), h: Math.round(z.h * 100) });
/** One catalogue item, from a FIXED list of fields: nothing else of the product can leave the shop. */
function catalogItem(ctx, p, s) {
  return {
    productId: p.id, title: L.clean(p.title, L.LIMITS.title),
    variants: p.variants.map((x) => ({ variantId: x.id, label: x.label === L.DEFAULT_LABEL ? "" : L.clean(x.label, L.LIMITS.label), unitCents: x.price })),
    templateUrl: `${siteOf(ctx)}${s.templateUrl}`, zone: zoneBp(s.zone), sheet: { material: s.gpsr.material, care: s.gpsr.care, manufacturer: s.gpsr.manufacturer },
  };
}
/** The workshop mode is on with terms; its VAT statement. Null otherwise (the answer is then "closed"). */
async function workshopOpen(ctx) {
  const t = await Pair.workshopTerms(ctx);
  const vat = t ? NP.VAT_STATUSES.find((x) => x === t.terms.vatStatus) : null;
  return t && vat ? { version: t.version, vatStatus: vat } : null;
}

/** `catalog.list` { cursor } → { ok: true, body: { items, next, termsVersion, vatStatus } } | a fixed refusal. Called by pairing.mjs onSigned after every check. */
export async function onCatalog(ctx, p, env) {
  if (p.role !== "supplier") return no("refused", true);   // only a workshop answers: the paired shop broke a rule
  const w = await workshopOpen(ctx);
  if (!w) return no("closed");
  const cursor = env.body?.cursor ?? 0;
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > L.LIMITS.products) return no("refused", true);
  const offered = (await D.listProducts(ctx)).map((x) => [x, offeredOf(x)]).filter(([, s]) => s);
  const items = [];
  let size = 0, i = cursor;
  for (; i < offered.length && items.length < CATALOG_PAGE; i++) {
    const it = catalogItem(ctx, ...offered[i]);
    size += Net.canonicalJson(it).length;
    if (size > PAGE_BYTES && items.length) break;
    items.push(it);
  }
  return { ok: true, body: { items, next: i < offered.length ? i : null, termsVersion: w.version, vatStatus: w.vatStatus } };
}

/** The workshop's own shipping as the quote carries it: one price everywhere, its three zones, or nowhere (pickup only). */
function shipOffer(cfg) {
  if (cfg.mode === "flat") return { from: "", cents: { home: cfg.flat, europe: cfg.flat, world: cfg.flat } };
  if (cfg.mode === "zones") return { from: cfg.homeCountry, cents: { home: cfg.prices.home ?? null, europe: cfg.prices.europe ?? null, world: cfg.prices.world ?? null } };
  return { from: "", cents: { home: null, europe: null, world: null } };
}
const dayOf = (now) => Math.floor(now / L.DAY);

/** `quote.ask` { productId, variantId } → { ok: true, body: { quote } } | a fixed refusal. The digest of the quote is kept before it is answered. */
export async function onQuote(ctx, p, env, now = Date.now()) {
  if (p.role !== "supplier") return no("refused", true);
  const b = env.body;
  if (!isObj(b) || !L.idOk(b.productId) || !L.idOk(b.variantId)) return no("refused", true);
  const w = await workshopOpen(ctx);
  if (!w) return no("closed");
  const product = await D.getProduct(ctx, b.productId);
  const variant = product?.variants.find((x) => x.id === b.variantId);
  if (!product || !variant) return no("refused");   // gone since the catalogue was read: not a broken rule
  if (!Net.gate({ shopPaused: false, pairing: { suspended: false }, product: { paused: !offeredOf(product) } }).open) return no("closed");
  // a per-day count on the pairing: each quote is a row kept for weeks
  let allowed = false;
  await Pair.changePairing(ctx, p.id, (x) => {
    const c = x.quotes?.day === dayOf(now) ? Number(x.quotes.count) : 0;
    if (c >= QUOTES_PER_DAY) return null;
    allowed = true;
    return { ...x, quotes: { day: dayOf(now), count: c + 1 } };
  });
  if (!allowed) return no("limit");
  const key = await Pair.myKey(ctx);
  if (!key.ok) return no("unavailable");
  const ship = shipOffer(await Ship.readConfig(ctx));
  const body = {
    quoteId: Net.newMessageId(), client: p.peerId, workshop: p.id, productId: product.id, variantId: variant.id, unitCents: variant.price, currency: L.currencyOf(ctx),
    shipFrom: ship.from, shipCents: ship.cents, vatStatus: w.vatStatus, termsVersion: w.version, issuedAt: now, validUntil: now + QUOTE_TTL_MS,
  };
  const checked = NP.quoteBody(body);
  if (!checked) return no("refused");
  await ctx.api.store.add("netQuotes", { pairing: p.id, digest: Net.digestOf(checked), validUntil: checked.validUntil, expiresAt: checked.validUntil + QUOTE_KEEP_MS, usedAt: null }, { key: checked.quoteId });
  return { ok: true, body: { quote: { ...checked, sig: Net.sign(key.privateKey, NP.quoteSignedText(checked)) } } };
}

/**
 * A quote is ONE order (threat M8). Called on the workshop when an order arrives from the pairing `pairingId` (this shop's id of it) with a copy of the quote.
 * The copy is checked against the DIGEST this shop kept when it issued the quote (not only against its signature): same pairing, same content, not expired,
 * never used. The check and the mark "used" run under one lock of this process (the network runs on one server, see net.mjs).
 * `mark: false` checks without marking (netorder.mjs checks a quote before it reads the visual, and marks it only when the order is kept).
 * → { ok: true, quote } | { ok: false, reason: "single_server" | "malformed" | "unknown" | "pairing" | "tampered" | "expired" | "used" }
 */
export async function consumeQuote(ctx, pairingId, quote, now = Date.now(), { mark = true } = {}) {
  if (!Net.requireSingleServer(ctx).ok) return { ok: false, reason: "single_server" };
  const body = NP.quoteBody(quote);
  if (!body) return { ok: false, reason: "malformed" };
  return L.withLock(`${ctx.instance.key}|netquote|${body.quoteId}`, async () => {
    const r = await ctx.api.store.getByKey("netQuotes", body.quoteId);
    if (!r?.data) return { ok: false, reason: "unknown" };
    if (r.data.pairing !== pairingId || body.workshop !== pairingId) return { ok: false, reason: "pairing" };
    if (!sameDigest(Net.digestOf(body), String(r.data.digest))) return { ok: false, reason: "tampered" };
    if (now > Number(r.data.validUntil)) return { ok: false, reason: "expired" };
    if (r.data.usedAt) return { ok: false, reason: "used" };
    if (mark) await ctx.api.store.update(r.id, { ...r.data, usedAt: now });
    return { ok: true, quote: body };
  });
}

// ── Side of the shop that sells ───────────────────────────────────────────────────────────────────────────────
/** A pairing of this shop with a workshop, paired: else null. */
async function workshopPairing(ctx, pairingId) {
  const p = await Pair.getPairing(ctx, pairingId);
  return p && p.role === "client" && p.peerKey ? p : null;
}
/**
 * Check a quote received from the workshop of pairing `p`: its fields, the workshop's pinned key, both pairing ids, still valid, the option asked, and (when
 * `currency` is given: always by this shop) the currency: a quote in another currency than this shop's is refused, whatever its amount.
 * → { ok: true, body } | { ok: false, reason: "malformed" | "signature" | "pairing" | "expired" | "product" | "currency" }
 */
export function checkQuote(quote, p, { productId = null, variantId = null, currency = null, now = Date.now() } = {}) {
  const body = NP.quoteBody(quote);
  if (!body) return { ok: false, reason: "malformed" };
  if (!Net.verifySignature(p.peerKey, NP.quoteSignedText(body), quote.sig)) return { ok: false, reason: "signature" };
  if (body.client !== p.id || body.workshop !== p.peerId) return { ok: false, reason: "pairing" };
  if (body.validUntil <= now || body.issuedAt > now + Net.WINDOW_MS || body.validUntil > now + QUOTE_TTL_MS + Net.WINDOW_MS) return { ok: false, reason: "expired" };
  if ((productId !== null && body.productId !== productId) || (variantId !== null && body.variantId !== variantId)) return { ok: false, reason: "product" };
  if (currency !== null && body.currency !== currency) return { ok: false, reason: "currency" };
  return { ok: true, body };
}
/** The quote kept on a product: its fields and its signature only. */
const kept = (body, sig) => ({ ...body, sig: String(sig) });

/** One page of a workshop's catalogue, read by its fields only. → { ok: true, items, next, termsVersion, vatStatus } | { ok: false, reason } */
export async function fetchCatalog(ctx, pairingId, cursor = 0, now = Date.now()) {
  const p = await workshopPairing(ctx, pairingId);
  if (!p) return { ok: false, reason: "unknown" };
  const r = await Pair.sendSigned(ctx, p, "catalog", "catalog.list", { cursor: Number.isSafeInteger(cursor) && cursor >= 0 ? cursor : 0 }, now, { maxBytes: Pair.MAX_ANSWER_BYTES });
  if (!r.ok) return r;
  const b = r.body;
  const origin = (() => { try { return new URL(p.peerUrl).origin; } catch { return ""; } })();
  const pct = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10_000;
  const items = (Array.isArray(b?.items) ? b.items.slice(0, CATALOG_PAGE) : []).map((it) => {
    if (!isObj(it) || !L.idOk(it.productId) || !Array.isArray(it.variants) || !isObj(it.zone) || !isObj(it.sheet)) return null;
    const title = L.clean(it.title, L.LIMITS.title);
    const variants = it.variants.slice(0, L.LIMITS.variantsPerProduct).filter((x) => isObj(x) && L.idOk(x.variantId) && Number.isSafeInteger(x.unitCents) && x.unitCents > 0 && x.unitCents <= L.LIMITS.maxPrice)
      .map((x) => ({ variantId: x.variantId, label: L.clean(x.label, L.LIMITS.label), unitCents: x.unitCents }));
    const tpl = String(it.templateUrl ?? "");
    const templateUrl = origin && tpl.startsWith(`${origin}/uploads/`) && Sup.TEMPLATE_URL.test(tpl.slice(origin.length)) ? tpl : "";
    const z = it.zone;
    if (!title || !variants.length || !templateUrl || ![z.x, z.y, z.w, z.h].every(pct)) return null;
    return { productId: it.productId, title, variants, templateUrl, zone: { x: z.x, y: z.y, w: z.w, h: z.h },
      sheet: { material: L.clean(it.sheet.material, Sup.GPSR_LIMITS.material), care: L.clean(it.sheet.care, Sup.GPSR_LIMITS.care), manufacturer: L.clean(it.sheet.manufacturer, Sup.GPSR_LIMITS.manufacturer) } };
  }).filter(Boolean);
  const next = Number.isSafeInteger(b?.next) && b.next > cursor ? b.next : null;
  if (!Number.isSafeInteger(b?.termsVersion) || !NP.VAT_STATUSES.includes(b?.vatStatus)) return { ok: false, reason: "peer" };
  await Pair.noteTerms(ctx, p.id, b.termsVersion);   // newer terms: the pairing shows "to review" until a person accepts them
  return { ok: true, items, next, termsVersion: b.termsVersion, vatStatus: b.vatStatus };
}

/** Ask the workshop of `pairingId` for a quote on one of its options. → { ok: true, quote (as kept: fields and signature), body } | { ok: false, reason } */
export async function askQuote(ctx, pairingId, productId, variantId, now = Date.now()) {
  const p = await workshopPairing(ctx, pairingId);
  if (!p) return { ok: false, reason: "unknown" };
  if (!L.idOk(productId) || !L.idOk(variantId)) return { ok: false, reason: "product" };
  const r = await Pair.sendSigned(ctx, p, "quote", "quote.ask", { productId, variantId }, now);
  if (!r.ok) return r;
  const q = r.body?.quote;
  const c = checkQuote(q, p, { productId, variantId, currency: L.currencyOf(ctx), now });
  if (c.ok) await Pair.noteTerms(ctx, p.id, c.body.termsVersion);
  return c.ok ? { ok: true, quote: kept(c.body, q.sig), body: c.body } : { ok: false, reason: c.reason };
}

/**
 * Did the workshop's offer go UP between two quotes? Its price, its shipping to any zone (a zone it stopped delivering counts as up), or its terms version.
 * Pure. A first quote (no `before`) is not a rise.
 */
export function rose(before, after) {
  if (!before) return false;
  if (after.unitCents > before.unitCents || after.termsVersion > before.termsVersion || after.shipFrom !== before.shipFrom) return true;
  return Ship.ZONES.some((z) => before.shipCents[z] !== null && (after.shipCents[z] === null || after.shipCents[z] > before.shipCents[z]));
}

/**
 * Keep a new quote on a product of this shop made by a workshop. When the offer rose (see `rose`) or the price is now below the floor, the product goes off sale and
 * is marked `held: "price"` (the dashboard task). A quote issued under other terms than the ones this shop ACCEPTED is refused and not kept: the product goes off
 * sale the same way, and the pairing shows "Conditions changed: to review" (pairing.mjs noteTerms) until a person reads and accepts them; then the quotes of that
 * pairing are asked again (refreshPairing). Saving a price never ends that pause by itself (netprice.mjs quoteRefusal). → { ok: true, paused } | { ok: false, reason }
 */
export async function applyQuote(ctx, productId, quote, now = Date.now()) {
  return L.withLock(`${ctx.instance.key}|product|${productId}`, async () => {
    const product = await D.getProduct(ctx, productId);
    const net = D.netOf(product);
    if (!net) return { ok: false, reason: "unknown" };
    const p = await workshopPairing(ctx, net.pairing);
    if (!p) return { ok: false, reason: "pairing" };
    const c = checkQuote(quote, p, { productId: net.productId, variantId: net.variantId, currency: L.currencyOf(ctx), now });
    if (!c.ok) return { ok: false, reason: c.reason };
    if (c.body.termsVersion !== Number(p.termsVersionAccepted)) {
      await Pair.noteTerms(ctx, p.id, c.body.termsVersion);
      if (!net.held || product.status !== "draft") {
        const { id, at, ...data } = product;
        await ctx.api.store.update(id, { ...data, status: "draft", net: { ...net, held: "price" } });
        if (!net.held) await log(ctx, "shop.net.paused", { product: product.id });
      }
      return { ok: false, reason: "terms", paused: true };
    }
    const before = NP.quoteBody(net.quote);
    const next = { ...product, net: { ...net, quote: kept(c.body, quote.sig) } };
    const f = await NP.productFloor(ctx, next, { now });
    const price = product.variants[0]?.price ?? 0;
    const pause = rose(before, c.body) || !f.ok || price < f.floor;
    if (pause) next.net.held = "price";
    const { id, at, ...data } = next;
    await ctx.api.store.update(id, { ...data, ...(pause ? { status: "draft" } : {}) });
    if (pause && !net.held) await log(ctx, "shop.net.paused", { product: product.id });
    return { ok: true, paused: pause };
  });
}

/** Scheduled: ask again for the quotes that end within QUOTE_REFRESH_MS, REFRESH_BATCH per run. A pairing that cannot answer leaves the quote as it is (it then ends). */
export async function refreshQuotes(ctx, now = Date.now()) {
  if (!Net.requireSingleServer(ctx).ok) return { asked: 0 };
  let asked = 0;
  for (const product of await D.listProducts(ctx)) {
    if (asked >= REFRESH_BATCH) break;
    const net = D.netOf(product);
    const b = net ? NP.quoteBody(net.quote) : null;
    if (!net || (b && b.validUntil - now > QUOTE_REFRESH_MS)) continue;
    asked++;
    const r = await askQuote(ctx, net.pairing, net.productId, net.variantId, now);
    if (r.ok) await applyQuote(ctx, product.id, r.quote, now);
  }
  return { asked };
}

/** After a person accepted new terms: ask again the quotes of the products made by that workshop (bounded), so the pause ends as soon as a price is saved. */
export async function refreshPairing(ctx, pairingId, now = Date.now()) {
  let asked = 0;
  for (const product of await D.listProducts(ctx)) {
    const net = D.netOf(product);
    if (!net || net.pairing !== pairingId) continue;
    if (++asked > CATALOG_PAGE) break;
    const r = await askQuote(ctx, pairingId, net.productId, net.variantId, now);
    if (r.ok) await applyQuote(ctx, product.id, r.quote, now);
  }
  return { asked: Math.min(asked, CATALOG_PAGE) };
}

/** The products paused because the workshop's price changed: the dashboard task (right "manage"). */
export async function priceChangedCount(ctx) {
  try { return (await D.listProducts(ctx)).filter((p) => D.netOf(p)?.held === "price").length; } catch { return 0; }
}
