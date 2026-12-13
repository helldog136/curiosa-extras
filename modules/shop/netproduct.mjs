// Shop (beta): CREATE A PRODUCT WITH A WORKSHOP (N5), on the shop that sells. Read with netcatalog.mjs (the catalogue and the quotes, signed), netprice.mjs (the floor).
// The path, from the products area of the main tab (right "manage"):
//  1. « Create a product with a workshop » (only while a pairing with a workshop is paired and its terms accepted; otherwise one sentence and the way to the tab
//     "Paired shops" for the people who can pair). It opens `?make=1`: the workshop's products in ONE table with a live search (name, workshop price), 50 a page.
//  2. « Choose » on a line opens a window: the visual (one image of this shop) and the selling price (pre-filled: workshop price + the default margin, rounded up, and
//     never below the floor), the sentence under it says the lowest price. Title, description and margin are under « More options ». One click creates it.
//  3. The product is a DRAFT, attributed to the workshop (`source`: « by <name> » everywhere a customer reads it), and keeps a reference to the workshop's product, option,
//     template and zone, the signed quote (whose price drives the pause when it rises) and the visual (claimed, removed with the product). `?preview=<id>` shows the
//     product's section « Design » (designadmin.mjs: its state, the visual in the print zone, the one next step of the design) and the separate « Put on sale »,
//     shown once the DESIGN is validated by the workshop (netdesign.mjs).
// What the browser sends is never trusted: the window carries only a random id of the list this person read (kept in this process's memory 15 minutes, like the
// pairing screens), the action reads the workshop's item from there, checks the quote again and computes the floor itself.
// The workshop's template image lives on ANOTHER site: the core shows no image of an undeclared host in the administration, and `ctx.api.net` reads text only, so the
// list shows no thumbnail and the preview draws the print zone on a neutral frame (no copy of the other shop's file is made).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);   // the design negotiated with the workshop: « Put on sale » needs it validated
const DA = await import(`./designadmin.mjs${v}`);   // its section « Design » on the product's page

export const RIGHT = "manage";
const can = (ctx, right = RIGHT) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const fail = (ctx, key) => ({ error: ctx.t(key) });
const centsToText = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
const money = (ctx, c) => L.formatMoney(c, L.currencyOf(ctx), ctx.locale);
/** The floor error, ONE sentence under the price: the minimum and an example (the minimum rounded up to a whole unit), both in the site's own number format. */
export const floorError = (ctx, floor) => ctx.t("errNetFloor", { min: money(ctx, floor), example: money(ctx, Math.ceil(floor / 100) * 100) });
/** A number in the person's own format (« 99,99 » in French), for the bounds a help sentence says. */
const numText = (ctx, n) => new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 2 }).format(n);
const TOKEN = /^[a-z2-7]{16}$/;
/** Workshops shown at once on the list (each is one signed question). */
const MAX_WORKSHOPS = 5;

/** A pairing this shop can create products with: it sells, the pairing is paired with the workshop's key pinned, and no newer terms wait for a person. */
export const readyPairing = (p) => Boolean(p) && p.role === "client" && p.state === "paired" && Boolean(p.peerKey) && !Pair.termsToReview(p);
export async function readyWorkshops(ctx) {
  try { return (await Pair.listPairings(ctx)).filter(readyPairing).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)); } catch { return []; }
}
const nameOf = (p) => L.clean(p.peerName || PA.hostOf(p.peerUrl), L.LIMITS.name);

/** The proposed price: the workshop price plus the margin, rounded UP to the cent. Pure. */
export const proposedCents = (unitCents, marginBp) => Math.ceil((unitCents * (10_000 + marginBp)) / 10_000);
/** The margin typed as a percent ("20", "12,5"), in hundredths of a percent, or null. */
export function parseMarginBp(text) {
  const t = String(text ?? "").trim().replace(",", ".");
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(t)) return null;
  const bp = Math.round(Number(t) * 100);
  return bp >= 0 && bp <= D.MAX_MARGIN_BP ? bp : null;
}
const marginText = (bp) => String(bp / 100);
/** The sentence of a floor that cannot be computed (the same words as the product window, admin.mjs). */
const floorKey = (reason) => (reason === "fees" || reason === "impossible" ? "errNetFees" : reason === "undelivered" ? "errNetUndelivered" : reason === "terms" ? "errNetTermsReview" : reason === "currency" ? "errNetCurrency" : "errNetQuote");

