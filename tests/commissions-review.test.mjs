// Commissions 1.3: the delivery e-mail may carry ONE review link (Testimonials, optional service testimonials.invite). Invented names, example.org.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { parseManifest } from "@/core/modules/manifest";

const rd = (m, f) => JSON.parse(fs.readFileSync(new URL(`../modules/${m}/${f}`, import.meta.url), "utf8"));
const cmManifest = rd("commissions", "module.json"), tmManifest = rd("testimonials", "module.json");
const fr = rd("commissions", "locales/fr.json"), en = rd("commissions", "locales/en.json");
const def = (await import("../modules/commissions/index.mjs")).default;
const data = await import("../modules/commissions/data.mjs");
const mcp = (await import("../modules/commissions/mcp.mjs")).default;
const T = (await import("../modules/testimonials/index.mjs")).default;

let n = 0;
const tctx = fakeCtx({ key: "tm", basePath: "avis", moduleId: "testimonials", locale: "fr", defaultLocale: "fr", locales: ["fr", "en"] });
const invite = { link: (args) => T.services["testimonials.invite"].link(tctx, args) };
function mk({ settings = {}, services, locale = "fr", ...rest } = {}) {
  const ctx = fakeCtx({ key: `cr${++n}`, basePath: "commandes", moduleId: "commissions", locale, defaultLocale: "fr", locales: ["fr", "en"], messages: locale === "en" ? en : fr, settings: { rateLimit: 50, ...settings }, services, siteUrl: "https://example.org", ...rest });
  ctx.api.store = memStore();
  ctx.instance.id = `id${n}`;
  ctx.can = () => true;
  return ctx;
}
const newOrder = async (ctx, over = {}) => {
  await data.writeQueue(ctx, { mode: "open", slots: 3 });
  const o = { nick: "Camille", email: "camille@example.org", mailOptIn: true, status: "in_progress", history: [], want: "Un portrait", lang: "fr", ...over };
  const row = await ctx.api.store.add("orders", data.orderData({ ...data.normOrder({ data: o }), ...o }));
  return (await data.listOrders(ctx)).find((x) => x.id === (row?.id ?? x.id));
};
const deliver = (ctx, o, notify = "on") => def.adminActions.setStatus.run(ctx, { id: o.id, status: "delivered", notify });
const mails = (ctx) => ctx.calls.mail.filter((m) => m.to !== "owner");
const reload = async (ctx, id) => (await data.listOrders(ctx)).find((x) => x.id === id);

test("manifests: the need is optional, the setting is off by default and folded, the offer is read-only, versions bumped, FR/EN parity", () => {
  assert.ok(parseManifest(cmManifest).ok && parseManifest(tmManifest).ok);
  assert.equal(cmManifest.version, "1.3.0"); assert.equal(tmManifest.version, "1.8.0");
  const need = cmManifest.requires.find((r) => r.service === "testimonials.invite");
  assert.equal(need.optional, true);
  const s = cmManifest.settings.find((x) => x.key === "reviewAsk");
  assert.deepEqual([s.type, s.default, s.rare], ["boolean", false, true]);
  assert.deepEqual(tmManifest.offers.find((o) => o.service === "testimonials.invite").readOnly, ["link"]);
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  for (const k of ["mailStatusBodyReview", "reviewAsked"]) assert.deepEqual(fr[k].match(/\{\w+\}/g)?.sort(), en[k].match(/\{\w+\}/g)?.sort(), k);
});

test("testimonials.invite: a path of the site only, language prefix when offered, nothing without a page", async () => {
  assert.deepEqual(await invite.link({ lang: "fr" }), { ok: true, path: "/avis/laisser" });
  assert.deepEqual(await invite.link({ lang: "en" }), { ok: true, path: "/en/avis/laisser" });
  assert.deepEqual(await invite.link({ lang: "../x" }), { ok: true, path: "/avis/laisser" });
  assert.deepEqual(Object.keys(T.services["testimonials.invite"]), ["link"]);
  const none = fakeCtx({ key: "t2", basePath: null, moduleId: "testimonials", defaultLocale: "fr" });
  assert.deepEqual(await T.services["testimonials.invite"].link(none, {}), { ok: false });
});

test("delivered + setting on + agreement: the SAME e-mail carries the link, once; delivered -> in progress -> delivered sends no second link", async () => {
  const ctx = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } });
  const o = await newOrder(ctx);
  const r = await deliver(ctx, o);
  assert.match(r.ok, /prévenue/); assert.match(r.ok, /avis/);
  assert.equal(mails(ctx).length, 1, "one e-mail, not two");
  assert.match(mails(ctx)[0].text, /https:\/\/example\.org\/avis\/laisser/);
  assert.match(mails(ctx)[0].text, /Livrée/);
  assert.ok((await reload(ctx, o.id)).reviewAskedAt);
  await def.adminActions.setStatus.run(ctx, { id: o.id, status: "in_progress", notify: "on" });
  ctx.calls.mail.length = 0;
  await deliver(ctx, o);
  assert.equal(mails(ctx).length, 1, "the state e-mail still goes");
  assert.ok(!/laisser/.test(mails(ctx)[0].text), "but never a second review link");
});

