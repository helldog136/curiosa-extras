// Shop (EXPERIMENTAL prototype): products, carts, orders in ctx.api.store.
// Collections: products, reservations (see stock.mjs), carts, orders.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, hashToken, clean, num, idOk, parseMoney, DEFAULT_LABEL } = await import(`./lib.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);   // the customer text of a product made by a workshop (an option per product, off by default)

const view = (r) => ({ id: r.id, at: r.createdAt, ...r.data });

// ── Products ───────────────────────────────────────────────────────────────────────────────────────────────────
export async function listProducts(ctx, { published = false } = {}) {
  const rows = (await ctx.api.store.page("products", { order: "asc", limit: LIMITS.products })).items.map(view);
  return published ? rows.filter((p) => p.status === "published") : rows;
}
export async function getProduct(ctx, id) {
  if (!idOk(id)) return null;
  const r = await ctx.api.store.get(id);
  return r && r.data && Array.isArray(r.data.variants) && r.data.title !== undefined ? view(r) : null;
}
/** Validate and normalise what the seller typed. Returns { value } or { errors }. Only kind "physical" is enabled in this prototype. */
const UPLOAD = /^\/uploads\/[0-9a-f-]{36}\.(?:png|jpg|webp|gif)$/;
/** The gallery field posts a JSON list of { src, label }. Only the site's own uploaded images are accepted (the core checks too, but an action never trusts its input). */
export function parsePhotos(text) {
  let list;
  try { list = JSON.parse(String(text ?? "[]")); } catch { return { ok: false }; }
  if (!Array.isArray(list) || list.length > LIMITS.photos) return { ok: false };
  const seen = new Set(), out = [];
  for (const it of list) {
    const src = typeof it === "string" ? it : it?.src;
    if (typeof src !== "string" || !UPLOAD.test(src)) return { ok: false };
    if (seen.has(src)) continue;
    seen.add(src);
    out.push({ src, alt: clean(typeof it === "object" ? it.label : "", LIMITS.photoAlt) });
  }
  return { ok: true, list: out };
}
/**
 * What a product costs the seller (`costCents`, null = unknown: dormant, shown nowhere) and the margin the seller wants on the price (`marginBp`, hundredths of a percent;
 * used only as the pre-filled suggestion of "Create a product with a workshop", netproduct.mjs, which the person can change). A product stored before these existed simply lacks them: read it through `costOf` and `marginOf`, never rewrite it for that.
 */
export const DEFAULT_MARGIN_BP = 2000, MAX_MARGIN_BP = 9999;
export const costOf = (p) => (Number.isSafeInteger(p?.costCents) && p.costCents >= 0 ? p.costCents : null);
export const marginOf = (p) => (Number.isInteger(p?.marginBp) && p.marginBp >= 0 && p.marginBp <= MAX_MARGIN_BP ? p.marginBp : DEFAULT_MARGIN_BP);
/**
 * Where a product comes from when it is not the shop's own (`source` = { name, url, origin }). Absent for the shop's own products. A product made by a workshop carries the
 * workshop's name (origin "workshop", netproduct.mjs): « by <name> » is shown on the shop page, in the cart and checkout, on the order page and in the first e-mail.
 * It is filled only by the network, never by what the browser sends, never by a setting. `sourceOf` reads it with the same bounds on an old or damaged document (anything else = no source).
 */
export function sourceOf(x) {
  const s = x?.source;
  if (!s || typeof s !== "object") return null;
  const name = clean(s.name, LIMITS.name), origin = clean(s.origin, 40);
  let url = "";
  try { const u = new URL(String(s.url ?? "")); if (u.protocol === "https:" && !u.username && !u.password) url = u.toString().slice(0, 300); } catch { /* no address */ }
  return name && url && origin ? { name, url, origin } : null;
}
/**
 * A product of THIS shop made by a paired workshop: `net` = { pairing (this shop's pairing id), productId, variantId (the workshop's), quote (the signed quote kept as
 * received, see netcatalog.mjs), held ("" or "price": paused because the workshop's price went up), and what it looks like (see netLookOf) }. Filled only by the network
 * (netcatalog.mjs, netproduct.mjs), never from a field the browser sends. Read with bounds; anything else = not a network product.
 */
