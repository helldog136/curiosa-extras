// Shop network, END TO END (N11, C3 part B): two simulated shops linked by the fake network (tests/helpers/netWorld.mjs), every step through the module's own
// screens and actions: workshop mode on + terms → invite → the shop joins (the terms read before the one button) → the workshop approves with the TYPED control number
// → a workshop product offered → the shop that sells creates a product from the catalogue (2 fields) → a customer buys (test mode) → the network order leaves
// through the outbox → accepted in one click (the design was validated by the workshop before the product went on sale, no preview per order) → mode 1 (statement): shipped → delivered → statement issued → marked paid; mode 2 (payment link, a fake payment
// module in test mode): nothing made before paid; then the erasure of the customer's name and address after the delay (fake clock) and its receipt; a refusal
// (reason + idea) → the refund task; a pairing suspended in the middle stops everything and nothing is replayed when it is lifted.
// Then the SENTINEL over the whole path: the customer's name, address, e-mail and phone, and every key, secret, token, code and cost never reach the journals, an
// assistant tool, the exports, the e-mails, the tracking page, the tickets, the messages to the other shop (beyond the minimal delivery fields), nor the copy the
// workshop keeps once erased. Every name, address and amount is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  world, buy, sync, latest, at, panel, run, problems, form, visible, secretsOf, hasNumber,
  EN, FR, MANIFEST, Pair, PA, D, NO, L, ROUTES, def, WORKSHOP_CENTS, CUSTOMER, CUSTOMER_SENTINELS, PAGE_SECRET,
} from "./helpers/netWorld.mjs";
import { INVOICE_EN, INVOICE_MANIFEST, PAYLINK_MANIFEST } from "./helpers/settlement.mjs";

