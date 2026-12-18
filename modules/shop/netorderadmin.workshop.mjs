// Shop (beta): the WORKSHOP side of netorderadmin.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netorderadmin.mjs imports this file and re-exports it.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network), and the way of settling through
// settlement.mjs (which lot T4 moves with it); the names it shares with netorderadmin.mjs are copied below (checked by tests/shop-workshop-imports.test.mjs).
// A host that does not answer gives a clean refusal: the window says the shop does not answer (netErrShopDown), an action changes nothing and says the same.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs, custom.mjs: T-088 T4-2)
const Custom = L;
const NO = await import(`./netorder.workshop.mjs${v}`);   // the workshop's orders
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
// @verbatim netorderadmin.mjs
export const RIGHT = "network.orders";
export const HERE = "?";
const can = (ctx, right = RIGHT) => typeof ctx.can === "function" && ctx.can(right) === true;

const fail = (ctx, key) => ({ error: ctx.t(key) });

const flat = (s, max) => L.clipText(String(s ?? "").replace(/\s+/g, " ").trim(), max);
// @end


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
  const made = x.state === "accepted" ? await NO.productionOf(ctx, x) : "yes";
  if (made !== "yes") return [{ type: "banner", tone: "warning", text: ctx.t(made === "unavailable" ? "netErrShopDown" : "netNotPaid") }];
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

async function workshopRow(ctx, values) {
  const x = await NO.byRow(ctx, String(values.id ?? ""));
  return x?.role === "workshop" ? x : null;
}
/** Why an order waits for its way of settling, in the person's words: a payment module in real-payment mode (test mode only in this beta) says so and how to fix it. */
async function blockedKey(ctx, x) {
  const Settle = await import(`./settlement.mjs${v}`);
  const r = await host.pairingRead(ctx, { pairingId: x.pairing });   // the pairing as the workshop may know it: its way of settling
  if (r?.ok !== true) return "netErrShopDown";
  const mode = r.pairing?.settlementMode;
  const s = mode ? await Settle.modeState(ctx, mode) : null;
  return s?.provider?.blocked === "live" ? "netSettleBlockedLive" : "netSettleBlocked";
}
/** The text of a refused « Shipped » or « Delivered ». */
const FAILED = { unpaid: "netNotPaid", unavailable: "netErrShopDown" };
export const actions = {
  async netOrderAccept(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.accept(ctx, x);
    if (r.ok) return { ok: ctx.t("netOrderAccepted") };
    if (r.reason === "settle") return fail(ctx, await blockedKey(ctx, x));
    return fail(ctx, { unavailable: "netErrShopDown", design: "netErrDesignChanged", designFile: "netErrDesignFile", artwork: "netErrArtworkUnavailable", artworkExpired: "netErrArtworkExpired" }[r.reason] ?? "netNotWaiting");
  },
  async netOrderRefuse(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.refuse(ctx, x, { reason: String(values.reason ?? ""), ideas: values.ideas });
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k]) => [k, ctx.t(k === "reason" ? "netErrReason" : "netErrIdeas")])) };
    return r.ok ? { ok: ctx.t("netOrderRefused"), redirect: HERE } : fail(ctx, r.reason === "unavailable" ? "netErrShopDown" : "netNotWaiting");
  },
  async netOrderShip(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.ship(ctx, x, { tracking: values.tracking });
    return r.ok ? { ok: ctx.t("netOrderShipped") } : fail(ctx, FAILED[r.reason] ?? "netNotWaiting");
  },
  async netOrderDeliver(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.deliver(ctx, x);
    return r.ok ? { ok: ctx.t("netOrderDelivered") } : fail(ctx, FAILED[r.reason] ?? "netNotWaiting");
  },
  async netOrderHold(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x || x.erasedAt) return fail(ctx, "notFound");
    await NO.setHold(ctx, x, values.hold === "on");
    return { ok: ctx.t("saved") };
  },
};
export { openDialog, refuseDialog };