export function netOf(x) {
  const n = x?.net;
  if (!n || typeof n !== "object" || !/^[a-z2-7]{16}$/.test(String(n.pairing)) || !idOk(n.productId) || !idOk(n.variantId) || !n.quote || typeof n.quote !== "object") return null;
  const look = netLookOf(n);
  return { pairing: n.pairing, productId: n.productId, variantId: n.variantId, quote: n.quote, held: n.held === "price" ? "price" : "", ...look };
}
/** This shop's own uploaded visual (png, jpeg, webp): kept (claimed) by the shop, removed with the product. */
export const VISUAL_URL = /^\/uploads\/[0-9a-f-]{36}\.(?:png|jpg|webp)$/;
/**
 * What a product made by a workshop LOOKS like (netproduct.mjs, N5), read with bounds: `templateUrl` (the workshop's template image, a reference to its page: never copied
 * here), `zone` (the print zone in hundredths of a percent, as the catalogue sends it) and `visual` (this shop's visual). A field that does not hold is simply absent.
 */
function netLookOf(n) {
  const out = {};
  try { const u = new URL(String(n.templateUrl ?? "")); if (u.protocol === "https:" && !u.username && !u.password && String(n.templateUrl).length <= 300) out.templateUrl = u.toString(); } catch { /* no template */ }
  const z = n.zone, bp = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 10_000;
  if (z && typeof z === "object" && [z.x, z.y, z.w, z.h].every(bp) && z.w > 0 && z.h > 0 && z.x + z.w <= 10_000 && z.y + z.h <= 10_000) out.zone = { x: z.x, y: z.y, w: z.w, h: z.h };
  if (typeof n.visual === "string" && VISUAL_URL.test(n.visual)) out.visual = n.visual;
  if (n.rights === true) out.rights = true;   // the person said, when creating it, that they may have this visual printed (sent with every network order)
  // its design (netdesign.mjs): the id of the design negotiated with the workshop, and its key once VALIDATED ("" before): an order names both
  const d = n.design;
  if (d && typeof d === "object" && /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/.test(String(d.id)) && (d.key === "" || /^[0-9a-f]{64}$/.test(String(d.key)))) out.design = { id: d.id, key: d.key };
  // the customer text (custom.mjs): only when the shop turned it on for THIS product; absent on every product made before it existed
  const custom = Custom.optionOf(n.custom);
  if (custom) out.custom = custom;
  return out;
}
const wholeOrNaN = (v) => (typeof v === "number" ? v : typeof v === "string" && /^\d{1,9}$/.test(v.trim()) ? Number(v) : NaN);
export function normaliseProduct(values, existing) {
  const errors = {};
  const title = clean(values.title, LIMITS.title);
  if (!title) errors.title = "title";
  const price = parseMoney(values.price);
  if (price === null || price === 0) errors.price = "price";
  const mode = ["tracked", "single", "unlimited"].includes(values.stockMode) ? values.stockMode : "tracked";
  const onHand = mode === "single" ? 1 : mode === "unlimited" ? 0 : values.onHand === undefined && existing ? (existing.variants[0].onHand ?? 0) : num(values.onHand, NaN, 0, LIMITS.maxStock);   // the field is absent for a product that is not counted: keep what is there
  if (mode === "tracked" && !Number.isFinite(onHand)) errors.onHand = "stock";
  const taxRate = values.taxRate === undefined || values.taxRate === "" ? 0 : Math.round(Number(String(values.taxRate).replace(",", ".")) * 100);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 10_000) errors.taxRate = "tax";
  // Extra variants. The window of a product never sends them: they are edited one by one (see `normaliseVariant`), so with no `variants` text the ones already stored stay as they are.
  // The old one-line-per-variant text ("label | price | stock") is still read here, only as an adapter for callers and fixtures written before; no form offers it any more.
  const variants = [{ id: existing?.variants?.[0]?.id ?? "v1", label: "", price, stockMode: mode, onHand: Number.isFinite(onHand) ? onHand : 0 }];
  if (values.variants === undefined && existing) variants.push(...existing.variants.slice(1).map((x) => ({ ...x })));
  else {
    const lines = clean(values.variants, 2000, true).split("\n").map((l) => l.trim()).filter(Boolean);
    for (const [i, line] of lines.entries()) {
      const [label, p, s] = line.split("|").map((x) => x.trim());
      const vp = p ? parseMoney(p) : price;
      const vs = s === undefined || s === "" ? onHand : Number(s);
      if (!label || label.length > LIMITS.label || vp === null || !Number.isInteger(vs) || vs < 0 || vs > LIMITS.maxStock) { errors.variants = `line ${i + 1}`; break; }
      variants.push({ id: existing?.variants?.[i + 1]?.id ?? `v${i + 2}`, label, price: vp, stockMode: mode === "single" ? "single" : "tracked", onHand: mode === "single" ? 1 : vs });
    }
  }
  if (variants.length > LIMITS.variantsPerProduct) errors.variants = "too many";   // only reachable through the old text format above: the windows add options one at a time and stop at the limit (`label_too_many`)
  if (variants.length > 1) variants[0].label = clean(values.firstLabel, LIMITS.label) || (existing?.variants?.length > 1 ? existing.variants[0].label : "") || DEFAULT_LABEL;
  let photos = existing?.photos ?? [];
  if (values.photos !== undefined) { const r = parsePhotos(values.photos); if (r.ok) photos = r.list; else errors.photos = "photos"; }
  // Dormant fields: only written when given, kept when the product already has them, added with their defaults on a NEW product, left absent on an old one.
  const dormant = {};
  if (values.costCents !== undefined) {
    const c = values.costCents === null || values.costCents === "" ? null : wholeOrNaN(values.costCents);
    if (c !== null && !(Number.isInteger(c) && c >= 0 && c <= LIMITS.maxPrice)) errors.costCents = "cost"; else dormant.costCents = c;
  } else if (existing && "costCents" in existing) dormant.costCents = existing.costCents;
  else if (!existing) dormant.costCents = null;
  if (values.marginBp !== undefined) {
    const m = wholeOrNaN(values.marginBp);
    if (!(Number.isInteger(m) && m >= 0 && m <= MAX_MARGIN_BP)) errors.marginBp = "margin"; else dormant.marginBp = m;
  } else if (existing && "marginBp" in existing) dormant.marginBp = existing.marginBp;
  else if (!existing) dormant.marginBp = DEFAULT_MARGIN_BP;
  if (Object.keys(errors).length) return { errors };
  const source = sourceOf(existing);   // kept as it is on a product that has one; a new product never has one
  const net = netOf(existing);          // the same for a product made by a workshop
  return { value: { kind: "physical", ...dormant, ...(source ? { source } : {}), ...(net ? { net } : {}), ...(existing?.supplier ? { supplier: existing.supplier } : {}), photos, title, description: clean(values.description, LIMITS.description, true), status: values.published === undefined ? (existing?.status ?? "published") : values.published === "on" ? "published" : "draft", taxRate, variants } };
}
export async function saveProduct(ctx, id, value) {
  if (id) { const ok = await ctx.api.store.update(id, value); return ok ? id : null; }
  if ((await ctx.api.store.count("products")) >= LIMITS.products) return null;
  return ctx.api.store.add("products", value);
}
/** Seller edits the number in hand. The only writer of `onHand`. */
export async function setOnHand(ctx, productId, variantId, onHand) {
  const p = await getProduct(ctx, productId);
  const v = p?.variants.find((x) => x.id === variantId);
  if (!p || !v || !Number.isInteger(onHand) || onHand < 0 || onHand > LIMITS.maxStock) return false;
  v.onHand = v.stockMode === "single" ? Math.min(1, onHand) : onHand;
  const { id, at, ...data } = p;
  return ctx.api.store.update(id, data);
}