const Ret = await import("../modules/shop/retention.mjs");
const M = await import("../modules/shop/mail.mjs");
const X = await import("../modules/shop/export.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const Fz = await import("../modules/shop/netfrieze.mjs");
const Inv = await import("../modules/shop-settle-invoice/service.mjs");
const invDef = (await import("../modules/shop-settle-invoice/index.mjs")).default;
const PL = await import("../modules/shop-settle-paylink/service.mjs");
const plDef = (await import("../modules/shop-settle-paylink/index.mjs")).default;

const current = (x) => Fz.stepsOf(x)?.find((s) => s.mark === "current")?.key ?? null;
const todoLabels = async (s) => (await panel(s)).filter((b) => b.type === "links" && b.items?.[0]?.label).map((b) => b.items[0].label);
/** Buy, send, accepted in ONE click by the workshop's screen (no preview: the design was validated before the sale): accepted on both sides. */
async function throughOrder(w) {
  const orderId = await buy(w);
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.equal(sx?.state, "requested", "the network order arrived at the workshop through the outbox");
  assert.equal(w.C.ctx.api.store.dump("netOutbox").length, 0, "acknowledged: the outbox entry (and the delivery it held) is gone");
  assert.ok((await todoLabels(w.S)).some((l) => l.startsWith(EN.netTodoAccept.split(" ·")[0])), "« To do by you »: accept the order");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
  await sync(w);
  assert.deepEqual([(await latest(w.S, "workshop")).state, (await latest(w.C, "client")).state], ["accepted", "accepted"]);
  return orderId;
}

// ── A. Mode 1: statement of orders ───────────────────────────────────────────────────────────────────────────
test("e2e mode 1 (statement): set up, pair, offer, create, design validated, buy, send, accept, ship, deliver, statement issued, marked paid; erased after the delay with a receipt", async () => {
  const w = await world({ mode: "invoice" });
  assert.equal(w.steps.termsBeforeButton, true, "the terms are read BEFORE « Ask to pair » (G6)");
  assert.deepEqual(w.steps.makeFields, ["visual", "price"], "create from the catalogue: two fields (and the declaration)");
  const orderId = await throughOrder(w);
  // the statement line at the workshop: the frozen quote, never a number of a message
  const sx = await latest(w.S, "workshop");
  assert.deepEqual([sx.settlement.mode, sx.settlement.state], ["invoice", "due"]);
  const [line] = w.S.inv.ctx.api.store.dump("lines");
  assert.deepEqual([line.data.unitCents, line.data.shipCents, line.data.totalCents], [WORKSHOP_CENTS, 500, WORKSHOP_CENTS + 500]);
  assert.equal((await latest(w.C, "client")).settlement.state, "due");
  assert.equal(current(sx), "production", "ready to make: « In production »");
  // shipped → delivered, through the windows
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-0001" }), { ok: EN.netOrderShipped });
  await sync(w);
  assert.deepEqual([(await latest(w.C, "client")).state, (await latest(w.C, "client")).tracking], ["shipped", "TRK-0001"]);
  assert.deepEqual(await run(w.S, "netOrderDeliver", { id: sx._row }), { ok: EN.netOrderDelivered });
  await sync(w);
  assert.equal((await latest(w.C, "client")).state, "delivered");
  // the statement of the month, issued by the module's task on the first pass of the next month, then « Mark as paid »
  const d = new Date();
  const nextMonth = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 1);
  await at(nextMonth, () => invDef.tasks.statements.run(w.S.inv.ctx));
  const st = await Inv.getStatement(w.S.inv.ctx, 1);
  assert.ok(st, "statement 1 issued");
  assert.equal(st.totalCents, WORKSHOP_CENTS + 500);
  const row = w.S.inv.ctx.api.store.dump("lines")[0].id;
  assert.deepEqual(await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: row }), { ok: INVOICE_EN.markedPaid, redirect: "?" });
  await sync(w);
  assert.deepEqual([(await latest(w.S, "workshop")).settlement.state, (await latest(w.C, "client")).settlement.state], ["paid", "paid"]);
  // the erasure: day 29 nothing, day 31 the name and address are gone at the workshop, the receipt reaches the shop that sold, the order's messages go too
  const end = (await latest(w.S, "workshop")).endedAt;
  await at(end + 29 * L.DAY, () => Ret.runRetention(w.S.ctx));
  assert.equal((await latest(w.S, "workshop")).delivery.name, "Camille Sentinelle");
  await at(end + 31 * L.DAY, async () => { await Ret.runRetention(w.S.ctx); await sync(w); await Desk.settle(); await Desk.flush(w.S.ctx); await Desk.flush(w.C.ctx); await Desk.settle(); });
  assert.deepEqual((await latest(w.S, "workshop")).delivery, { name: "", address: "", country: "BE" });
  assert.ok((await latest(w.C, "client")).workshopErasedAt, "the receipt (signed erase.receipt)");
  // the whole workshop store, once erased: no name, address, e-mail or phone anywhere
  const store = JSON.stringify(w.S.ctx.api.store.dump());
  for (const x of CUSTOMER_SENTINELS) assert.ok(!store.includes(x), `the workshop's store keeps « ${x} »`);
  assert.ok(orderId);
});

