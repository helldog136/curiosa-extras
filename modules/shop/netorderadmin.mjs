// Shop (beta): the NETWORK ORDERS screen, a section « Orders between shops » of the main page, under the customer orders (the module has its three tabs already:
// kit tabs.reasonable). Only for the right `network.orders`, and only once there is a network order: for the others nothing is drawn. The rules are in netorder.mjs.
// What the section shows, top to bottom:
//  - its heading;
//  - for the shop that sells: one warning per network order refused, cancelled or not sent whose customer still has money to get back, with what happened in plain
//    words, the workshop's ideas, and the way to the existing refund window (nothing is refunded by itself);
//  - ONE table of the network orders, both ways (R30): what, which shop, a state pill; the direction column only while both directions are in the list (R14). Live
//    search, a filter on the state, 50 a page. « Open » opens the window of the row: on the workshop, accept (one click), « Shipped » (tracking), « Delivered », or keep
//    the details for a dispute; on the shop that sells, the customer order's own window (where it is followed). The menu: refuse (a window with a reason and at least
//    one idea), and the visual.
// Never on a screen: a quote, a key, a token, the other shop's routes. The other shop's text (name, ideas, tracking) goes through the core's escaping or is cleaned here.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);

export const RIGHT = "network.orders";
export const HERE = "?";
const can = (ctx, right = RIGHT) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** Text of another shop on one line, bounded (it is shown, never interpreted). */
const flat = (s, max) => L.clipText(String(s ?? "").replace(/\s+/g, " ").trim(), max);
const PILL = { toAccept: "warn", waiting: "neutral", accepted: "info", refused: "danger", shipped: "info", delivered: "ok", cancelled: "neutral", failed: "danger" };
const pillOf = (x) => (x.state === "requested" ? (x.role === "workshop" ? "toAccept" : "waiting") : x.state);

/** The client's network order behind a row id: the window of its customer order opens (admin.mjs). */
export async function clientOrderOf(ctx, rowId) {
  if (!can(ctx)) return null;
  const x = await NO.byRow(ctx, rowId);
  return x?.role === "client" ? x.orderId : null;
}

const namesOf = async (ctx) => new Map((await Pair.listPairings(ctx)).map((p) => [p.id, p.peerName || PA.hostOf(p.peerUrl)]));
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
  const blocks = [{ type: "heading", text: ctx.t("netOrdersTitle") }];
  // money to give back after a refusal: the warning says what happened and leads to the refund (only a person refunds)
  for (const { x, o } of (await NO.toRefund(ctx)).slice(0, 5)) {
    const name = names.get(x.pairing) ?? "";
    const text = x.state === "failed" ? ctx.t("netFailedBanner", { name, number: o.number })
      : x.state === "cancelled" ? ctx.t("netCancelledBanner", { name, number: o.number })
        : ctx.t("netRefusedBanner", { name, number: o.number, reason: ctx.t(`netReason_${x.reason}`), ideas: flat(x.ideas, 200) });
    blocks.push({ type: "banner", tone: "warning", text, href: can(ctx, "setup") ? `?refund=${o.id}` : `?order=${o.id}` });
  }
  blocks.push(table(ctx, list, names));
  return blocks;
}

