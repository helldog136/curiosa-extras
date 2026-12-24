// Test world of the shop's optional directory (modules/shop/feedir.mjs, feelines.mjs): a fake shop context, a fake directory that signs a rule and introductions, two kinds of pairing.
// Every name and figure is INVENTED and visibly arbitrary (see tests/shop-fees.test.mjs): no real rule, no real person, no real site.
import { fakeCtx } from "./fakeCtx.mjs";
import fs from "node:fs";

const Net = await import("../../modules/shop/net.mjs");
export const P = await import("../../modules/shop/feepolicy.mjs");
export const Dir = await import("../../modules/shop/feedir.mjs");
export const Lines = await import("../../modules/shop/feelines.mjs");
export const Store = await import("../../modules/shop/feestore.mjs");
export const Pair = await import("../../modules/shop/pairing.mjs");
export const NP = await import("../../modules/shop/netprice.mjs");
export { Net };

export const DAY = 24 * 3_600_000;
export const at = (iso) => Date.parse(iso);
export const T0 = at("2031-01-01T00:00:00Z");
export const DIRECTORY = "https://annuaire.example.test";
export const BASE = { rateBp: 4321, thresholdCents: 98765, currency: "EUR", tz: "Europe/Brussels" };
export const manifest = JSON.parse(fs.readFileSync(new URL("../../modules/shop/module.json", import.meta.url), "utf8"));
const EN = JSON.parse(fs.readFileSync(new URL("../../modules/shop/locales/en.json", import.meta.url), "utf8"));

/** A fake directory: keys, the chain of rules it serves, a switch for failures. */
export function fakeDirectory({ versions = 1 } = {}) {
  const keys = Net.generateKeyPair();
  const docs = [];
  const add = (over = {}, issuedAt = T0 + docs.length * DAY) => {
    const d = { version: docs.length + 1, issuedAt, previous: docs.length ? P.fingerprintOf(docs[docs.length - 1]) : null, base: { ...BASE, ...(over.base ?? {}) }, periods: over.periods ?? [], notice: over.notice ?? "" };
    docs.push(d);
    return d;
  };
  for (let i = 0; i < versions; i++) add();
  const dir = {
    keys, docs, add, down: false, calls: [], served: null,
    signed: () => docs.map((d) => P.signPolicy(d, keys.privateKey)),
    transport: Net.generateKeyPair(), intros: [], binds: [],
    /** The link that a person is given to join: the address and the fingerprint of the two keys. */
    link: () => `${DIRECTORY}/dir/v1#${Net.digestOf({ transportKey: dir.transport.publicKey, policyKey: keys.publicKey })}`,
    async request(req) {
      dir.calls.push({ url: req.url, method: req.method ?? "GET", body: req.body });
      if (dir.down) return { ok: false, error: "unreachable" };
      const u = new URL(req.url);
      if (u.pathname === "/dir/v1/info") return { ok: true, status: 202, json: { supported: [1], transportKey: dir.transport.publicKey, policyKey: keys.publicKey } };
      if (u.pathname === "/dir/v1/policy") { const after = Number(u.searchParams.get("after")); const list = (dir.served ?? dir.signed()).filter((s) => s.doc.version > after); return { ok: true, status: 202, json: { latest: docs.length, docs: list.map((s) => ({ body: s.doc, digest: P.fingerprintOf(s.doc), sig: s.sig })) } }; }
      if (u.pathname === "/dir/v1/declare") return { ok: true, status: 202, json: { month: req.body?.statement?.month, rev: 1, state: "waiting" } };
      if (u.pathname === "/dir/v1/intro.check") { const f = dir.intros.find((i) => i.client === req.body.body.client); return { ok: true, status: 202, json: f ? { found: true, intro: f.intro } : { found: false } }; }
      if (u.pathname === "/dir/v1/intro.bind") { dir.binds.push(req.body); return { ok: true, status: 202, json: { boundAt: 1, bothSides: false } }; }
      return { ok: true, status: 404, json: {} };
    },
  };
  return dir;
}