// ── Variants: one option of a product (label, price, stock), edited one at a time ─────────────────────────────────────
// The stored shape does not change: `product.variants` is a list of { id, label, price, stockMode, onHand }; the first one is the product itself (its label is empty while it is alone).
/** The next free option id: one above the highest `v<n>` in use, so an id of the list is never given twice. */
export function nextVariantId(variants) {
  const top = variants.reduce((m, v) => Math.max(m, Number(/^v(\d{1,6})$/.exec(v.id)?.[1] ?? 0)), 0);
  return `v${top + 1}`;
}
/** Validate one option typed by the seller. `base` is the option being edited (null = a new one). Returns { value } or { errors: { field: code } }. */
export function normaliseVariant(values, product, base, firstName = "") {
  const errors = {};
  const label = clean(values.label, LIMITS.label);
  const shown = (x) => (x.label === DEFAULT_LABEL ? firstName : x.label).toLowerCase();
  const same = (x) => x.id !== base?.id && shown(x) === label.toLowerCase();
  if (!label || label === DEFAULT_LABEL) errors.label = "label";
  else if (product.variants.some(same)) errors.label = "label_taken";
  const price = parseMoney(values.price);
  if (price === null || price === 0) errors.price = "price";
  const mode = base ? base.stockMode : product.variants[0].stockMode === "single" ? "single" : "tracked";
  let onHand = base ? base.onHand : 1;
  if (mode === "tracked") { onHand = values.onHand === undefined && base ? base.onHand : num(values.onHand, NaN, 0, LIMITS.maxStock); if (!Number.isFinite(onHand)) errors.onHand = "stock"; }
  else if (mode === "single") onHand = 1;
  if (!base && product.variants.length >= LIMITS.variantsPerProduct) errors.label = "label_too_many";
  if (Object.keys(errors).length) return { errors };
  // The first option keeps its neutral name when the seller leaves the name shown for it as it is.
  const keep = base?.label === DEFAULT_LABEL && firstName !== "" && label.toLowerCase() === firstName.toLowerCase();
  return { value: { id: base?.id ?? nextVariantId(product.variants), label: keep ? DEFAULT_LABEL : label, price, stockMode: mode, onHand } };
}
/** The list of options once `variant` is added (or replaces the one with its id). A product that was alone gets the neutral name for its first option (translated when shown), and the others keep theirs. */
export function withVariant(product, variant) {
  const list = product.variants.map((v) => ({ ...v }));
  const at = list.findIndex((v) => v.id === variant.id);
  if (at >= 0) list[at] = variant; else list.push(variant);
  if (list.length > 1 && !list[0].label) list[0].label = DEFAULT_LABEL;
  return list;
}
/** The list of options once `id` is taken out. When one is left, the product is simple again: its option has no name. */
export function withoutVariant(product, id) {
  const list = product.variants.filter((v) => v.id !== id).map((v) => ({ ...v }));
  if (list.length === 1) list[0].label = "";
  return list;
}
export async function saveVariants(ctx, product, variants) {
  const { id, at, ...data } = product;
  return ctx.api.store.update(id, { ...data, variants });
}

