// Shop (beta): the optional directory's client, its lines and its monthly statements (feedir.mjs, feelines.mjs, feestore.mjs).
// Fake directory, fake shop contexts, invented names and figures. Nothing here talks to a network.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { DAY, at, T0, DIRECTORY, BASE, fakeDirectory, shop, registered, intro, pairingOf, netOrder, keepQuote, ids, WORKSHOP_PAIRING, SHOP_PAIRING, Dir, Lines, Pair, Net, P, Store, manifest } from "./helpers/feeWorld.mjs";

const NOW = at("2031-01-02T10:00:00Z");
const dump = (ctx, c) => ctx.api.store.page(c, { limit: 1000 }).then((p) => p.items.map((r) => r.data));

test("no directory: nothing is written, nothing is called, nothing is shown", async () => {
  const w = shop(null);
  assert.equal(await Dir.configured(w.ctx), false);
  assert.deepEqual(await Lines.tick(w.ctx, NOW), { off: true });
  assert.deepEqual(await Dir.refresh(w.ctx, NOW), { ok: false, reason: "off" });
  assert.deepEqual(await Dir.health(w.ctx, NOW), { state: "off" });
  assert.deepEqual(await Dir.bindingOf(w.ctx, { id: SHOP_PAIRING, role: "client", peerUrl: `${ids.workshopUrl}/m/x`, createdAt: NOW }), { introduced: false });
  assert.equal((await Lines.recordShipped(w.ctx, netOrder("client"), NOW)).reason, "off");
  assert.deepEqual(await Lines.sweep(w.ctx, NOW), { created: 0 });
  assert.equal(w.ctx.calls.net.length, 0, "no network call");
  assert.deepEqual(w.ctx.calls.writes, [], "nothing written");
});

test("registration needs a signed rule: none read, nothing configured; a bad chain, a wrong key, a lower version: refused", async () => {
  const empty = fakeDirectory({ versions: 0 });
  const a = shop(empty);
  assert.equal((await Dir.register(a.ctx, { url: DIRECTORY, key: empty.keys.publicKey, id: a.id }, NOW)).reason, "no_rule");
  assert.equal(await Dir.configured(a.ctx), false);
  const d = fakeDirectory({ versions: 2 });
  const b = shop(d);
  assert.equal((await Dir.register(b.ctx, { url: DIRECTORY, key: Net.generateKeyPair().publicKey, id: b.id }, NOW)).reason, "signature", "another key than the one pinned");
  d.served = d.signed().slice(1);
  assert.equal((await Dir.register(b.ctx, { url: DIRECTORY, key: d.keys.publicKey, id: b.id }, NOW)).reason, "chain", "a chain that does not start at version 1");
  d.served = [d.signed()[1], d.signed()[0]];
  assert.equal((await Dir.register(b.ctx, { url: DIRECTORY, key: d.keys.publicKey, id: b.id }, NOW)).ok, false, "out of order");
  assert.equal(await Dir.configured(b.ctx), false);
  assert.equal((await Dir.held(b.ctx)).length, 0, "nothing kept from a refused registration");
  d.served = null;
  assert.equal((await Dir.register(b.ctx, { url: "http://annuaire.example.test", key: d.keys.publicKey, id: b.id }, NOW)).reason, "address");
  const ok = await Dir.register(b.ctx, { url: DIRECTORY, key: d.keys.publicKey, id: b.id }, NOW);
  assert.deepEqual(ok, { ok: true, version: 2 });
  assert.equal((await Dir.held(b.ctx)).length, 2);
  assert.equal((await Dir.register(b.ctx, { url: DIRECTORY, key: d.keys.publicKey, id: b.id }, NOW)).reason, "already");
  assert.equal((await Dir.configOf(b.ctx)).key, d.keys.publicKey, "the key is pinned at registration");
});

