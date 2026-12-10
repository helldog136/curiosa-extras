// Shop (not published): the DISCOUNT-CODE SCREEN (A7). A tab of the module's administration page ("Promo codes"): one sentence, one list (live search, status switch, one visible action and a menu),
// one window to create or change a code (the short path is a code and a discount; dates and limits are folded), a preview of what a code gives (computed here, on the server, with `priceOrder`),
// and the confirmation a code at 100 % needs. The engine and its rules are in promo.mjs; nothing here decides what a code is worth.
// Everything the browser sends is checked again here and again by `savePromo`: a form never proves anything.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { formatMoney, currencyOf, idOk, parseMoney } = await import(`./lib.mjs${v}`);
const { priceOrder } = await import(`./money.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);

const TAB = "promos";
export const HERE = `?tab=${TAB}`;
const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const centsToText = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
const NBSP = " ";

// ── Dates: a day of the site's time zone ↔ a moment ─────────────────────────────────────────────────────────────
const zoneOf = (ctx) => { try { new Intl.DateTimeFormat("en", { timeZone: ctx.timezone }); return String(ctx.timezone); } catch { return "UTC"; } };
/** How far the wall clock of `zone` is ahead of UTC at the moment `ms`, in milliseconds. */
function offsetAt(ms, zone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(ms));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(ms / 1000) * 1000;
}
/** The moment a day starts in `zone` (midnight, local time; the second pass settles the days where the clock changes). */
function startOfDay(zone, y, m, d) {
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - offsetAt(guess, zone);
  return guess - offsetAt(first, zone);
}
const dayOf = (ms, zone) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
const realDay = (y, m, d) => y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const parseDay = (text) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text); return m && realDay(Number(m[1]), Number(m[2]), Number(m[3])) ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null; };

/** The value the period field of the core shows for a code: "2026-12-01/2026-12-24", "2026-12-01/" (start only), "/2026-12-24" (end only), or "" (always). The last day is the day before the end moment. */
export function periodValue(promo, zone) {
  const from = promo?.startsAt ? dayOf(promo.startsAt, zone) : "", to = promo?.endsAt ? dayOf(promo.endsAt - 1, zone) : "";
  return from || to ? `${from}/${to}` : "";
}
/**
 * What the period field sends → { ok: true, startsAt, endsAt } (milliseconds or null; the last day is INCLUDED: the code ends when the next day starts)
 * or { ok: false, error: "period" | "yearly" }. A yearly period ("11-01/11-30") is refused: a code has dates, not a season.
 */
export function readPeriod(text, zone) {
  const raw = String(text ?? "").trim();
  if (!raw) return { ok: true, startsAt: null, endsAt: null };
  if (/^\d{2}-\d{2}\/\d{2}-\d{2}$/.test(raw)) return { ok: false, error: "yearly" };
  const m = /^(\d{4}-\d{2}-\d{2})?\/(\d{4}-\d{2}-\d{2})?$/.exec(raw);
  if (!m || (!m[1] && !m[2])) return { ok: false, error: "period" };
  const from = m[1] ? parseDay(m[1]) : null, to = m[2] ? parseDay(m[2]) : null;
  if ((m[1] && !from) || (m[2] && !to)) return { ok: false, error: "period" };
  const next = to ? new Date(Date.UTC(to.y, to.m - 1, to.d + 1)) : null;
  return { ok: true, startsAt: from ? startOfDay(zone, from.y, from.m, from.d) : null, endsAt: next ? startOfDay(zone, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()) : null };
}

// ── What a code looks like in words ─────────────────────────────────────────────────────────────────────────────
const percentText = (ctx, bp) => new Intl.NumberFormat(ctx.locale, { style: "percent", maximumFractionDigits: 2 }).format(bp / 10_000).replace(/ | | /g, NBSP);
/** "−20 %" or "−5.00 €". */
const discountText = (ctx, promo, currency) => `−${promo.kind === "percent" ? percentText(ctx, promo.valueBp) : formatMoney(promo.cents, currency, ctx.locale)}`;
const dayText = (ctx, ms, zone) => new Intl.DateTimeFormat(ctx.locale, { timeZone: zone, dateStyle: "medium" }).format(new Date(ms));
const oneLineText = (t) => t.replace(/\s/g, NBSP);   // the spaces of a date cannot break: a line of the list is one line high whatever the room
/** "1–24 Dec 2026", "From 1 Jan 2027", "Until 24 Dec 2026", or "" (no dates). The month is written in letters; the whole text stays on one line. */
function datesText(ctx, promo, zone) {
  const first = promo.startsAt, last = promo.endsAt ? promo.endsAt - 1 : null;
  if (first && last) {
    let range;
    try { range = new Intl.DateTimeFormat(ctx.locale, { timeZone: zone, dateStyle: "medium" }).formatRange(new Date(first), new Date(last)); } catch { range = `${dayText(ctx, first, zone)} – ${dayText(ctx, last, zone)}`; }
    return oneLineText(range);
  }
  return oneLineText(first ? ctx.t("promoFrom", { date: dayText(ctx, first, zone) }) : last ? ctx.t("promoUntil", { date: dayText(ctx, last, zone) }) : "");
}
/** active | paused | ended | upcoming | used_up | off_server: the one word a code that is not simply working carries. */
export function statusOf(ctx, promo, used, now) {
  if (!promo.enabled) return "paused";
  if (promo.endsAt && now >= promo.endsAt) return "ended";
  if (promo.startsAt && now < promo.startsAt) return "upcoming";
  if (promo.maxUses != null && used >= promo.maxUses) return "used_up";
  if (Promo.isLimited(promo) && !Promo.singleServer(ctx)) return "off_server";
  return "active";
}

// ── The tab ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The blocks of the tab (and its window). Only for the people who manage the shop: the others see nothing of it. */
export async function promoBlocks(ctx, query, now = Date.now()) {
  if (!can(ctx, "manage")) return [];
  const q = query && typeof query === "object" ? query : {};
  const codes = await Promo.listPromos(ctx, now);
  const zone = zoneOf(ctx), currency = currencyOf(ctx), products = await D.listProducts(ctx);
  const name = new Map(products.map((p) => [p.id, p.title]));
  const blocks = [];
  const id = one(q.promo);
  if (id === "new" || idOk(id)) blocks.push(...(await promoDialog(ctx, id, codes, products, zone, currency)));
  blocks.push({ type: "markdown", text: ctx.t("promoIntro"), tab: TAB });
  if (can(ctx, "setup") && !Promo.singleServer(ctx) && codes.some(Promo.isLimited)) blocks.push({ type: "banner", tone: "warning", text: ctx.t("promoOneServerBanner"), href: "?tab=settings", tab: TAB });
  blocks.push({ type: "links", items: [{ label: ctx.t("promoAdd"), href: `${HERE}&promo=new`, presentation: "dialog" }], tab: TAB, touch: true });
  // The "Dates" column exists only while at least one code has dates (an empty column on every line is noise); a code without dates shows a dash among the others.
  const all = codes.map((c) => promoRow(ctx, c, name, zone, currency, now)), dated = all.some((r) => r[2] !== "");
  blocks.push({
    type: "table", tab: TAB, touch: true, columns: [ctx.t("promoColCode"), ctx.t("promoColDiscount"), ...(dated ? [ctx.t("promoColDates")] : []), ctx.t("promoColUsed"), ctx.t("colStatus")], searchable: true, filters: [{ column: dated ? 4 : 3 }], truncate: [0], pageSize: 50,
    empty: ctx.t("promoEmpty"), rowIds: codes.map((c) => c.id), rows: dated ? all.map((r) => [r[0], r[1], r[2] || "–", r[3], r[4]]) : all.map((r) => [r[0], r[1], r[3], r[4]]),
    rowActions: [{ label: ctx.t("edit"), href: `${HERE}&promo={id}`, presentation: "dialog" }, { label: ctx.t("promoDelete"), action: "deletePromoCode", danger: true, confirm: ctx.t("promoDeleteConfirm") }],
  });
  return blocks;
}

/** One line: the code, what it gives (its conditions in the tooltip), its dates when it has some, how many times it was used, and the on/off switch (no state word: R37). */
function promoRow(ctx, promo, name, zone, currency, now) {
  const tips = [];
  if (promo.minOrderCents > 0) tips.push(ctx.t("promoTipMin", { amount: formatMoney(promo.minOrderCents, currency, ctx.locale) }));
  if (promo.productIds?.length) tips.push(promo.productIds.length === 1 ? ctx.t("promoTipProduct", { name: name.get(promo.productIds[0]) ?? "-" }) : ctx.t("promoTipProducts", { n: promo.productIds.length }));
  if (promo.perPerson) tips.push(ctx.t("promoFPerPerson"));
  const status = statusOf(ctx, promo, promo.usedCount, now), word = ctx.t(`promoStatus_${status}`);
  const paid = promo.confirmedCount ?? promo.usedCount, held = promo.heldCount ?? 0;   // only paid uses are "used"; carts that hold one are said only for a code with a limit, where they matter
  const used = promo.maxUses != null ? ctx.t(held > 0 ? "promoUsedHeld" : "promoUsedOf", { n: paid, max: promo.maxUses, held }) : String(paid);
  return [
    promo.code,
    { text: discountText(ctx, promo, currency), ...(tips.length ? { title: tips.join(" · ") } : {}) },
    datesText(ctx, promo, zone),
    used,
    { text: word, switch: { on: promo.enabled && status !== "ended", action: "setPromoEnabled", label: ctx.t("promoSwitch", { code: promo.code }), onText: ctx.t("promoStatus_active"), offText: ctx.t("promoStatus_paused"), ...(status !== "active" ? { note: word } : {}) } },
  ];
}

// ── The window ──────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The window of one code. The short path is a code and a discount (three controls, one click). Dates and limits are folded under "More options", with a one-line summary.
 * The confirmation for a code at 100 % sits there too: the window opens that group by itself when the box is the field in error.
 */
async function promoDialog(ctx, id, codes, products, zone, currency) {
  const promo = id === "new" ? null : codes.find((c) => c.id === id);
  if (id !== "new" && !promo) return [{ type: "banner", tone: "warning", text: ctx.t("notFound"), tab: TAB }];
  const off = !Promo.singleServer(ctx);
  const targets = promo?.productIds ?? null;
  const productOptions = [{ value: "", label: ctx.t("promoAllProducts") }, ...products.map((p) => ({ value: p.id, label: p.title }))];
  if (targets && (targets.length > 1 || !products.some((p) => p.id === targets[0]))) productOptions.push({ value: "keep", label: ctx.t("promoKeepProducts", { n: targets.length }) });
  const target = !targets ? "" : targets.length === 1 && products.some((p) => p.id === targets[0]) ? targets[0] : "keep";
  const percent = promo?.kind !== "fixed";
  const valueText = !promo ? "" : promo.kind === "percent" ? String(Number((promo.valueBp / 100).toFixed(2))) : centsToText(promo.cents);
  return [{
    type: "adminForm", presentation: "dialog", action: "savePromoCode", cancelHref: HERE, tab: TAB, touch: true, title: ctx.t(promo ? "promoEdit" : "promoNew"), submitLabel: ctx.t(promo ? "promoSave" : "promoCreate"),
    extraActions: [{ label: ctx.t("promoPreviewAction"), action: "previewPromo" }],
    ...(promo ? { secondaryAction: { label: ctx.t("promoDelete"), action: "deletePromoCode", confirm: ctx.t("promoDeleteConfirm") } } : {}),
    fields: [
      { name: "id", kind: "hidden", value: promo?.id ?? "" },
      { name: "code", label: ctx.t("promoFCode"), required: true, value: promo?.code ?? "", example: ctx.t("promoExCode"), help: ctx.t("promoCodeHelp") },
      { name: "kind", label: ctx.t("promoFKind"), kind: "segmented", required: true, value: percent ? "percent" : "fixed", options: [{ value: "percent", label: ctx.t("promoKindPercent") }, { value: "fixed", label: ctx.t("promoKindFixed", { currency }) }] },
      { name: "value", label: ctx.t("promoFValue"), required: true, value: valueText, example: "20" },
      { name: "period", label: ctx.t("promoFPeriod"), kind: "period", openEnded: true, folded: true, value: periodValue(promo, zone), help: ctx.t("promoPeriodHelp") },
      { name: "maxUses", label: ctx.t("promoFMaxUses"), kind: "number", min: 1, max: Promo.PROMO_LIMITS.uses, step: 1, unit: ctx.t("promoUsesUnit"), folded: true, value: promo?.maxUses != null ? String(promo.maxUses) : "", example: "100", help: off ? ctx.t("promoNeedsServerHelp") : ctx.t("promoEmptyUnlimited") },
      { name: "perPerson", label: ctx.t("promoFPerPerson"), kind: "switch", folded: true, value: promo?.perPerson ? "on" : "", help: `${off ? `${ctx.t("promoNeedsServerHelp")} ` : ""}${ctx.t("promoPerPersonHelp")}` },
      { name: "minOrder", label: ctx.t("promoFMinOrder"), folded: true, value: promo?.minOrderCents ? centsToText(promo.minOrderCents) : "", example: "20.00", help: ctx.t("promoEmptyNoMinimum") },
      { name: "product", label: ctx.t("promoFProduct"), kind: "select", folded: true, value: target, options: productOptions },
      { name: "confirmFull", label: ctx.t("promoFConfirmFull"), kind: "switch", folded: true, value: promo && coversAll(promo, products) ? "on" : "", help: ctx.t("promoConfirmFullHelp") },
    ],
  }];
}

/**
 * Does this discount give away everything it can touch? True for 100 %, and for an amount at least as high as the CHEAPEST price of the targeted products (every product when none is targeted):
 * such a code gives at least one item away, so it needs the same confirmation, whatever its type. `products` are the products of the shop (variants with a `price` in cents).
 */
export function coversAll(input, products) {
  if (input.kind === "percent") return input.valueBp === 10_000;
  if (input.kind !== "fixed" || !Number.isSafeInteger(input.cents)) return false;
  const wanted = input.productIds?.length ? products.filter((p) => input.productIds.includes(p.id)) : products;
  const prices = wanted.flatMap((p) => (p.variants ?? []).map((x) => x.price)).filter((x) => Number.isSafeInteger(x) && x > 0);
  return prices.length > 0 && input.cents >= Math.min(...prices);
}

// ── What the window sends ───────────────────────────────────────────────────────────────────────────────────────
/** "20", "12,5" → 2000, 1250 (hundredths of a percent) ; anything else → null. */
const parsePercent = (text) => { const m = /^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*$/.exec(String(text ?? "")); return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0) : null; };
const whole = (text) => (/^\s*\d{1,9}\s*$/.test(String(text ?? "")) ? Number(String(text).trim()) : null);

/**
 * Read the window: { input } for `savePromo`, or { errors } with a sentence under each field in error (what to do, and an example). Nothing is stored here.
 * `preview`: the box for a code that covers everything is not asked (nothing is saved).
 * `existing`: the code being changed (its dates and its target are kept when the window did not change them).
 */
export async function readWindow(ctx, values, existing, { preview = false } = {}) {
  const errors = {}, input = { code: values.code };
  const zone = zoneOf(ctx);
  if (!Promo.normalizeCode(values.code)) errors.code = ctx.t("promoErrCode");
  if (values.kind === "percent") {
    const bp = parsePercent(values.value);
    if (bp === null || bp < 1 || bp > 10_000) errors.value = ctx.t("promoErrPercent"); else Object.assign(input, { kind: "percent", valueBp: bp });
  } else if (values.kind === "fixed") {
    const cents = parseMoney(values.value);
    if (cents === null || cents < 1) errors.value = ctx.t("promoErrFixed"); else Object.assign(input, { kind: "fixed", cents });
  } else errors.value = ctx.t("promoErrPercent");
  input.confirmFull = values.confirmFull === "on";
  const period = readPeriod(values.period, zone);
  if (!period.ok) errors.period = ctx.t(period.error === "yearly" ? "promoErrYearly" : "promoErrPeriod");
  else if (existing && String(values.period ?? "").trim() === periodValue(existing, zone)) Object.assign(input, { startsAt: existing.startsAt ?? null, endsAt: existing.endsAt ?? null });   // untouched: the exact moments stay
  else Object.assign(input, { startsAt: period.startsAt, endsAt: period.endsAt });
  const rawUses = String(values.maxUses ?? "").trim();
  if (rawUses === "") input.maxUses = null;
  else { const n = whole(rawUses); if (n === null || n < 1 || n > Promo.PROMO_LIMITS.uses) errors.maxUses = ctx.t("promoErrMaxUses", { max: Promo.PROMO_LIMITS.uses }); else input.maxUses = n; }
  input.perPerson = values.perPerson === "on";
  const rawMin = String(values.minOrder ?? "").trim();
  if (rawMin === "") input.minOrderCents = 0;
  else { const cents = parseMoney(rawMin); if (cents === null) errors.minOrder = ctx.t("promoErrMinOrder"); else input.minOrderCents = cents; }
  const product = String(values.product ?? "");
  if (product === "") input.productIds = null;
  else if (product === "keep" && existing?.productIds) input.productIds = existing.productIds;
  else if (idOk(product) && (await D.getProduct(ctx, product))) input.productIds = [product];
  else errors.product = ctx.t("promoErrProduct");
  input.enabled = existing ? existing.enabled : true;
  if (!preview && !errors.value && !errors.product && !input.confirmFull && coversAll(input, await D.listProducts(ctx))) errors.confirmFull = ctx.t("promoErrFull");   // 100 %, or an amount that covers any targeted product
  return Object.keys(errors).length ? { errors } : { input };
}

/** The words of what `savePromo` refused, under the field the person can change. */
function refusal(ctx, errors, input) {
  const out = {}, limitField = input.maxUses != null ? "maxUses" : "perPerson";
  for (const [field, why] of Object.entries(errors)) {
    if (field === "code") out.code = ctx.t(why === "taken" ? "promoErrTaken" : why === "limit" ? "promoErrLimit" : "promoErrCode", { max: Promo.PROMO_LIMITS.codes });
    else if (field === "value") out[why === "full" ? "confirmFull" : "value"] = ctx.t(why === "full" ? "promoErrFull" : input.kind === "fixed" ? "promoErrFixed" : "promoErrPercent");
    else if (field === "startsAt" || field === "endsAt") out.period = ctx.t("promoErrPeriod");
    else if (field === "maxUses") out.maxUses = ctx.t("promoErrMaxUses", { max: Promo.PROMO_LIMITS.uses });
    else if (field === "minOrderCents") out.minOrder = ctx.t("promoErrMinOrder");
    else if (field === "productIds") out.product = ctx.t("promoErrProduct");
    else if (field === "enabled") out[limitField] = ctx.t("promoErrOneServer");
    else out.code = ctx.t("promoErrCode");
  }
  return out;
}

const fail = (ctx, key) => ({ error: ctx.t(key) });

export const actions = {
  /** Create a code (`id` empty) or change one. The window closes on a success; an error shows under its field and keeps what was typed. */
  async savePromoCode(ctx, values) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const id = idOk(values.id) ? values.id : "";
    const existing = id ? await Promo.getPromo(ctx, id) : null;
    if (id && !existing) return fail(ctx, "notFound");
    const r = await readWindow(ctx, values, existing);
    if (r.errors) return { errors: r.errors };
    const saved = await Promo.savePromo(ctx, id || null, r.input);
    if (saved.ok) return { ok: ctx.t("saved") };
    if (saved.errors) return { errors: refusal(ctx, saved.errors, r.input) };
    return fail(ctx, "notFound");
  },

  /**
   * What the code in the window would give, on ONE product (the targeted one, else the first on sale): computed by `priceOrder`, the function the checkout uses, so the number shown is the number charged.
   * Nothing is saved. The answer says when the discount is capped at the price, and when the minimum order keeps it from applying.
   */
  async previewPromo(ctx, values) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const existing = idOk(values.id) ? await Promo.getPromo(ctx, values.id) : null;
    const r = await readWindow(ctx, values, existing, { preview: true });   // a preview of a code that covers everything is allowed: it shows the ceiling
    if (r.errors) return { errors: r.errors };
    const all = await D.listProducts(ctx), currency = currencyOf(ctx), money = (c) => formatMoney(c, currency, ctx.locale);
    const wanted = r.input.productIds?.length ? all.find((p) => p.id === r.input.productIds[0]) : null;
    const sample = wanted ?? all.find((p) => p.status === "published") ?? all[0];
    if (!sample) return { ok: ctx.t("promoPreviewNone") };
    const price = Math.min(...sample.variants.map((x) => x.price));
    const line = { productId: sample.id, unitCents: price, qty: 1, taxRate: sample.taxRate ?? 0 };
    const promo = { kind: r.input.kind, ...(r.input.kind === "percent" ? { valueBp: r.input.valueBp } : { cents: r.input.cents }) };
    const vars = { discount: discountText(ctx, promo, currency), product: sample.title, price: money(price) };
    const given = priceOrder([line], Promo.pricingOf({ ...promo, minOrderCents: r.input.minOrderCents, productIds: null })).discountCents;
    if (given < 1) return { ok: ctx.t("promoPreviewMin", { ...vars, amount: money(r.input.minOrderCents) }) };
    const asked = r.input.kind === "percent" ? Number((BigInt(price) * BigInt(r.input.valueBp)) / 10_000n) : r.input.cents;
    return { ok: ctx.t(asked > price ? "promoPreviewCapped" : "promoPreview", { ...vars, amount: money(given) }) };
  },

  /** The switch of a line: the action says the state wanted, it never flips. Turning on a code with limited uses is refused until the site says it runs on one server. */
  async setPromoEnabled(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const one = (await Promo.listPromos(ctx)).find((c) => c.id === values.id);
    if (one?.endsAt && Date.now() >= one.endsAt && values.enabled === "1") return fail(ctx, "promoErrEnded");   // the period is over: turning it on would change nothing, the dates are what to edit
    const r = await Promo.setEnabled(ctx, values.id, values.enabled === "1");
    if (r.ok) return { ok: ctx.t("saved") };
    return r.reason === "single_server" ? fail(ctx, "promoErrOneServer") : fail(ctx, "notFound");
  },

  async deletePromoCode(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    await Promo.deletePromo(ctx, values.id);
    return { ok: ctx.t("deleted") };
  },
};
