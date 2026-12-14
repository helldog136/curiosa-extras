// Shop (beta): the PAIRING SCREENS (modules/shop/pairadmin.mjs, the actions of netadmin.mjs): the tab "Paired shops" in each state (empty, invite just made,
// terms read before asking, request to approve, waiting, paired, suspended, to confirm again, to pair again), every action with the right `network.pair`
// (owner, Administration, Editorial, a custom role with the single right), the texts in both languages, the kit's checks on every rendered page, and the proof that
// no key, nonce, stored code, route path or customer detail is ever in a block. Two simulated shops linked by a fake network; every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { plugInvoice } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { SELLER, openShop } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, errorMessageProblems, forbiddenWords, labelProblems, toneProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { withCompanions } from "./helpers/moduleFiles.mjs";

const Pair = await import("../modules/shop/pairing.mjs");
const PA = await import("../modules/shop/pairadmin.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const DIR = new URL("../modules/shop/", import.meta.url);
const readJson = (p) => JSON.parse(fs.readFileSync(new URL(p, DIR), "utf8"));
const manifest = readJson("module.json"), EN = readJson("locales/en.json"), FR = readJson("locales/fr.json");
const MSG = { en: EN, fr: FR };
const actions = def.adminActions;
const HOUR = 3_600_000;

const TERMS = { schema: 1, version: 3, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile-du-nord.example.test": PUBLIC_V4, "lune-douce.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);

let n = 0;
/** One shop with its seller name (the address and e-mail of SELLER are customer-facing details: they must never reach the tab). */
function shop(name, host, { supplier = false, settings = { singleServer: true }, locale = "en", rights = null } = {}) {
  const key = `pairadm${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, locale, defaultLocale: "en", locales: ["en", "fr"], messages: MSG[locale], mailConfigured: true });
  ctx.api.store = memStore({ start: Date.now() - HOUR });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  if (supplier) plugInvoice(ctx);   // the way of settling the shops choose (shop.settlement): the real invoice module
  const set = rights ? new Set(rights) : null;
  ctx.can = (r) => (set ? set.has(r) : true);
  return { name, ctx, key, host, base: `https://${host}/m/${key}` };
}
/** A fake network between shops: a request to `https://<host>/m/<key>/<route>` calls that shop's real route. */
function link(shops) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        const u = new URL(url), target = byHost.get(u.host);
        if (!target) return { ok: false, error: "network" };
        const prefix = `/m/${target.key}/`, fn = u.pathname.startsWith(prefix) ? ROUTES[u.pathname.slice(prefix.length)] : null;
        if (!fn) return { ok: true, status: 404, headers: {}, json: { ok: false }, shared: false };
        const res = await fn(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": "93.184.215.99" } }), target.ctx);
        const text = await res.text();
        let json; try { json = JSON.parse(text); } catch { json = undefined; }
        return { ok: true, status: res.status, headers: {}, ...(json === undefined ? { text } : { json }), shared: false };
      },
    };
  }
}
const tab = (s, query = {}, now) => PA.pairingBlocks(s.ctx, query, now);
const run = (s, name, values = {}) => actions[name].run(s.ctx, values);
const form = (blocks, action) => blocks.find((b) => b.type === "adminForm" && b.action === action);
const forms = (blocks, action) => blocks.filter((b) => b.type === "adminForm" && b.action === action);
const visible = (f) => f.fields.filter((x) => x.kind !== "hidden" && !x.folded);
const mainTable = (blocks) => blocks.find((b) => b.type === "table" && b.searchable);
const cellText = (c) => (c && typeof c === "object" ? c.text : String(c ?? ""));
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
const qs = (href) => Object.fromEntries(new URLSearchParams(href.replace(/^\?/, "")));

/** The workshop « Étoile du Nord » and the shop « Lune Douce », linked. */
function pairOfShops(locale = "en") {
  const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true, locale }), C = shop("Lune Douce", "lune-douce.example.test", { locale });
  link([S, C]);
  return { S, C };
}
/** Invite on S, read the terms and ask on C, through the actions (as the screens do). → { inviteId, token, control, s, c } */
async function request(S, C) {
  const inv = await run(S, "netInvite");
  const inviteId = qs(inv.redirect).invite;
  const link = PA.stashGet(S.ctx, "invite", inviteId).link;
  const pre = await run(C, "netPreview", { link });
  const token = qs(pre.redirect).join;
  const join = await run(C, "netJoin", { token });
  assert.equal(join.redirect, PA.HERE, join.error);
  const [sp] = (await Pair.listPairings(S.ctx)).filter((p) => p.state === "pending"), [cp] = (await Pair.listPairings(C.ctx)).filter((p) => p.state === "pending");
  return { inviteId, token, control: sp.control, s: sp.id, c: cp.id, link };
}
async function paired(S, C) { const r = await request(S, C); assert.ok((await run(S, "netApprove", { id: r.s, control: r.control })).ok); return r; }