test("reading the rule: daily, kept on failure, refuses a lower or badly signed version, degraded after a few days", async () => {
  const d = fakeDirectory({ versions: 1 });
  const w = await registered(d);
  d.calls.length = 0;
  assert.equal((await Dir.refresh(w.ctx, NOW + 1000)).skipped, true, "less than a day: no call");
  assert.equal(d.calls.length, 0);
  d.add({ base: { rateBp: 4000 } });
  assert.equal((await Dir.refresh(w.ctx, NOW + DAY + 1)).added, 1, "a day later: reads, takes the new version");
  assert.equal(d.calls.length, 1);
  assert.equal(P.newest(await Dir.held(w.ctx)).version, 2);
  assert.equal(P.chainOk(await Dir.held(w.ctx)), true);
  // the directory is down: the last signed version keeps applying; the card says nothing until a few days
  d.down = true;
  assert.equal((await Dir.refresh(w.ctx, NOW + 2 * DAY + 10)).ok, false);
  assert.equal((await Dir.health(w.ctx, NOW + 2 * DAY + 10)).state, "configured");
  const callsBefore = d.calls.length;
  assert.equal((await Dir.refresh(w.ctx, NOW + 2 * DAY + 20)).skipped, true, "after a failure: not again before the delay");
  assert.equal(d.calls.length, callsBefore);
  assert.equal((await Dir.health(w.ctx, NOW + 7 * DAY)).state, "degraded");
  assert.equal((await Dir.health(w.ctx, NOW + 7 * DAY)).since, NOW + DAY + 1, "since the last good reading");
  assert.equal(P.newest(await Dir.held(w.ctx)).version, 2, "the newest signed version still applies");
  // back up: a lower version and a forged one are refused, the chain stays
  d.down = false;
  const forged = P.signPolicy({ ...d.docs[1], version: 3, previous: P.fingerprintOf(d.docs[1]), issuedAt: T0 + 5 * DAY, base: { ...BASE, rateBp: 1 } }, Net.generateKeyPair().privateKey);
  d.served = [forged];
  assert.equal((await Dir.refresh(w.ctx, NOW + 8 * DAY)).reason, "signature");
  assert.equal(P.newest(await Dir.held(w.ctx)).version, 2);
  assert.equal((await Dir.health(w.ctx, NOW + 8 * DAY)).state, "degraded", "a bad answer is not a good reading");
  d.served = null;
  assert.equal((await Dir.refresh(w.ctx, NOW + 9 * DAY)).ok, true);
  assert.equal((await Dir.health(w.ctx, NOW + 9 * DAY)).state, "configured");
});

test("a harder version is kept and flagged, and never goes beyond what the workshop accepted", async () => {
  const d = fakeDirectory({ versions: 1 });
  const w = await registered(d);
  assert.equal((await Dir.accept(w.ctx, 1, NOW)).ok, true);
  assert.equal((await Dir.accept(w.ctx, 1, NOW)).ok, true, "twice is harmless");
  assert.equal((await Dir.health(w.ctx, NOW)).harder, false);
  d.add({ base: { rateBp: 9000 }, notice: "Announced change" });
  await Dir.refresh(w.ctx, NOW + DAY + 1);
  const h = await Dir.health(w.ctx, NOW + DAY + 1);
  assert.equal(h.harder, true);
  assert.equal(h.notice, "Announced change");
  assert.equal(Dir.acceptedOf(w.ctx) instanceof Promise, true);
  assert.equal((await Dir.acceptedOf(w.ctx)).rateBp, BASE.rateBp, "what was accepted does not move by itself");
});

