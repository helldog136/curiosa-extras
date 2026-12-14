// Shop (beta): the NETWORK ORDERS screen, a section « Orders between shops » of the main page, under the customer orders (the module has its three tabs already:
// kit tabs.reasonable). Only for the right `network.orders`, and only once there is a network order: for the others nothing is drawn. The rules are in netorder.mjs.
// « To do by you » (`todoBlocks`, at the top of the main page, N8): what THIS shop must do now, one line and one button each, each fact once: the refunds after a
// refusal (a warning with what happened, the workshop's idea and the way to the existing refund window: nothing is refunded by itself), the designs to answer
// (the workshop) and the designs sent back (the shop that sells: a change asked, a refusal), the orders to accept or to ship, the messages to answer.
// What the section shows, top to bottom:
//  - its heading;
//  - ONE table of the network orders, both ways (R30): what, which shop, a state pill; the direction column only while both directions are in the list (R14). Live
//    search, a filter on the state, 50 a page. « Open » opens the window of the row: on the workshop, accept (one click: the design was validated before the sale),
//    « Shipped » (tracking), « Delivered », or keep the details for a dispute. On the shop that sells, the payment page while a payment is due, otherwise the
//    customer order's own window (where it is followed). The menu: refuse (a window with a reason and at least one idea), and the visual.
// Never on a screen: a quote, a key, a token, the other shop's routes. The other shop's text (name, ideas, tracking) goes through the core's escaping or is cleaned here.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Fz = await import(`./netfrieze.mjs${v}`);
const Desk = await import(`./desk.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);

export const RIGHT = "network.orders";
export const HERE = "?";
const can = (ctx, right = RIGHT) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** Text of another shop on one line, bounded (it is shown, never interpreted). */
const flat = (s, max) => L.clipText(String(s ?? "").replace(/\s+/g, " ").trim(), max);
const PILL = { toAccept: "warn", waiting: "neutral", accepted: "info", refused: "danger", shipped: "info", delivered: "ok", cancelled: "neutral", failed: "danger" };
/**
 * The settlement's state in the person's words (tooltip of the state pill), by way of settling; a state not listed here shows nothing. On the shop that sells,
 * « paid » is what the workshop says (N9-4: it cannot check it), so it reads « Paid, according to the workshop ».
 */
const SETTLE_WORD = {
  invoice: { due: "netSettle_due", paid: "netSettle_paid", cancelled: "netSettle_cancelled" },
  paylink: { pending: "netPay_pending", paid: "netPay_paid", failed: "netPay_failed", cancelled: "netPay_cancelled", held: "netPay_held" },
};
const settleWord = (ctx, x) => {
  const st = x.settlement?.state, key = SETTLE_WORD[x.settlement?.mode]?.[st];
  if (!key) return "";
  return ctx.t(x.role === "client" && st === "paid" ? "netSettleClient_paid" : key);
};
const pillOf = (x) => (x.state === "requested" ? (x.role === "workshop" ? "toAccept" : "waiting") : x.state);

/** The client's network order behind a row id: the window of its customer order opens (admin.mjs). */
export async function clientOrderOf(ctx, rowId) {
  if (!can(ctx)) return null;
  const x = await NO.byRow(ctx, rowId);
  return x?.role === "client" ? x.orderId : null;
}

/** The other shops' names, cleaned again where they are shown (they came from the other shop: control and direction characters out, bounded). */
const namesOf = async (ctx) => new Map((await Pair.listPairings(ctx)).map((p) => [p.id, L.clean(p.peerName || PA.hostOf(p.peerUrl), L.LIMITS.name)]));
/** A network order whose next step is a PAGE, not a window: the payment of an order (the shop that sells, way of settling « paylink »). → blocks, or null. */
export async function pageOf(ctx, rowId) {
  if (!can(ctx)) return null;
  const x = await NO.byRow(ctx, rowId);
  return x?.role === "client" && NO.todoOf(x) === "pay" ? payPage(ctx, x) : null;
}

/**
 * The order to pay (the shop that sells, way of settling « paylink », beta, test only): a page of its own with the frieze and ONE plain « Pay » link to the payment
 * page the workshop's payment module made (opened in a new tab: never inside this page). Paying here changes nothing by itself: the workshop reads the payment back.
 */
async function payPage(ctx, x) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: HERE }] };
  const p = await Pair.getPairing(ctx, x.pairing);
  const name = p ? (p.peerName || PA.hostOf(p.peerUrl)) : "";
  const blocks = [{ type: "heading", text: ctx.t("netPayTitle", { qty: x.qty, title: x.title ?? "", name }) }, back];
  const frieze = Fz.friezeBlock(ctx, Fz.stepsOf(x));
  if (frieze) blocks.push(frieze);
  // P-1: the host in clear, then ONE link that opens in a new tab (never inside this page, no referrer); an address that does not hold is not drawn at all
  const pay = NO.payLinkBlock(ctx, x.settlement.action.href);
  if (pay) blocks.push(pay);
  return blocks;
}

/** The window the address asks for (`?no=<row>`, `?refuse=<row>`), or nothing. */
export async function dialogBlocks(ctx, q) {
  if (!can(ctx)) return [];
  if (L.idOk(one(q.no))) return openDialog(ctx, one(q.no), await namesOf(ctx));
  if (L.idOk(one(q.refuse))) return refuseDialog(ctx, one(q.refuse));
  return [];
}
/** The section of the main page: nothing until there is a network order (R33: no empty section to read). */
export async function sectionBlocks(ctx) {
  if (!can(ctx)) return [];
  const list = await NO.listNetOrders(ctx);
  if (!list.length) return [];
  const names = await namesOf(ctx);
  return [{ type: "heading", text: ctx.t("netOrdersTitle") }, table(ctx, list, names)];
}

/** Each line of « To do by you » is one button; this many at most (the tables below hold the rest, with their search). */
export const TODO_MAX = 8;
const TODO_KEY = { accept: "netTodoAccept", ship: "netTodoShip", pay: "netTodoPay", redo: "netTodoRedo" };
/** Where a line of « To do by you » leads: the window of the order, the page of the payment, or (redo) the page of the module that makes the links. */
const todoHref = (x, kind) => (kind === "redo" ? { href: `/admin/instances/${x.settlement?.provider ?? ""}` } : { href: `?no=${x._row}`, ...(kind === "pay" ? {} : { presentation: "dialog" }) });
/**
 * « To do by you », first on the main page: only what THIS shop must do now, each fact once, each line one button. Nothing at all when there is nothing to do.
 * The refunds need the right `setup` (their button opens the refund window); the rest needs `network.orders`. Customer orders that a refusal flagged are counted here,
 * not again in the « need your attention » warning (admin.mjs `refundOrderIds`).
 */
export async function todoBlocks(ctx) {
  const lines = [];
  const names = await namesOf(ctx);
  if (can(ctx) || can(ctx, "setup")) {
    // money to give back after a refusal: the warning says what happened and leads to the refund (only a person refunds)
    for (const { x, o } of (await NO.toRefund(ctx)).slice(0, TODO_MAX)) {
      const name = names.get(x.pairing) ?? "";
      const text = x.state === "failed" ? ctx.t("netFailedBanner", { name, number: o.number })
        : x.state === "cancelled" ? ctx.t("netCancelledBanner", { name, number: o.number })
          : ctx.t("netRefusedBanner", { name, number: o.number, reason: ctx.t(`netReason_${x.reason}`), ideas: flat(x.ideas, 200) });
      lines.push({ type: "banner", tone: "warning", text, href: can(ctx, "setup") ? `?refund=${o.id}` : `?order=${o.id}` });
    }
  }
  // the designs: the shop that sells reads what the workshop sent back (right manage), on the product's page; the workshop answers (network.orders), on the design's page
  if (can(ctx, "manage")) {
    for (const d of await ND.toReview(ctx)) {
      const key = d.state === "change_requested" ? "designTodoChange" : d.state === "refused" ? "designTodoRefused" : "designTodoNotSent";
      lines.push({ type: "links", touch: true, items: [{ label: L.clipText(ctx.t(key, { what: await ND.titleOf(ctx, d) }), 60), href: `?preview=${d.productId}` }] });
    }
  }
  if (can(ctx)) {
    for (const d of await ND.toValidate(ctx)) lines.push({ type: "links", touch: true, items: [{ label: L.clipText(ctx.t("designTodoValidate", { what: L.clean(d.title, 80) }), 60), href: `?design=${d._row}` }] });
    for (const x of (await NO.listNetOrders(ctx)).slice().sort((a, b) => a.createdAt - b.createdAt)) {
      const kind = NO.todoOf(x);
      if (!kind) continue;
      const what = x.role === "client" ? `${x.orderNumber} · ${x.qty} × ${x.title ?? ""}` : `${x.qty} × ${x.title ?? ""}`;
      if (kind === "redo" && !/^[A-Za-z0-9_.:-]{1,80}$/.test(String(x.settlement?.provider ?? ""))) continue;
      lines.push({ type: "links", touch: true, items: [{ label: L.clipText(ctx.t(TODO_KEY[kind], { what }), 60), ...todoHref(x, kind) }] });
    }
    // T12: what was put aside while a pairing was suspended leaves again only on a click, once the pairing runs (one line per shop, nothing while it is suspended)
    for (const [pairing, n] of await NO.heldByPairing(ctx)) {
      if ((await Pair.getPairing(ctx, pairing))?.state !== "paired") continue;
      lines.push({ type: "adminForm", touch: true, action: "netResend", title: ctx.t("netHeld", { name: names.get(pairing) ?? "", n }), submitLabel: ctx.t("deskResend"), submitStyle: "secondary", fields: [{ name: "id", kind: "hidden", value: pairing }] });
    }
    for (const t of await Desk.waitingTickets(ctx)) lines.push({ type: "links", touch: true, items: [{ label: L.clipText(ctx.t("netTodoAnswer", { n: t.number, subject: t.subject }), 60), href: `?ticket=${t.row}` }] });
  }
  if (!lines.length) return [];
  return [{ type: "heading", text: ctx.t("netTodoTitle") }, ...lines.slice(0, TODO_MAX)];
}
/** The customer orders a refusal flagged and that still wait for a refund: « To do by you » says them, the warning « need your attention » does not count them again. */
export async function refundOrderIds(ctx) {
  try { return new Set((await NO.toRefund(ctx)).map(({ o }) => o.id)); } catch { return new Set(); }
}

function table(ctx, list, names) {
  const mixed = new Set(list.map((x) => x.role)).size > 1;
  const rows = list.map((x) => {
    const what = x.role === "workshop" ? `${x.qty} × ${x.title}` : `${x.orderNumber} · ${x.qty} × ${x.title ?? ""}`;
    const key = pillOf(x);
    const settled = [settleWord(ctx, x), x.role === "workshop" && Number(x.settleMismatch) > 0 ? ctx.t("netSettleMismatch") : ""].filter(Boolean).join(" · ");   // the settlement's state, as the workshop's mode module says it
    const tip = [x.state === "refused" && x.role === "client" ? `${ctx.t(`netReason_${x.reason}`)} · ${flat(x.ideas, 300)}` : x.tracking ? flat(x.tracking, 80) : "", settled].filter(Boolean).join(" · ");
    const state = { text: ctx.t(`netState_${key}`), badge: PILL[key] ?? "neutral", ...(tip ? { title: tip } : {}) };
    const dir = x.role === "workshop" ? { text: ctx.t("netDir_in"), badge: "info" } : { text: ctx.t("netDir_out"), badge: "accent" };
    return [{ text: what, title: what }, names.get(x.pairing) ?? "", ...(mixed ? [dir] : []), state, L.dayCellText(new Date(x.createdAt), ctx.locale)];
  });
  const workshop = list.some((x) => x.role === "workshop");
  return {
    type: "table", touch: true, columns: [ctx.t("netColOrder"), ctx.t("netColShop"), ...(mixed ? [ctx.t("netColDir")] : []), ctx.t("netColState"), ctx.t("colDate")], searchable: true,
    filters: [{ column: mixed ? 3 : 2 }], truncate: [0], pageSize: 50, rowIds: list.map((x) => x._row), rows,
    rowActions: [{ label: ctx.t("open"), href: "?no={id}", presentation: "dialog" }, ...(workshop ? [{ label: ctx.t("netRefuse"), href: "?refuse={id}", presentation: "dialog", inMenu: true }, { label: ctx.t("netSeeVisual"), href: "?art={id}", inMenu: true }] : [])],
  };
}

/** A line of information in the body of a window (the core truncates titles): a labelled text box holding plain text, set as text and never read as HTML; the actions ignore it. */
const readout = (name, label, value) => ({ name, label, kind: "textarea", value });
const hidden = (x) => ({ name: "id", kind: "hidden", value: x._row });
const addressOf = (ctx, x) => (x.erasedAt ? ctx.t("netErased") : `${flat(x.delivery?.name, 80)}, ${flat(x.delivery?.address, 200)}, ${x.delivery?.country ?? ""}`);

/** The window of a row of the workshop: the ONE next step of the order. A row of the shop that sells opens its customer order instead (admin.mjs). */
async function openDialog(ctx, rowId, names) {
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop") return x ? [] : [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  const base = { type: "adminForm", touch: true, presentation: "dialog", cancelHref: HERE, fields: [hidden(x)] };
  const typed = customText(ctx, x);
  // The window's title stays short (the core truncates it): what the order is, the customer's text and the missing check are lines of its BODY, plain text in a box.
  const what = ctx.t("netWhat", { qty: x.qty, title: x.title, name: names.get(x.pairing) ?? "" });
  const info = [hidden(x), readout("order", ctx.t("netOrderLabel"), what), ...(typed ? [readout("customerText", ctx.t("orderCustomText"), typed)] : []), ...(x.rights ? [] : [readout("visual", ctx.t("netRightsLabel"), ctx.t("netRightsMissing"))])];
  const titled = ctx.t("netOrderTitle");
  const ship = (action, submitLabel, extra = []) => ({ ...base, action, title: ctx.t("netShipTitle"), submitLabel, fields: [hidden(x), readout("address", ctx.t("fAddress"), addressOf(ctx, x)), ...extra] });
  // the design was validated before the sale: accept in one click (no preview per order)
  // the check of the visual expired (the order waited past its read token): it can no longer be accepted; the one way forward is « Refuse », with a reason of the person's own
  if (x.state === "requested" && NO.artworkExpired(x)) return [{ type: "banner", tone: "warning", text: ctx.t("netErrArtworkExpired"), href: `?refuse=${x._row}` }];
  if (x.state === "requested") return [{ ...base, action: "netOrderAccept", title: titled, submitLabel: ctx.t("netAccept"), fields: info }];
  if (x.state === "accepted" && !(await NO.productionAllowed(ctx, x))) return [{ type: "banner", tone: "warning", text: ctx.t("netNotPaid") }];
  if (x.state === "accepted") return [ship("netOrderShip", ctx.t("netShip"), [{ name: "tracking", label: ctx.t("trackingNumber"), value: "", example: "TRK-0001" }])];
  if (x.state === "shipped") return [ship("netOrderDeliver", ctx.t("netDeliver"))];
  if (x.erasedAt) return [{ type: "banner", tone: "warning", text: ctx.t("netErased") }];
  return [{ ...base, action: "netOrderHold", title: titled, submitLabel: ctx.t("saveOrder"), fields: [...info, { name: "hold", label: ctx.t("fHold"), kind: "switch", value: NO.holdActive(x) ? "on" : "", help: ctx.t("netHoldHelp") }] }];
}

/** The customer's text of a workshop's order, as shown (plain text, one line, cleaned again): « Name on the bag: Camille », or "" (none, or erased). */
const customText = (ctx, x) => { const c = Custom.lineOf(x.custom); return c ? Custom.lineText(ctx, c) : ""; };

/** Screen 4: refuse, with a reason (four choices) and at least one idea of what can be done instead (required, with an example). */
async function refuseDialog(ctx, rowId) {
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop") return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (x.state !== "requested") return [{ type: "banner", tone: "warning", text: ctx.t("netNotWaiting") }];
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "netOrderRefuse", cancelHref: HERE, title: ctx.t("netRefuseTitle", { qty: x.qty, title: L.clipText(x.title, 24) }), submitLabel: ctx.t("netRefuse"),
    fields: [hidden(x),
      // no choice made for the person (the core's side-by-side buttons always check the first one): a list that starts on « Choose a reason »
      { name: "reason", label: ctx.t("netFReason"), kind: "select", required: true, value: "", options: [{ value: "", label: ctx.t("netReasonPick") }, ...NO.REFUSAL_REASONS.map((r) => ({ value: r, label: ctx.t(`netReason_${r}`) }))] },
      { name: "ideas", label: ctx.t("netFIdeas"), kind: "textarea", required: true, value: "", example: ctx.t("netExIdeas") }],
  }];
}

/** The visual of a workshop's order: a page of its own (a window holds a form only) with the link to the file on the shop that sold. */
export async function artworkPage(ctx, rowId) {
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }];
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: HERE }] };
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop" || !x.artwork?.url) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  // the production view: the visual, and the customer's text to print (plain text, escaped; never in an address or a file name)
  const typed = customText(ctx, x);
  return [{ type: "heading", text: ctx.t("netVisualTitle", { qty: x.qty, title: x.title }) }, ...(typed ? [{ type: "html", html: `<p data-custom="">${L.esc(typed)}</p>` }] : []),
    { type: "links", touch: true, items: [{ label: ctx.t("netOpenVisual"), href: x.artwork.url }] }, back];
}

// ── Actions (right network.orders, checked by the core before `run` and again here) ───────────────────────────────
async function workshopRow(ctx, values) {
  const x = await NO.byRow(ctx, String(values.id ?? ""));
  return x?.role === "workshop" ? x : null;
}
/** Why an order waits for its way of settling, in the person's words: a payment module in real-payment mode (test mode only in this beta) says so and how to fix it. */
async function blockedKey(ctx, x) {
  const Settle = await import(`./settlement.mjs${v}`);
  const mode = (await Pair.getPairing(ctx, x.pairing))?.settlementMode;
  const s = mode ? await Settle.modeState(ctx, mode) : null;
  return s?.provider?.blocked === "live" ? "netSettleBlockedLive" : "netSettleBlocked";
}
export const actions = {
  /** « Send again » what was put aside during a suspension (T12): only a person, only while the pairing runs. */
  async netResend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const r = await NO.releaseHeld(ctx, String(values.id ?? ""));
    return r.ok ? { ok: ctx.t("deskResent") } : fail(ctx, "netResendClosed");
  },
  async netOrderAccept(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.accept(ctx, x);
    if (r.ok) return { ok: ctx.t("netOrderAccepted") };
    if (r.reason === "settle") return fail(ctx, await blockedKey(ctx, x));
    return fail(ctx, { design: "netErrDesignChanged", designFile: "netErrDesignFile", artwork: "netErrArtworkUnavailable", artworkExpired: "netErrArtworkExpired" }[r.reason] ?? "netNotWaiting");
  },
  async netOrderRefuse(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.refuse(ctx, x, { reason: String(values.reason ?? ""), ideas: values.ideas });
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k]) => [k, ctx.t(k === "reason" ? "netErrReason" : "netErrIdeas")])) };
    return r.ok ? { ok: ctx.t("netOrderRefused"), redirect: HERE } : fail(ctx, "netNotWaiting");
  },
  async netOrderShip(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.ship(ctx, x, { tracking: values.tracking });
    return r.ok ? { ok: ctx.t("netOrderShipped") } : fail(ctx, r.reason === "unpaid" ? "netNotPaid" : "netNotWaiting");
  },
  async netOrderDeliver(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.deliver(ctx, x);
    return r.ok ? { ok: ctx.t("netOrderDelivered") } : fail(ctx, r.reason === "unpaid" ? "netNotPaid" : "netNotWaiting");
  },
  async netOrderHold(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x || x.erasedAt) return fail(ctx, "notFound");
    await NO.setHold(ctx, x, values.hold === "on");
    return { ok: ctx.t("saved") };
  },
};