// ── The manifest ────────────────────────────────────────────────────────────────────────────────────────────
test("the manifest: a tab « Paired shops » with blocks only, one dashboard task for the people with the right to pair, one for the people who manage the shop", () => {
  assert.deepEqual(manifest.tabs.find((t) => t.id === "pairings"), { id: "pairings", label: { en: "Paired shops", fr: "Boutiques jumelées" }, panel: true });
  assert.ok(manifest.tabs.length <= 3, "three tabs added at most (kit: tabs.reasonable)");
  assert.deepEqual(manifest.dashboard, { tasks: [{ id: "pairings", label: { en: "Pairings to check ({n})", fr: "Jumelages à vérifier ({n})" }, href: "?tab=pairings", right: "network.pair" },
    { id: "workshop-price", label: { en: "Workshop products to check ({n})", fr: "Produits d'atelier à revoir ({n})" }, href: "?", right: "manage" },
    { id: "net-accept", label: { en: "Orders to make ({n})", fr: "Commandes à fabriquer ({n})" }, href: "?", right: "network.orders" },
    { id: "net-designs", label: { en: "Designs to validate ({n})", fr: "Designs à valider ({n})" }, href: "?", right: "network.orders" },
    { id: "net-refund", label: { en: "Refund to make ({n})", fr: "Remboursement à faire ({n})" }, href: "?", right: "setup" },
    { id: "desk-waiting", label: { en: "Messages waiting for you ({n})", fr: "Messages en attente de vous ({n})" }, href: "?", right: "network.orders" }] });
  assert.equal(typeof def.dashboard.tasks.pairings, "function");
});

// ── Empty, and one server ───────────────────────────────────────────────────────────────────────────────────
test("empty: one sentence and ONE way forward: a workshop invites, a shop joins; the empty list says what to do", async () => {
  for (const locale of ["en", "fr"]) {
    const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true, locale }), C = shop("Lune Douce", "lune-douce.example.test", { locale });
    const t = MSG[locale];
    const ws = await tab(S), cs = await tab(C);
    for (const b of [...ws, ...cs]) assert.equal(b.tab, "pairings", "every block is in the tab");
    assert.deepEqual(ws.map((b) => b.type), ["markdown", "adminForm", "links", "table"]);
    assert.equal(ws[0].text, t.pairIntro, "one sentence says what the tab is for (R1)");
    assert.deepEqual(form(ws, "netInvite"), { type: "adminForm", touch: true, action: "netInvite", submitLabel: t.pairInvite, fields: [], tab: "pairings" }, "one button, no field");
    assert.equal(mainTable(ws).empty, t.pairEmpty_workshop);
    assert.deepEqual(cs.map((b) => b.type), ["markdown", "links", "table"], "a shop that makes nothing for others has no invite button");
    assert.deepEqual(cs[1].items, [{ label: t.pairJoin, href: "?tab=pairings&join=1", presentation: "dialog" }]);
    assert.equal(mainTable(cs).empty, t.pairEmpty_shop);
    assert.deepEqual(mainTable(cs).rows, []);
    assert.equal(mainTable(cs).searchable, true, "the search is there from the start (R15)");
    assert.deepEqual(problems(ws), []); assert.deepEqual(problems(cs), []);
  }
});

test("off one server: the tab says what to turn on, with the way to the setting, and offers no action that would fail", async () => {
  const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true, settings: {} });
  const b = await tab(S, { join: "1" });
  assert.deepEqual(b.map((x) => x.type), ["markdown", "banner", "table"]);
  assert.deepEqual({ text: b[1].text, href: b[1].href }, { text: EN.pairNeedsOneServer, href: "?tab=settings" });
  assert.equal(form(b, "netInvite"), undefined); assert.equal(form(b, "netPreview"), undefined);
  assert.deepEqual(problems(b), []);
});

// ── Invite (workshop) ───────────────────────────────────────────────────────────────────────────────────────
test("invite: the link and the code show once, right after, while the invite is open and for 15 minutes at most; then only the open invite with its cancel", async () => {
  const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true });
  const r = await run(S, "netInvite");
  const id = qs(r.redirect).invite;
  const made = PA.stashGet(S.ctx, "invite", id);
  assert.match(made.code, /^[A-Z]{3}-[2-9A-HJKMNP-Z]{4}$/);
  assert.ok(!r.redirect.includes(made.code), "the code is never in the address");
  const now = Date.now();
  const b = await tab(S, { invite: id }, now);
  const copy = b.find((x) => x.type === "copy");
  assert.deepEqual({ label: copy.label, text: copy.text }, { label: EN.pairInviteLink, text: made.link });
  assert.ok(b.findIndex((x) => x.type === "copy") < b.findIndex((x) => x.type === "adminForm"), "first on the tab");
  assert.deepEqual(problems(b), []);
  const json = (x) => JSON.stringify(x);
  assert.equal(json(b).split(made.code).length - 1, 1, "the code shows once: inside the link, with ONE copy button");
  assert.equal(b.filter((x) => x.type === "copy").length, 1);
  const facts = b.filter((x) => x.type === "markdown" && x !== b[0]);
  assert.equal(facts.length, 1); assert.ok(facts[0].text.startsWith(EN.pairInviteFacts.split("{until}")[0]), "one fixed sentence: 15 minutes at most here, once, until the end of the invite");
  assert.ok(!json(await tab(S)).includes(made.code) && !json(await tab(S)).includes(made.link), "without the address of that page: no code, no link");
  assert.ok(!json(await tab(S, { invite: id }, now + PA.STASH_TTL_MS + 1)).includes(made.code), "after 15 minutes: gone");
  // the open invites: one line each, the cancel in the menu with what it stops
  const list = (await tab(S)).filter((x) => x.type === "table" && !x.searchable)[0];
  assert.deepEqual(list.rowIds, [id]);
  assert.deepEqual(list.rowActions, [{ label: EN.pairCancelInvite, action: "netCancelInvite", danger: true, confirm: EN.pairCancelInviteConfirm }]);
  assert.deepEqual(await run(S, "netCancelInvite", { id }), { ok: EN.netInviteCancelled });
  assert.ok(!json(await tab(S, { invite: id })).includes(made.code), "a cancelled invite shows nothing more");
  assert.equal((await tab(S)).filter((x) => x.type === "table").length, 1, "no open invite: no second list");
  assert.deepEqual(await run(S, "netCancelInvite", { id }), { error: EN.errNetInviteGone });
  for (let i = 0; i < 10; i++) assert.ok((await run(S, "netInvite")).redirect);
  assert.deepEqual(await run(S, "netInvite"), { error: EN.errNetTooMany }, "10 open invites at most, said in words");
});

