// Shop (beta): the WORKSHOP side of netcatalog.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netcatalog.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const Sup = await import(`./supplier.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
let CATALOG_PAGE, PAGE_BYTES, QUOTES_PER_DAY, QUOTE_KEEP_MS, QUOTE_TTL_MS, isObj, no, sameDigest, siteOf;   // from netcatalog.mjs (wire)
export function wire(shared) { ({ CATALOG_PAGE, PAGE_BYTES, QUOTES_PER_DAY, QUOTE_KEEP_MS, QUOTE_TTL_MS, isObj, no, sameDigest, siteOf } = shared); }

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
  const offered = (await host.offerList(ctx)).items.map((x) => [x, offeredOf(x)]).filter(([, s]) => s);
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
  const product = (await host.offerRead(ctx, { productId: b.productId })).product;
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
  const ship = shipOffer((await host.shipping(ctx)).shipping);
  const { currency } = await host.settings(ctx);
  const body = {
    quoteId: Net.newMessageId(), client: p.peerId, workshop: p.id, productId: product.id, variantId: variant.id, unitCents: variant.price, currency,
    shipFrom: ship.from, shipCents: ship.cents, vatStatus: w.vatStatus, termsVersion: w.version, issuedAt: now, validUntil: now + QUOTE_TTL_MS,
  };
  const checked = NP.quoteBody(body);
  if (!checked) return no("refused");
  const signed = await host.signQuote(ctx, { quote: checked });   // the key stays in the shop: only the signature comes back
  if (!signed.ok) return no(signed.reason === "unavailable" ? "unavailable" : "refused");
  await ctx.api.store.add("netQuotes", { pairing: p.id, digest: Net.digestOf(checked), validUntil: checked.validUntil, expiresAt: checked.validUntil + QUOTE_KEEP_MS, usedAt: null }, { key: checked.quoteId });
  return { ok: true, body: { quote: { ...checked, sig: signed.sig } } };
}

/**
 * A quote is ONE order (threat M8). Called on the workshop when an order arrives from the pairing `pairingId` (this shop's id of it) with a copy of the quote.
 * The copy is checked against the DIGEST this shop kept when it issued the quote (not only against its signature): same pairing, same content, not expired,
 * never used. The check and the mark "used" run under one lock of this process (the network runs on one server, see net.mjs).
 * `mark: false` checks without marking (netorder.mjs checks a quote before it reads the visual, and marks it only when the order is kept).
 * → { ok: true, quote } | { ok: false, reason: "single_server" | "malformed" | "unknown" | "pairing" | "tampered" | "expired" | "used" }
 */
export async function consumeQuote(ctx, pairingId, quote, now = Date.now(), { mark = true } = {}) {
  if (!(await host.settings(ctx)).singleServer) return { ok: false, reason: "single_server" };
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