let n = 0;
/** A shop context wired to a fake directory. `directory: null` = no directory involved. */
export function shop(dir, { id = "boutique-lune" } = {}) {
  const key = `fee${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", settings: { singleServer: true }, siteUrl: "https://boutique.example.test", permissions: manifest.permissions, logEvents: manifest.logEvents, messages: EN, net: { request: (r) => (dir ? dir.request(r) : Promise.reject(new Error("no directory: no call expected"))), health: async () => [], budgetMs: () => null } });
  return { ctx, id };
}
export async function registered(dir, opts) {
  const w = shop(dir, opts);
  const r = await Dir.register(w.ctx, { url: DIRECTORY, key: dir.keys.publicKey, transportKey: dir.transport.publicKey, id: w.id }, at("2031-01-02T10:00:00Z"));
  if (!r.ok) throw new Error(`register failed: ${r.reason}`);
  return w;
}

const PID = (c) => c.repeat(16);
export const WORKSHOP_PAIRING = PID("w"), SHOP_PAIRING = PID("s");
export const ids = { workshopDir: "atelier-etoile", shopDir: "boutique-lune", workshopUrl: "https://atelier.example.test", shopUrl: "https://boutique.example.test" };
/** A signed introduction between the invented workshop and shop. */
export function intro(dir, over = {}) {
  return Dir.signIntro({ introId: "intro-0000000000001", workshop: { id: ids.workshopDir, url: ids.workshopUrl }, reseller: { id: ids.shopDir, url: ids.shopUrl }, issuedAt: at("2031-01-02T00:00:00Z"), expiresAt: at("2031-01-30T00:00:00Z"), ...over }, dir.transport.privateKey);
}
/** A pairing record as the shop keeps it, on the side `role` ("client": the shop that sells; "supplier": the workshop). */
export async function pairingOf(ctx, role, { id, createdAt = at("2031-01-10T10:00:00Z"), peerUrl } = {}) {
  const pid = id ?? (role === "supplier" ? WORKSHOP_PAIRING : SHOP_PAIRING);
  const data = { id: pid, role, peerId: PID("p"), peerUrl: peerUrl ?? `${role === "supplier" ? ids.shopUrl : ids.workshopUrl}/m/x1`, peerName: "Camille", state: "paired", createdAt };
  await ctx.api.store.add("pairings", data, { key: pid });
  return data;
}
export function quote(role, over = {}) {
  return { quoteId: "quote-00000000001", client: SHOP_PAIRING, workshop: WORKSHOP_PAIRING, productId: "prod1", variantId: "var1", unitCents: 3333, currency: "EUR", shipFrom: "", shipCents: { home: 500, europe: 800, world: null }, vatStatus: "notCharged", termsVersion: 1, issuedAt: T0, validUntil: T0 + 30 * DAY, ...over };
}
/** A network order of one side, shipped at `shipped` (an ISO instant). Customer details are given on purpose so the tests can look for them in what is kept. */
export function netOrder(role, { id = "netorder-0000001", shipped = "2031-01-15T10:00:00Z", state = "shipped", qty = 2, unitCents = 3333, quoteId = "quote-00000000001" } = {}) {
  const q = quote(role, { unitCents, quoteId });
  return { id, role: role === "workshop" ? "workshop" : "client", pairing: role === "workshop" ? WORKSHOP_PAIRING : SHOP_PAIRING, productId: q.productId, variantId: q.variantId, quoteId: q.quoteId, quote: q, qty, state,
    delivery: { name: "Camille Dupont-Exemple", address: "1 rue de l'Exemple, 1000 Bruxelles", country: "BE" }, stamps: { requested: at(shipped) - DAY, shipped: at(shipped) } };
}
/** Seed the digest the workshop kept when it issued the quote (settlement.frozenQuote reads it). */
export async function keepQuote(ctx, order) {
  await ctx.api.store.add("netQuotes", { pairing: order.pairing, digest: Net.digestOf(NP.quoteBody(order.quote)) }, { key: order.quote.quoteId });
}