// ── Join (shop) ─────────────────────────────────────────────────────────────────────────────────────────────
test("join: paste the link in a window (2 fields, one folded), read the workshop's conditions BEFORE the one button « Ask to pair »", async () => {
  for (const locale of ["en", "fr"]) {
    const { S, C } = pairOfShops(locale);
    const t = MSG[locale];
    const win = form(await tab(C, { join: "1" }), "netPreview");
    assert.deepEqual({ presentation: win.presentation, cancelHref: win.cancelHref, title: win.title, submit: win.submitLabel }, { presentation: "dialog", cancelHref: "?tab=pairings", title: t.pairJoin, submit: t.pairReadTerms });
    assert.deepEqual(visible(win).map((f) => f.name), ["link"]); assert.equal(win.fields.find((f) => f.name === "code").folded, true);
    assert.match(visible(win)[0].example, /^https:\/\/etoile-du-nord\.example\/.*#FNR-7Q4K$/, "an example of a whole link (R11)");
    // a wrong link: under the field, with an example
    const bad = await run(C, "netPreview", { link: "etoile du nord" });
    assert.deepEqual(Object.keys(bad.errors), ["link"]); assert.deepEqual(errorMessageProblems(bad.errors.link), []); assert.match(bad.errors.link, /FNR-7Q4K/);
    const inv = await run(S, "netInvite");
    const { link } = PA.stashGet(S.ctx, "invite", qs(inv.redirect).invite);
    const pre = await run(C, "netPreview", { link });
    assert.match(pre.redirect, /^\?tab=pairings&join=[a-z2-7]{16}$/); assert.ok(!pre.redirect.includes("#"), "the code stays out of the address");
    const b = await tab(C, qs(pre.redirect));
    const at = (type) => b.findIndex((x) => x.type === type);
    assert.equal(b.find((x) => x.type === "heading").text, t.pairTermsTitle.replace("{name}", "Étoile du Nord"));
    const terms = b.find((x) => x.type === "table" && !x.searchable);
    assert.deepEqual(terms.rows, [
      [t.pairTerm_delayDays, t.pairTermDays.replace("{n}", "7")], [t.pairTerm_returns, t.returns_defects], [t.pairTerm_returnCostBy, t.pairTermWho_client],
      [t.pairTerm_reprintPolicy, t.reprint_defects], [t.pairTerm_artwork, t.pairTermWho_client], [t.pairTerm_vat, t.workshopVat_notCharged], [t.pairTerm_settle, t.settle_invoice], [t.pairTerm_version, "3"],
    ], "the conditions in this shop's words, with their version");
    const ask = form(b, "netJoin");
    assert.ok(at("table") < b.indexOf(ask), "the conditions come BEFORE the button");
    assert.deepEqual({ submit: ask.submitLabel, shown: visible(ask).length }, { submit: t.pairAsk, shown: 0 }, "one click: no field when the workshop offers one way to settle");
    assert.equal((await Pair.listPairings(C.ctx)).length, 0, "reading the conditions stores nothing");
    assert.deepEqual(problems(b), []);
    // asking: back to the tab, where the number to give to the workshop shows
    const sent = await run(C, "netJoin", { token: qs(pre.redirect).join });
    assert.deepEqual(sent, { ok: t.netJoinSent, redirect: "?tab=pairings" }, "the number is in the page only, not in the answer too");
    const [cp] = await Pair.listPairings(C.ctx);
    const after = await tab(C);
    assert.equal(after.find((x) => x.type === "heading").text, t.pairWaitTitle.replace("{name}", "Étoile du Nord"));
    assert.ok(after.some((x) => x.type === "markdown" && x.text.includes(`**${cp.control}**`)), "the control number, to give to the workshop");
    assert.deepEqual(mainTable(after).rows.map((r) => r.map(cellText)), [["Étoile du Nord", t.pairState_waiting, ""]]);
    assert.deepEqual(await run(C, "netJoin", { token: qs(pre.redirect).join }), { error: t.errNetJoinExpired }, "the same page sent twice asks nothing more");
    assert.deepEqual(problems(after), []);
  }
});

test("join: an answer the shop does not know is never shown, and the other shop's name is text, never Markdown or a link", async () => {
  const S = shop("[Lune](javascript:alert) **Douce**", "etoile-du-nord.example.test"), C = shop("Lune Douce", "lune-douce.example.test");
  S.ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: { ...TERMS, returns: "everything_free", reprintPolicy: "Always" } }]);
  link([S, C]);
  const inv = await run(S, "netInvite");
  const pre = await run(C, "netPreview", { link: PA.stashGet(S.ctx, "invite", qs(inv.redirect).invite).link });
  const b = await tab(C, qs(pre.redirect));
  const text = JSON.stringify(b);
  assert.ok(!/everything_free|Always/.test(text), "an unknown value: no line");
  assert.equal(b.find((x) => x.type === "table" && !x.searchable).rows.length, 6);
  await run(C, "netJoin", { token: qs(pre.redirect).join });
  for (const x of (await tab(C)).filter((y) => y.type === "markdown")) assert.ok(!/\]\(|javascript:\S*\)/.test(x.text.replace(/\\./g, "")), x.text);
  assert.equal(PA.mdText("[a](b) *c*"), "\\[a\\]\\(b\\) \\*c\\*");
});