// ── The products area: the way in ─────────────────────────────────────────────────────────────────────────────
/** The button of the products area, or (no workshop ready) one sentence and the way to the tab for the people who can pair. Nothing for the others. */
export async function entry(ctx) {
  if (!can(ctx)) return { link: null, blocks: [] };
  if ((await readyWorkshops(ctx)).length) return { link: { label: ctx.t("makeCreate"), href: "?make=1" }, blocks: [] };
  if (!can(ctx, PA.RIGHT)) return { link: null, blocks: [] };
  return { link: null, blocks: [{ type: "markdown", text: ctx.t("makeNoWorkshop") }, { type: "links", touch: true, items: [{ label: ctx.t("makeOpenPairings"), href: PA.HERE }] }] };
}

// ── The list of a workshop's products ─────────────────────────────────────────────────────────────────────────
/** The list read for this person: kept in memory (a random id in the address), so the window and the action never take a product or a price from the browser. */
async function readList(ctx, q) {
  const kept = PA.stashGet(ctx, "make", one(q.t));
  if (kept) return { token: one(q.t), ...kept };
  const all = await readyWorkshops(ctx);
  const only = one(q.w);
  const targets = (TOKEN.test(only) ? all.filter((p) => p.id === only) : all).slice(0, MAX_WORKSHOPS);
  const at = Number.isSafeInteger(Number(one(q.at))) && Number(one(q.at)) > 0 ? Number(one(q.at)) : 0;
  const items = [], problems = [], more = [];
  for (const p of targets) {
    const r = await Cat.fetchCatalog(ctx, p.id, only ? at : 0);
    if (!r.ok) { problems.push({ name: nameOf(p), closed: r.reason === "closed" }); continue; }
    for (const it of r.items) for (const x of it.variants) items.push({ pairing: p.id, workshop: nameOf(p), item: it, variantId: x.variantId, label: x.label, unitCents: x.unitCents });
    if (r.next !== null) more.push({ pairing: p.id, name: nameOf(p), at: r.next });
  }
  const token = PA.newToken();
  const data = { items: items.slice(0, Cat.CATALOG_PAGE * MAX_WORKSHOPS), problems, more, several: targets.length > 1 };
  PA.stashPut(ctx, "make", token, data);
  return { token, ...data };
}

/** `?make=1`: the page of the list (a page of its own, like the options of a product), and the window of the chosen line (`&t=<list>&pick=<line>`). */
export async function makePage(ctx, q) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRight") }, back];
  // A line of a list read too long ago (or never) is never mapped onto a new list: its number could name another product.
  const stale = one(q.pick) !== "" && !PA.stashGet(ctx, "make", one(q.t));
  const list = await readList(ctx, q);
  const here = `?make=1&t=${list.token}`;
  const blocks = [];
  if (stale) blocks.push({ type: "banner", tone: "warning", text: ctx.t("makeExpired"), href: "?make=1" });
  else if (one(q.pick) !== "") blocks.push(...(await makeDialog(ctx, list, one(q.pick), here)));
  blocks.push({ type: "heading", text: ctx.t("makeCreate") }, { type: "markdown", text: ctx.t("makeIntro") }, back);
  // A workshop that does not answer: one fixed sentence each (never its own words), then ONE way forward for all of them, asking again (never one identical
  // « Ask again » button per workshop).
  for (const x of list.problems) blocks.push({ type: "markdown", text: ctx.t(x.closed ? "makeClosed" : "makeUnreachable", { name: PA.mdText(x.name) }) });
  if (list.problems.length) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("makeRetry"), href: q.w ? `?make=1&w=${one(q.w)}&at=${one(q.at)}` : "?make=1" }] });
  if (!list.problems.length || list.items.length) {
    // T-082: two ready workshops or more: the workshop of each line is a written and coloured pill, with its quick filter (R30); one workshop: nothing to tell apart (R14).
    // A workshop that does not answer has its own line above (a fixed sentence and « Ask again »), and never hides the others; a suspended one is not asked.
    const several = list.several;
    blocks.push({
      type: "table", touch: true, columns: [ctx.t("makeColProduct"), ctx.t("makeColPrice"), ...(several ? [ctx.t("makeColWorkshop")] : [])], searchable: true, truncate: [0], pageSize: 50,
      ...(several ? { filters: [{ column: 2 }] } : {}),
      empty: ctx.t("makeEmpty"), rowIds: list.items.map((_, i) => String(i)),
      rows: list.items.map((x) => [x.label ? `${x.item.title} (${x.label})` : x.item.title, money(ctx, x.unitCents), ...(several ? [{ text: x.workshop, badge: "info" }] : [])]),
      rowActions: [{ label: ctx.t("makeChoose"), href: `${here}&pick={id}`, presentation: "dialog" }],
    });
  }
  for (const m of list.more) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("makeMore", { name: m.name }), href: `?make=1&w=${m.pairing}&at=${m.at}` }] });
  return blocks;
}