test("introductions: signed by the directory, checked against the pinned key, and a pairing is bound once, never by a direct link", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.shopDir });
  const good = intro(d);
  assert.equal((await Dir.keepIntro(w.ctx, good, NOW)).created, true);
  assert.equal((await Dir.keepIntro(w.ctx, good, NOW)).created, false, "the same one again");
  assert.equal((await Dir.keepIntro(w.ctx, { doc: { ...good.doc, introId: "intro-0000000000008" }, sig: good.sig }, NOW)).reason, "signature", "a changed document under the old signature");
  assert.equal((await Dir.keepIntro(w.ctx, Dir.signIntro({ ...good.doc, introId: "intro-0000000000009" }, Net.generateKeyPair().privateKey), NOW)).reason, "signature");
  // the shop that sells (role client): its pairing with the introduced workshop
  const p = await pairingOf(w.ctx, "client");
  assert.deepEqual(await Dir.bindingOf(w.ctx, p), { introduced: true, introId: "intro-0000000000001", workshop: false });
  assert.equal((await dump(w.ctx, "feeBindings")).length, 1);
  assert.deepEqual(await Dir.bindingOf(w.ctx, p), { introduced: true, introId: "intro-0000000000001", workshop: false }, "stable and not written twice");
  assert.equal((await dump(w.ctx, "feeBindings")).length, 1);
  // a direct link: another address, or made after the introduction ended, or before it
  assert.equal((await Dir.bindingOf(w.ctx, { ...p, id: "d".repeat(16), peerUrl: "https://autre.example.test/m/x" })).introduced, false);
  assert.equal((await Dir.bindingOf(w.ctx, { ...p, id: "e".repeat(16), createdAt: at("2031-02-20T00:00:00Z") })).introduced, false);
  assert.equal((await Dir.bindingOf(w.ctx, { ...p, id: "f".repeat(16), createdAt: at("2031-01-01T00:00:00Z") })).introduced, false);
  assert.equal((await dump(w.ctx, "feeBindings")).length, 1, "nothing is written for a pairing that no introduction explains");
});

test("a line is made once per shipped order of an introduced pairing; never for a direct pairing, a refusal or an order not yet shipped", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.shopDir });
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  await pairingOf(w.ctx, "client");
  const x = netOrder("client");
  const r = await Lines.recordShipped(w.ctx, x, NOW);
  assert.deepEqual(r, { ok: true, created: true });
  assert.deepEqual(await Lines.recordShipped(w.ctx, x, NOW + 5), { ok: true, created: false }, "the same order again: the same single line");
  const lines = await dump(w.ctx, "feeLines");
  assert.equal(lines.length, 1);
  assert.equal(lines[0].baseCents, 6666, "unit price × quantity, shipping not counted");
  assert.equal(lines[0].month, "2031-01");
  assert.equal(lines[0].id, Lines.lineIdOf(x.id));
  assert.match(lines[0].id, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(lines[0]).sort(), ["baseCents", "currency", "id", "intro", "month", "role", "shippedAt", "workshop"].sort());
  for (const f of Object.keys(lines[0])) assert.ok(Lines.LINE_FIELDS.includes(f));
  assert.equal((await Lines.recordShipped(w.ctx, netOrder("client", { id: "netorder-0000002", state: "refused", shipped: "2031-01-15T10:00:00Z" }), NOW)).reason, "not_shipped");
  assert.equal((await Lines.recordShipped(w.ctx, { ...netOrder("client", { id: "netorder-0000003" }), stamps: { requested: NOW } }, NOW)).reason, "not_shipped", "no signed « shipped » yet");
  assert.equal((await Lines.recordShipped(w.ctx, { ...netOrder("client", { id: "netorder-0000004" }), pairing: "g".repeat(16) }, NOW)).reason, "not_introduced", "a pairing made by a direct link");
  assert.equal((await dump(w.ctx, "feeLines")).length, 1);
  // delivered later: still the same line
  assert.deepEqual(await Lines.recordShipped(w.ctx, { ...x, state: "delivered" }, NOW + 9), { ok: true, created: false });
  // the sweep finds orders of the store
  await w.ctx.api.store.add("netOrders", netOrder("client", { id: "netorder-0000005", shipped: "2031-01-20T10:00:00Z" }), { key: "c|netorder-0000005" });
  assert.equal((await Lines.sweep(w.ctx, NOW)).created, 1);
  assert.equal((await Lines.sweep(w.ctx, NOW)).created, 0, "the sweep can run twice");
});

