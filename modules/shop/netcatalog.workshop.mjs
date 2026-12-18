// Shop (beta): the WORKSHOP side of netcatalog.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netcatalog.mjs imports this file and re-exports it.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network); its plain tools are workshop.lib.mjs,
// and the few names it shares with netcatalog.mjs are copied below (checked against netcatalog.mjs by tests/shop-workshop-imports.test.mjs). A host that does not
// answer (`ok` not true: « unavailable », « failed », « denied »…) gives the fixed answer « unavailable », never an exception.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs, net.mjs, netprice.mjs, supplier.mjs: T-088 T4-2)
const Net = L, Sup = L, NP = L;
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
// @verbatim netcatalog.mjs
export const CATALOG_PAGE = 50;

const PAGE_BYTES = 200 * 1024;

export const QUOTE_TTL_MS = 14 * L.DAY;

export const QUOTE_KEEP_MS = 30 * L.DAY;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const sameDigest = (a, b) => typeof a === "string" && /^[0-9a-f]{64}$/.test(a) && a === b;   // a digest is not a secret: a plain comparison
const no = (code, abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });

const siteOf = (ctx) => String(ctx.api.siteUrl ?? "").replace(/\/+$/, "");
// @end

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
  const t = await L.workshopTerms(ctx);   // the workshop's own terms (its documents config/supplier and supplierTerms)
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
  const list = await host.offerList(ctx);
  if (list?.ok !== true || !Array.isArray(list.items)) return no("unavailable");   // the shop does not answer: nothing is listed
  const offered = list.items.map((x) => [x, offeredOf(x)]).filter(([, s]) => s);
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

/** `quote.ask` { productId, variantId } → { ok: true, body: { quote } } | a fixed refusal. The digest of the quote is kept before it is answered. */
export async function onQuote(ctx, p, env, now = Date.now()) {
  if (p.role !== "supplier") return no("refused", true);
  const b = env.body;
  if (!isObj(b) || !L.idOk(b.productId) || !L.idOk(b.variantId)) return no("refused", true);
  const w = await workshopOpen(ctx);
  if (!w) return no("closed");
  const read = await host.offerRead(ctx, { productId: b.productId });
  if (read?.ok !== true) return no("unavailable");
  const product = read.product;
  const variant = product?.variants.find((x) => x.id === b.variantId);
  if (!product || !variant) return no("refused");   // gone since the catalogue was read: not a broken rule
  if (!Net.gate({ shopPaused: false, pairing: { suspended: false }, product: { paused: !offeredOf(product) } }).open) return no("closed");
  // a per-day count on the pairing: each quote is a row kept for weeks (the shop keeps the count on its pairing row: host quoteCount, T-088 T4-1)
  const count = await host.quoteCount(ctx, { pairingId: p.id, now });
  if (count?.ok !== true) return no("unavailable");
  if (count.allowed !== true) return no("limit");
  const [sh, st] = [await host.shipping(ctx), await host.settings(ctx)];
  if (sh?.ok !== true || st?.ok !== true) return no("unavailable");
  const ship = shipOffer(sh.shipping);
  const { currency } = st;
  const body = {
    quoteId: Net.newMessageId(), client: p.peerId, workshop: p.id, productId: product.id, variantId: variant.id, unitCents: variant.price, currency,
    shipFrom: ship.from, shipCents: ship.cents, vatStatus: w.vatStatus, termsVersion: w.version, issuedAt: now, validUntil: now + QUOTE_TTL_MS,
  };
  const checked = NP.quoteBody(body);
  if (!checked) return no("refused");
  const signed = await host.signQuote(ctx, { quote: checked });   // the key stays in the shop: only the signature comes back
  if (signed?.ok !== true) return no(["invalid", "pairing"].includes(signed?.reason) ? "refused" : "unavailable");
  await ctx.api.store.add("netQuotes", { pairing: p.id, digest: Net.digestOf(checked), validUntil: checked.validUntil, expiresAt: checked.validUntil + QUOTE_KEEP_MS, usedAt: null }, { key: checked.quoteId });
  return { ok: true, body: { quote: { ...checked, sig: signed.sig } } };
}

/**
 * A quote is ONE order (threat M8). Called on the workshop when an order arrives from the pairing `pairingId` (this shop's id of it) with a copy of the quote.
 * The copy is checked against the DIGEST this shop kept when it issued the quote (not only against its signature): same pairing, same content, not expired,
 * never used. The check and the mark "used" run under one lock of this process (the network runs on one server, see net.mjs).
 * `mark: false` checks without marking (netorder.mjs checks a quote before it reads the visual, and marks it only when the order is kept).
 * → { ok: true, quote } | { ok: false, reason: "unavailable" (the shop does not answer) | "single_server" | "malformed" | "unknown" | "pairing" | "tampered" | "expired" | "used" }
 */
export async function consumeQuote(ctx, pairingId, quote, now = Date.now(), { mark = true } = {}) {
  const s = await host.settings(ctx);
  if (s?.ok !== true) return { ok: false, reason: "unavailable" };
  if (!s.singleServer) return { ok: false, reason: "single_server" };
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

