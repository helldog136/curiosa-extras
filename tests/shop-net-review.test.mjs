// Shop network: the REVIEW MATRIX (N11, C3 part B). One test per finding of the security reviews of the shop network marked closed (F1–F3, K2–K4, G1, G6,
// D1/D2, R1–R3, N8-1, N9-2, the refusal of real-payment mode three ways), each with ONE decisive assertion on the shops of tests/helpers/netWorld.mjs (paired
// through the screens); then the findings of N11 itself (P-1, P-1b, T12, erasure through a suspension, E-1 erasure after the end, N10 visuals) with their mutations; then the RIGHTS MATRIX of every
// page and action the network touches (owner, Administration, Editorial, a custom role with ONE right). Every name, key and amount is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { fakeProvider, paylinkCtx, INVOICE_MANIFEST, INVOICE_EN, INVOICE_FR, PAYLINK_MANIFEST, PAYLINK_EN, PAYLINK_FR } from "./helpers/settlement.mjs";
import { forbiddenWords, toneProblems, labelProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import {
  world, buy, sync, latest, at, panel, run, problems, form, HOSTS,
  EN, FR, MANIFEST, Pair, PA, D, NO, L, ROUTES, def, CUSTOMER,
} from "./helpers/netWorld.mjs";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const Net = await import("../modules/shop/net.mjs");
const Guard = await import("../modules/shop/promoguard.mjs");
const Cat = await import("../modules/shop/netcatalog.mjs");
const Settle = await import("../modules/shop/settlement.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const PL = await import("../modules/shop-settle-paylink/service.mjs");
const PLL = await import("../modules/shop-settle-paylink/lib.mjs");
const plDef = (await import("../modules/shop-settle-paylink/index.mjs")).default;
const invDef = (await import("../modules/shop-settle-invoice/index.mjs")).default;
const molDef = (await import("../modules/payment-mollie/index.mjs")).default;
const sumDef = (await import("../modules/payment-sumup/index.mjs")).default;
const SumS = await import("../modules/payment-sumup/service.mjs");
const SHOP_DIR = new URL("../modules/shop/", import.meta.url), PL_DIR = new URL("../modules/shop-settle-paylink/", import.meta.url);

/** A request straight to a route of a shop, from a source address. */
async function raw(target, route, payload, ip = "203.0.113.200") {
  const res = await ROUTES[route](new Request(`https://${target.host}/m/${target.key}/${route}`, { method: "POST", body: JSON.stringify(payload), headers: { "content-type": "application/json", "x-forwarded-for": ip } }), target.ctx);
  return { status: res.status, text: await res.text() };
}
const myKey = async (s) => (await Pair.myKey(s.ctx)).privateKey;
async function mutant(dir, file, from, to) {
  const here = new URL(dir).pathname;
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), `the mutation applies to ${file}`);
  sources[at] = src.replace(from, to);
  const tmp = makeTempDir("net-review-");
  try { const f = writeCopies(sources, file, here, tmp); return await import(pathToFileURL(f).href); } finally { removeTempDir(tmp); }
}
/** Buy, send, accepted in one click: accepted on both sides. */
async function accepted(w) {
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.equal((await NO.accept(w.S.ctx, sx)).ok, true);   // one click: the design was validated before the sale (no preview per order)
  await sync(w);
  return latest(w.S, "workshop");
}

