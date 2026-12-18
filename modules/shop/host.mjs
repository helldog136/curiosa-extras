// Shop (beta): the HOST of the workshop side (T-088 lot T2). Everything the workshop part of the shop needs from the rest of the shop, as ONE closed list of
// methods. It is the in-process face of the contract `shop.network` v1 (network.mjs offers the same methods as a service, to the module shop-custom-items only).
// Each method takes (ctx, args) and answers a plain object: { ok: true, ... } or { ok: false, reason } with a fixed reason. Nothing else of the shop is reachable
// through it: no generic read of a product or a row, never the private key (a quote is signed HERE and only the signature comes back), no journal line.
//
// The closed list (inputs → outputs; `now` is a number of milliseconds, optional, defaults to the clock):
//  - offerList()                                → { ok, items: [offer] }: the products whose workshop offer is on (stored `supplier.offered === true`), oldest first.
//  - offerRead({ productId })                   → { ok, product: offer | null }: one product, any offer state (null when there is none with this id).
//      offer = { id, title, variants: [{ id, label, price }], supplier: { offered, templateUrl, zone, gpsr: { material, care, manufacturer } } | null }
//      (the fields of a product that the workshop reads; supplier.mjs supplierOf reads `supplier` with its bounds).
//  - offerWrite({ productId, values })          → { ok, offer } | { ok: false, reason: "invalid" | "unknown" | "template" | "failed", errors? }: the workshop offer of one
//      product, written with supplier.mjs normaliseSupplierProduct (values: offered, template, zone, material, care, manufacturer). A new template must already
//      be a file of this shop, or, when the call carries the person who clicked (core `asCaller`: the method is listed in `callerRights` of the manifest, and
//      that person holds this shop's right OFFER_RIGHT), it is kept (claimed) for this shop with that person, as the window « For other shops » does (T-088 T4-1).
//      A plain service call carries no person: nothing is claimed.
//  - pairingRead({ pairingId })                 → { ok, pairing: { id, role, state, peerId, peerName, settlementMode, termsVersionAccepted } | null }. No key, no address.
//  - send({ kind, ref, message, now })          → { ok } | { ok: false, reason: "invalid" }: one message put in the shop's outbox (netorder.mjs), signed and sent later
//      by the shop with its key, through every check of the network. `message` = { op, body, route?, design? } with `op` one of the five SEND_OPS (order.answer,
//      order.state, order.settle, erase.receipt, design.answer), `route` absent (order route) or "design", `design` absent or "workshop". The BODY is the
//      caller's: the shop signs whatever body the allowed caller gives for one of these five ops (the receiving shop checks its fields). `kind`, the outbox key
//      prefix, is NOT free: it must be the one the shop forms itself for that op and body (kindOf below); any other kind is refused and takes no key.
//      `ref` = { id, pairing, role?, orderId? }.
//  - flush()                                    → { ok }: the outbox is sent now, in the background (the same as netorder.mjs flushSoon).
//  - signQuote({ quote })                       → { ok, sig } | { ok: false, reason: "invalid" | "pairing" | "unavailable" }: the ONE kind of object this shop signs and
//      hands back for its workshop part (SIGNABLE): a quote of netprice.mjs quoteBody (fixed fields, no other), for one of this shop's workshop pairings. Only the
//      signature leaves. (`send` signs too, but never returns a signature: see above.)
//  - shipping()                                 → { ok, shipping: { mode, homeCountry, flat, prices: { home, europe, world } } }: the shop's own shipping (shipping.mjs).
//  - shopState()                                → { ok, open, paused, currency, vatStatus }: open to the public, paused, its currency, its VAT statement ("charged",
//      "notCharged" or "" while the seller's identity is not complete).
//  - ticket({ kind, pairingId, id, title, now }) → { ok }: the ticket of a network order (kind "order") or of a design (kind "design") in the messaging (desk.mjs).
//  - ticketErase({ netOrderId, now })           → { ok }: the messages of a network order are erased (desk.mjs eraseOrderText), here and at the other shop.
//  - notifyOwner({ kind, id, version, now })    → { ok }: ONE e-mail to the owner, once per order (kind "order") or per design version (kind "design"), with a fixed
//      subject and a link to the shop's page, never a detail of the order (mail.mjs ownerNotice); off with the setting notifyOwner.
//  - settings()                                 → { ok, singleServer, retentionDays, currency, notifyOwner }.
//  - availability({ productId, variantId })     → { ok, state: "unknown" }: not used yet (T-090, lot T8). A FIXED neutral answer; nothing is read or stored.
//  - stockState({ direction, productId, variantId, state }) → { ok, state: "unknown", stored: false }: the event `stock.state`, received ("in") or to send ("out").
//      Not used yet (T-090, lot T8): declared, nothing is read, sent or stored.
//  - exportWorkshopData({ kind, cursor, limit }) → { ok, kind, items, next, count, digest } | { ok: false, reason: "kind" | "cursor" | "limit" | "failed" }: ONE page of
//      the workshop's data kept in this store, by closed lists of fields (workshopdata.mjs, T-088 T3); reads only, for lot T4b. Personal data under `personal`.
//  - pairingList()                              → { ok, items: [{ id, peerName, host }] }: this shop's WORKSHOP pairings (role "supplier"), oldest first, each with the
//      other shop's name and the host of its address (what a person recognises, as pairadmin.mjs hostOf), never its path, key or full address (T-088 T4-1).
//  - ticketRef({ kind, pairingId, id })         → { ok, ticket: { ref, href } | null } | { ok: false, reason: "invalid" }: the messaging ticket of a network order
//      (kind "order") or of a design (kind "design") of one of this shop's workshop pairings: its reference (the row of the ticket) and the link to the shop's
//      page that opens it (R25). Nothing of the ticket itself (T-088 T4-1).
//  - offerCandidates()                          → { ok, items: [{ id, title }] }: the products whose workshop offer is NOT on (no offer, or offered off), oldest
//      first: what a person may choose to offer to other shops. Their id and title only (T-088 T4-1).
//  - quoteCount({ pairingId, now })             → { ok, allowed } | { ok: false, reason: "invalid" | "pairing" }: WRITES one more quote of the day on the pairing row
//      of one of this shop's workshop pairings (the per-day limit QUOTES_PER_DAY of netcatalog.mjs, the day of `now`): `allowed` true and the count raised by one
//      while under the limit, else false and nothing written. Its only write: the pair { day, count } of that row (T-088 T4-1).
//  - fetchArtwork({ pairingId, path, token, expiresAt, now }) → { ok, artwork: { url, type, size, checkedAt }, contentHash } | { ok: false, reason: "invalid" |
//      "pairing" | "refused" | "unavailable" }: the visual of a design read at the other shop of one of this shop's workshop pairings, the same way and with the
//      same limits as the workshop side does it (netorder.mjs readArtwork: the PINNED address of the pairing, its read token, type by content, 8 MB, 8 s and
//      15 s, no retry). `path` is one `/uploads/` file (ART_PATH), `token` the read token the other shop gave, `expiresAt` its end (refused when past or too
//      far). A pairing that is not paired now (suspended by either shop, or ended) reads nothing and answers « unavailable » (T-088 T4-2): no request leaves,
//      and nothing is said about the file. What leaves the shop: `artwork.url`, the visual's own address on the other shop's site (that site's origin, which
//      the pinned address starts with, followed by `path`), which the workshop keeps and shows. What never leaves: the path of the pinned address (the other
//      shop's `/m/<key>` routes), the read token's answer and the pairing row (T-088 T4-1, T4-2).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
// Every neighbour is read when first needed, never at load: the workshop files import this file while netorder.mjs and its neighbours are still loading, and
// the order in which the shop's files load stays what it was. Once read, a neighbour is kept, so `flush` starts the outbox at once (a message is always put in
// the outbox with `send` first), as the code before T2 did.
const lazy = (load) => { let m = null; return Object.assign(async () => (m ??= await load()), { now: () => m }); };
const Lib = lazy(() => import(`./lib.mjs${v}`));
const Data = lazy(() => import(`./data.mjs${v}`));
const Sup = lazy(() => import(`./supplier.mjs${v}`));
const Ship = lazy(() => import(`./shipping.mjs${v}`));
const Mail = lazy(() => import(`./mail.mjs${v}`));
const State = lazy(() => import(`./state.mjs${v}`));
const Pair = lazy(() => import(`./pairing.mjs${v}`));
const Net = lazy(() => import(`./net.mjs${v}`));
const Price = lazy(() => import(`./netprice.mjs${v}`));
const Orders = lazy(() => import(`./netorder.mjs${v}`));
const Desk = lazy(() => import(`./desk.mjs${v}`));
const Promo = lazy(() => import(`./promo.mjs${v}`));
const WData = lazy(() => import(`./workshopdata.mjs${v}`));
const PA = lazy(() => import(`./pairadmin.mjs${v}`));
const Catalog = lazy(() => import(`./netcatalog.mjs${v}`));