test("English order: English text and English path", async () => {
  const ctx = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite }, locale: "en" });
  const o = await newOrder(ctx, { lang: "en" });
  await deliver(ctx, o);
  assert.match(mails(ctx)[0].text, /hear what you think[\s\S]*https:\/\/example\.org\/en\/avis\/laisser/);
});

test("nothing extra: setting off (default), no agreement, box not ticked, other statuses, no address", async () => {
  const off = mk({ services: { "testimonials.invite": invite } });
  await deliver(off, await newOrder(off));
  assert.ok(!/laisser/.test(mails(off)[0].text));
  const on = () => mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } });
  const a = on(); await deliver(a, await newOrder(a, { mailOptIn: false })); assert.equal(mails(a).length, 0);
  const b = on(); await deliver(b, await newOrder(b), ""); assert.equal(mails(b).length, 0);
  const c = on(); const oc = await newOrder(c, { status: "new" }); await def.adminActions.setStatus.run(c, { id: oc.id, status: "accepted", notify: "on" });
  assert.ok(!/laisser/.test(mails(c)[0].text)); assert.ok(!(await reload(c, oc.id)).reviewAskedAt);
  const d = on(); await deliver(d, await newOrder(d, { email: "" })); assert.equal(mails(d).length, 0);
});

test("Testimonials absent, silent or broken: the normal state e-mail, no link, no flag", async () => {
  for (const services of [undefined, { "testimonials.invite": { link: () => { throw new Error("down"); } } }, { "testimonials.invite": { link: () => ({ ok: false }) } }, { "testimonials.invite": { link: () => ({ ok: true, path: "https://evil.example/x" }) } }]) {
    const ctx = mk({ settings: { reviewAsk: true }, services });
    const o = await newOrder(ctx);
    await deliver(ctx, o);
    assert.equal(mails(ctx).length, 1);
    assert.ok(!/laisser|evil/.test(mails(ctx)[0].text) && /Livrée/.test(mails(ctx)[0].text));
    assert.ok(!(await reload(ctx, o.id)).reviewAskedAt);
  }
});

test("a failed send keeps no flag (a later attempt is possible, never a double); the daily limit per address also covers the invitation", async () => {
  const bad = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite }, mailResult: { ok: false, reason: "failed" } });
  const o = await newOrder(bad);
  const r = await deliver(bad, o);
  assert.ok(!/avis/.test(r.ok) || !/ajouté/.test(r.ok));
  assert.ok(!(await reload(bad, o.id)).reviewAskedAt);
  const lim = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } });
  const ol = await newOrder(lim);
  for (let i = 0; i < 4; i++) await def.adminActions.setStatus.run(lim, { id: ol.id, status: i % 2 ? "in_progress" : "accepted", notify: "on" });
  ctx2: {
    const before = lim.calls.mail.length;
    const r2 = await deliver(lim, ol);
    assert.equal(lim.calls.mail.length, before, "limit reached: no e-mail, hence no invitation");
    assert.ok(!(await reload(lim, ol.id)).reviewAskedAt); assert.ok(r2.ok);
  }
});

test("assistant tool: same guard; the answer holds no address or text", async () => {
  const ctx = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } });
  const o = await newOrder(ctx);
  const r = await mcp.commission_set_status(ctx, { id: o.id, status: "delivered", notify: true });
  assert.deepEqual(Object.keys(r).sort(), ["emailed", "id", "status"]);
  assert.match(mails(ctx)[0].text, /laisser/);
  assert.ok((await reload(ctx, o.id)).reviewAskedAt);
  await mcp.commission_set_status(ctx, { id: o.id, status: "in_progress" });
  ctx.calls.mail.length = 0;
  await mcp.commission_set_status(ctx, { id: o.id, status: "delivered", notify: true });
  assert.ok(!/laisser/.test(mails(ctx)[0].text));
});

test("admin: a 'Review' row only once asked; the install line only while the setting is on and Testimonials is missing; no address or log in what is said", async () => {
  const ctx = mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } });
  const o = await newOrder(ctx);
  const rowsOf = async () => JSON.stringify(await def.adminPanel(ctx, { query: { order: o.id } }));
  assert.ok(!/Demandé le/.test(await rowsOf()));
  await deliver(ctx, o);
  assert.match(await rowsOf(), /Demandé le/);
  const missing = mk({ settings: { reviewAsk: true } });
  missing.api.services.providers = async () => [];
  assert.ok((await def.adminPanel(missing, {})).some((b) => b.type === "suggestInstall" && b.service === "testimonials.invite"));
  const there = mk({ settings: { reviewAsk: true } });
  there.api.services.providers = async () => [{ instance: "t" }];
  assert.ok(!(await def.adminPanel(there, {})).some((b) => b.type === "suggestInstall"));
  const off = mk({}); off.api.services.providers = async () => [];
  assert.ok(!(await def.adminPanel(off, {})).some((b) => b.type === "suggestInstall"));
  const said = JSON.stringify(await deliver(mk({ settings: { reviewAsk: true }, services: { "testimonials.invite": invite } }), await newOrder(ctx)).catch?.(() => "") ?? "");
  assert.ok(!/camille@|Camille/.test(said));
});