function table(ctx, list, names) {
  const mixed = new Set(list.map((x) => x.role)).size > 1;
  const rows = list.map((x) => {
    const what = x.role === "workshop" ? `${x.qty} × ${x.title}` : `${x.orderNumber} · ${x.qty} × ${x.title ?? ""}`;
    const key = pillOf(x);
    const state = { text: ctx.t(`netState_${key}`), badge: PILL[key] ?? "neutral", ...(x.state === "refused" && x.role === "client" ? { title: `${ctx.t(`netReason_${x.reason}`)} · ${flat(x.ideas, 300)}` } : x.tracking ? { title: flat(x.tracking, 80) } : {}) };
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

const hidden = (x) => ({ name: "id", kind: "hidden", value: x._row });
const addressOf = (ctx, x) => (x.erasedAt ? ctx.t("netErased") : `${flat(x.delivery?.name, 80)}, ${flat(x.delivery?.address, 200)}, ${x.delivery?.country ?? ""}`);

/** The window of a row of the workshop: the ONE next step of the order. A row of the shop that sells opens its customer order instead (admin.mjs). */
async function openDialog(ctx, rowId, names) {
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop") return x ? [] : [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  const base = { type: "adminForm", touch: true, presentation: "dialog", cancelHref: HERE, fields: [hidden(x)] };
  const what = ctx.t("netWhat", { qty: x.qty, title: x.title, name: names.get(x.pairing) ?? "" });
  if (x.state === "requested") return [{ ...base, action: "netOrderAccept", title: x.rights ? what : `${what} · ${ctx.t("netRightsMissing")}`, submitLabel: ctx.t("netAccept") }];
  if (x.state === "accepted") return [{ ...base, action: "netOrderShip", title: ctx.t("netShipTo", { address: addressOf(ctx, x) }), submitLabel: ctx.t("netShip"), fields: [hidden(x), { name: "tracking", label: ctx.t("trackingNumber"), value: "", example: "TRK-0001" }] }];
  if (x.state === "shipped") return [{ ...base, action: "netOrderDeliver", title: ctx.t("netShipTo", { address: addressOf(ctx, x) }), submitLabel: ctx.t("netDeliver") }];
  if (x.erasedAt) return [{ type: "banner", tone: "warning", text: ctx.t("netErased") }];
  return [{ ...base, action: "netOrderHold", title: what, submitLabel: ctx.t("saveOrder"), fields: [hidden(x), { name: "hold", label: ctx.t("fHold"), kind: "switch", value: NO.holdActive(x) ? "on" : "", help: ctx.t("netHoldHelp") }] }];
}

/** Screen 4: refuse, with a reason (four choices) and at least one idea of what can be done instead (required, with an example). */
async function refuseDialog(ctx, rowId) {
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop") return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (x.state !== "requested") return [{ type: "banner", tone: "warning", text: ctx.t("netNotWaiting") }];
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "netOrderRefuse", cancelHref: HERE, title: ctx.t("netRefuseTitle", { qty: x.qty, title: x.title }), submitLabel: ctx.t("netRefuse"),
    fields: [hidden(x),
      { name: "reason", label: ctx.t("netFReason"), kind: "segmented", required: true, value: "", options: NO.REFUSAL_REASONS.map((r) => ({ value: r, label: ctx.t(`netReason_${r}`) })) },
      { name: "ideas", label: ctx.t("netFIdeas"), kind: "textarea", required: true, value: "", example: ctx.t("netExIdeas") }],
  }];
}

/** The visual of a workshop's order: a page of its own (a window holds a form only) with the link to the file on the shop that sold. */
export async function artworkPage(ctx, rowId) {
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }];
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: HERE }] };
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop" || !x.artwork?.url) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  return [{ type: "heading", text: ctx.t("netVisualTitle", { qty: x.qty, title: x.title }) }, { type: "links", touch: true, items: [{ label: ctx.t("netOpenVisual"), href: x.artwork.url }] }, back];
}

// ── Actions (right network.orders, checked by the core before `run` and again here) ───────────────────────────────
async function workshopRow(ctx, values) {
  const x = await NO.byRow(ctx, String(values.id ?? ""));
  return x?.role === "workshop" ? x : null;
}
export const actions = {
  async netOrderAccept(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.accept(ctx, x);
    return r.ok ? { ok: ctx.t("netOrderAccepted") } : fail(ctx, "netNotWaiting");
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
    return r.ok ? { ok: ctx.t("netOrderShipped") } : fail(ctx, "netNotWaiting");
  },
  async netOrderDeliver(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.deliver(ctx, x);
    return r.ok ? { ok: ctx.t("netOrderDelivered") } : fail(ctx, "netNotWaiting");
  },
  async netOrderHold(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x || x.erasedAt) return fail(ctx, "notFound");
    await NO.setHold(ctx, x, values.hold === "on");
    return { ok: ctx.t("saved") };
  },
};
