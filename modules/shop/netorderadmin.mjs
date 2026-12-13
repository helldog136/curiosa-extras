// Shop (beta): the NETWORK ORDERS screen, a section « Orders between shops » of the main page, under the customer orders (the module has its three tabs already:
// kit tabs.reasonable). Only for the right `network.orders`, and only once there is a network order: for the others nothing is drawn. The rules are in netorder.mjs.
// « To do by you » (`todoBlocks`, at the top of the main page, N8): what THIS shop must do now, one line and one button each, each fact once: the refunds after a
// refusal (a warning with what happened, the workshop's idea and the way to the existing refund window: nothing is refunded by itself), the proofs to approve, the
// proofs to send, the orders to accept or to ship, the messages to answer. A proof sent and not yet answered is not a task: its row says « Proof sent ».
// What the section shows, top to bottom:
//  - its heading;
//  - ONE table of the network orders, both ways (R30): what, which shop, a state pill; the direction column only while both directions are in the list (R14). Live
//    search, a filter on the state, 50 a page. « Open » opens the window of the row: on the workshop, « Send the proof » (N8) or accept (one click, a visual approved before),
//    « Shipped » (tracking), « Delivered », or keep the details for a dispute; while its proof waits, the order's page (frieze and messages). On the shop that sells,
//    the proof page while a proof waits for it, otherwise the customer order's own window (where it is followed). The menu: refuse (a window with a reason and at least
//    one idea), and the visual.
// Never on a screen: a quote, a key, a token, the other shop's routes. The other shop's text (name, ideas, tracking) goes through the core's escaping or is cleaned here.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Fz = await import(`./netfrieze.mjs${v}`);
const Desk = await import(`./desk.mjs${v}`);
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
const PILL = { toAccept: "warn", toProof: "warn", toApprove: "warn", proofSent: "neutral", waiting: "neutral", accepted: "info", refused: "danger", shipped: "info", delivered: "ok", cancelled: "neutral", failed: "danger" };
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
const pillOf = (x) => {
  if (x.state === "requested") return x.role === "workshop" ? (x.proofSkip === true ? "toAccept" : "toProof") : "waiting";
  if (x.state === "proof") return x.role === "workshop" ? "proofSent" : "toApprove";
  return x.state;
};

/** The client's network order behind a row id: the window of its customer order opens (admin.mjs). */
export async function clientOrderOf(ctx, rowId) {
  if (!can(ctx)) return null;
  const x = await NO.byRow(ctx, rowId);
  return x?.role === "client" ? x.orderId : null;
}

const namesOf = async (ctx) => new Map((await Pair.listPairings(ctx)).map((p) => [p.id, p.peerName || PA.hostOf(p.peerUrl)]));
/**
 * A network order whose next step is a PAGE, not a window: the proof to approve (the shop that sells), or the order whose proof waits for the other shop (the
 * workshop: its frieze and its messages). → blocks, or null when `?no=` opens a window (or the customer order).
 */
export async function pageOf(ctx, rowId) {
  if (!can(ctx)) return null;
  const x = await NO.byRow(ctx, rowId);
  if (x?.role === "client" && NO.todoOf(x) === "pay") return payPage(ctx, x);
  if (x?.state !== "proof") return null;
  if (x.role === "client") return proofPage(ctx, x);
  const t = await Desk.getTicket(ctx, x.pairing, `o${x.id}`);
  return t ? Desk.ticketPage(ctx, t._row) : null;
}