// ── Carts ──────────────────────────────────────────────────────────────────────────────────────────────────────
export async function findCart(ctx, token) {
  const r = await ctx.api.store.getByKey("carts", hashToken("cart", token));
  return r ? view(r) : null;
}
export async function createCart(ctx, token, expiresAt, now) {
  const id = await ctx.api.store.add("carts", { status: "open", lines: [], expiresAt, at: now }, { key: hashToken("cart", token) });
  return { id, status: "open", lines: [], expiresAt, at: now };
}
export async function saveCart(ctx, cart) {
  const { id, at, ...data } = cart;
  return ctx.api.store.update(id, data);   // `key` omitted = unchanged
}

/**
 * Is a file of this shop still used by a product (its photos, its workshop template, its visual) other than `exceptProduct`, or by an order line (the visual a network
 * order announces)? A claimed file is removed only when nothing uses it any more: two products may share one visual.
 */
export async function fileInUse(ctx, src, { exceptProduct = null } = {}) {
  if (typeof src !== "string" || !src) return false;
  for (const p of await listProducts(ctx)) {
    if (p.id === exceptProduct) continue;
    if ((p.photos ?? []).some((x) => x.src === src) || p.supplier?.templateUrl === src || p.net?.visual === src) return true;
  }
  let used = false;
  await eachOrder(ctx, (o) => { if (o.lines.some((l) => l.net?.visual === src)) { used = true; return false; } return true; });
  return used;
}

// ── Orders ─────────────────────────────────────────────────────────────────────────────────────────────────────
export async function listOrders(ctx) {
  return (await ctx.api.store.page("orders", { limit: 1000 })).items.map(view);
}
/** Every order, page by page (the list above stops at 1000): `fn(order)` for each one. Used by the scheduled passes and the data export, never by a page. */
export async function eachOrder(ctx, fn) {
  let cursor = null;
  do {
    const page = await ctx.api.store.page("orders", { limit: 1000, order: "asc", ...(cursor ? { cursor } : {}) });
    for (const r of page.items) if (r.data?.number && Array.isArray(r.data.lines)) { if ((await fn(view(r))) === false) return; }
    cursor = page.next ?? null;
  } while (cursor);
}
export async function getOrder(ctx, id) {
  if (!idOk(id)) return null;
  const r = await ctx.api.store.get(id);
  return r && r.data && r.data.number && Array.isArray(r.data.lines) ? view(r) : null;
}
export async function findOrderByToken(ctx, token) {
  const r = await ctx.api.store.getByKey("orders", hashToken("order", token));
  return r ? view(r) : null;
}
export async function saveOrder(ctx, order) {
  const { id, at, ...data } = order;
  return ctx.api.store.update(id, data);   // false when the order no longer exists
}
export const addOrder = (ctx, data, token) => ctx.api.store.add("orders", data, { key: hashToken("order", token) });
export const removeOrder = (ctx, id) => ctx.api.store.remove(id);

/** Gives the order a new tracking token: the old link stops working at once (the store key is the token's hash). Returns the new token and the old hash. */
export async function rotateOrderToken(ctx, order, token) {
  const { id, at, ...data } = order;
  const row = await ctx.api.store.get(id);
  if (!row) return null;
  await ctx.api.store.update(id, data, { key: hashToken("order", token) });
  return { oldKey: row.key };
}
export async function restoreOrderKey(ctx, orderId, key) { const row = await ctx.api.store.get(orderId); return row ? ctx.api.store.update(orderId, row.data, { key }) : false; }