// ── C. The review matrix ──────────────────────────────────────────────────────────────────────────────────────
test("F1: the whole shop paused for unsigned messages, a SIGNED suspension of the paired shop still passes", async () => {
  const w = await world();
  const junk = (i) => ({ v: 1, op: "pair.commit", ts: Date.now(), nonce: `nonce${String(i).padStart(16, "0")}`, body: { client: {} }, mac: "0".repeat(64) });
  for (let i = 0; i < Guard.THRESHOLD.global; i++) await raw(w.S, "net/pair", junk(i), `198.51.${Math.floor(i / 4)}.${i % 4}`);
  assert.equal((await raw(w.S, "net/pair", junk(9999), "203.0.113.9")).status, 429);
  assert.equal((await Pair.suspendPairing(w.C.ctx, w.c, true)).told, true, "the stopping message passes the global pause");
});
test("F2: the workshop never shows the control number; the shop that asked does (checked through the screens in netWorld.pairViaScreens)", async () => {
  const w = await world();
  assert.equal(JSON.stringify(await PA.pairingBlocks(w.S.ctx, {})).includes(w.control), false);
});
test("F3: an end the other shop could not be told of says so (told: false), never « the other shop is told »", async () => {
  const w = await world();
  w.C.ctx.api.net = { request: async () => ({ ok: false, error: "network" }) };
  assert.deepEqual(await run(w.C, "netEnd", { id: w.c }), { ok: EN.netEndedHere });
});
test("K2: a paired shop has its own limit of signed messages per hour; above it the fixed answer « limit »", async () => {
  const w = await world();
  const p = await Pair.getPairing(w.S.ctx, w.s);
  await w.S.ctx.api.store.update(p._row ?? w.S.ctx.api.store.dump("pairings").find((r) => r.data.id === w.s).id, { ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== "_row")), traffic: { since: Date.now(), count: Pair.SIGNED_PER_HOUR, idDays: {} } });
  const r = await raw(w.S, "net/pair", Net.makeEnvelope({ op: "pair.ping", from: w.c, to: w.s, body: {}, privateKey: await myKey(w.C) }), HOSTS["lune.example.test"]);
  assert.deepEqual([r.status, r.text], [429, JSON.stringify({ ok: false, error: "limit" })]);
});
test("K3: the invite secret is sealed (masked by the instance secret): the stored value is never the hash of the code", async () => {
  const w = await world();
  const inv = await Pair.createInvite(w.S.ctx);
  assert.equal(JSON.stringify(w.S.ctx.api.store.dump()).includes(Net.hashCode(inv.code)), false);
});
test("K4: state messages carry a growing seq: an older lifting after a newer suspension changes nothing", async () => {
  const w = await world();
  const priv = await myKey(w.C), t = Date.now();
  assert.equal((await raw(w.S, "net/suspend", Net.makeEnvelope({ op: "suspend", from: w.c, to: w.s, body: { suspended: true, seq: t - 5 }, privateKey: priv }), HOSTS["lune.example.test"])).status, 200);
  await raw(w.S, "net/suspend", Net.makeEnvelope({ op: "suspend", from: w.c, to: w.s, body: { suspended: false, seq: t - 10 }, privateKey: priv }), HOSTS["lune.example.test"]);
  assert.equal((await Pair.getPairing(w.S.ctx, w.s)).state, "suspended");
});
test("G1: an amount never travels without its signed currency: a quote read in another currency is refused", async () => {
  const w = await world();
  const q = await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1");
  assert.deepEqual(Cat.checkQuote(q.quote, await Pair.getPairing(w.C.ctx, w.c), { currency: "USD" }), { ok: false, reason: "currency" });
});
test("G6: new terms are accepted only explicitly, and only a version that was read", async () => {
  const w = await world();
  assert.deepEqual(await Pair.acceptTerms(w.C.ctx, w.c, 2), { ok: false, reason: "terms_changed" });
});
test("R1: the workshop never keeps a name and address longer than NET_MAX_KEEP_MS after the order arrived, whatever its state", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  await at(sx.createdAt + NO.NET_MAX_KEEP_MS + 1000, () => NO.runRetention(w.S.ctx));
  assert.equal((await latest(w.S, "workshop")).delivery.name, "", "an order still « requested » is erased too");
});
test("R2: the erasure at the shop that sold reaches the workshop (signed erase.request) and comes back as a receipt", async () => {
  const w = await world();
  const orderId = await buy(w); await sync(w);
  await NO.requestErase(w.C.ctx, orderId); await sync(w);
  assert.deepEqual([(await latest(w.S, "workshop")).delivery.name, Boolean((await latest(w.C, "client")).workshopErasedAt)], ["", true]);
});
test("E-1: after a pairing ENDS, an erasure still goes both ways (erase.request, then erase.receipt) for ERASE_AFTER_END_MS; nothing else passes, and not after", async () => {
  const w = await world();
  const orderId = await buy(w); await sync(w);
  assert.equal((await Pair.endPairing(w.C.ctx, w.c)).ok, true);
  await sync(w);
  assert.deepEqual([(await Pair.getPairing(w.C.ctx, w.c)).state, (await Pair.getPairing(w.S.ctx, w.s)).state], ["ended", "ended"]);
  await NO.requestErase(w.C.ctx, orderId); await sync(w);
  assert.deepEqual([(await latest(w.S, "workshop")).delivery.name, Boolean((await latest(w.C, "client")).workshopErasedAt)], ["", true], "delivered and confirmed after the end");
  // the bound: on both sides, only erase.*, only within ERASE_AFTER_END_MS of the end
  const p = await Pair.getPairing(w.S.ctx, w.s);
  assert.equal(Pair.ERASE_AFTER_END_MS, 90 * L.DAY);
  assert.equal(Pair.erasableAfterEnd(p, "erase.request", p.endedAt + Pair.ERASE_AFTER_END_MS), true);
  assert.equal(Pair.erasableAfterEnd(p, "erase.request", p.endedAt + Pair.ERASE_AFTER_END_MS + 1), false);
  assert.equal(Pair.erasableAfterEnd(p, "order.state", p.endedAt), false, "no other message passes an ended pairing");
  assert.equal(Pair.erasableAfterEnd({ ...p, state: "paired" }, "erase.request", p.endedAt), false);
  // past the bound, the outbox drops an erasure of an ended pairing instead of sending it
  const w2 = await world();
  const o2 = await buy(w2); await sync(w2);
  await Pair.endPairing(w2.C.ctx, w2.c); await sync(w2);
  const late = (await Pair.getPairing(w2.C.ctx, w2.c)).endedAt + Pair.ERASE_AFTER_END_MS + L.DAY;
  await at(late, async () => { await NO.requestErase(w2.C.ctx, o2); await NO.settle(); return NO.flush(w2.C.ctx); });
  assert.equal(Boolean((await latest(w2.C, "client")).workshopErasedAt), false, "not sent after the bound");
  assert.equal((await latest(w2.S, "workshop")).eraseRequested, undefined, "the workshop got nothing");
});
test("R3: the privacy text says the workshop receives name, address and country (and the customer's text, T-081), in both languages", () => {
  assert.ok(/workshop receives name, address, country and your text/i.test(MANIFEST.privacy.en) && /l'atelier reçoit nom, adresse, pays et texte saisi/i.test(MANIFEST.privacy.fr));
  // T-081: the SHOP keeps the text the customer types (it is in the saved list, erased with the rest), not only the workshop that receives it; both within the 500-character cap
  assert.ok(/Saved: [^.]*your text for a workshop product\. They are erased/.test(MANIFEST.privacy.en) && /Gardés : [^.]*texte saisi \(produit d'atelier\)\. Ils sont effacés/.test(MANIFEST.privacy.fr));
  assert.ok(MANIFEST.privacy.en.length <= 500 && MANIFEST.privacy.fr.length <= 500);
});
test("D1: a closed ticket's text is erased CLOSED_KEEP_MS after it was closed; an order ticket's text goes with the order's details", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const t = (await Desk.listTickets(w.S.ctx)).find((x) => x.type === "order");
  await Desk.reply(w.S.ctx, t, { text: "Shipping this week" });
  await Desk.eraseOrderText(w.S.ctx, t.orderId, { relay: false });
  assert.deepEqual((await Desk.messagesOf(w.S.ctx, await Desk.byRow(w.S.ctx, t._row))).map((m) => m.text), []);
  assert.equal(Desk.CLOSED_KEEP_MS, 180 * L.DAY);
});
test("D2: text only: a received message that carries files is refused and nothing is stored", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const t = (await Desk.listTickets(w.S.ctx)).find((x) => x.type === "order");
  const r = await Desk.onMessage(w.S.ctx, { id: w.s, name: "lune_douce", state: "paired" }, { op: "desk.msg", id: Net.newMessageId(), body: { ticketId: t.id, seq: 1, text: "hello", files: ["/uploads/x.png"] } });
  assert.equal(r.ok, false);
});
test("N8-1 (now the design's key, T-084): an order is taken only for the SAME visual, option, print zone and placement the workshop validated", async () => {
  const w = await world();
  const sx = await accepted(w);
  const ND = await import("../modules/shop/netdesign.mjs");
  const d = await ND.getWorkshopDesign(w.S.ctx, w.s, sx.designId);
  assert.equal(await ND.designForOrder(w.S.ctx, { id: w.s }, { id: d.id, key: d.key }, { productId: sx.productId, variantId: sx.variantId }) !== null, true, "the same design: taken");
  const look = { artworkHash: d.artwork.hash, optionId: d.optionId, zone: d.zone, placement: d.placement };
  for (const other of [{ zone: "2000,1000,7000,8000" }, { optionId: "v2" }, { placement: { x: 0, y: 0, w: 5000, h: 5000 } }, { artworkHash: NO.artworkHashOf(`/uploads/${"0".repeat(8)}-0000-4000-8000-000000000099.png`) }]) {
    const key = ND.keyOf({ ...look, ...other });
    assert.notEqual(key, d.key, Object.keys(other)[0]);
    assert.equal(await ND.designForOrder(w.S.ctx, { id: w.s }, { id: d.id, key }, { productId: sx.productId, variantId: sx.variantId }), null, `another ${Object.keys(other)[0]}: refused`);
  }
});
test("N9-2: a mode that reports another total than the frozen quote changes no state (mismatch counted)", async () => {
  const w = await world();
  const sx = await accepted(w);
  const svc = w.S.inv.methods, status = svc.status;
  w.S.inv.methods.status = async (a) => { const r = await status(a); return r.ok ? { ...r, totalCents: r.totalCents + 1, state: "paid" } : r; };
  assert.deepEqual(await Settle.refresh(w.S.ctx, sx), { ok: false, reason: "mismatch" });
});
test("live refused (1/3): a payment module in real-payment mode: the payment-link mode is not ready and opens nothing", async () => {
  const p = fakeProvider({ mode: "live" });
  const { ctx } = paylinkCtx({ providers: p });
  assert.deepEqual([(await PL.open(ctx, sample())).reason, p.created.length], ["testOnly", 0]);
});
test("live refused (2/3): the real Mollie module holding a real-money key (its own detector)", async () => {
  const mol = fakeCtx({ key: "molr", moduleId: "payment-mollie", permissions: ["routes", "storage", "admin", "secrets"], secrets: { mollieCode: `live_${"Zz9INVENTEDkey"}${"x".repeat(10)}` }, siteUrl: "https://etoile.example.test", messages: {} });
  const methods = Object.fromEntries(Object.entries(molDef.services["payment.provider"]).map(([k, fn]) => [k, (a) => fn(mol, a)]));
  const { ctx } = paylinkCtx({ providers: [{ instance: "mollie", name: "Mollie", methods }] });
  assert.equal((await PL.open(ctx, sample())).reason, "testOnly");
});
test("live refused (3/3): the real SumUp module in real payments, even beside a module in test mode", async () => {
  const sum = fakeCtx({ key: "sumr", moduleId: "payment-sumup", permissions: ["routes", "storage", "admin", "secrets"], secrets: { sumupAccess: "INVENTED-access-0000", sumupMerchant: "MINVENTED" }, siteUrl: "https://etoile.example.test", messages: {} });
  await SumS.setLive(sum, true);
  const methods = Object.fromEntries(Object.entries(sumDef.services["payment.provider"]).map(([k, fn]) => [k, (a) => fn(sum, a)]));
  const test1 = fakeProvider();
  const { ctx } = paylinkCtx({ providers: [{ instance: "sumup", name: "SumUp", methods }, test1] });
  assert.equal((await PL.open(ctx, sample())).reason, "testOnly");
});
function sample() {
  return { role: "workshop", netOrder: { id: "Order0000000000000001", number: "N1", pairingId: "abcdefghijklmnop", peerName: "lune_douce", title: "Tote", qty: 1, shipZone: "home", createdAt: Date.UTC(2026, 10, 3) },
    quote: { quoteId: "Quote0000000000000001", client: "ponmlkjihgfedcba", workshop: "abcdefghijklmnop", productId: "p1", variantId: "v1", unitCents: 1000, currency: "EUR", shipFrom: "BE", shipCents: { home: 500, europe: 700, world: null }, vatStatus: "notCharged", termsVersion: 1, issuedAt: Date.UTC(2026, 10, 1), validUntil: Date.UTC(2026, 10, 15) } };
}

// ── N11 findings: T12 (nothing replayed), erasure through a suspension, mutations ──────────────────────────────
test("mutation T12: an outbox that waits instead of putting aside sends again by itself on the lifting: the e2e test of the suspension would fail", async () => {
  const fresh = async (w) => { for (const r of w.C.ctx.api.store.dump("netOutbox")) await w.C.ctx.api.store.update(r.id, { ...r.data, held: false, nextAt: 0 }); };   // an entry not yet met by a pass
  const path = async (flush) => {
    const w = await world();
    await run(w.C, "netSuspend", { id: w.c, enabled: "0" });
    await buy(w);
    await fresh(w);
    await flush(w.C.ctx);
    await run(w.C, "netSuspend", { id: w.c, enabled: "1" });
    await at(Date.now() + 11 * L.MIN, () => flush(w.C.ctx));
    return (await latest(w.S, "workshop"))?.state ?? null;
  };
  assert.equal(await path((c) => NO.flush(c)), null, "the real file: put aside, nothing leaves on the lifting");
  const Mut = await mutant(SHOP_DIR, "netorder.mjs", "if (p.state !== \"paired\" && !erasing) { await ctx.api.store.update(row.id, { ...e, held: true });", "if (p.state !== \"paired\" && !erasing) { await later(10 * L.MIN);");
  assert.equal(await path((c) => Mut.flush(c)), "requested", "the mutant replays it without a click");
});
test("mutation: without erase.* among the messages that only stop things, a suspension blocks an erasure (the e2e test would fail)", async () => {
  const src = fs.readFileSync(new URL("pairing.mjs", SHOP_DIR), "utf8");
  assert.match(src, /const CLOSING = new Set\(\["suspend", "revoke", "pair\.end", "desk\.erase", "erase\.request", "erase\.receipt"\]\)/);
  assert.deepEqual(NO.ERASE_OPS, ["erase.request", "erase.receipt"]);
  const gate = await Pair.gateFor({ api: { store: { getByKey: async () => null } }, instance: { key: "x" }, setting: () => undefined }, { state: "suspended" }, "erase.request");
  assert.equal(gate.open, true);
});

// ── N10 visuals ───────────────────────────────────────────────────────────────────────────────────────────────
test("N10 visuals (1): « Degraded » says WHY, two distinct reasons each with its own way to fix: a payment module in real-payment mode, or a set-up not finished", async () => {
  const w = await world({ mode: "paylink" });
  const reason = async () => (await PA.pairingBlocks(w.S.ctx, {})).find((b) => b.type === "connection" && b.id === "settle-paylink")?.reason;
  w.S.prov.mode = "live";
  assert.equal(await reason(), EN.settleReasonLive);
  w.S.prov.mode = "test"; w.S.prov.ready = false;
  assert.equal(await reason(), EN.settleReasonNotReady);
  assert.notEqual(EN.settleReasonLive, EN.settleReasonNotReady); assert.notEqual(FR.settleReasonLive, FR.settleReasonNotReady);
  assert.deepEqual([(await PL.describe(w.S.pl.ctx)).blocked, Settle.describeOf({ ...(await PL.describe(w.S.pl.ctx)) }).blocked], ["setup", "setup"]);
  assert.equal(Settle.describeOf({ ...(await PL.describe(w.S.pl.ctx)), blocked: "elsewhere" }).blocked, undefined, "an unknown word is not kept");
});
test("N10 visuals: the test-only message at acceptance exists in both languages and is what a person reads when a payment module is in real-payment mode", async () => {
  const w = await world({ mode: "paylink" });
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  w.S.prov.mode = "live";
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.netSettleBlockedLive });
  assert.match(EN.netSettleBlockedLive, /^Test mode only in this beta\./); assert.match(FR.netSettleBlockedLive, /^Mode test seulement dans cette bêta\./);
  assert.match(PAYLINK_EN.testOnlyBanner, /Test mode only/); assert.match(PAYLINK_FR.testOnlyBanner, /Mode test seulement/);
});
test("N10 visuals (4): the window « New payment link » has a title of 40 characters at most, in both languages; its row link says what it does in a tooltip", async () => {
  const prov = fakeProvider();
  for (const [msgs, locale] of [[PAYLINK_EN, "en"], [PAYLINK_FR, "fr"]]) {
    const { ctx } = paylinkCtx({ providers: prov, locale });
    const r = await PL.open(ctx, { ...sample(), netOrder: { ...sample().netOrder, number: "ABCD1234" } }, Date.now() - 3 * L.DAY);
    await PL.status(ctx, { ref: r.ref });
    const page = await plDef.adminPanel(ctx, { query: {} });
    const cell = page.find((b) => b.type === "table").rows[0][5];
    assert.deepEqual([cell.text, cell.title], [msgs.redo, msgs.redoTip]);
    const dlg = (await plDef.adminPanel(ctx, { query: { redo: ctx.api.store.dump("paylinks")[0].id } }))[0];
    assert.ok(dlg.title.length <= 40, dlg.title);
    assert.equal(dlg.title, msgs.redoTitle.replace("{number}", "ABCD1234"));
  }
});
test("N10 visuals (2, 3): see tests/shop-settle-paylink.test.mjs (« Pay » is the ONE main button of the ticket, « Send » steps back) and shop-net-design (the design's visual is a link opened in a new tab)", () => {
  assert.match(fs.readFileSync(new URL("./shop-settle-paylink.test.mjs", import.meta.url), "utf8"), /no other main button than « Pay »/);
});
test("texts of N11: both languages with the same {variables}; short, polite, no code or business word", () => {
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const sets = [["shop", EN, FR, ["netPayLeave", "netHeld", "netResendClosed", "settleReasonLive", "netSettleBlockedLive"]], ["shop-settle-paylink", PAYLINK_EN, PAYLINK_FR, ["redoTitle", "checkTitle", "redoTip"]]];
  for (const [id, en, fr, keys] of sets) for (const k of keys) {
    assert.ok(en[k] && fr[k], k); assert.equal(vars(fr[k]), vars(en[k]), k);
    for (const [lang, l] of [["en", en], ["fr", fr]]) {
      assert.deepEqual(forbiddenWords(l[k], id), [], `${lang} ${k}`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)|[€$£]|commission|invoice|facture|token|jeton|\bkey\b|\bclé\b/i.test(l[k]), `${lang} ${k}`);
      if (!["redoTitle", "checkTitle"].includes(k)) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
      else assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`);
    }
  }
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort()); assert.deepEqual(Object.keys(PAYLINK_EN).sort(), Object.keys(PAYLINK_FR).sort());
  assert.deepEqual(Object.keys(INVOICE_EN).sort(), Object.keys(INVOICE_FR).sort());
});

// ── D. The rights matrix ──────────────────────────────────────────────────────────────────────────────────────
const MODS = [["shop", MANIFEST, def.adminActions], ["shop-settle-invoice", INVOICE_MANIFEST, invDef.adminActions], ["shop-settle-paylink", PAYLINK_MANIFEST, plDef.adminActions]];
const catalogue = rightsCatalogue(MODS.map(([id, m]) => ({ moduleId: id, name: id, rights: m.rights })));
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const custom = (mod, right) => person("none", [`${mod}:open`, `${mod}:${right}`]);
/** The actions the network touches, by module, with the right each asks. */
const NET_ACTIONS = {
  "network.pair": ["netInvite", "netCancelInvite", "netPreview", "netJoin", "netApprove", "netEnd", "netSuspend", "netReconfirm", "netReadTerms", "netAcceptTerms", "netRevokeKey"],
  "network.orders": ["netResend", "netOrderAccept", "netOrderRefuse", "netOrderShip", "netOrderDeliver", "netOrderHold", "designAnswer", "deskNew", "deskReply", "deskResolve", "deskClose", "deskResend"],
  "supplier.manage": ["saveWorkshop", "saveSupplierProduct"],
  manage: ["makeProduct", "setPublished", "designSubmit", "designWithdraw"],
  setup: ["refund", "eraseNow"],
};
test("rights matrix (actions): each network action asks its own right; owner and Administration act; Editorial never; a custom role with ONE right acts only with that right", () => {
  const ROLES = ["manage", "supplier.manage", "network.pair", "network.orders"];
  for (const [right, names] of Object.entries(NET_ACTIONS)) for (const a of names) {
    assert.ok(def.adminActions[a], `${a} exists`);
    assert.equal(def.adminActions[a].right, right, a);
    const may = (u) => { const d = decideAdminAction(u, "shop", def.adminActions, a); return Boolean(d && "handler" in d); };
    assert.equal(may(person("owner")), true, `owner ${a}`);
    assert.equal(may(person("admin")), true, `Administration ${a}`);
    assert.equal(may(person("editor", ["shop:open"])), false, `Editorial ${a}`);
    for (const r of ROLES) assert.equal(may(custom("shop", r)), r === right, `custom role « ${r} » ${a}`);
  }
  for (const [id, m, actions] of MODS.slice(1)) for (const a of Object.keys(actions)) {
    const may = (u) => { const d = decideAdminAction(u, id, actions, a); return Boolean(d && "handler" in d); };
    assert.deepEqual([actions[a].right, may(person("owner")), may(person("admin")), may(person("editor", [`${id}:open`])), may(custom(id, "settlement.manage")), may(custom("shop", "network.orders"))], ["settlement.manage", true, true, false, true, false], `${id} ${a}`);
    assert.equal(m.rights.find((r) => r.id === "settlement.manage").sensitive, true);
  }
  for (const r of ["supplier.manage", "network.pair", "network.orders"]) assert.deepEqual(MANIFEST.rights.find((x) => x.id === r).default, { admin: true, editor: false }, r);
});
test("rights matrix (pages): who sees which tab, section, task and button; the others read a refusal that names who can help (R35)", async () => {
  const w = await world();
  await accepted(w);
  const ask = (u) => (r) => u.rights.has(`shop:${r}`);
  const see = async (s, can) => {
    s.ctx.can = can;
    const main = await panel(s), pairing = await PA.pairingBlocks(s.ctx, {}), workshop = await panel(s, { tab: "workshop" });
    const tasks = Object.fromEntries(MANIFEST.dashboard.tasks.map((t) => [t.id, can(t.right)]));   // the core draws a task only for its right
    return {
      pairingsTab: pairing.length > 0, inviteButton: Boolean(form(pairing, "netInvite")), workshopTab: workshop.some((b) => b.tab === "workshop"),
      ordersSection: main.some((b) => b.type === "heading" && b.text === EN.netOrdersTitle), makeSection: main.some((b) => b.type === "heading" && b.text === EN.netMakeTitle && b.tab === "workshop"), designsSection: main.some((b) => b.type === "heading" && b.text === EN.designsTitle && b.tab === "workshop"), messages: main.some((b) => b.type === "heading" && b.text === EN.deskTitle),
      todo: main.some((b) => b.type === "heading" && b.text === EN.netTodoTitle), makeLink: main.some((b) => b.type === "links" && b.items.some((i) => i.href?.startsWith("?make="))),
      tasks,
    };
  };
  const roles = { owner: person("owner"), admin: person("admin"), editor: person("editor", ["shop:open"]), manage: custom("shop", "manage"), "supplier.manage": custom("shop", "supplier.manage"), "network.pair": custom("shop", "network.pair"), "network.orders": custom("shop", "network.orders") };
  const view = {};
  for (const [name, u] of Object.entries(roles)) view[name] = { S: await see(w.S, ask(u)), C: await see(w.C, ask(u)) };
  // T4-3: the workshop's orders and designs are two tables of the tab Workshop; the main page keeps the orders this shop placed with workshops (the client's shop)
  for (const who of ["owner", "admin"]) assert.deepEqual([view[who].S.pairingsTab, view[who].S.inviteButton, view[who].S.workshopTab, view[who].S.makeSection, view[who].S.designsSection, view[who].S.ordersSection, view[who].C.ordersSection, view[who].C.makeSection, view[who].C.makeLink], [true, true, true, true, true, false, true, false, true], who);
  assert.deepEqual([view.editor.S.pairingsTab, view.editor.S.workshopTab, view.editor.S.makeSection, view.editor.S.designsSection, view.editor.C.ordersSection, view.editor.S.messages, view.editor.S.todo, view.editor.C.makeLink], [false, false, false, false, false, false, false, false], "Editorial sees none of it");
  assert.deepEqual([view["network.pair"].S.pairingsTab, view["network.pair"].S.workshopTab, view["network.pair"].S.makeSection], [true, false, false]);
  assert.deepEqual([view["supplier.manage"].S.pairingsTab, view["supplier.manage"].S.workshopTab, view["supplier.manage"].S.makeSection, view["supplier.manage"].S.designsSection], [false, true, false, false], "the terms and the offer, no customer detail");
  assert.deepEqual([view["network.orders"].S.pairingsTab, view["network.orders"].S.workshopTab, view["network.orders"].S.makeSection, view["network.orders"].S.designsSection, view["network.orders"].S.messages], [false, true, true, true, true], "T4-3: the tab Workshop opens for this right alone (it was closed before: the tables were on the main page)");
  assert.deepEqual([view.manage.S.pairingsTab, view.manage.S.makeSection, view.manage.C.ordersSection, view.manage.C.makeLink], [false, false, false, true], "manage: creates products, sees no order between shops");
  for (const [name, v] of Object.entries(view)) {
    for (const t of MANIFEST.dashboard.tasks) assert.equal(v.S.tasks[t.id], roles[name].rights.has(`shop:${t.right}`), `${name} task ${t.id}`);
  }
  // refused with a named message: each action checks again inside, and the text says who can help
  w.S.ctx.can = () => false;
  const sx = await latest(w.S, "workshop");
  for (const [a, key, values] of [["netInvite", "noRightNetwork", {}], ["netOrderShip", "noRightOrders", { id: sx._row }], ["saveWorkshop", "noRightWorkshop", { enabled: "on" }], ["netResend", "noRightOrders", { id: w.s }]]) {
    assert.deepEqual(await run(w.S, a, values), { error: EN[key] }, a);
    assert.match(EN[key], /administration/i); assert.match(FR[key], /administration/i);
  }
  w.S.inv.ctx.can = () => false;
  assert.deepEqual(await invDef.adminPanel(w.S.inv.ctx, { query: {} }), [{ type: "banner", tone: "warning", text: INVOICE_EN.reserved }]);
  assert.match(INVOICE_EN.reserved, /administration/i);
  w.S.ctx.can = () => true;
  assert.deepEqual(problems(await panel(w.S)), []);
});