// ── A. Mode 2: payment link ──────────────────────────────────────────────────────────────────────────────────
test("e2e mode 2 (payment link, test mode): accepted → « Pay » at the shop that sells (its host in clear) → shipping refused before paid → paid read back → made → delivered", async () => {
  const w = await world({ mode: "paylink" });
  await throughOrder(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual([sx.settlement.mode, sx.settlement.state], ["paylink", "pending"]);
  assert.equal(w.S.prov.created[0].amount, WORKSHOP_CENTS + 500, "the amount of the frozen quote");
  assert.equal(current(sx), "payment", "nothing is made before it is paid");
  const cx = await latest(w.C, "client");
  const page = await panel(w.C, { no: cx._row });
  const pay = page.find((b) => b.type === "html" && b.html.includes('rel="noopener noreferrer"'));
  assert.ok(pay.html.includes(L.esc(EN.netPayLeave.replace("{host}", "pay.example.test"))), "P-1: the host in clear before leaving");
  assert.deepEqual(problems(page), []);
  // production starts only after paid
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-1" }), { error: EN.netNotPaid });
  assert.deepEqual(await run(w.S, "netOrderDeliver", { id: sx._row }), { error: EN.netNotPaid });
  assert.equal((await latest(w.S, "workshop")).state, "accepted");
  // a « paid » said by the other shop or a caller changes nothing: only the payment module's answer does
  await PL.status(w.S.pl.ctx, { ref: sx.settlement.ref, state: "paid" });
  assert.equal((await latest(w.S, "workshop")).settlement.state, "pending");
  w.S.prov.pay("fp_1");
  await PL.watch(w.S.pl.ctx);
  const paid = await latest(w.S, "workshop");
  assert.deepEqual([paid.settlement.state, current(paid)], ["paid", "production"]);
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-1" }), { ok: EN.netOrderShipped });
  assert.deepEqual(await run(w.S, "netOrderDeliver", { id: sx._row }), { ok: EN.netOrderDelivered });
  await sync(w);
  const c2 = await latest(w.C, "client");
  assert.deepEqual([c2.state, c2.settlement.state, c2.settlement.action], ["delivered", "paid", undefined]);
});

// ── A. Refusal ────────────────────────────────────────────────────────────────────────────────────────────────
test("e2e refusal: a reason AND an idea → the shop that sold reads both, its order is flagged, « Refund to make » for the person who refunds; no money moves", async () => {
  const w = await world({ mode: "invoice" });
  const orderId = await buy(w);
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual(await run(w.S, "netOrderRefuse", { id: sx._row, reason: "capacity", ideas: "" }), { errors: { ideas: EN.netErrIdeas } });
  assert.equal((await run(w.S, "netOrderRefuse", { id: sx._row, reason: "capacity", ideas: "Next month, or a plain bag" })).ok, EN.netOrderRefused);
  await sync(w);
  const cx = await latest(w.C, "client");
  assert.deepEqual([cx.state, cx.reason, cx.ideas], ["refused", "capacity", "Next month, or a plain bag"]);
  const order = await D.getOrder(w.C.ctx, orderId);
  assert.deepEqual([order.flag, order.state, order.refunds ?? []], ["net_refused", "paid", []], "flagged; never refunded or cancelled by itself");
  assert.equal(await def.dashboard.tasks["net-refund"](w.C.ctx), 1);
  const banner = (await panel(w.C)).find((b) => b.type === "banner" && b.href === `?refund=${orderId}`);
  assert.ok(banner?.text.includes(EN.netReason_capacity) && banner.text.includes("Next month"));
  assert.equal((await latest(w.S, "workshop")).settlement ?? null, null, "nothing was opened to settle");
  assert.equal(w.S.inv.ctx.api.store.dump("lines").length, 0);
});

// ── A. Kill switch in the middle ──────────────────────────────────────────────────────────────────────────────
test("e2e suspension in the middle: nothing crosses while suspended (both ways, settlement too); on the lifting NOTHING is replayed: what waited is put aside until a person clicks « Send again »", async () => {
  const w = await world({ mode: "invoice" });
  await throughOrder(w);
  const sx = await latest(w.S, "workshop");
  // the shop that sells suspends (its tab's switch): the workshop is told
  assert.ok((await run(w.C, "netSuspend", { id: w.c, enabled: "0" })).ok);
  assert.deepEqual([(await Pair.getPairing(w.C.ctx, w.c)).state, (await Pair.getPairing(w.S.ctx, w.s)).state], ["suspended", "suspended"]);
  const before = w.net.sent.length;
  // the workshop marks it shipped meanwhile: kept here, nothing leaves, the settlement hears nothing, « Mark as paid » is refused
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-2" }), { ok: EN.netOrderShipped });
  await sync(w);
  assert.equal(w.net.sent.filter((m) => m.at >= 0).length, before, "not one request between the shops");
  assert.equal((await latest(w.C, "client")).state, "accepted");
  assert.equal((await latest(w.S, "workshop")).settlement.events?.shipped ?? false, false);
  const row = w.S.inv.ctx.api.store.dump("lines")[0].id;
  assert.equal((await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: row })).error, w.S.inv.ctx.t("pairingClosed"));
  // a message signed during the suspension, sent straight: refused with the fixed answer, nothing stored
  const signed = await Pair.sendSigned(w.S.ctx, { ...(await Pair.getPairing(w.S.ctx, w.s)), state: "paired", holds: {} }, "order", "order.state", { netOrderId: sx.id, seq: Date.now() + 1, state: "delivered" });
  assert.equal(signed.ok, false);
  assert.equal((await latest(w.C, "client")).state, "accepted");
  // the outbox entry is put aside (held)
  const held = w.S.ctx.api.store.dump("netOutbox");
  assert.equal(held.length, 1); assert.equal(held[0].data.held, true);
  // lifted: NOTHING leaves by itself
  assert.ok((await run(w.C, "netSuspend", { id: w.c, enabled: "1" })).ok);
  assert.equal((await Pair.getPairing(w.S.ctx, w.s)).state, "paired");
  const lifted = w.net.sent.length;
  await sync(w);
  assert.equal(w.net.sent.slice(lifted).filter((m) => m.url.endsWith("/net/order")).length, 0, "not replayed on the lifting");
  assert.equal((await latest(w.C, "client")).state, "accepted");
  // the replay of a captured message of before the suspension is refused (its nonce, its id)
  const old = w.net.sent.find((m) => m.url.endsWith("/net/order") && m.body?.op === "order");
  const replay = await ROUTES["net/order"](new Request(old.url, { method: "POST", body: JSON.stringify(old.body), headers: { "content-type": "application/json" } }), w.S.ctx);
  assert.notEqual(replay.status, 200);
  // « To do by you » on the workshop: ONE line « Send again » for that shop, then the click sends it
  const resend = (await panel(w.S)).find((b) => b.type === "adminForm" && b.action === "netResend");
  assert.ok(resend?.title.startsWith("Messages to lune_douce"), JSON.stringify(resend));
  assert.equal(resend.submitStyle, "secondary");
  assert.deepEqual(await run(w.S, "netResend", { id: w.s }), { ok: EN.deskResent });
  await sync(w);
  assert.equal((await latest(w.C, "client")).state, "shipped", "sent once a person asked");
  assert.ok(w.S.ctx.dumpLog().some((l) => l.action === "shop.net.order" && l.data.state === "resent"), "the journal says a person sent it again (ids and states only)");
  // while suspended, « Send again » is refused and the line is not drawn
  await run(w.S, "netSuspend", { id: w.s, enabled: "0" });
  assert.deepEqual(await run(w.S, "netResend", { id: w.s }), { error: EN.netResendClosed });
});
test("e2e suspension: an entry put aside and never sent again is dropped after its delay; the order then asks for a refund (nothing replayed later)", async () => {
  const w = await world({ mode: "invoice" });
  await run(w.C, "netSuspend", { id: w.c, enabled: "0" });
  const orderId = await buy(w);
  await sync(w);
  assert.equal(w.C.ctx.api.store.dump("netOutbox")[0].data.held, true);
  await run(w.C, "netSuspend", { id: w.c, enabled: "1" });
  await at(Date.now() + NO.OUTBOX_MAX_AGE_MS + L.DAY, () => NO.flush(w.C.ctx));
  assert.equal(w.C.ctx.api.store.dump("netOutbox").length, 0);
  assert.equal((await latest(w.C, "client")).state, "failed");
  assert.equal((await D.getOrder(w.C.ctx, orderId)).flag, "net_failed");
  await sync(w);
  assert.equal(await latest(w.S, "workshop"), undefined, "never sent");
});
test("e2e suspension: an erasure always goes (it only erases): the shop that sold erases its customer while the pairing is suspended, the workshop erases and answers", async () => {
  const w = await world({ mode: "invoice" });
  const orderId = await throughOrder(w);
  await run(w.S, "netSuspend", { id: w.s, enabled: "0" });
  assert.ok((await NO.requestErase(w.C.ctx, orderId)) >= 1);
  await sync(w);
  assert.equal((await latest(w.S, "workshop")).delivery.name, "", "erased at the workshop despite the suspension");
  assert.ok((await latest(w.C, "client")).workshopErasedAt, "and the receipt came back");
});