// ── Approve (workshop) ──────────────────────────────────────────────────────────────────────────────────────
test("approve: the task « to do » shows the shop's name, address and control number; the person TYPES the number; « Refuse » is apart", async () => {
  for (const locale of ["en", "fr"]) {
    const { S, C } = pairOfShops(locale);
    const t = MSG[locale];
    const r = await request(S, C);
    assert.equal(await def.dashboard.tasks.pairings(S.ctx), 1, "the dashboard says it");
    assert.equal(await def.dashboard.tasks.pairings(C.ctx), 0, "the shop that asked has nothing to approve");
    const b = await tab(S);
    const ok = form(b, "netApprove"), no = form(b, "netEnd");
    assert.equal(ok.title, t.pairRequestTitle.replace("{name}", "Lune Douce").replace("{host}", "lune-douce.example.test"), "who asks and from which address (its host, never the path of its routes)");
    assert.ok(!JSON.stringify(b).includes(r.control), "the WORKSHOP never shows the control number: copying it from its own screen would defeat the comparison");
    assert.deepEqual(visible(ok).map((f) => [f.name, f.label, f.value, f.required, f.example]), [["control", t.pairFControl, "", true, "042517"]], "one field, empty: the number the other shop gives is typed");
    assert.ok(JSON.stringify(await tab(C)).includes(`**${r.control}**`), "only the shop that asked shows it");
    assert.equal(ok.submitLabel, t.pairApprove);
    assert.deepEqual({ label: no.submitLabel, style: no.submitStyle, shown: visible(no).length }, { label: t.pairRefuse, style: "secondary", shown: 0 }, "refuse: apart, never the main button");
    assert.ok(b.indexOf(ok) < b.indexOf(form(b, "netInvite")), "the task comes before the other actions");
    assert.equal(ok.submitStyle, undefined, "the task is the one main button");
    assert.equal(form(b, "netInvite").submitStyle, "secondary", "« Invite a shop » steps back while something waits");
    assert.equal(b.filter((x) => x.type === "adminForm" && !x.submitStyle).length, 1, "ONE main button on the page (R3)");
    assert.deepEqual(mainTable(b).rows.map((x) => x.map(cellText)), [["Lune Douce", t.pairState_toApprove, ""]]);
    assert.deepEqual(problems(b), []);
    // a wrong number: ONE message, with an example (next to the button right under the field: a field error would add the core's « A field needs fixing »); nothing changes
    for (const wrong of ["", "12345", "abcdef", String((Number(r.control) + 1) % 1_000_000).padStart(6, "0")]) {
      const e = await run(S, "netApprove", { id: r.s, control: wrong });
      assert.deepEqual(e, { error: t.errNetControl }, wrong); assert.deepEqual(errorMessageProblems(e.error), []);
      assert.equal("errors" in e, false, "exactly one error: no field error, so no second « A field needs fixing » line");
    }
    assert.equal((await Pair.getPairing(S.ctx, r.s)).state, "pending");
    // typed with a space, as read aloud
    assert.deepEqual(await run(S, "netApprove", { id: r.s, control: `${r.control.slice(0, 3)} ${r.control.slice(3)}` }), { ok: t.netApproved }, "the right number (the one the shop that asked shows) approves");
    assert.equal((await Pair.getPairing(C.ctx, r.c)).state, "paired", "the other shop learns it");
    assert.equal(await def.dashboard.tasks.pairings(S.ctx), 0);
    const done = await tab(S);
    assert.equal(form(done, "netApprove"), undefined, "the task disappears once done");
    assert.deepEqual(mainTable(done).rows[0].slice(0, 2).map(cellText), ["Lune Douce", t.pairState_paired]);
  }
});

test("refuse: the request ends on both sides, said in words", async () => {
  const { S, C } = pairOfShops();
  const r = await request(S, C);
  assert.deepEqual(await run(S, "netEnd", { id: r.s }), { ok: EN.netRefused });
  assert.equal((await Pair.getPairing(S.ctx, r.s)).state, "ended");
  assert.equal((await Pair.getPairing(C.ctx, r.c)).state, "ended");
  assert.equal(form(await tab(S), "netApprove"), undefined);
});