/** The ops the workshop part may put in the outbox. */
export const SEND_OPS = Object.freeze(["order.answer", "order.state", "order.settle", "erase.receipt", "design.answer"]);
/**
 * The outbox key prefix (`kind`) of each op of `send`, formed from the message exactly as the shop's own workshop files form it (netorder.workshop.mjs move and
 * erase, netorder.mjs settle, netdesign.workshop.mjs answer). A closed list: a free kind could take a key the shop uses for something else (`order`, `erasereq`).
 * → the kind, or null when the op or the body cannot have one.
 */
export function kindOf(op, body) {
  const seq = Number.isSafeInteger(body?.seq) && body.seq > 0 ? body.seq : null;
  if (op === "order.answer") return "answer";
  if (op === "order.state") return ORDER_STATES.includes(body?.state) ? `state-${body.state}` : null;
  if (op === "erase.receipt") return "receipt";
  if (op === "order.settle") return seq ? `settle-${seq}` : null;
  if (op === "design.answer") return seq ? `danswer-${seq}` : null;
  return null;
}
/** The states an `order.state` message may carry (netorder.mjs reads these, nothing else). */
export const ORDER_STATES = Object.freeze(["shipped", "delivered", "cancelled"]);
/** The kinds of object this shop signs AND hands the signature back for its workshop part (`send` signs the five SEND_OPS but returns no signature). */
export const SIGNABLE = Object.freeze(["quote"]);
/** The neutral state of the availability methods (T-090): fixed until lot T8. */
export const UNKNOWN = "unknown";
/** The method names of the contract, in the order of the list above. */
export const METHODS = Object.freeze(["offerList", "offerRead", "offerWrite", "pairingRead", "send", "flush", "signQuote", "shipping", "shopState", "ticket", "ticketErase", "notifyOwner", "settings", "availability", "stockState", "exportWorkshopData", "pairingList", "ticketRef", "offerCandidates", "quoteCount", "fetchArtwork"]);
/**
 * The shop's right a person must hold for `offerWrite` to keep a new template file with them (asCaller): the right of the window « For other shops ».
 * It is a right of the SHOP's manifest and stays one when lot T4 gives shop-custom-items its own `supplier.manage`: the same id and the same defaults
 * (admin on, editor off, sensitive), pinned by tests/shop-workshop-imports.test.mjs (T-088 T4-2).
 */
