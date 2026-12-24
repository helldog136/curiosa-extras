// Shop (beta): the screens of the optional directory: the rule shown before a pairing, « Join the directory », « accept the new rule », and the questions to the directory
// (`intro.check`, `intro.bind`). Fake directory, invented names and figures (see tests/shop-fees.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { adminPageErgonomicsProblems } from "./helpers/connectionKit.mjs";
import { DAY, at, fakeDirectory, shop, registered, intro, pairingOf, ids, Dir, Lines, Net, P, Pair, Store } from "./helpers/feeWorld.mjs";

const EN = JSON.parse(fs.readFileSync(new URL("../modules/shop/locales/en.json", import.meta.url), "utf8"));
const FR = JSON.parse(fs.readFileSync(new URL("../modules/shop/locales/fr.json", import.meta.url), "utf8"));
const FA = await import("../modules/shop/feeadmin.mjs");
const PA = await import("../modules/shop/pairadmin.mjs");
const NOW = at("2031-01-02T10:00:00Z");
const manager = (ctx) => { ctx.can = () => true; return ctx; };
const dump = (ctx, c) => ctx.api.store.page(c, { limit: 1000 }).then((p) => p.items.map((r) => r.data));
const tokenOf = (redirect) => new URL(redirect, "https://x.test/").searchParams.get("t");

test("before a pairing both sides read the rule, only when an introduction explains it, and never when there is no rule or no directory", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.shopDir });
  manager(w.ctx);
  const asking = { role: "client", peerUrl: `${ids.workshopUrl}/m/x1`, createdAt: at("2031-01-10T10:00:00Z") };
  assert.equal(await FA.previewFor(w.ctx, asking), null, "no introduction: a direct link owes nothing, so nothing is said");
  await Dir.keepIntro(w.ctx, intro(d), NOW);
  assert.match(await FA.previewFor(w.ctx, asking), /^Curiosa share of [\d.,]+% above /);
  assert.equal(await FA.previewFor(w.ctx, { ...asking, peerUrl: "https://autre.example.test/m/x" }), null);
  assert.equal(await FA.previewFor(w.ctx, { ...asking, createdAt: at("2031-03-01T00:00:00Z") }), null, "after the introduction ended");
  assert.equal((await dump(w.ctx, "feeBindings")).length, 0, "reading writes nothing");
  // the workshop that approves: the pending request shows the rule above the button
  const wk = await registered(d, { id: ids.workshopDir });
  manager(wk.ctx);
  await Dir.keepIntro(wk.ctx, intro(d), NOW);
  const key = Net.generateKeyPair();
  const pending = { ...(await pairingOf(wk.ctx, "supplier")), state: "pending", control: "042517", peerKey: key.publicKey, peerName: "Camille" };
  assert.match(await FA.previewFor(wk.ctx, pending), /^Curiosa share/);
  // the page of the tab « Paired shops »: the line is above the approve button; without a directory the page has no such line
  await wk.ctx.api.store.add("pairings", { ...pending, id: "z".repeat(16) }, { key: "z".repeat(16) });
  const text = (blocks) => JSON.stringify(blocks);
  const shown = text(await PA.pairingBlocks(wk.ctx, {}, NOW));
  assert.equal(shown.includes("Curiosa share"), true);
  const bare = shop(null);
  manager(bare.ctx);
  await bare.ctx.api.store.add("pairings", { ...pending, id: "y".repeat(16) }, { key: "y".repeat(16) });
  assert.equal(text(await PA.pairingBlocks(bare.ctx, {}, NOW)).includes("Curiosa share"), false);
  assert.equal(bare.ctx.calls.net.length, 0);
});