// ── The table: suspend, resume, end ─────────────────────────────────────────────────────────────────────────
test("the table: one line per shop, state pill, a quiet switch that suspends and resumes on both sides, « End the pairing » in the menu with what is lost", async () => {
  const { S, C } = pairOfShops();
  const r = await paired(S, C);
  const t = mainTable(await tab(S));
  assert.deepEqual(t.columns, [EN.pairColShop, EN.pairColState, EN.pairColActive], "one role only in the list: no role column (R14)");
  assert.ok(![EN.pairSwitchOn, EN.pairSwitchOff, "active", "actif"].includes(EN.pairColActive.toLowerCase()) && !/^actif|^active/i.test(FR.pairColActive), "the switch column is not named by a state word: on a phone it is written beside every switch (R37)");
  assert.deepEqual(t.rowIds, [r.s]);
  const [name, state, sw] = t.rows[0];
  assert.deepEqual(name, { text: "Lune Douce", title: "lune-douce.example.test" });
  assert.deepEqual(state, { text: EN.pairState_paired, badge: "ok" });
  assert.deepEqual(sw, { text: "", switch: { on: true, action: "netSuspend", label: "Pairing with Lune Douce", onText: EN.pairSwitchOn, offText: EN.pairSwitchOff } }, "no state word beside it (R37), the object in its name");
  assert.deepEqual(t.rowActions, [{ label: EN.pairEnd, action: "netEnd", danger: true, inMenu: true, confirm: EN.pairEndConfirm }]);
  assert.deepEqual(t.filters, [{ column: 1 }]);
  // suspend: the switch says the state wanted
  const off = await run(S, "netSuspend", { id: r.s, enabled: "0" });
  assert.deepEqual(off, { ok: EN.netSuspended }); assert.match(off.ok, /Nothing passes/, "says what stops");
  assert.deepEqual(await run(S, "netSuspend", { id: r.s, enabled: "0" }), { ok: EN.netSuspended }, "twice: the same state");
  assert.deepEqual(mainTable(await tab(S)).rows[0].slice(1).map((c) => c.badge ?? c.switch?.on), ["neutral", false]);
  assert.equal(mainTable(await tab(S)).rows[0][1].text, EN.pairState_suspended);
  const theirs = mainTable(await tab(C)).rows[0];
  assert.deepEqual([theirs[1].text, theirs[2].switch.on], [EN.pairState_suspendedPeer, true], "the other side: suspended by the other shop, its own switch untouched");
  assert.deepEqual(await run(C, "netSuspend", { id: r.c, enabled: "1" }), { ok: EN.netResumedOwn }, "lifting one's own side does not lift the other's");
  assert.deepEqual(await run(S, "netSuspend", { id: r.s, enabled: "1" }), { ok: EN.netResumed });
  assert.equal((await Pair.getPairing(C.ctx, r.c)).state, "paired");
  // end
  assert.deepEqual(await run(S, "netEnd", { id: r.s }), { ok: EN.netEnded });
  assert.ok(!/both sides/.test(EN.pairEndConfirm), "the confirmation promises nothing about the other side");
  const ended = mainTable(await tab(S)).rows[0];
  assert.deepEqual([ended[1].text, ended[2]], [EN.pairState_ended, ""], "ended: no switch");
  assert.deepEqual(await run(S, "netEnd", { id: r.s }), { error: EN.errNetUnknown });
  assert.equal((await Pair.getPairing(C.ctx, r.c)).state, "ended");
});

test("both roles in the list: the role of the other shop is a pill, coloured AND written", async () => {
  const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true }), C = shop("Lune Douce", "lune-douce.example.test", { supplier: true });
  link([S, C]);
  await paired(S, C);   // C sells S's products
  await paired(C, S);   // S sells C's products
  const t = mainTable(await tab(S));
  assert.deepEqual(t.columns, [EN.pairColShop, EN.pairColRole, EN.pairColState, EN.pairColActive]);
  assert.deepEqual(t.rows.map((x) => x[1]).sort((a, b) => a.text.localeCompare(b.text)), [{ text: EN.pairRole_shop, badge: "info" }, { text: EN.pairRole_workshop, badge: "accent" }]);
  assert.deepEqual(t.filters, [{ column: 2 }]);
  assert.deepEqual(problems(await tab(S)), []);
});

// ── To confirm again, to pair again ─────────────────────────────────────────────────────────────────────────
test("after a restore: « To confirm again » with the number to compare, typed to resume; a wrong number is an error under the field", async () => {
  const { S, C } = pairOfShops("fr");
  const r = await paired(S, C);
  S.ctx.api.store.restore(S.ctx.api.store.dump().map((x) => ({ id: x.id, collection: x.collection, data: x.data, key: x.key })));
  await Pair.startNetwork(S.ctx);
  assert.equal((await Pair.getPairing(S.ctx, r.s)).suspendedBy, "restore");
  assert.equal(await def.dashboard.tasks.pairings(S.ctx), 1);
  const b = await tab(S);
  const f = form(b, "netReconfirm");
  assert.equal(f.title, FR.pairReconfirmTitle.replace("{name}", "Lune Douce"));
  assert.ok(b.some((x) => x.type === "markdown" && x.text === FR.pairReconfirm_restore));
  assert.ok(!JSON.stringify(b).includes(r.control), "the workshop does not show its number after a restore either");
  assert.deepEqual([f.submitLabel, visible(f).map((x) => x.label)], [FR.pairResume, [FR.pairFControl]]);
  assert.equal(mainTable(b).rows[0][1].text, FR.pairState_reconfirm);
  assert.deepEqual(problems(b), []);
  assert.deepEqual(await run(S, "netReconfirm", { id: r.s, control: "000000" === r.control ? "111111" : "000000" }), { error: FR.errNetControl });
  assert.deepEqual(await run(S, "netReconfirm", { id: r.s, control: r.control }), { ok: FR.netResumed });
  assert.equal(await def.dashboard.tasks.pairings(S.ctx), 0);
});

test("a key lost or revoked: « To pair again », the reason in the tooltip, no switch, no task", async () => {
  const { S, C } = pairOfShops();
  const r = await paired(S, C);
  const real = S.ctx.api.secrets.state;
  S.ctx.api.secrets.state = async () => "unreadable";
  try { await Pair.myKey(S.ctx); } finally { S.ctx.api.secrets.state = real; }
  const row = mainTable(await tab(S)).rows[0];
  assert.deepEqual(row[1], { text: EN.pairState_stopped, badge: "danger", title: EN.pairStoppedTip_workshop });
  assert.equal(row[2], "");
  assert.equal(form(await tab(S), "netReconfirm"), undefined);
  assert.deepEqual(await run(S, "netReconfirm", { id: r.s, control: r.control }), { error: EN.errNetFinal });
});