/** The product being made, as the floor reads it (the shop's own VAT rate starts at none: the product window sets it later). */
function draftOf(x, quote, price, extra = {}) {
  return { taxRate: 0, variants: [{ id: "v1", label: "", price }], net: { pairing: x.pairing, productId: x.item.productId, variantId: x.variantId, quote, held: "" }, ...extra };
}
/** The quote of the chosen line: the one kept with the list while it is still valid, else a new one from the workshop (one signed question). */
async function quoteOf(ctx, x, now = Date.now()) {
  const p = await Pair.getPairing(ctx, x.pairing);
  if (!readyPairing(p)) return { ok: false, reason: p && Pair.termsToReview(p) ? "terms" : "pairing" };
  if (x.quote && Cat.checkQuote(x.quote, p, { productId: x.item.productId, variantId: x.variantId, currency: L.currencyOf(ctx), now }).ok) return { ok: true, quote: x.quote, pairing: p };
  const r = await Cat.askQuote(ctx, x.pairing, x.item.productId, x.variantId, now);
  if (!r.ok) return { ok: false, reason: r.reason };
  x.quote = r.quote;   // kept with the list (memory): opening the window again asks nothing
  return { ok: true, quote: r.quote, pairing: p };
}
/** What the window starts with: the price proposed with the default margin, never below the floor when the floor is known. */
async function startPrice(ctx, x, quote) {
  const unit = NP.quoteBody(quote).unitCents;
  const proposed = proposedCents(unit, D.DEFAULT_MARGIN_BP);
  const f = await NP.productFloor(ctx, draftOf(x, quote, proposed));
  return { proposed: f.ok ? Math.max(proposed, f.floor) : proposed, floor: f };
}