/** Screen 3: the proof to approve, a page of its own. The frieze, the proof as a LINK opened in a new tab, its note and size; « Approve the proof » (one click); « Ask for a change » (one message). */
async function proofPage(ctx, x) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: HERE }] };
  const p = await Pair.getPairing(ctx, x.pairing);
  const href = NO.proofLink(p, x);
  const name = p ? (p.peerName || PA.hostOf(p.peerUrl)) : "";
  const parts = [Fz.friezeBlock(ctx, Fz.stepsOf(x))?.html ?? ""];
  // the other shop's words go through esc; the link opens the preview on the workshop's site, never inside this page
  const facts = [x.proof?.dimensions, x.proof?.note].map((t) => flat(t, NO.PROOF_NOTE_MAX)).filter(Boolean);
  parts.push(`<p>${href ? `<a href="${L.esc(href)}" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-[44px] items-center underline underline-offset-2 hover:text-accent">${L.esc(ctx.t("netOpenProof"))}</a>` : L.esc(ctx.t("netProofGone"))}</p>`);
  if (facts.length) parts.push(`<p>${facts.map((t) => L.esc(t)).join(" · ")}</p>`);
  const hidden = { name: "id", kind: "hidden", value: x._row };
  return [
    { type: "heading", text: ctx.t("netProofTitle", { qty: x.qty, title: x.title ?? "", name }) }, back,
    { type: "html", html: parts.join("") },
    // ONE card (N8b, R32: no card around a lone button): « Approve the proof » is the main button; « Ask for a change » sends the same form with its message,
    // which is folded (the core opens it when the message is missing and says so under the field)
    { type: "adminForm", touch: true, action: "netProofApprove", submitLabel: ctx.t("netApproveProof"), extraActions: [{ label: ctx.t("netAskChange"), action: "netProofChange" }],
      fields: [hidden, { name: "message", label: ctx.t("netFChange"), kind: "textarea", value: "", example: ctx.t("netExChange"), folded: true }] },
  ];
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
const TODO_KEY = { approve: "netTodoApprove", proof: "netTodoProof", accept: "netTodoAccept", ship: "netTodoShip", pay: "netTodoPay", redo: "netTodoRedo" };
/** Where a line of « To do by you » leads: the window of the order, the page of the proof or of the payment, or (redo) the page of the module that makes the links. */
const todoHref = (x, kind) => (kind === "redo" ? { href: `/admin/instances/${x.settlement?.provider ?? ""}` } : { href: `?no=${x._row}`, ...(["approve", "pay"].includes(kind) ? {} : { presentation: "dialog" }) });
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
  if (can(ctx)) {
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

const hidden = (x) => ({ name: "id", kind: "hidden", value: x._row });
const addressOf = (ctx, x) => (x.erasedAt ? ctx.t("netErased") : `${flat(x.delivery?.name, 80)}, ${flat(x.delivery?.address, 200)}, ${x.delivery?.country ?? ""}`);

/** The window of a row of the workshop: the ONE next step of the order. A row of the shop that sells opens its customer order instead (admin.mjs). */
async function openDialog(ctx, rowId, names) {
  const x = await NO.byRow(ctx, rowId);
  if (!x || x.role !== "workshop") return x ? [] : [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  const base = { type: "adminForm", touch: true, presentation: "dialog", cancelHref: HERE, fields: [hidden(x)] };
  const what = ctx.t("netWhat", { qty: x.qty, title: x.title, name: names.get(x.pairing) ?? "" });
  const titled = x.rights ? what : `${what} · ${ctx.t("netRightsMissing")}`;
  // the visual approved before for this product: accept in one click; otherwise the next step is the proof (with the change asked, when there is one)
  if (x.state === "requested" && x.proofSkip === true) return [{ ...base, action: "netOrderAccept", title: titled, submitLabel: ctx.t("netAccept") }];
  if (x.state === "requested") return [{ ...base, action: "netProofSend", title: x.change?.message ? `${titled} · ${ctx.t("netChangeAsked", { message: flat(x.change.message, 200) })}` : titled, submitLabel: ctx.t("netProofSend"),
    fields: [hidden(x),
      { name: "preview", label: ctx.t("netFPreview"), kind: "gallery", accept: ["image"], max: 1, min: 1, required: true, value: "[]", help: ctx.t("netPreviewHelp") },
      { name: "note", label: ctx.t("netFNote"), kind: "textarea", value: "", example: ctx.t("netExNote") },
      { name: "dimensions", label: ctx.t("netFSize"), value: "", example: ctx.t("netExSize"), folded: true }] }];
  if (x.state === "accepted" && !(await NO.productionAllowed(ctx, x))) return [{ type: "banner", tone: "warning", text: ctx.t("netNotPaid") }];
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
async function clientRow(ctx, values) {
  const x = await NO.byRow(ctx, String(values.id ?? ""));
  return x?.role === "client" ? x : null;
}
const PROOF_ERR = { preview: "netErrPreview", long: "netErrLong", personal: "netErrPersonal", message: "netErrChange" };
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
    return r.ok ? { ok: ctx.t("netOrderAccepted") } : (r.reason === "settle" ? fail(ctx, await blockedKey(ctx, x)) : fail(ctx, "netNotWaiting"));
  },
  /** The workshop sends a proof: its own preview (sent to this site by the person, claimed here), a note, a size. */
  async netProofSend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await workshopRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const photos = D.parsePhotos(values.preview);
    const preview = photos.ok && photos.list.length === 1 && D.VISUAL_URL.test(photos.list[0].src) ? photos.list[0].src : "";
    const errs = (r) => ({ errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(PROOF_ERR[code] ?? "netErrPreview", { max: k === "note" ? NO.PROOF_NOTE_MAX : NO.PROOF_SIZE_MAX })])) });
    const check = await NO.sendProof(ctx, x, { preview: preview || null, note: values.note, dimensions: values.dimensions }, Date.now(), { dry: true });
    if (check.errors) return errs(check);
    if (!check.ok) return check.reason === "settle" ? fail(ctx, await blockedKey(ctx, x)) : fail(ctx, "netNotWaiting");
    const c = await ctx.api.files.claim(preview);
    if (!c.ok && !(await ctx.api.files.owns(preview))) return { errors: { preview: ctx.t("errPhotoKept") } };
    const r = await NO.sendProof(ctx, x, { preview, note: values.note, dimensions: values.dimensions });
    if (r.errors) return errs(r);
    return r.ok ? { ok: ctx.t("netProofSent") } : fail(ctx, "netNotWaiting");
  },
  async netProofApprove(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await clientRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.approveProof(ctx, x);
    return r.ok ? { ok: ctx.t("netProofApproved"), redirect: HERE } : fail(ctx, "netNotWaiting");
  },
  async netProofChange(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const x = await clientRow(ctx, values);
    if (!x) return fail(ctx, "notFound");
    const r = await NO.askChange(ctx, x, { message: values.message });
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(code === "long" ? "netErrLong" : "netErrChange", { max: NO.CHANGE_MAX })])) };
    return r.ok ? { ok: ctx.t("netChangeSent"), redirect: HERE } : fail(ctx, "netNotWaiting");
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