test("joining: the link is checked against its fingerprint, the rule is shown beside the tick box, no rule or no tick: no registration", async () => {
  const d = fakeDirectory({ versions: 1 });
  const w = shop(d);
  manager(w.ctx);
  // the window of step 1 is reachable by its own address and holds one field
  const first = await FA.blocks(w.ctx, { fee: "join" }, NOW);
  assert.equal(first.length, 1);
  assert.deepEqual(first[0].fields.map((f) => f.name), ["link"]);
  assert.deepEqual(await FA.blocks(w.ctx, {}, NOW), [], "no address, no window");
  assert.deepEqual(adminPageErgonomicsProblems(first, { state: "configured" }), []);
  // a link that does not match the keys
  const bad = `${DIRECTORY_URL}/dir/v1#${"0".repeat(64)}`;
  assert.deepEqual((await FA.actions.feeInspect(w.ctx, { link: bad })).errors.link, EN.feeErrFingerprint);
  assert.match((await FA.actions.feeInspect(w.ctx, { link: "not a link" })).errors.link, /^Paste the link/);
  assert.equal(await Dir.configured(w.ctx), false);
  // a directory with no rule yet
  const none = fakeDirectory({ versions: 0 });
  const w0 = shop(none);
  manager(w0.ctx);
  assert.equal((await FA.actions.feeInspect(w0.ctx, { link: none.link() })).errors.link, EN.feeErrNoRule);
  assert.equal(await Dir.configured(w0.ctx), false);
  // the good link: step 2 shows the rule beside the tick box
  const r = await FA.actions.feeInspect(w.ctx, { link: d.link() });
  assert.equal(r.ok, EN.feeRead);
  const t = tokenOf(r.redirect);
  const second = await FA.blocks(w.ctx, { fee: "join2", t }, NOW);
  const tick = second[0].fields.find((f) => f.name === "accept");
  assert.match(tick.help, /^Curiosa share of [\d.,]+% above /, "the rule is written beside the box");
  assert.equal(tick.label, EN.feeFAccept);
  assert.deepEqual(adminPageErgonomicsProblems(second, { state: "configured" }), []);
  // no tick: nothing is registered
  assert.deepEqual((await FA.actions.feeJoin(w.ctx, { token: t, presentation: "Small workshop", accept: "" })).errors, { accept: EN.feeErrAccept });
  assert.equal(await Dir.configured(w.ctx), false);
  assert.equal((await FA.actions.feeJoin(w.ctx, { token: "nope", accept: "on" })).error, EN.feeErrExpired);
  // ticked: registered, the rule accepted, the keys pinned
  const done = await FA.actions.feeJoin(w.ctx, { token: t, presentation: "Small workshop", accept: "on" });
  assert.equal(done.ok, EN.feeJoined);
  const c = await Dir.configOf(w.ctx);
  assert.equal(c.key, d.keys.publicKey);
  assert.equal(c.transportKey, d.transport.publicKey);
  assert.match(c.id, /^[0-9a-f]{64}$/, "its name at the directory is the hash of its key");
  assert.equal((await Dir.acceptedOf(w.ctx)).version, 1);
  assert.equal(c.presentation, "Small workshop");
  assert.equal((await FA.actions.feeInspect(w.ctx, { link: d.link() })).error, EN.feeErrAlready);
  // and the card now stands alone
  const card = await FA.blocks(w.ctx, {}, Date.now() + 1000);
  assert.equal(card[0].state, "configured");
});
const DIRECTORY_URL = "https://annuaire.example.test";

test("a harder rule waits for the workshop's agreement and applies only after it", async () => {
  const d = fakeDirectory({ versions: 1 });
  const w = await registered(d, { id: ids.workshopDir });
  manager(w.ctx);
  await Dir.accept(w.ctx, 1, NOW);
  d.add({ base: { rateBp: 5555 }, notice: "Announced change" });
  await Dir.refresh(w.ctx, NOW + DAY + 1);
  const card = await FA.blocks(w.ctx, {}, NOW + DAY + 2);
  assert.equal(card[0].state, "degraded");
  assert.equal(card[0].reason, EN.feeNewRule);
  assert.equal(card[0].primary.label, EN.feeReviewRule);
  assert.equal(card[0].primary.href, "?fee=rule");
  const win = await FA.blocks(w.ctx, { fee: "rule" }, NOW + DAY + 2);
  assert.equal(win[0].type, "adminForm");
  assert.match(win[0].fields[0].help, /^Curiosa share of 55\.55% above /);
  for (const [state, b] of [["degraded", card], ["degraded", win]]) assert.deepEqual(adminPageErgonomicsProblems(b, { state }), [], state);
  // before the agreement the rate is the accepted one
  const F = await import("../modules/shop/fees.mjs");
  const held = await Dir.held(w.ctx);
  const rate = () => Dir.acceptedOf(w.ctx).then((accepted) => F.ruleFor({ held, accepted, workshop: ids.workshopDir, shippedAt: NOW + 2 * DAY }).rateBp);
  assert.equal(await rate(), 4321);
  assert.equal((await FA.actions.feeAccept(w.ctx, { accept: "" })).errors.accept, EN.feeErrAccept);
  assert.equal(await rate(), 4321, "no tick, no change");
  assert.equal((await FA.actions.feeAccept(w.ctx, { accept: "on" })).ok, EN.feeAccepted);
  assert.equal(await rate(), 5555, "after the agreement the new base is what is owed");
  assert.equal((await FA.blocks(w.ctx, {}, NOW + DAY + 3))[0].state, "configured");
});