export const OFFER_RIGHT = "supplier.manage";

const INVALID = Object.freeze({ ok: false, reason: "invalid" });
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const argsOf = (a) => (isObj(a) ? a : {});
const timeOf = (n) => (Number.isSafeInteger(n) && n > 0 ? n : Date.now());
const idOk = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(x);   // lib.mjs idOk
const textOk = (x, max) => typeof x === "string" && x.length > 0 && x.length <= max;

/** The fields of a product the workshop reads (a stored product may hold many more: they never leave). */
function offerOf(p) {
  const s = isObj(p.supplier) ? p.supplier : null;
  const g = isObj(s?.gpsr) ? s.gpsr : {};
  return {
    id: p.id, title: p.title,
    variants: (Array.isArray(p.variants) ? p.variants : []).map((x) => ({ id: x?.id, label: x?.label, price: x?.price })),
    supplier: s ? { offered: s.offered, templateUrl: s.templateUrl, zone: s.zone, gpsr: { material: g.material, care: g.care, manufacturer: g.manufacturer } } : null,
  };
}

/** A pairing as the workshop part may know it: its listed fields, never a key or an address (also what workshop.mjs gives the contract shop.workshop). */
export const pairingView = (p) => ({ id: p.id, role: p.role, state: p.state, peerId: p.peerId, peerName: p.peerName ?? "", settlementMode: p.settlementMode ?? "", termsVersionAccepted: Number(p.termsVersionAccepted) || 0 });

