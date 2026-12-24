// Shop (beta): the NETWORK ORDERS screens. TWO tables, one per schema (R30, T-088 T4-3): the section « Orders placed with workshops » of the main page, under the customer
// orders (the shop that sells), and the table « Orders to make » of the tab Workshop (the workshop; `ordersToMake`, in netorderadmin.workshop.mjs). Only for the right
// `network.orders`, and only once there is a network order to show: for the others nothing is drawn. The rules are in netorder.mjs.
// « To do by you » (`todoBlocks`, at the top of the main page, N8): what THIS shop must do now, one line and one button each, each fact once: the refunds after a
// refusal (a warning with what happened, the workshop's idea and the way to the existing refund window: nothing is refunded by itself), the designs to answer
// (the workshop) and the designs sent back (the shop that sells: a change asked, a refusal), the orders to accept or to ship, the messages to answer.
// What the section shows, top to bottom:
//  - its heading;
//  - ONE table of the orders this shop placed with workshops: what, which shop, a state pill. Live search, a filter on the state, 50 a page. ONE button, « Linked
//    order »: the payment page while a payment is due, otherwise the customer order's own window (where it is followed). When orders wait to be made, one line says how
//    many and leads to the tab Workshop (R25), where « Open » is accept (one click: the design was validated before the sale), « Shipped » (tracking), « Delivered »,
//    or keeping the details for a dispute; the menu: refuse (a window with a reason and at least one idea), and the visual.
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
const W = await import(`./netorderadmin.workshop.mjs${v}`);   // the workshop side of this file (T-088 T1)
export const { artworkPage, ordersToMake } = W;
const { openDialog, refuseDialog } = W;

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
  if (!can(ctx)) return L.idOk(one(q.no)) || L.idOk(one(q.refuse)) ? [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }] : [];   // the refusal says who can help (R35)
  if (L.idOk(one(q.no))) return openDialog(ctx, one(q.no), await namesOf(ctx));
  if (L.idOk(one(q.refuse))) return refuseDialog(ctx, one(q.refuse));
  return [];
}
/**
 * The section of the main page: the orders THIS shop placed with workshops (the shop that sells), nothing until there is one (R33: no empty section to read).
 * The orders other shops sent to this workshop are another table, in the Atelier tab (`ordersToMake`, T-088 T4-3, R30: two schemas, two tables). R25: when the
 * other side has orders, one line says how many and leads there.
 */
export async function sectionBlocks(ctx) {
  if (!can(ctx)) return [];
  const all = await NO.listNetOrders(ctx);
  const list = all.filter((x) => x.role === "client"), toMake = all.length - list.length;
  if (!list.length) return [];
  const names = await namesOf(ctx);
  return [{ type: "heading", text: ctx.t("netOrdersTitle") }, table(ctx, list, names),
    ...(toMake ? [{ type: "links", touch: true, items: [{ label: ctx.t("netLinkMake", { n: toMake }), href: "?tab=workshop" }] }] : [])];
}

/** Each line of « To do by you » is one button; this many at most (the tables below hold the rest, with their search). */
export const TODO_MAX = 8;
const TODO_KEY = { accept: "netTodoAccept", ship: "netTodoShip", pay: "netTodoPay", redo: "netTodoRedo" };
/** Where a line of « To do by you » leads: the window of the order, the page of the payment, or (redo) the page of the module that makes the links. */
const todoHref = (x, kind) => (kind === "redo" ? { href: `/admin/instances/${x.settlement?.provider ?? ""}` } : { href: `${x.role === "workshop" ? `${W.BACK}&` : "?"}no=${x._row}`, ...(kind === "pay" ? {} : { presentation: "dialog" }) });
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

/** The table of the orders placed with workshops: one schema (what, which shop, state, date), ONE button a row that leads to the customer order it belongs to. */
function table(ctx, list, names) {
  const rows = list.map((x) => {
    const what = `${x.orderNumber} · ${x.qty} × ${x.title ?? ""}`;
    const key = pillOf(x);
    const settled = [settleWord(ctx, x), x.role === "workshop" && Number(x.settleMismatch) > 0 ? ctx.t("netSettleMismatch") : ""].filter(Boolean).join(" · ");   // the settlement's state, as the workshop's mode module says it
    const tip = [x.state === "refused" && x.role === "client" ? `${ctx.t(`netReason_${x.reason}`)} · ${flat(x.ideas, 300)}` : x.tracking ? flat(x.tracking, 80) : "", settled].filter(Boolean).join(" · ");
    const state = { text: ctx.t(`netState_${key}`), badge: PILL[key] ?? "neutral", ...(tip ? { title: tip } : {}) };
    return [{ text: what, title: what }, names.get(x.pairing) ?? "", state, L.dayCellText(new Date(x.createdAt), ctx.locale)];
  });
  return {
    type: "table", touch: true, columns: [ctx.t("netColOrder"), ctx.t("netColShop"), ctx.t("netColState"), ctx.t("colDate")], searchable: true,
    filters: [{ column: 2 }], truncate: [0], pageSize: 50, rowIds: list.map((x) => x._row), rows,
    rowActions: [{ label: ctx.t("netLinkedOrder"), href: "?no={id}", presentation: "dialog" }],
  };
}

// ── Actions (right network.orders, checked by the core before `run` and again here) ───────────────────────────────
export const actions = {
  /** « Send again » what was put aside during a suspension (T12): only a person, only while the pairing runs. */
  async netResend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const r = await NO.releaseHeld(ctx, String(values.id ?? ""));
    return r.ok ? { ok: ctx.t("deskResent") } : fail(ctx, "netResendClosed");
  },
  netOrderAccept: W.actions.netOrderAccept,
  netOrderRefuse: W.actions.netOrderRefuse,
  netOrderShip: W.actions.netOrderShip,
  netOrderDeliver: W.actions.netOrderDeliver,
  netOrderHold: W.actions.netOrderHold,
};
