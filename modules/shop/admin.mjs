// Shop (EXPERIMENTAL prototype): administration. Views of one panel: the state of the shop with its pause and the setup assistant (first), then products (a list with search, filter, on-sale switch and windows),
// orders, shipping; the tab "Promo codes" (promoadmin.mjs); the variants of one product (`?variants=<product>`, one window per variant), the sheet of one order.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { esc, formatMoney, currencyOf, idOk, num, ORDER_STATES, NEXT_STATES, mailReady, labelOf, dayCellText, clipText } = await import(`./lib.mjs${v}`);
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const S = await import(`./stock.mjs${v}`);
const O = await import(`./orders.mjs${v}`);
const P = await import(`./payments.mjs${v}`);
const Mail = await import(`./mail.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const St = await import(`./state.mjs${v}`);
const Legal = await import(`./legal.mjs${v}`);
const R = await import(`./refunds.mjs${v}`);
const Ret = await import(`./retention.mjs${v}`);
const PA = await import(`./promoadmin.mjs${v}`);
const SA = await import(`./supplieradmin.mjs${v}`);
const Sup = await import(`./supplier.mjs${v}`);
const NA = await import(`./netadmin.mjs${v}`);   // the shop network: pairing actions
const PRA = await import(`./pairadmin.mjs${v}`);   // the shop network: the tab "Paired shops"
const NP = await import(`./netprice.mjs${v}`);   // never at a loss: the floor of a product made by a workshop
const NM = await import(`./netproduct.mjs${v}`);   // create a product with a workshop (its list, its window, its preview)
const NOA = await import(`./netorderadmin.mjs${v}`);   // the network orders: the section "Orders between shops"
const Desk = await import(`./desk.mjs${v}`);   // the messages and tickets between paired shops: the section "Messages", a ticket's page
const ND = await import(`./netdesign.mjs${v}`);   // the design of a product made by a workshop, validated by the workshop before « Put on sale »
const Custom = await import(`./custom.mjs${v}`);   // the customer's text of a line (T-081): read again with the same cleaning wherever it is shown
const FA = await import(`./feeadmin.mjs${v}`);   // the optional directory: ONE card, only when a directory is configured (nothing otherwise)
const DA = await import(`./designadmin.mjs${v}`);   // its screens: the section « Design » of the product's page, the workshop's table « Designs » and design page

const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
/** Room of the two lines of the first column of the orders list (number and name, then the items): with the state, total, date and buttons, the table must fit 1280 px (the rest is in the tooltip). */
const ORDER_CLIP = 36, ITEMS_CLIP = 36;
const BADGE = { awaiting_payment: "warn", paid: "ok", paid_to_resolve: "danger", preparing: "info", shipped: "info", delivered: "neutral", cancelled: "neutral", expired: "neutral" };
const PRODUCT_ERRORS = new Set(["title", "price", "stock", "tax", "photos"]);
const centsToText = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;

export async function adminPanel(ctx, { query } = {}) {
  const q = query && typeof query === "object" ? { ...query } : {};
  if (idOk(one(q.export))) return exportPage(ctx, one(q.export));
  if (idOk(one(q.variants))) return variantsPage(ctx, one(q.variants), one(q.variant));
  if (one(q.make) === "1") return NM.makePage(ctx, q);
  if (idOk(one(q.preview))) return NM.previewPage(ctx, one(q.preview), { change: one(q.change) === "1", place: one(q.place) === "1", custom: one(q.custom) === "1" });
  if (idOk(one(q.design))) return DA.workshopPage(ctx, one(q.design), one(q.answer));
  if (idOk(one(q.art))) return NOA.artworkPage(ctx, one(q.art));
  if (one(q.offer) === "1") return SA.offerPage(ctx);   // the products that can be offered to other shops: a page of the tab « Workshop »
  if (idOk(one(q.ticket))) return Desk.ticketPage(ctx, one(q.ticket), { closing: one(q.close) === "1" });
  // A network order whose next step is a page: the payment of an order (way of settling « paylink »).
  const netPage = idOk(one(q.no)) ? await NOA.pageOf(ctx, one(q.no)) : null;
  if (netPage) return netPage;
  // A network order of this shop (the one that sells) opens the window of its customer order: that is where it is followed.
  const netOrder = idOk(one(q.no)) ? await NOA.clientOrderOf(ctx, one(q.no)) : null;
  if (netOrder) q.order = netOrder;
  // A product or its stock is edited in a window above the list (the list keeps its search and place); the address stays the source of truth.
  const dialog = idOk(one(q.order)) ? await orderDialog(ctx, one(q.order)) : idOk(one(q.refund)) ? await refundDialog(ctx, one(q.refund), one(q.payment)) : one(q.seller) === "1" ? await sellerDialog(ctx) : one(q.payment) === "1" ? await paymentDialog(ctx) : Legal.DOCS.includes(one(q.legal)) ? await legalDialog(ctx, one(q.legal), one(q.fresh) === "1") : one(q.edit) === "new" || idOk(one(q.edit)) ? await productDialog(ctx, one(q.edit)) : idOk(one(q.stock)) ? await stockDialog(ctx, one(q.stock)) : Ship.MODES.includes(one(q.shipping)) ? await shippingDialog(ctx, one(q.shipping)) : idOk(one(q.supplier)) ? await SA.productDialog(ctx, one(q.supplier)) : one(q.newmsg) === "1" ? await Desk.newDialog(ctx, q) : await NOA.dialogBlocks(ctx, q);
  return [...dialog, ...(await overview(ctx, q)), ...(await PA.promoBlocks(ctx, q)), ...(await SA.workshopBlocks(ctx, q)), ...(await PRA.pairingBlocks(ctx, q)), ...(await FA.blocks(ctx, q))];   // the "Promo codes" tab: its blocks carry `tab`, and its window opens from its own address (`?tab=promos&promo=…`)
}

async function overview(ctx, q = {}) {
  const manage = can(ctx, "manage"), setupRight = can(ctx, "setup"), currency = currencyOf(ctx);
  const [products, orders, setup] = await Promise.all([D.listProducts(ctx), D.listOrders(ctx), St.setup(ctx, { fresh: true })]);
  const status = await St.openState(ctx, setup);
  const low = num(ctx.setting("lowStock"), 2, 0, 100);
  const stockOf = new Map();
  for (const p of products) for (const v of p.variants) stockOf.set(`${p.id}:${v.id}`, await S.availability(ctx, p, v));
  // What needs a decision comes first, each with the way to act (an item without a way to act is a pill or a tooltip, never a box).
  const blocks = [{ type: "markdown", text: ctx.t("pageIntro") }, stateBlock(ctx, status, manage, setup)];
  // « To do by you »: what this shop must do now about orders between shops and their messages, one button a line (nothing when there is nothing to do)
  blocks.push(...(await NOA.todoBlocks(ctx)));
  if (setupRight && !setup.complete) blocks.push(...(await setupBlocks(ctx, setup)));
  // The site cannot write to a customer: the pill says why (its tooltip); the one who can fix it gets the way to do it, the others get nothing more to read.
  if (setupRight && !(await mailReady(ctx))) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("mailSetLink"), href: "/admin/settings" }] });
  const mailStats = await Mail.stats(ctx);
  if (mailStats.failed) blocks.push({ type: "banner", tone: "warning", text: ctx.t("mailFailedBanner", { n: mailStats.failed }), ...(setupRight ? { href: "/admin/settings" } : {}) });
  const inTodo = await NOA.refundOrderIds(ctx);   // already one line of « To do by you »: never said twice
  const flagged = orders.filter((o) => o.flag && !inTodo.has(o.id)), toResolve = orders.filter((o) => o.state === "paid_to_resolve"), twice = orders.filter((o) => R.secondDue(o));
  // A payment that arrived twice is ONE thing to do, with the way to do it (the refund window of the second payment); the person with no right to refund gets a pill in the list, not a box.
  if (twice.length && can(ctx, "setup")) blocks.push({ type: "banner", tone: "warning", text: ctx.t("doublePaidBanner", { n: twice.length }), href: `?refund=${twice[0].id}&payment=second` });
  if (flagged.length) blocks.push({ type: "banner", tone: "warning", text: ctx.t("flaggedBanner", { n: flagged.length }), href: `?order=${flagged[0].id}` });
  // Paid orders the shop could not honour: the button opens the first one (an exact count in its label), there is no sentence to read first.
  if (toResolve.length) blocks.push({ type: "links", touch: true, items: [{ label: toResolve.length === 1 ? ctx.t("toResolveOne") : ctx.t("toResolveMany", { n: toResolve.length }), href: `?order=${toResolve[0].id}`, presentation: "dialog" }] });

  blocks.push({ type: "heading", text: ctx.t("productsTitle") });
  // « Create a product with a workshop » sits next to « Add a product » while a workshop is ready; otherwise one sentence says how (for the people who can pair).
  const make = await NM.entry(ctx);
  if (manage) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("addProduct"), href: "?edit=new", presentation: "dialog" }, ...(make.link ? [make.link] : [])] });
  blocks.push(...make.blocks);
  if (!products.length) {
    // The first time: ONE empty state (no second card, no second "Add a product"): the main action is the button above, the example is one click and puts a paused sample product in the list.
    blocks.push(manage ? { type: "adminForm", touch: true, action: "addExample", title: ctx.t("productsEmpty"), submitLabel: ctx.t("addExample"), submitStyle: "secondary", fields: [{ name: "id", kind: "hidden", value: "" }] } : { type: "markdown", text: ctx.t("productsEmpty") });
  } else {
    // T-082: where each product comes from, once the list mixes origins (the shop's own and a workshop, or two workshops): a written and coloured pill and its quick
    // filter (R30); with one origin only, nothing tells the lines apart, so there is no column (R14). ONE row of filter pills only (never two rows that both start
    // with « All »): the origin's once it is shown, else the status's; the status stays in its column and the live search reads it (« Paused »).
    const origin = (p) => { const by = D.sourceOf(p); return by ? { text: ctx.t("madeBy", { name: by.name }), badge: "info" } : { text: ctx.t("originMine"), badge: "neutral" }; };
    const mixed = new Set(products.map((p) => origin(p).text)).size > 1;
    blocks.push({
    type: "table", touch: true, columns: [ctx.t("colProduct"), ...(mixed ? [ctx.t("colOrigin")] : []), ctx.t("colPrice"), ctx.t("colStock"), ctx.t("colStatus")], searchable: true,
    filters: [{ column: mixed ? 1 : 3 }], truncate: [0], pageSize: 50,
    rowIds: products.map((p) => p.id),
    rows: products.map((p) => { const r = productRow(ctx, p, stockOf, currency, manage, low); return mixed ? [r[0], origin(p), ...r.slice(1)] : r; }),
    rowActions: [...(manage ? [{ label: ctx.t("edit"), href: "?edit={id}", presentation: "dialog" }, { label: ctx.t("variantsAction"), href: "?variants={id}", inMenu: true }] : [])],   // the offer of a product to other shops is no action of this table: it lives in the tab « Workshop » (supplieradmin.mjs, T-088 T4-3)
  });
  }

  // Orders: with no product and no order there is nothing to list (the products above say what to do).
  if (products.length || orders.length) {
  blocks.push({ type: "heading", text: ctx.t("ordersTitle") });
  const sorted = orders.slice().sort((a, b) => b.at - a.at), seeContact = can(ctx, "email.view");
  // The last column ("Follow-up") exists only while at least one order has something to say there: an empty column on every line is noise and steals the room of the "Open" button.
  const orderRows = sorted.map((o) => orderRow(ctx, o, seeContact)), followed = orderRows.some((r) => r[4] !== "");
  blocks.push({
    type: "table", touch: true, columns: [ctx.t("colOrder"), ctx.t("colState"), ctx.t("colTotal"), ctx.t("colDate"), ...(followed ? [ctx.t("colFollow")] : [])], searchable: true, filters: [{ column: 1 }], pageSize: 50,
    empty: ctx.t("ordersEmpty"), rowIds: sorted.map((o) => o.id),
    rows: followed ? orderRows : orderRows.map((r) => r.slice(0, 4)),
    rowActions: [{ label: ctx.t("open"), href: "?order={id}", presentation: "dialog" },
      ...(can(ctx, "setup") ? [{ label: ctx.t("refundAction"), href: "?refund={id}", presentation: "dialog", inMenu: true }] : []),
      ...(seeContact ? [{ label: ctx.t("exportAction"), href: "?export={id}", inMenu: true }] : []),
      ...(can(ctx, "manage") ? [{ label: ctx.t("resendLink"), action: "resendLink", inMenu: true, confirm: ctx.t("resendLinkConfirm") }, { label: ctx.t("markPaid"), action: "markPaid", inMenu: true, confirm: ctx.t("markPaidConfirm") }] : [])],
  });
  }
  blocks.push(...(await NOA.sectionBlocks(ctx)));   // the orders this shop placed with workshops (right network.orders), once there is one; the orders to make and the designs to validate are tables of the tab « Workshop »
  blocks.push(...(await Desk.sectionBlocks(ctx, q)));   // the messages with the paired shops (right network.orders), once there is a ticket or a paired shop
  blocks.push(...(await shippingSection(ctx, manage, currency)));
  if (setupRight && setup.complete) blocks.push(...(await paymentBlocks(ctx, setup, ctx.t("step_payment"), "payment")));   // once set up, the choice stays one card with the core's « Edit » (during the setup it is step 2)
  if (setupRight) blocks.push(...(await legalSection(ctx)));
  return blocks;
}

/**
 * The state of the shop and the ONE emergency control, first on the page: one card that says the state in words ("The shop is open") with the button that says what it does next
 * ("Pause the shop" / "Reopen the shop") for the people who manage it; the others read the sentence. Closed (the setup is not done, or the site cannot send e-mail) has no button:
 * the sentence says why, and the way out is the setup, shown right below. No one-line table: the state is a sentence, not a column.
 */
function stateBlock(ctx, status, manage, setup) {
  const paused = status === "paused", open = status === "open";
  const test = open && setup.chosen?.mode === "test";
  const title = ctx.t(open ? (test ? "shopIsOpenTest" : "shopIsOpen") : paused ? "shopIsPaused" : "shopIsClosed");
  if (manage && (open || paused)) return { type: "adminForm", touch: true, action: paused ? "reopenShop" : "pauseShop", title, submitLabel: ctx.t(paused ? "reopenShop" : "pauseShop"), submitStyle: "secondary", fields: [{ name: "id", kind: "hidden", value: "" }] };
  const why = status === "notSetUp" ? ctx.t("closedTip_notSetUp") : status === "noMail" ? ctx.t("closedTip_noMail") : "";
  return { type: "markdown", text: `**${title}**${why ? `\n\n${why}` : ""}` };
}

/**
 * The setup assistant: three steps, each one a card with its state (Configured / Degraded / Not configured, written by the core), what is missing and ITS OWN button:
 * the seller's details (a window), the payment (the payment module, or the offer to add one), the legal pages (a button for each page still to publish).
 * It is shown only while a step is to do, and only to the people who can do something about it.
 */
async function setupBlocks(ctx, setup) {
  const done = Object.fromEntries(setup.steps.map((x) => [x.id, x.done]));
  const identity = await St.readIdentity(ctx);
  const partial = setup.steps.find((x) => x.id === "seller")?.partial === true;
  const blocks = [{ type: "heading", text: ctx.t("setupTitle") }];
  // 1. Who sells.
  const sellerHref = "?seller=1";
  blocks.push(done.seller
    ? { type: "connection", id: "step-seller", title: `1. ${ctx.t("step_seller")}`, state: "configured", summary: identity?.name ?? "", edit: { href: sellerHref } }
    : partial
      ? { type: "connection", id: "step-seller", title: `1. ${ctx.t("step_seller")}`, state: "degraded", summary: (await St.readSeller(ctx))?.name ?? "", reason: ctx.t("stepPartialTip"), primary: { label: ctx.t("completeSeller"), href: sellerHref } }
      : { type: "connection", id: "step-seller", title: `1. ${ctx.t("step_seller")}`, state: "notConfigured", summary: "", reason: ctx.t("stepReason_seller"), primary: { label: ctx.t("addSeller"), href: sellerHref } });
  // 2. The payment method: a module must be ready AND chosen by the seller.
  blocks.push(...(await paymentBlocks(ctx, setup, `2. ${ctx.t("step_payment")}`)));
  // 3. Legal pages: each page still to publish has its own button (only once the details are complete: the texts are written from them).
  if (done.legal) blocks.push({ type: "connection", id: "step-legal", title: `3. ${ctx.t("step_legal")}`, state: "configured", summary: ctx.t("legalSummary"), edit: { href: "?legal=notice", label: ctx.t("legalEditNotice") } });
  else {
    const todo = [];
    if (identity) for (const d of Legal.DOCS) if (!(await Legal.current(ctx, d))) todo.push({ text: ctx.t(`legal_${d}`), state: "notConfigured", primary: { label: ctx.t(`publish_${d}`), href: `?legal=${d}` } });
    blocks.push({ type: "connection", id: "step-legal", title: `3. ${ctx.t("step_legal")}`, state: "notConfigured", summary: "", reason: ctx.t(identity ? "stepReason_legal" : "stepReason_legalIdentity"), ...(identity ? { primary: todo[0].primary, ...(todo.length > 1 ? { rows: todo.slice(1) } : {}) } : { setup: [{ type: "markdown", text: ctx.t("legalTipIdentity") }] }) });   // before the details are complete there is nothing to press here: step 1 has the button
  }
  return blocks;
}

/**
 * The payment method, as ONE card (step 2 of the setup, then the same card once the shop is set up, so the choice can still be changed):
 * - chosen and ready: Configured, the module on one line, ONE button: the core's standard « Edit » (the window below);
 * - chosen, still installed, no longer ready: Degraded, the reason (that module is not ready, so the shop is closed), the way to fix it (the module's own page),
 *   and « Edit » to choose another method when another module is ready;
 * - nothing chosen and a module ready: Not configured, "Choose the payment method" (nothing is chosen for the seller, even with one module);
 * - no module ready: Not configured, the way to the module (or to install one).
 * Every reason that is not "Configured" says the shop is closed: that is what the seller loses until the step is done.
 */
const providerLabel = (ctx, p) => (p.mode === "test" ? ctx.t("providerTest", { name: p.name }) : p.name);
async function paymentBlocks(ctx, setup, title, id = "step-payment") {
  const card = { type: "connection", id, title };
  const change = { href: "?payment=1" };   // no label: the core's own « Edit », the same button as on every other card
  if (setup.chosen) return [{ ...card, state: "configured", summary: providerLabel(ctx, setup.chosen), edit: change }];
  const installed = await P.installedProviders(ctx);
  const lost = setup.choice ? installed.find((x) => x.id === setup.choice) : null;   // chosen, still installed, not ready
  if (lost) {
    // The fix is on the module's own page; « Edit » opens the choice when another module is ready, else it leads to that same page (the window would have nothing to offer).
    const open = { label: ctx.t("openProvider", { name: lost.name }), href: `/admin/instances/${lost.id}` };
    // WHY it is not ready, when the module says it in a word the shop knows (`describe().problems`, contract v1): trial mode, access code missing or refused, site not public.
    const why = await P.notReadyReason(ctx, lost.id);
    return [{ ...card, state: "degraded", summary: lost.name, reason: ctx.t(why ? `stepReason_paymentNotReady_${why}` : "stepReason_paymentChosenNotReady"), primary: open, edit: setup.providers.length ? change : { href: open.href } }];
  }
  if (setup.providers.length) return [{ ...card, state: "notConfigured", summary: "", reason: ctx.t("stepReason_paymentChoose"), primary: { label: ctx.t("choosePayment"), href: change.href } }];
  // Several modules installed, none ready: the first one is the card's button, the others one line each (like the legal pages): every card has its way forward.
  const openOf = (x) => ({ label: ctx.t("openProvider", { name: x.name }), href: `/admin/instances/${x.id}` });
  return [{
    ...card, state: "notConfigured", summary: "", reason: ctx.t(installed.length ? "stepReason_paymentNotReady" : "stepReason_paymentNone"),
    ...(installed.length ? { primary: openOf(installed[0]) } : {}),
    ...(installed.length > 1 ? { rows: installed.slice(1).map((x) => ({ text: x.name, state: "notConfigured", primary: openOf(x) })) } : {}),
    ...(installed.length ? {} : { setup: [{ type: "suggestInstall", service: "payment.provider", reason: ctx.t("suggestProviderReason") }] }),
  }];
}
/**
 * The window where the seller chooses the payment method: one list with the modules ready to take a payment, under an empty first entry « Choose… ».
 * Nothing is pre-selected, not even a single module ready (no implicit choice): the empty entry is selected until the seller picks one, or the current choice once there is one.
 */
async function paymentDialog(ctx) {
  if (!can(ctx, "setup")) return [];
  const ready = await P.readyProviders(ctx), choice = await P.readChoice(ctx);
  if (!ready.length) return [];   // nothing to choose from: the card says what to do
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "savePayment", cancelHref: "?", title: ctx.t("step_payment"), submitLabel: ctx.t("savePayment"),
    fields: [{
      name: "provider", label: ctx.t("fPaymentMethod"), kind: "select", required: true, value: ready.some((p) => p.id === choice) ? choice : "",
      options: [{ value: "", label: ctx.t("paymentPick") }, ...ready.map((p) => ({ value: p.id, label: providerLabel(ctx, p) }))],
    }],
  }];
}

/** The window where the seller writes who sells (step 1). Only for the people with the "set up the shop" right. */
async function sellerDialog(ctx) {
  if (!can(ctx, "setup")) return [];
  const cur = (await St.readIdentity(ctx)) ?? { ...((await St.readSeller(ctx)) ?? { name: "", address: "", email: "" }), ...(await rareDetails(ctx)) };
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveSeller", cancelHref: "?", title: ctx.t("sellerTitle"), submitLabel: ctx.t("saveSeller"),
    fields: [
      { name: "name", label: ctx.t("fSellerName"), required: true, value: cur.name ?? "", example: ctx.t("exSellerName") },
      { name: "address", label: ctx.t("fSellerAddress"), kind: "textarea", required: true, value: cur.address ?? "", example: ctx.t("exSellerAddress") },
      { name: "email", label: ctx.t("fSellerEmail"), kind: "email", required: true, value: cur.email ?? "", example: "contact@example.org" },
      { name: "sellerKind", label: ctx.t("fSellerKind"), kind: "segmented", required: true, value: cur.sellerKind ?? "", help: ctx.t("sellerKindHelp"), options: St.SELLER_KINDS.map((x) => ({ value: x, label: ctx.t(`kind_${x}`) })) },
      { name: "vatStatus", label: ctx.t("fVatStatus"), kind: "segmented", required: true, value: cur.vatStatus ?? "", options: St.VAT_STATUSES.map((x) => ({ value: x, label: ctx.t(`vat_${x}`) })) },
      { name: "vatNumber", label: ctx.t("fVatNumber"), value: cur.vatNumber ?? "", example: "BE0000000000", help: ctx.t("vatNumberHelp"), folded: true },
      { name: "companyNumber", label: ctx.t("fCompanyNumber"), value: cur.companyNumber ?? "", example: "0000.000.000", help: ctx.t("companyNumberHelp"), folded: true },
      { name: "legalForm", label: ctx.t("fLegalForm"), value: cur.legalForm ?? "", example: ctx.t("exLegalForm"), folded: true },
      { name: "mediation", label: ctx.t("fMediation"), kind: "textarea", value: cur.mediation ?? "", example: ctx.t("exMediation"), help: ctx.t("mediationHelp"), folded: true },
      { name: "privacyUrl", label: ctx.t("fPrivacyUrl"), kind: "url", value: cur.privacyUrl ?? "", example: "https://example.org/privacy", folded: true },
    ],
  }];
}
/** What the window shows for the details a seller saved before the legal pages existed: the stored rare details, as they are. */
async function rareDetails(ctx) {
  const d = (await ctx.api.store.getByKey("config", "seller"))?.data ?? {};
  return { sellerKind: St.SELLER_KINDS.includes(d.sellerKind) ? d.sellerKind : "", vatStatus: St.VAT_STATUSES.includes(d.vatStatus) ? d.vatStatus : "", vatNumber: String(d.vatNumber ?? ""), legalForm: String(d.legalForm ?? ""), companyNumber: String(d.companyNumber ?? ""), mediation: String(d.mediation ?? ""), privacyUrl: String(d.privacyUrl ?? "") };
}

// ── The legal pages ─────────────────────────────────────────────────────────────────────────────────────────────
/** Where the two legal pages are set: one small table (page, state, last save), the draft tag with its bubble, one window per page. Only for the people with the right to set up the shop. */
async function legalSection(ctx) {
  const identity = await St.readIdentity(ctx);
  const facts = identity ? await Legal.factsOf(ctx, identity) : null;
  const states = await Legal.states(ctx, facts);
  const rows = [];
  for (const d of Legal.DOCS) {
    const c = await Legal.current(ctx, d);
    const href = c ? L.pageHref(ctx, Legal.SLUG[d], false) : null;   // the page itself (/shop/legal): /m/<key>/ serves only the routes
    const name = href ? { text: ctx.t(`legal_${d}`), href } : ctx.t(`legal_${d}`);
    const state = states[d] === "published" ? { text: ctx.t("legalState_published"), badge: "ok" } : states[d] === "changed" ? { text: ctx.t("legalState_changed"), badge: "warn", title: ctx.t("legalChangedTip") } : { text: ctx.t("legalState_none"), badge: "warn", title: ctx.t("legalNoneTip") };
    rows.push([name, state, c ? { text: dayCellText(c.at, ctx.locale), title: c.id } : "–"]);
  }
  return [
    { type: "heading", text: ctx.t("legalTitle") },
    { type: "markdown", text: ctx.t("legalTemplateNote") },
    {
      type: "table", touch: true, columns: [ctx.t("colPage"), ctx.t("colState"), ctx.t("colSaved")], rowIds: [...Legal.DOCS], rows,
      rowActions: [{ label: ctx.t("edit"), href: "?legal={id}", presentation: "dialog" }, { label: ctx.t("legalRewrite"), href: "?legal={id}&fresh=1", presentation: "dialog", inMenu: true }],
    },
  ];
}

/** The window of one legal page: both languages, written from the details (or the saved text). A page cannot be written before the details are complete. */
async function legalDialog(ctx, doc, fresh) {
  if (!can(ctx, "setup")) return [];
  const identity = await St.readIdentity(ctx);
  if (!identity) return [{ type: "banner", tone: "warning", text: ctx.t("legalNeedsIdentity"), href: "?seller=1" }];
  const saved = fresh ? null : await Legal.current(ctx, doc);
  const texts = saved ? saved.texts : Legal.generateAll(doc, await Legal.factsOf(ctx, identity));
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveLegal", cancelHref: "?", title: ctx.t(`legal_${doc}`), submitLabel: ctx.t(`publish_${doc}`),
    fields: [
      { name: "id", kind: "hidden", value: doc },
      { name: "textEn", label: ctx.t("fTextEn"), kind: "textarea", required: true, value: texts.en },
      { name: "textFr", label: ctx.t("fTextFr"), kind: "textarea", required: true, value: texts.fr },
    ],
  }];
}

/**
 * One line of the products list: what tells the products apart (name, price, stock) and the on-sale switch, which writes no state word (R37). The stock is a link to the stock window
 * only when something is counted (an unlimited product has no number to change); a low stock is the one word written next to the switch.
 */
function productRow(ctx, p, stockOf, currency, manage, low) {
  const money = (c) => formatMoney(c, currency, ctx.locale), many = p.variants.length > 1;
  const prices = p.variants.map((x) => x.price), cheapest = Math.min(...prices);
  const price = many && prices.some((x) => x !== cheapest) ? ctx.t("priceFrom", { price: money(cheapest) }) : money(cheapest);
  const shown = p.variants.map((x) => ({ x, a: stockOf.get(`${p.id}:${x.id}`) }));
  const counted = shown.filter(({ a }) => a.available !== Infinity), total = counted.reduce((n, { a }) => n + a.available, 0);
  const soldOut = counted.length === shown.length && total === 0;   // nothing left in any option: said in words, never as a bare "0"
  const held = counted.reduce((n, { a }) => n + a.used, 0);
  // "∞" only when every option is unlimited; a mix shows what is counted and says the rest is unlimited.
  const text = soldOut ? ctx.t("soldOut") : !counted.length ? "∞" : counted.length < shown.length ? ctx.t("stockAndUnlimited", { n: total }) : String(total);
  const word = (a) => (a.available === Infinity ? "∞" : a.available === 0 ? ctx.t("soldOut") : a.available);
  const title = many ? shown.map(({ x, a }) => `${labelOf(ctx, x)}: ${word(a)}`).join(" · ") : soldOut && held > 0 ? ctx.t("soldOutHeldTip", { n: held }) : counted.length && manage ? ctx.t("changeStock") : "";
  const stock = { text, ...(manage && counted.length ? { href: `?stock=${p.id}` } : {}), ...(title ? { title } : {}) };
  const on = p.status === "published";
  const lowStock = on && shown.some(({ x, a }) => x.stockMode === "tracked" && a.available !== Infinity && a.available > 0 && a.available <= low);   // "low" means some left: nothing left says "Sold out"
  const name = p.photos?.length ? { text: p.title, image: { src: `${p.photos[0].src}?c=1_1_0.5_0.5_ffffff`, alt: p.photos[0].alt || p.title } } : p.title;
  const status = ctx.t(on ? "published" : "paused");
  const note = !on ? status : lowStock ? ctx.t("lowStockNote") : undefined;
  return [name, price, stock, manage
    ? { text: status, switch: { on, action: "setPublished", label: ctx.t("onSaleSwitch", { name: p.title }), onText: ctx.t("published"), offText: ctx.t("paused"), ...(note ? { note } : {}) } }
    : { text: lowStock ? ctx.t("lowStockNote") : status, badge: lowStock ? "warn" : on ? "ok" : "neutral" }];
}

/** Where the seller says how delivery is charged: the present setup in one line, and one window per mode (each window shows only what that mode needs). */
async function shippingSection(ctx, manage, currency) {
  const cfg = await Ship.readConfig(ctx), money = (c) => formatMoney(c, currency, ctx.locale);
  let summary;
  if (cfg.mode === "flat") summary = ctx.t("shipSummaryFlat", { price: money(cfg.flat) });
  else if (cfg.mode === "zones") summary = ctx.t("shipSummaryZones", { zones: Ship.ZONES.map((z) => `${ctx.t(`zone_${z}`, { country: Ship.countryName(cfg.homeCountry, ctx.locale) })} ${cfg.prices[z] === null ? ctx.t("shipUndelivered") : money(cfg.prices[z])}`).join(" · ") });
  else summary = ctx.t("shipSummaryNone");
  const blocks = [{ type: "heading", text: ctx.t("shippingTitle") }];
  blocks.push({ type: "markdown", text: `**${summary}**` });
  // No country is asked in these modes, so a payment method that needs the customer's country cannot be offered: one line says what that means for the seller.
  if (cfg.mode !== "zones") blocks.push({ type: "markdown", text: ctx.t("shipNoCountryPayment") });
  if (manage) blocks.push({ type: "links", touch: true, items: Ship.MODES.map((m) => ({ label: ctx.t(`shipMode_${m}`), href: `?shipping=${m}`, presentation: "dialog" })) });
  return blocks;
}

async function shippingDialog(ctx, mode) {
  if (!can(ctx, "manage")) return [];
  const cfg = await Ship.readConfig(ctx), cents = (c) => (c === null || c === undefined ? "" : centsToText(c));
  const tax = { name: "taxRate", label: ctx.t("fShipTax"), kind: "number", min: 0, max: 100, step: 0.01, unit: "%", value: cfg.taxRate ? String(cfg.taxRate / 100) : "", folded: true };
  const fields = [{ name: "mode", kind: "hidden", value: mode }];
  if (mode === "flat") fields.push({ name: "flat", label: ctx.t("fShipPrice"), required: true, value: cfg.mode === "flat" ? cents(cfg.flat) : "", example: "5.00" }, tax);
  if (mode === "zones") fields.push(
    { name: "homeCountry", label: ctx.t("fHomeCountry"), kind: "select", required: true, value: cfg.homeCountry, options: [{ value: "", label: ctx.t("countryPick") }, ...Ship.countryOptions(ctx.locale).map(([c, n]) => ({ value: c, label: n }))] },
    { name: "price_home", label: ctx.t("zone_home_form"), value: cents(cfg.prices.home), example: "5.00", help: ctx.t("shipEmptyHelp") },
    { name: "price_europe", label: ctx.t("zone_europe"), value: cents(cfg.prices.europe), example: "9.00", help: ctx.t("shipEmptyHelp") },
    { name: "price_world", label: ctx.t("zone_world"), value: cents(cfg.prices.world), example: "15.00", help: ctx.t("shipEmptyHelp") }, tax);
  if (mode === "none") fields.push({ name: "pickupInfo", label: ctx.t("fPickupInfo"), kind: "textarea", value: cfg.pickupInfo, example: ctx.t("exPickup") });
  return [{ type: "adminForm", touch: true, presentation: "dialog", action: "saveShipping", cancelHref: "?", title: ctx.t(`shipMode_${mode}`), submitLabel: ctx.t("saveShipping"), fields }];
}

/**
 * The window of a product. The short path is a name, a price and a number in stock; everything else is folded. A product with variants has its prices and stocks
 * in its variants (`?variants=<id>`), so its window asks for the name and the folded details only.
 */
async function productDialog(ctx, id) {
  const p = id === "new" ? null : await D.getProduct(ctx, id);
  if (id !== "new" && !p) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (!can(ctx, "manage")) return [];
  const v0 = p?.variants[0], many = (p?.variants.length ?? 1) > 1;
  const counted = !p || v0.stockMode === "tracked";            // "pieces in stock" means nothing for a one-of-a-kind or unlimited product that already exists
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveProduct", cancelHref: "?", title: ctx.t(p ? "editProduct" : "newProduct"), submitLabel: ctx.t(p ? "saveProduct" : "addProductSubmit"),
    ...(p ? { secondaryAction: { label: ctx.t("deleteProduct"), action: "deleteProduct", confirm: ctx.t("deleteConfirm") } } : {}),
    fields: [
      { name: "id", kind: "hidden", value: p?.id ?? "" },
      { name: "title", label: ctx.t("fTitle"), required: true, value: p?.title ?? "", example: ctx.t("exTitle") },
      ...(many ? [] : [{ name: "price", label: ctx.t("fPrice"), required: true, value: v0 ? centsToText(v0.price) : "", example: "12.50" }]),
      ...(many || !counted ? [] : [{ name: "onHand", label: ctx.t("fOnHand"), kind: "number", min: 0, max: 100000, value: String(v0?.onHand ?? 1), unit: ctx.t("pieces") }]),
      ...(many ? [] : [{ name: "stockMode", label: ctx.t("fStockMode"), kind: "segmented", value: v0?.stockMode ?? "tracked", options: [{ value: "tracked", label: ctx.t("modeTracked") }, { value: "single", label: ctx.t("modeSingle") }, { value: "unlimited", label: ctx.t("modeUnlimited") }], folded: true }]),
      { name: "photos", label: ctx.t("fPhotos"), kind: "gallery", accept: ["image"], max: L.LIMITS.photos, itemLabel: true, value: JSON.stringify((p?.photos ?? []).map((x) => ({ src: x.src, label: x.alt }))), folded: true },
      { name: "description", label: ctx.t("fDescription"), kind: "textarea", value: p?.description ?? "", folded: true },
      { name: "taxRate", label: ctx.t("fTaxRate"), kind: "number", min: 0, max: 100, step: 0.01, unit: "%", value: p && p.taxRate ? String(p.taxRate / 100) : "", folded: true },
    ],
  }];
}

/** One field and one click: the quickest way to say "I made five more". A product nobody counts has no number to change: its window opens instead, where the way it is counted lives. */
async function stockDialog(ctx, id) {
  const p = await D.getProduct(ctx, id);
  if (!p) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (!can(ctx, "manage")) return [];
  if (p.variants.every((v) => v.stockMode === "unlimited")) return productDialog(ctx, id);
  const first = p.variants.find((v) => v.stockMode !== "unlimited");
  const pick = p.variants.filter((v) => v.stockMode !== "unlimited");
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveStock", cancelHref: "?", title: ctx.t("stockTitle", { name: clipText(p.title, 26) }), submitLabel: ctx.t("saveStock"),
    fields: [
      { name: "id", kind: "hidden", value: p.id },
      ...(pick.length > 1 ? [{ name: "variant", label: ctx.t("fVariantPick"), kind: "select", value: first.id, options: pick.map((v) => ({ value: v.id, label: `${labelOf(ctx, v) || p.title} (${v.onHand})` })) }] : [{ name: "variant", kind: "hidden", value: first.id }]),
      { name: "onHand", label: ctx.t("fOnHand"), kind: "number", min: 0, max: 100000, value: String(first.onHand), unit: ctx.t("pieces") },
    ],
  }];
}

/** The variants of one product: one line each, one small window each (name, price, stock). A product with a single line has none: it is simple, its price and stock are its own. */
async function variantsPage(ctx, id, variantId) {
  const p = await D.getProduct(ctx, id);
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!p) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  const manage = can(ctx, "manage"), money = (c) => formatMoney(c, currencyOf(ctx), ctx.locale), here = `?variants=${p.id}`;
  const blocks = [];
  if (manage && (variantId === "new" || idOk(variantId))) blocks.push(...variantDialog(ctx, p, variantId, here));
  const list = p.variants.length > 1 ? p.variants : [];
  const rows = [];
  for (const v of list) { const a = await S.availability(ctx, p, v); rows.push([labelOf(ctx, v), money(v.price), a.available === Infinity ? "∞" : String(a.available)]); }
  blocks.push({ type: "heading", text: ctx.t("variantsTitle", { name: p.title }) }, { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }, ...(manage ? [{ label: ctx.t("addVariant"), href: `${here}&variant=new`, presentation: "dialog" }] : [])] });
  blocks.push({
    type: "table", touch: true, columns: [ctx.t("colVariant"), ctx.t("colPrice"), ctx.t("colStock")], searchable: true, truncate: [0], pageSize: 50, empty: ctx.t("variantsEmpty"),
    rowIds: list.map((v) => v.id), rows,
    rowActions: manage ? [{ label: ctx.t("edit"), href: `${here}&variant={id}`, presentation: "dialog" }] : [],
  });
  return blocks;
}

/** The window of one variant. A variant that is the product alone (a product without variants) is not edited here: it has its own window. */
function variantDialog(ctx, p, variantId, here) {
  const v = variantId === "new" ? null : p.variants.find((x) => x.id === variantId);
  if (variantId !== "new" && (!v || p.variants.length < 2)) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  const base = p.variants[0];
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveVariant", cancelHref: here, title: ctx.t(v ? "editVariant" : "newVariant"), submitLabel: ctx.t(v ? "saveVariant" : "addVariantSubmit"),
    ...(v ? { secondaryAction: { label: ctx.t("deleteVariant"), action: "deleteVariant", confirm: ctx.t("deleteVariantConfirm") } } : {}),
    fields: [
      { name: "id", kind: "hidden", value: p.id },
      { name: "variant", kind: "hidden", value: v?.id ?? "" },
      { name: "label", label: ctx.t("fVariantLabel"), required: true, value: v ? labelOf(ctx, v) : "", example: ctx.t("exVariantLabel") },
      { name: "price", label: ctx.t("fPrice"), required: true, value: centsToText((v ?? base).price), example: "24.00" },
      ...((v ? v.stockMode === "tracked" : base.stockMode !== "single") ? [{ name: "onHand", label: ctx.t("fOnHand"), kind: "number", min: 0, max: 100000, value: String(v ? v.onHand : 1), unit: ctx.t("pieces") }] : []),
    ],
  }];
}

/** One line of the orders list: what tells the orders apart. Nothing is written for an ordinary order (R14); the last column says only what needs a look. */
function orderRow(ctx, o, seeContact) {
  const money = (c) => formatMoney(c, o.currency, ctx.locale);
  // The same item added several times is stored as several lines: the list says "3 × Mug" once.
  const grouped = [];
  for (const l of o.lines) { const g = grouped.find((x) => x.productId === l.productId && x.variantId === l.variantId); if (g) g.qty += l.qty; else grouped.push({ ...l }); }
  const items = grouped.map((l) => `${l.qty} × ${l.title}${l.label ? ` (${l.label})` : ""}`).join(", ");
  const who = seeContact && o.customer?.name ? ` · ${o.customer.name}` : "";
  const first = `${o.number}${who}`;
  // One cell, two lines (the number and the name, then the items): a card on a phone has four lines, not six.
  return [{ text: `${clipText(first, ORDER_CLIP)}\n${clipText(items, ITEMS_CLIP)}`, title: `${first}\n${items}` }, { text: ctx.t(`state_${o.state}`), badge: BADGE[o.state] ?? "neutral", ...(o.state === "paid_to_resolve" ? { title: ctx.t("resolveHelp") } : o.state === "awaiting_payment" && o.payment ? { title: ctx.t(`payState_${o.payment.state}`) } : {}) }, money(o.total), dayCellText(o.at, ctx.locale), followUp(ctx, o, money)];
}
/** The last column: a second payment to give back, a refund made, the erasure on hold or done. A tooltip lists the refund journal (amount, date, reason: no personal data). */
function followUp(ctx, o, money) {
  const journal = R.refundsOf(o).map((r) => `${r.at.slice(0, 10)} · ${money(r.amount)} · ${ctx.t(`refundReason_${r.reason}`)}`).join("\n");
  if (R.secondDue(o)) return { text: ctx.t("followSecond"), badge: "warn", ...(can(ctx, "setup") ? { href: `?refund=${o.id}&payment=second` } : {}), ...(journal ? { title: journal } : {}) };
  const done = R.refundedCents(o, "main");
  if (done > 0) return { text: ctx.t(done >= o.total ? "followRefunded" : "followRefundedPart", { amount: money(done) }), badge: "neutral", title: journal };
  if (o.flag) return { text: ctx.t("followCheck"), badge: "warn", title: ctx.t(`flag_${o.flag}`) };
  if (R.staleRefund(o)) return { text: ctx.t("followRefundCheck"), badge: "warn", title: ctx.t("followRefundCheckTip") };
  const hold = Ret.holdReason(o);
  if (hold && Ret.ENDED.includes(o.state)) return { text: ctx.t("followHold"), badge: "warn", title: ctx.t(`errEraseHold_${hold}`) };
  if (o.erased) return { text: ctx.t("followErased"), badge: "neutral", title: (o.erased.at ?? "").slice(0, 10) };
  return "";
}

/**
 * The sheet of one order, in a window above the list: the tool of the person who ships. The status to move to, the tracking number and the delivery address are the fields in view;
 * the customer's name and e-mail address, the private note and the hold for a dispute are folded. The items and the total are in the list (and the total in the title): the window
 * holds a form only. Erasing the customer's data is the one destructive button, apart, and says what is lost.
 */
async function orderDialog(ctx, id) {
  const o = await D.getOrder(ctx, id);
  if (!o) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (!can(ctx, "manage")) return [];
  const money = (c) => formatMoney(c, o.currency, ctx.locale), contact = can(ctx, "email.view") && !o.erased;
  const next = NEXT_STATES[o.state] ?? [], shipping = next.includes("shipped") || o.state === "shipped";
  const fields = [{ name: "id", kind: "hidden", value: o.id }];
  const accepted = o.terms?.id ? ctx.t("termsAccepted", { id: o.terms.id, date: String(o.terms.at ?? "").slice(0, 10) }) : "";   // the record of acceptance: a tooltip, not a line
  // The choice starts on the state the order is in (a state, never "leave as it is"): choosing another one moves the order.
  if (next.length) fields.push({ name: "state", label: ctx.t("fNextState"), kind: "select", value: o.state, ...(accepted ? { help: accepted } : {}), options: [o.state, ...next].map((s) => ({ value: s, label: ctx.t(`state_${s}`) })) });
  if (shipping) fields.push({ name: "tracking", label: ctx.t("trackingNumber"), value: o.tracking ?? "", example: "TRK-0001" });
  if (contact) {
    fields.push({ name: "details", kind: "hidden", value: "1" });
    fields.push({ name: "address", label: ctx.t("fAddress"), kind: "textarea", value: o.customer?.address ?? "", example: ctx.t("exAddress"), ...(o.shipping?.pickup ? { folded: true } : {}) });
    // From 0.3.0 the first name and the last name are apart; an order placed before keeps its one name, shown and edited as it was written (never split by a guess).
    if (L.hasNameParts(o.customer)) fields.push({ name: "firstName", label: ctx.t("fCustomerFirstName"), value: o.customer.firstName, example: "Camille", folded: true }, { name: "lastName", label: ctx.t("fCustomerLastName"), value: o.customer.lastName, example: "Lune", folded: true });
    else fields.push({ name: "name", label: ctx.t("fCustomerName"), value: o.customer?.name ?? "", example: "Camille", folded: true });
    fields.push({ name: "email", label: ctx.t("fCustomerEmail"), kind: "email", value: o.customer?.email ?? "", example: "camille@example.org", folded: true });
  }
  if (!o.erased) {
    fields.push({ name: "note", label: ctx.t("fNote"), kind: "textarea", value: o.privateNote ?? "", example: ctx.t("exNote"), folded: true });
    fields.push({ name: "hold", label: ctx.t("fHold"), kind: "switch", value: o.hold ? "on" : "", help: ctx.t("holdHelp"), folded: true });
  }
  // The customer's text (T-081) is printed or engraved by the workshop, so the shop that sells reads it here and nowhere else: plain text in the window's body, one line per product, cleaned again.
  const typed = o.erased ? [] : (o.lines ?? []).map((l) => Custom.lineOf(l.custom)).filter(Boolean).map((c) => Custom.lineText(ctx, c));
  // What the window must say stays in its BODY (the core truncates a title): the customer's text, one line per product (a text box, set as text, never HTML), and the delivery.
  if (typed.length) fields.unshift({ name: "customerText", label: ctx.t("orderCustomText"), kind: "textarea", value: typed.join("\n") });
  if (o.shipping) fields.push({ name: "shippingInfo", label: ctx.t("shipLabel"), value: o.shipping.pickup ? ctx.t("shipPickup") : `${o.shipping.price === 0 ? ctx.t("shipFree") : money(o.shipping.price)}${o.shipping.country ? ` (${Ship.countryName(o.shipping.country, ctx.locale)})` : ""}` });
  fields.push({ name: "totalInfo", label: ctx.t("colTotal"), value: money(o.total) });
  const erasable = can(ctx, "setup") && !o.erased && Ret.ENDED.includes(o.state) && !Ret.holdReason(o);
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveOrder", cancelHref: "?", title: ctx.t("orderNumber", { n: o.number }), submitLabel: ctx.t("saveOrder"),
    ...(erasable ? { secondaryAction: { label: ctx.t("eraseNow"), action: "eraseNow", confirm: ctx.t("eraseConfirm") } } : {}),
    fields,
  }];
}

/** The refund window: an amount (the whole amount still refundable by default), a reason, and a box that confirms it. `payment=second`: the payment that arrived twice. */
async function refundDialog(ctx, id, which) {
  const o = await D.getOrder(ctx, id);
  if (!o) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  if (!can(ctx, "setup")) return [];
  const second = which === "second", retry = R.requestedLine(o, second ? "second" : "main"), left = R.refundable(o, second ? "second" : "main") + (retry?.amount ?? 0), money = (c) => formatMoney(c, o.currency, ctx.locale);
  if (!left) return [{ type: "banner", tone: "warning", text: ctx.t(o.payment?.mode === "live" ? "errRefund_live" : "errRefund_nothing") }];
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "refund", cancelHref: "?", title: ctx.t(second ? "refundSecondTitle" : "refundTitle", { n: o.number }), submitLabel: ctx.t(second ? "submitRefundSecond" : "submitRefund"),
    fields: [
      { name: "id", kind: "hidden", value: o.id },
      { name: "payment", kind: "hidden", value: second ? "second" : "main" },
      { name: "n", kind: "hidden", value: String(retry?.n ?? R.refundsOf(o).length + 1) },
      { name: "amount", label: ctx.t("fRefundAmount"), kind: "number", min: 0.01, max: left / 100, step: 0.01, unit: o.currency, required: true, value: centsToText(retry?.amount ?? left), help: ctx.t("refundHelp", { max: money(left) }) },
      { name: "reason", label: ctx.t("fRefundReason"), kind: "select", required: true, value: retry?.reason ?? (second ? "duplicate_payment" : "customer_request"), options: L.REFUND_REASONS.map((x) => ({ value: x, label: ctx.t(`refundReason_${x}`) })) },
      { name: "confirm", label: ctx.t("fRefundConfirm"), kind: "switch", required: true, value: "" },
    ],
  }];
}

/** The export of one customer's data: a page of its own (a window holds a form only) with the download button, for the people who can see contact details. */
async function exportPage(ctx, id) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!can(ctx, "email.view")) return [{ type: "banner", tone: "warning", text: ctx.t("noRightContact") }, back];
  const o = await D.getOrder(ctx, id);
  if (!o) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  return [{ type: "heading", text: ctx.t("exportTitle", { n: o.number }) }, back, { type: "download", name: "customerData", label: ctx.t("exportDownload"), params: { id: o.id } }];
}

const fail = (ctx, key) => ({ error: ctx.t(key) });
/** Why a product made by a workshop cannot go on sale yet, and the way forward (netdesign.mjs saleGate). */
export const designGateText = (ctx, reason) => ctx.t(reason === "terms" ? "errNetTermsReview" : `designGate_${reason}`);
/**
 * A product made by a workshop is never sold at a loss: the sentence under the price says the minimum and what it covers (workshop price, shipping, worst-case
 * payment fees, VAT, discounts included). Without the fees setting, nothing made by a workshop can be sold: the sentence says where to fill it in. "" = the price is fine.
 */
async function netPriceError(ctx, product, price) {
  const f = await NP.productFloor(ctx, product);
  if (f.ok) return price >= f.floor ? "" : NM.floorError(ctx, f.floor);
  return ctx.t(f.reason === "fees" || f.reason === "impossible" ? "errNetFees" : f.reason === "undelivered" ? "errNetUndelivered" : f.reason === "terms" ? "errNetTermsReview" : f.reason === "currency" ? "errNetCurrency" : "errNetQuote");
}
/** The right each action asks for, checked by the core before the action runs (`{ right, run }`: a person of a custom role with the right can act; a bare function would be for the Administration role only). */
const RIGHT = { feeRefresh: FA.RIGHT, feeInspect: FA.RIGHT, feeJoin: FA.RIGHT, feeAccept: FA.RIGHT, saveSeller: "setup", savePayment: "setup", saveLegal: "setup", refund: "setup", eraseNow: "setup", saveWorkshop: SA.RIGHT, saveSupplierProduct: SA.RIGHT };   // money out and erasing customer data: the sensitive right of the Administration, never the editing right
const actions = {
  ...FA.actions,
  /** The emergency control: says the state wanted, never flips. Whoever manages the shop can use it; nothing else changes (orders, payment notifications and the team's own work go on). */
  async pauseShop(ctx) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const r = await St.setPaused(ctx, true);
    return r.ok ? { ok: ctx.t("shopPaused"), redirect: "?" } : fail(ctx, "saveFailed");
  },
  async reopenShop(ctx) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const r = await St.setPaused(ctx, false);
    return r.ok ? { ok: ctx.t("shopReopened"), redirect: "?" } : fail(ctx, "saveFailed");
  },
  /** Step 1 of the setup: who sells. Only with the right to set up the shop. */
  async saveSeller(ctx, values) {
    if (!can(ctx, "setup")) return fail(ctx, "noRightSetup");
    const r = St.normaliseSeller(values);
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(`errSeller_${code}`)])) };
    if (!(await St.saveSeller(ctx, r.value))) return fail(ctx, "saveFailed");
    St.forget(ctx);
    return { ok: ctx.t("saved") };
  },
  /** Step 2 of the setup: the payment method. Only a module ready right now can be chosen; orders already started keep their own module. */
  async savePayment(ctx, values) {
    if (!can(ctx, "setup")) return fail(ctx, "noRightSetup");
    const ready = await P.readyProviders(ctx);
    const r = await P.saveChoice(ctx, String(values?.provider ?? ""), ready);
    // The error sits under the field and says what to do, with a real entry of the list as the example (or, when none is ready any more, where to go first).
    if (!r.ok) return r.reason === "choose" ? { errors: { provider: ready.length ? ctx.t("errPaymentChoose", { example: ready[0].name }) : ctx.t("errPaymentNoneReady") } } : fail(ctx, "saveFailed");
    St.forget(ctx);
    return { ok: ctx.t("saved") };
  },
  /** Publish a new version of one legal page. The texts are checked here (not by the browser): not empty, not too long, no unfilled placeholder left. */
  async saveLegal(ctx, values) {
    if (!can(ctx, "setup")) return fail(ctx, "noRightSetup");
    const doc = String(values.id ?? "");
    if (!Legal.DOCS.includes(doc)) return fail(ctx, "notFound");
    const identity = await St.readIdentity(ctx);
    if (!identity) return fail(ctx, "legalNeedsIdentity");
    const en = Legal.normaliseText(values.textEn), fr = Legal.normaliseText(values.textFr);
    const errors = {};
    if (en.error) errors.textEn = ctx.t(`errLegal_${en.error}`, { max: L.LIMITS.legalText });
    if (fr.error) errors.textFr = ctx.t(`errLegal_${fr.error}`, { max: L.LIMITS.legalText });
    if (Object.keys(errors).length) return { errors };
    const r = await Legal.publish(ctx, doc, { en: en.value, fr: fr.value }, await Legal.factsOf(ctx, identity));
    if (!r.ok) return fail(ctx, "saveFailed");
    St.forget(ctx);
    return { ok: ctx.t("legalPublished") };
  },
  async saveProduct(ctx, values) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const id = idOk(values.id) ? values.id : "";
    const existing = id ? await D.getProduct(ctx, id) : null;
    // A product with variants has its price and stock in them: the window did not ask for these, so they stay as they are; the variants are never sent by this window.
    const v0 = existing?.variants[0], multi = existing && existing.variants.length > 1;
    const input = multi ? { ...values, price: centsToText(v0.price), stockMode: v0.stockMode, onHand: String(v0.onHand), firstLabel: undefined } : values;
    const r = D.normaliseProduct({ ...input, variants: undefined, costCents: undefined, marginBp: undefined }, existing);   // cost and margin are dormant in this version: nothing the browser sends can set them
    // The window never sends variants, so only these codes can come back; anything else would be a bug, answered with the general message rather than a missing text.
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, PRODUCT_ERRORS.has(code) ? ctx.t(`err_${code}`) : ctx.t("saveFailed")])) };
    if (r.value.net) {
      const why = await netPriceError(ctx, { ...existing, ...r.value }, r.value.variants[0].price);
      if (why) return { errors: { price: why } };
      // on sale only with the design validated by the workshop (the same gate as « Put on sale »)
      if (r.value.status === "published" && existing?.status !== "published") { const g = await ND.saleGate(ctx, { ...existing, ...r.value }); if (!g.ok) return { error: designGateText(ctx, g.reason) }; }
      r.value.net = { ...r.value.net, held: "" };   // a price at or above the new floor: the pause for a price change is over (the person chooses on or off sale)
    }
    // Photos: keep (claim) the new files, then release the ones taken out. A file that cannot be kept is said under the field, nothing is saved.
    const before = new Set((existing?.photos ?? []).map((x) => x.src)), after = new Set(r.value.photos.map((x) => x.src));
    for (const ph of r.value.photos) {
      if (before.has(ph.src)) continue;
      const c = await ctx.api.files.claim(ph.src);
      if (!c.ok && !(await ctx.api.files.owns(ph.src))) return { errors: { photos: ctx.t("errPhotoKept") } };
    }
    const saved = await D.saveProduct(ctx, id || null, r.value);
    if (!saved) return fail(ctx, "saveFailed");
    for (const src of before) if (!after.has(src) && !(await D.fileInUse(ctx, src, { exceptProduct: saved }))) await ctx.api.files.remove(src);
    return { ok: ctx.t("saved") };     // no redirect: the core closes the window on a success and marks the saved row
  },
  async saveShipping(ctx, values) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    const r = Ship.normaliseConfig(String(values.mode ?? ""), values);
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(`errShip_${code}`)])) };
    await Ship.saveConfig(ctx, r.value);
    return { ok: ctx.t("saved") };
  },
  async saveStock(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const raw = String(values.onHand ?? "").trim();
    const n = Number(raw);
    if (raw === "" || !Number.isInteger(n) || n < 0 || n > 100000) return { errors: { onHand: ctx.t("err_stock") } };   // an empty field is not zero: it would silently empty the stock
    const ok = await D.setOnHand(ctx, values.id, idOk(values.variant) ? values.variant : "v1", n);
    return ok ? { ok: ctx.t("saved") } : fail(ctx, "saveFailed");
  },
  /** One click, a paused sample product: to see what a product looks like and to try the shop with. Only while the shop has none. */
  async addExample(ctx) {
    if (!can(ctx, "manage")) return fail(ctx, "noRight");
    if ((await ctx.api.store.count("products")) > 0) return { ok: ctx.t("saved"), redirect: "?" };
    const r = D.normaliseProduct({ title: ctx.t("exampleTitle"), description: ctx.t("exampleDescription"), price: "12.50", stockMode: "tracked", onHand: "10", published: "" });
    if (!r.value || !(await D.saveProduct(ctx, null, r.value))) return fail(ctx, "saveFailed");
    return { ok: ctx.t("exampleAdded"), redirect: "?" };
  },
  /** Add or change one variant of a product: a name, a price, a stock. The other variants and the product's own data are not touched. */
  async saveVariant(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const p = await D.getProduct(ctx, values.id);
    if (!p) return fail(ctx, "notFound");
    const base = idOk(values.variant) ? p.variants.find((x) => x.id === values.variant) : null;
    if (values.variant && !base) return fail(ctx, "notFound");
    const r = D.normaliseVariant(values, p, base ?? null, ctx.t("firstOption"));
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(`err_${code}`, { max: L.LIMITS.variantsPerProduct })])) };
    return (await D.saveVariants(ctx, p, D.withVariant(p, r.value))) ? { ok: ctx.t("saved") } : fail(ctx, "saveFailed");
  },
  async deleteVariant(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id) || !idOk(values.variant)) return fail(ctx, "noRight");
    const p = await D.getProduct(ctx, values.id);
    const v = p?.variants.find((x) => x.id === values.variant);
    if (!p || !v || p.variants.length < 2) return { ok: ctx.t("deleted") };
    if ((await S.readAll(ctx, p.id, v.id)).some((r) => r.data.state === "held" && r.data.expiresAt > Date.now())) return fail(ctx, "errDeleteVariantBusy");   // in a cart or an order waiting for payment
    return (await D.saveVariants(ctx, p, D.withoutVariant(p, v.id))) ? { ok: ctx.t("deleted") } : fail(ctx, "saveFailed");
  },
  /** Take a product on or off sale from the list: the action says the state wanted, it never flips (a double click cannot undo itself). */
  async setPublished(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const p = await D.getProduct(ctx, values.id);
    if (!p) return fail(ctx, "notFound");
    const { id, at, ...data } = p;
    if (values.enabled === "1" && data.net) {
      // never at a loss first (the floor, the fees setting); then the design: validated by the workshop for the product as it is now, the pairing running
      const why = await netPriceError(ctx, p, p.variants[0].price);
      if (why) return { error: why };
      const g = await ND.saleGate(ctx, p);
      if (!g.ok) return { error: designGateText(ctx, g.reason) };
      data.net = { ...data.net, held: "" };
    }
    await ctx.api.store.update(id, { ...data, status: values.enabled === "1" ? "published" : "draft" });
    return { ok: ctx.t("saved") };
  },
  async deleteProduct(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const p = await D.getProduct(ctx, values.id);
    if (!p) return { ok: ctx.t("deleted") };
    const now = Date.now();
    for (const v of p.variants) if ((await S.readAll(ctx, p.id, v.id)).some((r) => r.data.state === "held" && r.data.expiresAt > now)) return fail(ctx, "errDeleteBusy");   // in a cart or an order waiting for payment
    if (D.netOf(p)?.design) await ND.withdraw(ctx, p.id);              // the workshop stops reading its design (a draft: nothing to tell)
    await ctx.api.store.remove(p.id);                                    // placed orders keep their own copy of the lines
    // The photos, the workshop's template and the visual of a product made by a workshop go with it, unless another product or an order line still uses the file.
    const files = [...(p.photos ?? []).map((ph) => ph.src), Sup.supplierOf(p)?.templateUrl, D.netOf(p)?.visual].filter(Boolean);
    for (const src of new Set(files)) if (!(await D.fileInUse(ctx, src, { exceptProduct: p.id }))) await ctx.api.files.remove(src);
    return { ok: ctx.t("deleted") };
  },
  async markPaid(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const o = await D.getOrder(ctx, values.id);
    if (!o) return fail(ctx, "notFound");
    if (o.state !== "awaiting_payment" && o.state !== "expired") return fail(ctx, "errNotWaiting");   // the menu offers it on every line: only an order that waits for a payment can be marked
    const r = await O.markPaid(ctx, values.id, { eventId: `manual:${values.id}` });
    Mail.flushSoon(ctx);
    return r.ok ? { ok: ctx.t(r.state === "paid_to_resolve" ? "paidToResolve" : "markedPaid") } : fail(ctx, "saveFailed");
  },
  async resendLink(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const r = await O.resendLink(ctx, values.id);
    if (r.ok) return { ok: ctx.t("linkSent") };
    return fail(ctx, r.reason === "limit" ? "linkLimit" : "linkNotSent");
  },
  async setState(ctx, values) {
    if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
    const r = await O.setState(ctx, values.id, ORDER_STATES.includes(values.state) ? values.state : "", { tracking: values.tracking, note: values.note });
    Mail.flushSoon(ctx);
    return r.ok ? { ok: ctx.t("saved"), redirect: `?order=${values.id}` } : { errors: { state: ctx.t("errTransition") } };
  },
};
/** The window of an order: the state to move to (when one is chosen), the tracking number, the customer's details (only with the right to see them), the private note, the hold. */
actions.saveOrder = async (ctx, values) => {
  if (!can(ctx, "manage") || !idOk(values.id)) return fail(ctx, "noRight");
  const contact = can(ctx, "email.view") && values.details === "1";
  const r = await O.updateOrder(ctx, values.id, { tracking: values.tracking, note: values.note, hold: values.hold === "on", details: contact, firstName: values.firstName, lastName: values.lastName, name: values.name, email: values.email, address: values.address });
  const say = { address: "errAddress", email: "errEmail", firstName: "errFirstName", lastName: "errLastName" };
  if (!r.ok && r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(say[code] ?? "errName")])) };
  if (!r.ok) return fail(ctx, "notFound");
  const before = values.state ? await D.getOrder(ctx, values.id) : null;
  if (values.state && values.state !== before?.state) {   // the choice starts on the present state: choosing it again changes nothing
    const s = await O.setState(ctx, values.id, ORDER_STATES.includes(values.state) ? values.state : "", { tracking: values.tracking, note: values.note });
    Mail.flushSoon(ctx);
    if (!s.ok) return { errors: { state: ctx.t("errTransition") } };
  }
  return { ok: ctx.t("saved") };
};
/** Erase this customer's personal data now (an order that is over and not on hold). What stays is written in the confirmation the person read. */
actions.eraseNow = async (ctx, values) => {
  if (!can(ctx, "setup") || !idOk(values.id)) return fail(ctx, "noRightSetup");
  const r = await Ret.erase(ctx, values.id, { manual: true });
  if (r.ok && r.erased) await ctx.api.log?.write?.({ action: "shop.erased", data: { orders: 1 } });
  if (r.ok) return { ok: ctx.t("eraseDone") };
  return fail(ctx, r.reason === "unknown" ? "notFound" : r.reason === "open" ? "errEraseOpen" : `errEraseHold_${r.hold}`);
};
/** A refund, whole or partial, through the payment module that took the payment. Test mode only. Answers in plain words, with the next step; the same window sent twice refunds once. */
actions.refund = async (ctx, values) => {
  if (!can(ctx, "setup") || !idOk(values.id)) return fail(ctx, "noRightSetup");
  const errors = {};
  const amount = L.parseMoney(values.amount);
  if (amount === null || amount === 0) errors.amount = ctx.t("errRefundAmount");
  if (!L.REFUND_REASONS.includes(values.reason)) errors.reason = ctx.t("errRefund_reason");
  if (values.confirm !== "on") errors.confirm = ctx.t("errRefundConfirm");
  if (Object.keys(errors).length) return { errors };
  const r = await R.refund(ctx, values.id, { n: Number(values.n), amount, reason: values.reason, payment: values.payment === "second" ? "second" : "main", label: ctx.t(`refundReason_${values.reason}`) });
  if (r.ok) {
    const o = r.order ?? (await D.getOrder(ctx, values.id));
    const money = formatMoney(r.refund.amount, o.currency, ctx.locale);
    if (!r.already) await ctx.api.log?.write?.({ action: "shop.refunded", data: { order: o.number, amount: money } });
    return { ok: ctx.t(r.already ? "refundAlready" : "refundedOk", { amount: money }) };
  }
  if (r.reason === "amount") { const o = await D.getOrder(ctx, values.id); return { errors: { amount: ctx.t("errRefundMax", { max: formatMoney(r.max ?? 0, o?.currency ?? currencyOf(ctx), ctx.locale) }) } }; }
  return fail(ctx, r.reason === "unknown" ? "notFound" : `errRefund_${r.reason}`);
};
Object.assign(actions, PA.actions, SA.actions, NM.actions);   // the discount-code screen (PA), the workshop (SA), create a product with a workshop (NM, right "manage")
for (const name of Object.keys(NA.actions)) RIGHT[name] = "network.pair";   // the shop network: the sensitive right of the Administration (netadmin.mjs, screens in pairadmin.mjs)
Object.assign(actions, NA.actions);
for (const name of Object.keys(NOA.actions)) RIGHT[name] = NOA.RIGHT;   // the network orders: their own sensitive right (customer's delivery details), Administration by default
Object.assign(actions, NOA.actions);
for (const name of Object.keys(Desk.actions)) RIGHT[name] = Desk.RIGHT;   // the messages: the same right as the orders between shops (a « problem » ticket names an order)
Object.assign(actions, Desk.actions);
for (const name of Object.keys(ND.actions)) RIGHT[name] = ND.RIGHTS[name];   // the designs: the shop that sells prepares them (manage), the workshop answers them (network.orders)
Object.assign(actions, ND.actions);
for (const name of Object.keys(DA.actions)) RIGHT[name] = DA.RIGHTS[name];   // « Send the changed design »: the shop that sells (manage)
Object.assign(actions, DA.actions);
export const adminActions = Object.fromEntries(Object.entries(actions).map(([name, run]) => [name, { right: RIGHT[name] ?? "manage", run }]));
export async function adminBadge(ctx) {
  return (await D.listOrders(ctx)).filter((o) => o.state === "paid" || o.state === "paid_to_resolve" || o.flag || R.secondDue(o)).length;
}