export const host = Object.freeze({
  async offerList(ctx) {
    const items = (await (await Data()).listProducts(ctx)).filter((p) => isObj(p.supplier) && p.supplier.offered === true).map(offerOf);
    return { ok: true, items };
  },
  async offerRead(ctx, args) {
    const { productId } = argsOf(args);
    const p = idOk(productId) ? await (await Data()).getProduct(ctx, productId) : null;
    return { ok: true, product: p ? offerOf(p) : null };
  },
  async offerWrite(ctx, args) {
    const { productId, values } = argsOf(args);
    if (!idOk(productId) || !isObj(values)) return INVALID;
    const [L, D, S] = await Promise.all([Lib(), Data(), Sup()]);
    return L.withLock(`${ctx.instance.key}|product|${productId}`, async () => {
      const p = await D.getProduct(ctx, productId);
      if (!p) return { ok: false, reason: "unknown" };
      const r = S.normaliseSupplierProduct(values, p.supplier);
      if (r.errors) return { ok: false, reason: "invalid", errors: { ...r.errors } };
      const before = S.supplierOf(p)?.templateUrl ?? "", after = r.value.templateUrl;
      if (after && after !== before) {
        // the person who clicked, carried by the core (asCaller + callerRights), with this shop's right: the new file is kept for this shop, as by the window
        const person = typeof ctx.can === "function" && ctx.can(OFFER_RIGHT) === true;
        const kept = person && (await ctx.api.files?.claim?.(after))?.ok === true;
        if (!kept && !(await ctx.api.files?.owns?.(after))) return { ok: false, reason: "template" };
      }
      const { id, at, ...data } = p;
      if (!(await ctx.api.store.update(id, { ...data, supplier: r.value }))) return { ok: false, reason: "failed" };
      if (before && before !== after) await ctx.api.files?.remove?.(before);
      return { ok: true, offer: offerOf({ ...p, supplier: r.value }) };
    });
  },
  async pairingRead(ctx, args) {
    const { pairingId } = argsOf(args);
    const p = typeof pairingId === "string" ? await (await Pair()).getPairing(ctx, pairingId) : null;
    return { ok: true, pairing: p ? pairingView(p) : null };
  },
  async send(ctx, args) {
    const { kind, ref, message, now } = argsOf(args);
    if (!textOk(kind, 100) || !isObj(ref) || !textOk(ref.id, 100) || !textOk(ref.pairing, 100) || !isObj(message) || !SEND_OPS.includes(message.op) || !isObj(message.body)) return INVALID;
    if ((message.route !== undefined && message.route !== "design") || (message.design !== undefined && message.design !== "workshop")) return INVALID;
    if (kind !== kindOf(message.op, message.body)) return INVALID;   // a closed kind per op: an unknown one takes no key of the outbox
    const data = { ...(message.route !== undefined ? { route: message.route } : {}), op: message.op, ...(message.design !== undefined ? { design: message.design } : {}), body: message.body };
    await (await Orders()).enqueue(ctx, kind, { id: ref.id, role: typeof ref.role === "string" ? ref.role : "", pairing: ref.pairing, orderId: typeof ref.orderId === "string" ? ref.orderId : "" }, data, timeOf(now));
    return { ok: true };
  },
  flush(ctx) {
    const NO = Orders.now();
    if (NO) NO.flushSoon(ctx); else Orders().then((m) => m.flushSoon(ctx), () => {});
    return Promise.resolve({ ok: true });
  },
  async signQuote(ctx, args) {
    const { quote } = argsOf(args);
    const [NP, N, P] = await Promise.all([Price(), Net(), Pair()]);
    const body = isObj(quote) ? NP.quoteBody(quote) : null;
    if (!body || Object.keys(quote).some((k) => !Object.hasOwn(body, k))) return INVALID;   // the fields of a quote, and no other
    if ((await P.getPairing(ctx, body.workshop))?.role !== "supplier") return { ok: false, reason: "pairing" };
    const key = await P.myKey(ctx);
    if (!key.ok) return { ok: false, reason: "unavailable" };
    return { ok: true, sig: N.sign(key.privateKey, NP.quoteSignedText(body)) };
  },
  async shipping(ctx) {
    const c = await (await Ship()).readConfig(ctx);
    const pr = isObj(c.prices) ? c.prices : {};
    return { ok: true, shipping: { mode: c.mode, homeCountry: c.homeCountry, flat: c.flat, prices: { home: pr.home, europe: pr.europe, world: pr.world } } };
  },
  async shopState(ctx) {
    const [St, S, L] = await Promise.all([State(), Sup(), Lib()]);
    return { ok: true, open: await St.isOpen(ctx), paused: await St.isPaused(ctx), currency: L.currencyOf(ctx), vatStatus: S.vatFromIdentity(await St.readIdentity(ctx)) };
  },
  async ticket(ctx, args) {
    const { kind, pairingId, id, title, now } = argsOf(args);
    if (!["order", "design"].includes(kind) || !textOk(pairingId, 100) || !textOk(id, 100) || typeof title !== "string") return INVALID;
    const desk = await Desk();
    if (kind === "order") await desk.orderTicket(ctx, { pairingId, netOrderId: id, title }, timeOf(now));
    else await desk.designTicket(ctx, { pairingId, designId: id, title }, timeOf(now));
    return { ok: true };
  },
  async ticketErase(ctx, args) {
    const { netOrderId, now } = argsOf(args);
    if (!textOk(netOrderId, 100)) return INVALID;
    await (await Desk()).eraseOrderText(ctx, netOrderId, { now: timeOf(now) });
    return { ok: true };
  },
  async notifyOwner(ctx, args) {
    const { kind, id, version, now } = argsOf(args);
    if (!["order", "design"].includes(kind) || !textOk(id, 100) || (kind === "design" && !Number.isSafeInteger(version))) return INVALID;
    const M = await Mail();
    const url = `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}`;
    if (kind === "order") await M.ownerNotice(ctx, `netorder:${id}`, "netMailSubject", "netMailBody", { url }, timeOf(now));
    else await M.ownerNotice(ctx, `netdesign:${id}:${version}`, "designMailSubject", "designMailBody", { url }, timeOf(now));
    M.flushSoon(ctx);
    return { ok: true };
  },
  async settings(ctx) {
    const [L, Pr] = await Promise.all([Lib(), Promo()]);
    return { ok: true, singleServer: Pr.singleServer(ctx), retentionDays: L.retentionDaysOf(ctx), currency: L.currencyOf(ctx), notifyOwner: ctx.setting("notifyOwner") !== false };
  },
  async availability() { return { ok: true, state: UNKNOWN }; },
  async stockState() { return { ok: true, state: UNKNOWN, stored: false }; },
  async exportWorkshopData(ctx, args) { return (await WData()).exportWorkshopData(ctx, args); },
  async pairingList(ctx) {
    const [P, A] = await Promise.all([Pair(), PA()]);
    return { ok: true, items: (await P.listPairings(ctx)).filter((p) => p.role === "supplier").map((p) => ({ id: p.id, peerName: String(p.peerName ?? ""), host: A.hostOf(p.peerUrl) })) };
  },
  async ticketRef(ctx, args) {
    const { kind, pairingId, id } = argsOf(args);
    if (!["order", "design"].includes(kind) || !textOk(pairingId, 100) || !textOk(id, 100)) return INVALID;
    if ((await (await Pair()).getPairing(ctx, pairingId))?.role !== "supplier") return { ok: true, ticket: null };   // a ticket of this shop's workshop pairings only
    const t = await (await Desk()).getTicket(ctx, pairingId, `${kind === "order" ? "o" : "g"}${id}`);
    return { ok: true, ticket: t ? { ref: String(t._row), href: `/admin/instances/${ctx.instance.id}?ticket=${t._row}` } : null };
  },
  async offerCandidates(ctx) {
    const items = (await (await Data()).listProducts(ctx)).filter((p) => !(isObj(p.supplier) && p.supplier.offered === true)).map((p) => ({ id: p.id, title: p.title }));
    return { ok: true, items };
  },
  async quoteCount(ctx, args) {
    const { pairingId, now } = argsOf(args);
    if (!textOk(pairingId, 100)) return INVALID;
    const [P, C, L] = await Promise.all([Pair(), Catalog(), Lib()]);
    const day = Math.floor(timeOf(now) / L.DAY);
    let workshop = false, allowed = false;
    await P.changePairing(ctx, pairingId, (x) => {
      if (x.role !== "supplier") return null;
      workshop = true;
      const c = x.quotes?.day === day ? Number(x.quotes.count) : 0;
      if (c >= C.QUOTES_PER_DAY) return null;
      allowed = true;
      return { ...x, quotes: { day, count: c + 1 } };
    });
    return workshop ? { ok: true, allowed } : { ok: false, reason: "pairing" };
  },
  async fetchArtwork(ctx, args) {
    const { pairingId, path, token, expiresAt, now } = argsOf(args);
    const [NO, N] = await Promise.all([Orders(), Net()]);
    if (!textOk(pairingId, 100) || typeof path !== "string" || !NO.TOKEN.test(String(token)) || !Number.isSafeInteger(expiresAt)) return INVALID;
    const t = timeOf(now);
    if (!NO.ART_PATH.test(path) || expiresAt <= t || expiresAt > t + NO.TOKEN_TTL_MS + N.WINDOW_MS) return { ok: false, reason: "refused" };   // the same refusals as the workshop side
    const p = await (await Pair()).getPairing(ctx, pairingId);
    if (p?.role !== "supplier") return { ok: false, reason: "pairing" };
    if (p.state !== "paired") return { ok: false, reason: "unavailable" };   // suspended or ended: nothing is read from the other shop (T-088 T4-2)
    const r = await NO.readArtwork(ctx, p, { path, token, expiresAt }, t);
    if (!r.ok) return { ok: false, reason: r.code === "unavailable" ? "unavailable" : "refused" };
    return { ok: true, artwork: { url: r.artwork.url, type: r.artwork.type, size: r.artwork.size, checkedAt: r.artwork.checkedAt }, contentHash: r.contentHash };
  },
});