// ── B. The sentinel over the whole path ──────────────────────────────────────────────────────────────────────
test("SENTINEL: no customer detail, key, secret, token, code or cost where it must not be, over the whole path of both modes", async () => {
  for (const mode of ["invoice", "paylink"]) {
    const w = await world({ mode });
    const inv = await Pair.createInvite(w.S.ctx);   // an open invite: its code and link are sentinels too
    const orderId = await throughOrder(w);
    let sx = await latest(w.S, "workshop");
    if (mode === "paylink") { w.S.prov.pay("fp_1"); await PL.watch(w.S.pl.ctx); }
    // a ticket message, the shipment and the delivery, then the statement and its payment (mode 1)
    const ticket = (await Desk.listTickets(w.S.ctx)).find((t) => t.type === "order");
    await run(w.S, "deskReply", { id: ticket._row, text: "Shipping this week" }); await Desk.settle(); await Desk.flush(w.S.ctx); await Desk.settle();
    sx = await latest(w.S, "workshop");
    await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-9" }); await run(w.S, "netOrderDeliver", { id: sx._row }); await sync(w);
    if (mode === "invoice") { await Inv.issue(w.S.inv.ctx, w.s, { before: Date.now() + 1 }); await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: w.S.inv.ctx.api.store.dump("lines")[0].id }); await sync(w); }
    await M.flush(w.S.ctx); await M.flush(w.C.ctx); await M.settle();
    // what must never travel: keys, secrets, tokens, codes, the cost
    const tokens = w.C.ctx.api.store.dump("netArtTokens").map((r) => r.key);   // stored as hashes: the hash must not leak either
    const sentTokens = w.net.sent.flatMap((m) => [m.body?.body?.artwork?.token]).filter(Boolean);   // the token of the design's visual (design.submit)
    assert.ok(sentTokens.length >= 1, "the design's visual travelled by its token");
    const secrets = [...(await secretsOf(w.S.ctx)), ...(await secretsOf(w.C.ctx))];
    assert.ok(secrets.length >= 2, "the private keys exist (sealed)");
    const codes = [inv.code, inv.link];
    const cost = [String(WORKSHOP_CENTS), "13.37", "13,37"];
    const pageSecret = mode === "paylink" ? [PAGE_SECRET] : [];
    const keys = [...secrets, ...tokens, ...sentTokens, ...codes, ...pageSecret];
    // 1. journals (both shops and both mode modules): ids, states and counts only
    const journals = [...w.S.ctx.dumpLog(), ...w.C.ctx.dumpLog(), ...(w.S.inv?.ctx.dumpLog() ?? []), ...(w.S.pl?.ctx.dumpLog() ?? [])];
    // 2. assistant tools: none exist
    for (const m of [MANIFEST, INVOICE_MANIFEST, PAYLINK_MANIFEST]) assert.equal(m.mcp, undefined, "no tool for an assistant");
    for (const d of [def, invDef, plDef]) assert.equal(d.mcp ?? d.tools, undefined);
    // 3. exports: the workshop's customer export of that order (nothing), the statement downloads; 4. mails; 5. tracking page; 6. ticket texts
    let csv = "";
    if (mode === "invoice") for await (const part of invDef.adminDownloads.lines.generate(w.S.inv.ctx, {})) csv += part;
    const track = (await def.page(w.C.ctx, { segments: ["track", w.track] })).blocks.map((b) => b.html ?? JSON.stringify(b)).join("");
    const tickets = JSON.stringify([...w.S.ctx.api.store.dump().filter((r) => /^desk/.test(r.collection)), ...w.C.ctx.api.store.dump().filter((r) => /^desk/.test(r.collection))]);
    const ownerMails = JSON.stringify([...w.S.ctx.calls.mail, ...w.C.ctx.calls.mail.filter((m) => !String(m.to ?? "").includes("camille"))]);
    const customerMails = JSON.stringify(w.C.ctx.calls.mail.filter((m) => String(m.to ?? "").includes("camille")));
    const clientExport = JSON.stringify(await X.customerData(w.C.ctx, orderId));
    // 7. every message to the other shop: the delivery fields of the ONE order message only; from the workshop, nothing of the customer at all
    const fromC = w.net.sent.filter((m) => m.from === "lune.example.test"), fromS = w.net.sent.filter((m) => m.from === "etoile.example.test");
    const orderMsgs = fromC.filter((m) => m.body?.op === "order");
    assert.ok(orderMsgs.length >= 1);
    for (const m of orderMsgs) assert.deepEqual(Object.keys(m.body.body.delivery).sort(), ["address", "country", "name"], "minimal delivery: no e-mail, no phone");
    const fromCOthers = JSON.stringify(fromC.filter((m) => m.body?.op !== "order")), fromSAll = JSON.stringify([...fromS, ...w.net.answers]);
    // the design messages, both ways: never a detail of a customer (they were made before any customer, and the order only names the design)
    const designMsgs = w.net.sent.filter((m) => /^design\./.test(String(m.body?.op)));
    assert.deepEqual([...new Set(designMsgs.map((m) => m.body.op))].sort(), ["design.answer", "design.submit"]);
    for (const m of orderMsgs) assert.deepEqual(Object.keys(m.body.body.design).sort(), ["id", "key"], "the order names the design, it carries no visual");
    const pages = JSON.stringify([await panel(w.C), await panel(w.S), await PA.pairingBlocks(w.S.ctx, {}), await PA.pairingBlocks(w.C.ctx, {})]);
    const surfaces = {
      journal: [JSON.stringify(journals), [...CUSTOMER_SENTINELS, ...keys, ...cost]],
      ownerMails: [ownerMails, [...CUSTOMER_SENTINELS, ...keys, ...cost]],
      customerMails: [customerMails, [...keys, ...cost, "470 99 88 77"]],
      customerExport: [clientExport, [...keys, ...cost, "470 99 88 77"]],
      workshopExport: [JSON.stringify(await X.customerData(w.S.ctx, orderId)), [...CUSTOMER_SENTINELS, ...keys]],
      statements: [csv + JSON.stringify(w.S.inv?.ctx.api.store.dump() ?? []), [...CUSTOMER_SENTINELS, ...keys]],
      paylink: [JSON.stringify(w.S.pl?.ctx.api.store.dump() ?? []), [...CUSTOMER_SENTINELS, ...secrets, ...tokens, ...codes]],
      tracking: [track, [...keys, ...cost, "470 99 88 77", "etoile.example.test"]],
      tickets: [tickets, [...CUSTOMER_SENTINELS, ...keys, ...cost]],
      toWorkshopOthers: [fromCOthers, [...CUSTOMER_SENTINELS, ...secrets, ...codes]],
      designMessages: [JSON.stringify(designMsgs), [...CUSTOMER_SENTINELS, ...secrets, ...codes, ...cost]],
      fromWorkshop: [fromSAll, [...CUSTOMER_SENTINELS, ...secrets, ...codes]],
      adminPages: [pages, [...secrets, ...tokens, ...codes, ...pageSecret, "470 99 88 77", CUSTOMER.email]],
      stores: [JSON.stringify([w.S.ctx.api.store.dump(), w.C.ctx.api.store.dump()]), [...secrets, ...codes, "470 99 88 77"]],
    };
    // a plain number (the cost in cents) is searched as a WHOLE number: random ids can contain its digits by chance
    const found = (text, s) => /^\d+$/.test(String(s)) ? new RegExp(`(^|[^0-9A-Za-z_-])${s}([^0-9A-Za-z_-]|$)`).test(text) : text.toLowerCase().includes(String(s).toLowerCase());
    for (const [where, [text, list]] of Object.entries(surfaces)) for (const s of list) assert.ok(!found(text, s), `${mode} ${where} carries « ${String(s).slice(0, 14)} »`);
    // the control number: stored on both pairings by design, never in a journal, a mail, a page of the workshop or a message after the pairing
    for (const text of [JSON.stringify(journals), ownerMails, JSON.stringify(await PA.pairingBlocks(w.S.ctx, {})), tickets]) assert.equal(hasNumber(text, w.control), false, `${mode}: the control number`);
    // the journal: every value is an id, a state or a count
    for (const l of journals.filter((x) => /^shop\.net|^settle/.test(x.action))) for (const v of Object.values(l.data ?? {})) assert.match(String(v), /^[A-Za-z0-9_-]{1,40}$/, `${l.action}`);
    // 8. the copy kept by the workshop after the erasure
    const end = (await latest(w.S, "workshop")).endedAt;
    await at(end + 31 * L.DAY, async () => { await Ret.runRetention(w.S.ctx); await sync(w); });
    const kept = JSON.stringify([w.S.ctx.api.store.dump(), w.S.inv?.ctx.api.store.dump() ?? [], w.S.pl?.ctx.api.store.dump() ?? []]);
    for (const s of CUSTOMER_SENTINELS) assert.ok(!kept.includes(s), `${mode} the workshop's copy after the erasure carries « ${s} »`);
  }
});