test("the workshop side: the quote must still match the digest kept when it was issued", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.workshopDir });
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  await pairingOf(w.ctx, "supplier");
  const x = netOrder("workshop");
  assert.equal((await Lines.recordShipped(w.ctx, x, NOW)).reason, "quote", "no digest kept: refused");
  await keepQuote(w.ctx, x);
  assert.deepEqual(await Lines.recordShipped(w.ctx, x, NOW), { ok: true, created: true });
  const tampered = netOrder("workshop", { id: "netorder-0000002", unitCents: 1, quoteId: "quote-00000000002" });
  await keepQuote(w.ctx, { ...tampered, quote: { ...tampered.quote, unitCents: 3333 } });
  assert.equal((await Lines.recordShipped(w.ctx, tampered, NOW)).reason, "quote", "a price edited after the quote was issued");
  assert.equal((await dump(w.ctx, "feeLines")).length, 1);
});

test("a month's statement: worked out from the lines, signed, never collected, idempotent, revised by a credit", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.workshopDir });
  await Dir.accept(w.ctx, 1, NOW);
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  await pairingOf(w.ctx, "supplier");
  await Pair.myKey(w.ctx, { create: true });
  // three orders in January: 60000 + 60000 (over the threshold by 21235) + 5000
  for (const [i, [iso, unit, qty]] of [["2031-01-05T10:00:00Z", 30_000, 2], ["2031-01-06T10:00:00Z", 30_000, 2], ["2031-01-20T10:00:00Z", 5000, 1]].entries()) {
    const x = netOrder("workshop", { id: `netorder-000000${i + 1}`, shipped: iso, unitCents: unit, qty, quoteId: `quote-0000000000${i + 1}` });
    await keepQuote(w.ctx, x);
    assert.equal((await Lines.recordShipped(w.ctx, x, NOW)).ok, true);
  }
  assert.equal((await Lines.issue(w.ctx, "2031-01", at("2031-01-25T10:00:00Z"))).reason, "open", "a month is declared once it is over");
  const FEB = at("2031-02-03T10:00:00Z");
  const i1 = await Lines.issue(w.ctx, "2031-01", FEB);
  assert.equal(i1.created, true);
  const st = i1.statement;
  assert.equal(st.body.baseCents, 125_000);
  assert.deepEqual(st.body.lines.map((l) => l.feeCents), [0, 9176, 2161], "same rounding as the calculation: 21235 → 9176, then 5000 → 2161 (half up)");
  assert.equal(st.body.totalCents, 11_337);
  assert.equal(st.body.collectedCents, 0, "this shop collects nothing");
  assert.deepEqual(st.body.policyVersions, [1]);
  assert.equal(Lines.verifyStatement((await Pair.myKey(w.ctx)).publicKey, st), true);
  assert.equal(Lines.verifyStatement(Net.generateKeyPair().publicKey, st), false);
  assert.deepEqual(Object.keys(st.body).sort(), [...Lines.STATEMENT_FIELDS].sort());
  // the same lines again: the same statement, nothing written
  const writes = w.ctx.calls.writes.length;
  const i2 = await Lines.issue(w.ctx, "2031-01", FEB + 1000);
  assert.equal(i2.unchanged, true);
  assert.equal(w.ctx.calls.writes.length, writes);
  assert.equal((await dump(w.ctx, "feeStatements")).length, 1);
  // a refund of the second order: a credit on the statement of the month it is made, the January figures stay
  assert.deepEqual(await Lines.credit(w.ctx, "netorder-0000002", FEB), { ok: true, changed: true });
  assert.deepEqual(await Lines.credit(w.ctx, "netorder-0000002", FEB + 5), { ok: true, changed: false });
  assert.equal((await Lines.issue(w.ctx, "2031-01", FEB + 9000)).unchanged, true, "January itself does not change");
  const mar = await Lines.issue(w.ctx, "2031-02", at("2031-03-02T10:00:00Z"));
  assert.equal(mar.created, true);
  assert.deepEqual(mar.statement.body.credits, [{ id: Lines.lineIdOf("netorder-0000002"), feeCents: 9176 }]);
  assert.equal(mar.statement.body.totalCents, -9176);
  assert.equal((await Lines.issue(w.ctx, "2031-04", at("2031-05-02T10:00:00Z"))).reason, "empty");
});