test("after a restore on the shop that asked: it shows the number to give to the workshop and resumes with one button (no field to copy into)", async () => {
  const { S, C } = pairOfShops();
  const r = await paired(S, C);
  C.ctx.api.store.restore(C.ctx.api.store.dump().map((x) => ({ id: x.id, collection: x.collection, data: x.data, key: x.key })));
  await Pair.startNetwork(C.ctx);
  assert.equal((await Pair.getPairing(C.ctx, r.c)).suspendedBy, "restore");
  const b = await tab(C);
  assert.ok(b.some((x) => x.type === "markdown" && x.text === EN.pairWaitFacts.replace("{control}", r.control)), "the number, on the shop that asked");
  const f = form(b, "netReconfirm");
  assert.deepEqual(visible(f), [], "nothing to type: the workshop is the one that types");
  assert.deepEqual(problems(b), []);
  assert.deepEqual(await run(C, "netReconfirm", { id: r.c }), { ok: EN.netResumed });
});

test("F3: when the other shop cannot be reached, the answer says the TRUE state (told or not), never « both sides »", async () => {
  const { S, C } = pairOfShops("fr");
  const r = await paired(S, C);
  const real = S.ctx.api.net.request;
  S.ctx.api.net.request = async () => ({ ok: false, error: "network" });   // the other shop is unreachable
  try {
    assert.deepEqual(await run(S, "netSuspend", { id: r.s, enabled: "0" }), { ok: FR.netSuspendedHere });
    assert.equal((await Pair.getPairing(S.ctx, r.s)).state, "suspended", "suspended here all the same");
    assert.equal((await Pair.getPairing(C.ctx, r.c)).state, "paired", "the other side did not learn it, and the answer says so");
    assert.deepEqual(await run(S, "netSuspend", { id: r.s, enabled: "1" }), { ok: FR.netResumedHere });
    assert.deepEqual(await run(S, "netEnd", { id: r.s }), { ok: FR.netEndedHere });
    assert.match(FR.netEndedHere, /n'a pas pu être prévenue : le jumelage est arrêté de votre côté/);
  } finally { S.ctx.api.net.request = real; }
  // a refusal and an approval that cannot be delivered
  const q = await request(S, C);
  S.ctx.api.net.request = async () => ({ ok: false, error: "network" });
  try { assert.deepEqual(await run(S, "netApprove", { id: q.s, control: q.control }), { ok: FR.netApprovedLater }); } finally { S.ctx.api.net.request = real; }
  const q2 = await request(S, C);
  S.ctx.api.net.request = async () => ({ ok: false, error: "network" });
  try { assert.deepEqual(await run(S, "netEnd", { id: q2.s }), { ok: FR.netRefusedHere }); } finally { S.ctx.api.net.request = real; }
  for (const k of ["netSuspendedHere", "netResumedHere", "netEndedHere", "netRefusedHere", "netApprovedLater"]) assert.ok(!/both sides|des deux côtés/.test(EN[k] + FR[k]), k);
});

test("S-3: « Ask to pair » runs only from the page's form (the token of the terms read): a direct call with a link asks nothing", async () => {
  const { S, C } = pairOfShops();
  const inv = await run(S, "netInvite");
  const { link } = PA.stashGet(S.ctx, "invite", qs(inv.redirect).invite);
  for (const values of [{ link, termsVersion: 3 }, { link, termsVersion: 3, token: "" }, { link, token: "abcdefghijklmnop" }, { link, token: "../../x" }]) {
    assert.deepEqual(await run(C, "netJoin", values), { error: EN.errNetJoinExpired }, JSON.stringify(values));
  }
  assert.equal((await Pair.listPairings(C.ctx)).length, 0); assert.equal((await Pair.listPairings(S.ctx)).length, 0, "nothing reached the workshop");
});

test("one main button: asking, then what waits, then « Invite a shop »; every other form is secondary; a wrong number is said once", async () => {
  const { S, C } = pairOfShops();
  assert.equal(form(await tab(S), "netInvite").submitStyle, undefined, "nothing else: inviting is the main action");
  const inv = await run(S, "netInvite");
  const pre = await run(C, "netPreview", { link: PA.stashGet(S.ctx, "invite", qs(inv.redirect).invite).link });
  const b = await tab(C, qs(pre.redirect));
  assert.equal(b.filter((x) => x.type === "adminForm" && !x.submitStyle).map((x) => x.action).join(), "netJoin");
  const r = await request(S, C);
  const e = await run(S, "netApprove", { id: r.s, control: "12" });
  assert.deepEqual(Object.keys(e), ["error"], "exactly one error shown: the core adds « A field needs fixing » to any field error, so the answer is the one sentence");
  // the table comes first: right after the sentence and the one main action; the other cards follow it
  const page = await tab(S);
  const at = page.indexOf(mainTable(page)), main = page.findIndex((x) => x.type === "adminForm" && !x.submitStyle);
  assert.ok(page.slice(0, at).filter((x) => x.type === "markdown").length <= 1, "only the sentence of the tab above the table when a request waits");
  assert.ok(main < at, "the one main action is above the table");
  assert.ok(page.slice(main + 1, at).every((x) => x.action === "netEnd"), "between the main action and the table: only its own « Refuse »");
  for (const a of ["netInvite"]) assert.ok(page.indexOf(form(page, a)) > at, `${a}: below the table`);
  assert.ok(page.findIndex((x) => x.type === "links") > at, "« Join a workshop »: below the table");
  // nothing waits: the sentence, « Invite a shop », the table, then « Join a workshop »
  await run(S, "netEnd", { id: r.s });
  const idle = await tab(S);
  assert.deepEqual(idle.map((x) => x.type === "table" ? "table" : x.action ?? x.type).slice(0, 4), ["markdown", "netInvite", "table", "links"]);
  assert.equal(PA.onePrimary([{ type: "adminForm" }, { type: "adminForm" }, { type: "adminForm", presentation: "dialog" }]).map((x) => x.submitStyle ?? "main").join(), "main,secondary,main");
});

// ── The right ───────────────────────────────────────────────────────────────────────────────────────────────
const NET_ACTIONS = ["netInvite", "netCancelInvite", "netPreview", "netJoin", "netApprove", "netEnd", "netSuspend", "netReconfirm", "netReadTerms", "netAcceptTerms", "netRevokeKey"];
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", actions, name); return Boolean(d && "handler" in d); };

test("the right « pair the shop »: owner and Administration yes, Editorial no, a custom role only with that single right (and the right to open the page)", () => {
  for (const name of NET_ACTIONS) {
    assert.equal(actions[name].right, "network.pair", name);
    assert.equal(may(person("owner"), name), true, `owner: ${name}`);
    assert.equal(may(person("admin"), name), true, `Administration: ${name}`);
    assert.equal(may(person("editor", ["shop:open"]), name), false, `Editorial: ${name}`);
    assert.equal(may(person("editor", ["shop:open", "shop:manage", "shop:supplier.manage"]), name), false, `Editorial with the other shop rights: ${name}`);
    assert.equal(may(person("none", ["shop:open", "shop:manage", "shop:setup", "shop:supplier.manage"]), name), false, `a custom role with every other right: ${name}`);
    assert.equal(may(person("none", ["shop:open", "shop:network.pair"]), name), true, `a custom role with the single right: ${name}`);
    assert.equal(may(person("none", ["shop:network.pair"]), name), false, `the right without the right to open the page: ${name}`);
  }
  for (const name of ["saveProduct", "saveWorkshop", "refund", "pauseShop"]) assert.equal(may(person("none", ["shop:open", "shop:network.pair"]), name), false, `the right opens nothing else: ${name}`);
});

test("without the right: nothing is drawn (the tab disappears), no task is counted by the core, every action refuses and names who can help, nothing changes", async () => {
  const { S, C } = pairOfShops();
  const r = await request(S, C);
  for (const rights of [[], ["manage", "setup", "supplier.manage", "email.view"]]) {
    const set = new Set(rights);
    S.ctx.can = (x) => set.has(x);
    for (const query of [{}, { join: "1" }, { invite: r.inviteId }, { join: r.token }]) assert.deepEqual(await tab(S, query), [], JSON.stringify(query));
    for (const name of NET_ACTIONS) {
      const e = await run(S, name, { id: r.s, control: r.control, enabled: "0", confirm: "on", link: r.link, token: r.token });
      assert.deepEqual(e, { error: EN.noRightNetwork }, name);
      assert.match(e.error, /Ask the administration/, "says who can help (R35)");
    }
  }
  assert.equal((await Pair.getPairing(S.ctx, r.s)).state, "pending");
  assert.equal((await Pair.listInvites(S.ctx)).length, 1);
});

test("the whole page: the tab's blocks are drawn with the rest of the shop, and only there", async () => {
  const S = shop("Étoile du Nord", "etoile-du-nord.example.test", { supplier: true });
  openShop(S.ctx, { seller: false });
  S.ctx.instance.id = "sid-pairadm";
  const all = await def.adminPanel(S.ctx, { query: { tab: "pairings", join: "1" } });
  const mine = all.filter((b) => b.tab === "pairings");
  assert.ok(mine.length >= 4 && mine.some((b) => b.presentation === "dialog" && b.action === "netPreview"));
  assert.equal(all.filter((b) => b.tab !== "pairings" && /^net/.test(String(b.action ?? ""))).length, 0, "no pairing form outside the tab");
  S.ctx.can = (x) => x !== "network.pair";
  assert.equal((await def.adminPanel(S.ctx, { query: {} })).filter((b) => b.tab === "pairings").length, 0);
});

// ── Nothing secret in a screen ──────────────────────────────────────────────────────────────────────────────
test("no key, nonce, stored code, route path or customer detail in any rendered block, in every state and both languages", async () => {
  for (const locale of ["en", "fr"]) {
    const { S, C } = pairOfShops(locale);
    const pages = [];
    const snap = async (label) => { pages.push([`${label} S`, await tab(S)]); pages.push([`${label} C`, await tab(C)]); };
    await snap("empty");
    const r = await request(S, C);
    await snap("pending");
    await run(S, "netApprove", { id: r.s, control: r.control });
    await snap("paired");
    await run(S, "netSuspend", { id: r.s, enabled: "0" });
    await snap("suspended");
    await run(S, "netInvite");   // an open invite in the list
    await snap("open invite");
    const secrets = [];
    for (const s of [S, C]) {
      for (const p of await Pair.listPairings(s.ctx)) secrets.push(p.peerKey, p.myNonce, p.peerNonce, p.peerCommit, p.peerUrl);   // the pairing ids are this shop's own line ids, not secrets
      for (const i of await Pair.listInvites(s.ctx)) secrets.push(i.codeSeal);
      const pub = s.ctx.api.store.dump("config").find((x) => x.key === "netKey")?.data?.publicKey;
      secrets.push(pub, `/m/${s.key}`, SELLER.address, SELLER.email);
    }
    secrets.push(PA.stashGet(S.ctx, "invite", r.inviteId)?.code ?? "no-code-kept", r.link);
    for (const [label, blocks] of pages) {
      const text = JSON.stringify(blocks);
      for (const x of secrets.filter((y) => typeof y === "string" && y.length >= 6)) assert.ok(!text.includes(x), `${locale} ${label}: ${x.slice(0, 12)}…`);
      assert.ok(!/BEGIN|PRIVATE|-----/.test(text), `${locale} ${label}: no key material`);
      // the kit's checks on every page (the pending page of the workshop shows a filled-in nothing: fields wait for a typed value)
      assert.deepEqual(problems(blocks), [], `${locale} ${label}`);
      // the visible words of the page: no code word, no hedge, no filler
      for (const b of blocks) for (const txt of [b.text, b.title, b.submitLabel, b.empty, ...(b.fields ?? []).flatMap((f) => [f.label, f.help]), ...(b.columns ?? [])].filter((x) => typeof x === "string")) {
        assert.deepEqual(forbiddenWords(txt, "shop"), [], `${locale} ${label}: ${txt}`);
        assert.deepEqual(conditionalWording(txt), [], txt); assert.deepEqual(fillerPhrases(txt), [], txt);
      }
    }
  }
});

// ── Texts ───────────────────────────────────────────────────────────────────────────────────────────────────
const NEW = Object.keys(EN).filter((k) => /^(pair[A-Z_]|exPairLink$|settle_|netInviteReady$|netInviteCancelled$|errNetInviteGone$|errNetJoinExpired$|netRefused$|netResumedOwn$|netSuspended$|net\w+(Here|Later)$)/.test(k));
const LABELS = ["pairInvite", "pairJoin", "pairInviteTitle", "pairInviteLink", "pairReadTerms", "pairFLink", "pairFCode", "pairColTerm", "pairColAnswer", "pairTerm_delayDays", "pairTerm_returns", "pairTerm_returnCostBy", "pairTerm_reprintPolicy",
  "pairTerm_artwork", "pairTerm_vat", "pairTerm_settle", "pairTerm_version", "pairFSettle", "pairAsk", "pairFControl", "pairApprove", "pairRefuse", "pairResume", "pairInvitesTitle", "pairColCreated", "pairColUntil", "pairCancelInvite",
  "pairColShop", "pairColRole", "pairColState", "pairColActive", "pairEnd", "pairState_waiting", "pairState_toApprove", "pairState_paired", "pairState_suspended", "pairState_suspendedPeer", "pairState_reconfirm", "pairState_stopped", "pairState_ended", "pairState_terms", "pairAcceptTerms", "pairTermsChangedTitle"];
const SENTENCES = ["pairIntro", "pairNeedsOneServer", "pairReconfirm_restore", "pairReconfirm_auto", "pairCancelInviteConfirm", "pairStoppedTip_workshop", "pairStoppedTip_shop", "pairEndConfirm", "pairEmpty_workshop", "pairEmpty_shop",
  "netInviteReady", "netInviteCancelled", "errNetInviteGone", "errNetJoinExpired", "netRefused", "netResumedOwn", "netSuspended", "pairWaitFacts", "pairInviteFacts",
  "netApprovedLater", "netRefusedHere", "netEndedHere", "netSuspendedHere", "netResumedHere"];

test("texts: every new key in both languages with the same {variables}; labels short without a colon, helps short, sentences short and polite, no code word, no money or legal word", () => {
  assert.ok(NEW.length >= 70, `${NEW.length} keys`);
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of NEW) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
    assert.ok(l.pairControlHelp.length <= 60, `${lang} help`);
    for (const k of SENTENCES) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    for (const k of NEW) {
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}: no exclamation mark`);
      assert.ok(!/[€$£]|\b\d+\s?%|commission|price|prix|tarif|margin|marge|legal|juridique|\bloi\b|\blaw\b|contract|contrat/i.test(l[k]), `${lang} ${k}: no money, no rate, no legal word`);
      assert.ok(!/\b(key|clé|signature|token|jeton|nonce)\b/i.test(l[k]), `${lang} ${k}: no technical word on screen`);
      assert.ok(!/\b(extension|plugin|fonctionnalit)/i.test(l[k]), `${lang} ${k}`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
    }
  }
  for (const k of NEW) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  assert.equal(FR.pairState_paired, "Jumelé"); assert.equal(FR.pairState_waiting, "En attente de l'autre boutique");
  assert.equal(FR.pairFControl, "Nombre donné par l'autre boutique"); assert.equal(EN.pairFControl, "Number given by the other shop"); assert.equal(FR.pairFCode, "Code de jumelage");
  assert.ok(!/ de \{name\}/.test(FR.pairWaitTitle) && !/ de \{name\}/.test(FR.pairRequestTitle), "never « de Atelier »: the name stands where any name reads well");
  assert.ok(!("netInviteMade" in EN), "the code is never in a message any more");
  // every key the screens and the actions ask for exists
  const src = withCompanions(DIR, ["pairadmin.mjs", "netadmin.mjs"]).map((f) => fs.readFileSync(new URL(f, DIR), "utf8")).join("\n");
  for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], m[1]);
  for (const m of src.matchAll(/`(pair(?:State|Role|Reconfirm|StoppedTip|Empty|TermWho)_)\$\{/g)) assert.ok(Object.keys(EN).some((k) => k.startsWith(m[1])), m[1]);
  for (const s of ["waiting", "toApprove", "paired", "terms", "suspended", "suspendedPeer", "reconfirm", "stopped", "ended"]) assert.ok(EN[`pairState_${s}`] && FR[`pairState_${s}`], s);
  for (const h of ["restore", "auto"]) assert.ok(EN[`pairReconfirm_${h}`]);
});