test("the workshop asks the directory about a shop that asked to pair (intro.check) and each side tells it a pairing is bound (intro.bind)", async () => {
  const d = fakeDirectory();
  const w = await registered(d, { id: ids.workshopDir });
  const key = Net.generateKeyPair();
  const sid = Pair.keyHashOf(key.publicKey);
  const p = { ...(await pairingOf(w.ctx, "supplier")), peerKey: key.publicKey };
  await w.ctx.api.store.update((await w.ctx.api.store.getByKey("pairings", p.id)).id, p, { key: p.id });
  d.intros.push({ client: sid, intro: intro(d, { reseller: { id: sid, url: ids.shopUrl } }) });
  await Pair.myKey(w.ctx, { create: true });
  d.calls.length = 0;
  const r1 = await Dir.introSync(w.ctx, NOW);
  assert.deepEqual(r1, { checked: 1, bound: 1 });
  const asked = d.calls.map((c) => c.url.split("/dir/v1/")[1]);
  assert.deepEqual(asked, ["intro.check", "intro.bind"]);
  // signed under the directory's own domain: the shop's key checks, a network signature would not
  const msg = d.calls[0].body;
  assert.equal(msg.to, "directory");
  assert.equal(msg.body.client, sid);
  const myPublic = (await Pair.myKey(w.ctx)).publicKey;
  assert.equal(Net.verifySignature(myPublic, Dir.messageText(msg), msg.sig), true);
  assert.equal(Net.verifySignature(myPublic, `${Net.SIGN_DOMAIN}|${msg.v}|${msg.op}|${msg.id}|${msg.from}|${msg.to}|${msg.ts}|${msg.nonce}|${msg.digest}`, msg.sig), false);
  assert.deepEqual(await dump(w.ctx, "feeBindings").then((l) => l.map((b) => [b.introId, b.workshop, b.bindSent])), [["intro-0000000000001", true, NOW]]);
  // again: nothing is asked twice
  d.calls.length = 0;
  assert.deepEqual(await Dir.introSync(w.ctx, NOW + 5), { checked: 0, bound: 0 });
  assert.equal(d.calls.length, 0);
  // a shop the directory does not know: nothing is bound
  const other = Net.generateKeyPair();
  const w2 = await registered(d, { id: ids.workshopDir });
  await Pair.myKey(w2.ctx, { create: true });
  const p2 = { ...(await pairingOf(w2.ctx, "supplier")), peerKey: other.publicKey };
  await w2.ctx.api.store.update((await w2.ctx.api.store.getByKey("pairings", p2.id)).id, p2, { key: p2.id });
  assert.deepEqual(await Dir.introSync(w2.ctx, NOW), { checked: 1, bound: 0 });
  assert.equal((await dump(w2.ctx, "feeBindings")).length, 0);
  // a directory that does not answer: nothing breaks
  d.down = true;
  assert.deepEqual(await Dir.introSync(w2.ctx, NOW + 9), { checked: 1, bound: 0 });
  // without a directory: no question
  const bare = shop(null);
  assert.deepEqual(await Dir.introSync(bare.ctx, NOW), { checked: 0, bound: 0 });
});

test("the new texts follow the rules of the screens in both languages", () => {
  const keys = Object.keys(EN).filter((k) => k.startsWith("fee"));
  assert.deepEqual(Object.keys(FR).filter((k) => k.startsWith("fee")).sort(), keys.sort());
  assert.ok(Store.supported !== undefined);
  for (const k of ["feeFLink", "feeFPresentation", "feeFAccept", "feeJoinTitle", "feeJoinButton", "feeReviewRule", "feeAcceptButton", "feeRead"]) for (const d of [EN, FR]) assert.ok(d[k].length <= 60 && !d[k].includes(":"), k);
  assert.ok(P.POLICY_DOMAIN.endsWith("dir:policy:v1"));
});