test("nothing of a customer is kept: lines and statements hold hashed ids, instants and amounts only", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.workshopDir });
  await Dir.accept(w.ctx, 1, NOW);
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  await pairingOf(w.ctx, "supplier");
  await Pair.myKey(w.ctx, { create: true });
  const x = netOrder("workshop", { unitCents: 90_000, qty: 2 });
  await keepQuote(w.ctx, x);
  await Lines.recordShipped(w.ctx, x, NOW);
  await Lines.issue(w.ctx, "2031-01", at("2031-02-03T10:00:00Z"));
  const kept = JSON.stringify([...(await dump(w.ctx, "feeLines")), ...(await dump(w.ctx, "feeStatements")), ...(await dump(w.ctx, "feeBindings")), ...(await dump(w.ctx, "feeIntros")), ...(await dump(w.ctx, "feeConfig"))]);
  for (const secret of [x.delivery.name, x.delivery.address, "Camille", "Dupont", "rue de l'Exemple", "Bruxelles", x.id, x.quote.productId]) assert.equal(kept.includes(secret), false, `"${secret}" must not be kept`);
  assert.equal(Object.keys((await dump(w.ctx, "feeStatements"))[0].body.lines[0]).every((k) => ["id", "workshop", "shippedAt", "baseCents", "rateBp", "feeCents", "version"].includes(k)), true);
});

test("declaring a month: the rule is read again first, the statement is sent once, a failure is tried again, a repeat is a no-op", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.workshopDir });
  await Dir.accept(w.ctx, 1, NOW);
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  await pairingOf(w.ctx, "supplier");
  await Pair.myKey(w.ctx, { create: true });
  const x = netOrder("workshop", { unitCents: 90_000, qty: 2 });
  await keepQuote(w.ctx, x);
  await w.ctx.api.store.add("netOrders", x, { key: `w|${x.pairing}|${x.id}` });
  const FEB = at("2031-02-03T10:00:00Z");
  d.calls.length = 0;
  d.down = true;
  const t1 = await Lines.tick(w.ctx, FEB);
  assert.deepEqual(t1.sent, [], "the directory is down: nothing sent, nothing lost");
  assert.equal((await dump(w.ctx, "feeStatements"))[0].sentAt, null);
  d.down = false;
  d.calls.length = 0;
  const t2 = await Lines.tick(w.ctx, FEB + 2 * 3_600_000);
  assert.deepEqual(t2.sent, ["2031-01"]);
  assert.ok(d.calls.some((c) => c.url.endsWith("/dir/v1/policy?after=1")), "the rule is read before the declaration");
  const posts = d.calls.filter((c) => c.method === "POST" && c.url.endsWith("/declare"));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.statement.body.collectedCents, 0);
  const t3 = await Lines.tick(w.ctx, FEB + 4 * 3_600_000);
  assert.deepEqual(t3.sent, [], "already sent");
  assert.equal(d.calls.filter((c) => c.method === "POST" && c.url.endsWith("/declare")).length, 1);
  assert.equal((await dump(w.ctx, "feeStatements")).length, 1);
});

test("without conditional writes (an older core) the directory stays off and writes nothing", async () => {
  const d = fakeDirectory();
  const w = shop(d);
  w.ctx.api.store = { ...w.ctx.api.store, addIfAbsent: undefined };
  assert.equal(Store.supported(w.ctx), false);
  assert.equal((await Dir.register(w.ctx, { url: DIRECTORY, key: d.keys.publicKey, id: w.id }, NOW)).reason, "core");
  assert.equal(d.calls.length, 0, "not even a read");
});