async function makeDialog(ctx, list, pick, here) {
  const x = /^\d{1,4}$/.test(pick) ? list.items[Number(pick)] : null;
  if (!x) return [{ type: "banner", tone: "warning", text: ctx.t("makeExpired"), href: "?make=1" }];
  const q = await quoteOf(ctx, x);
  if (!q.ok) return [{ type: "banner", tone: "warning", text: ctx.t(q.reason === "terms" ? "errNetTermsReview" : "makeUnreachable", { name: x.workshop }), href: q.reason === "terms" ? PA.HERE : here }];
  const s = await startPrice(ctx, x, q.quote);
  const help = s.floor.ok ? ctx.t("makePriceHelp", { min: money(ctx, s.floor.floor) }) : ctx.t(s.floor.reason === "fees" ? "makeFeesHelp" : floorKey(s.floor.reason));
  const title = x.label ? `${x.item.title} (${x.label})` : x.item.title;
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "makeProduct", cancelHref: here, title: ctx.t("makeDialogTitle", { name: L.clipText(title, 16), workshop: L.clipText(x.workshop, 14) }), submitLabel: ctx.t("makeSubmit"),
    fields: [
      { name: "t", kind: "hidden", value: list.token },
      { name: "pick", kind: "hidden", value: pick },
      { name: "proposed", kind: "hidden", value: centsToText(s.proposed) },
      { name: "visual", label: ctx.t("makeFVisual"), kind: "gallery", accept: ["image"], max: 1, min: 1, required: true, value: "[]", help: ctx.t("makeVisualHelp") },
      // No `min`/`max` on the field: the core would write them in one notation for every language; the help says the minimum in the site's format, the action checks it.
      { name: "price", label: ctx.t("makeFPrice"), kind: "number", unit: L.currencyOf(ctx), required: true, value: centsToText(s.proposed), help },
      { name: "rights", label: ctx.t("makeFRights"), kind: "switch", required: true, value: "" },
      { name: "title", label: ctx.t("fTitle"), value: L.clean(title, L.LIMITS.title), example: ctx.t("exTitle"), folded: true },
      { name: "description", label: ctx.t("fDescription"), kind: "textarea", value: "", example: ctx.t("makeExDescription"), folded: true },
      { name: "margin", label: ctx.t("makeFMargin"), kind: "number", unit: "%", value: marginText(D.DEFAULT_MARGIN_BP), help: ctx.t("makeMarginHelp", { max: numText(ctx, D.MAX_MARGIN_BP / 100) }), folded: true },
    ],
  }];
}

// ── The page of a product made by a workshop ──────────────────────────────────────────────────────────────────
/** The visual in the print zone (designadmin.mjs draws it with the design's placement). */
export const previewHtml = (ctx, product, placement) => DA.previewHtml(ctx, product, placement);

/**
 * `?preview=<id>`: the product, its section « Design » (designadmin.mjs: the state, the visual in the print zone, the ONE next step of the design) and, once the
 * design is validated, « Put on sale » or what else blocks it (the floor, the fees) with the way to fix it. What the design section says is never said again here.
 */
export async function previewPage(ctx, id, { change = false, place = false, custom = false } = {}) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }, ...(can(ctx) ? [{ label: ctx.t("edit"), href: `?edit=${id}`, presentation: "dialog" }] : [])] };
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRight") }, back];
  const p = await D.getProduct(ctx, id);
  if (!p || !D.netOf(p)) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  const blocks = [...(change ? await DA.changeDialog(ctx, p.id) : []), ...(place ? await DA.placeDialog(ctx, p.id) : []), ...(custom ? await DA.customDialog(ctx, p.id) : []), { type: "heading", text: p.title }];
  const by = D.sourceOf(p);
  if (by) blocks.push({ type: "markdown", text: ctx.t("madeBy", { name: PA.mdText(by.name) }) });
  const g = await ND.saleGate(ctx, p);
  blocks.push(...(await DA.shopSection(ctx, p, g)));
  // the design validated: « Put on sale », or the floor that blocks it; a design not validated (or a pairing that does not run) is said by the section above
  if (p.status !== "published" && g.ok) {
    const f = await NP.productFloor(ctx, p);
    if (!f.ok) blocks.push({ type: "banner", tone: "warning", text: ctx.t(floorKey(f.reason)), href: f.reason === "fees" || f.reason === "impossible" ? "?tab=settings" : f.reason === "terms" ? PA.HERE : `?edit=${p.id}` });
    else if (D.netOf(p).held || p.variants[0].price < f.floor) blocks.push({ type: "banner", tone: "warning", text: floorError(ctx, f.floor), href: `?edit=${p.id}` });
    else blocks.push({ type: "adminForm", touch: true, action: "setPublished", submitLabel: ctx.t("makePublish"), fields: [{ name: "id", kind: "hidden", value: p.id }, { name: "enabled", kind: "hidden", value: "1" }] });
  }
  blocks.push(back);
  return blocks;
}

// ── The action ────────────────────────────────────────────────────────────────────────────────────────────────
export const actions = {
  /**
   * Create the product, as a DRAFT. Everything about the workshop's product comes from the list kept in memory and from a quote checked here; the browser gives the visual,
   * the price, and the folded title, description and margin. A price below the floor is refused under the price; a floor that cannot be computed for another reason
   * than the empty fees setting is refused too (with the fees empty, the draft is kept and « Put on sale » says what to fill in).
   */
  async makeProduct(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRight");
    const list = PA.stashGet(ctx, "make", String(values.t ?? ""));
    const x = list && /^\d{1,4}$/.test(String(values.pick ?? "")) ? list.items[Number(values.pick)] : null;
    if (!x) return fail(ctx, "makeExpired");
    const errors = {};
    const photos = D.parsePhotos(values.visual);
    const visual = photos.ok && photos.list.length === 1 && D.VISUAL_URL.test(photos.list[0].src) ? photos.list[0].src : null;
    if (!visual) errors.visual = ctx.t("makeErrVisual");
    // The person says the visual is theirs to print: every network order of this product carries it (netorder.mjs `artworkRights`).
    if (values.rights !== "on") errors.rights = ctx.t("makeErrRights");
    const marginBp = values.margin === undefined || String(values.margin).trim() === "" ? D.DEFAULT_MARGIN_BP : parseMarginBp(values.margin);
    if (marginBp === null) errors.margin = ctx.t("makeErrMargin");
    const typed = L.parseMoney(values.price);
    if (!typed || typed > L.LIMITS.maxPrice) errors.price = ctx.t("err_price");
    if (Object.keys(errors).length) return { errors };
    const q = await quoteOf(ctx, x);
    if (!q.ok) return fail(ctx, q.reason === "terms" ? "errNetTermsReview" : "makeQuoteFailed");
    const unit = NP.quoteBody(q.quote).unitCents;
    // The price left as proposed while the margin changed: the price follows the margin. A price the person typed is theirs.
    const untouched = L.parseMoney(values.proposed) === typed && marginBp !== D.DEFAULT_MARGIN_BP;
    const price = untouched ? proposedCents(unit, marginBp) : typed;
    const title = L.clean(values.title, L.LIMITS.title) || L.clean(x.label ? `${x.item.title} (${x.label})` : x.item.title, L.LIMITS.title);
    const base = D.normaliseProduct({ title, price: centsToText(price), stockMode: "unlimited", published: "", description: values.description ?? "" });
    if (base.errors) return { errors: { price: ctx.t("err_price") } };
    const product = {
      ...base.value, marginBp, status: "draft",
      source: { name: L.clean(q.pairing.peerName || PA.hostOf(q.pairing.peerUrl), L.LIMITS.name), url: q.pairing.peerUrl, origin: "workshop" },
      net: { pairing: x.pairing, productId: x.item.productId, variantId: x.variantId, quote: q.quote, held: "", templateUrl: x.item.templateUrl, zone: x.item.zone, visual, rights: true },
    };
    // Never at a loss: the same floor as the product window, the cart and the checkout.
    const f = await NP.productFloor(ctx, product);
    if (f.ok && price < f.floor) return { errors: { price: floorError(ctx, f.floor) } };
    if (!f.ok && f.reason !== "fees") return { errors: { price: ctx.t(floorKey(f.reason)) } };
    // The visual is kept (claimed) by the shop, or said under its field; it leaves with the product (admin.mjs deleteProduct).
    const c = await ctx.api.files.claim(visual);
    if (!c.ok && !(await ctx.api.files.owns(visual))) return { errors: { visual: ctx.t("errPhotoKept") } };
    const id = await D.saveProduct(ctx, null, product);
    if (!id) { if (c.ok) await ctx.api.files.remove(visual); return fail(ctx, "saveFailed"); }
    await ND.ensureDesign(ctx, id);   // its design, a draft: it goes to the workshop before the product can go on sale
    return { ok: ctx.t("makeCreated"), redirect: `?preview=${id}` };
  },
};
