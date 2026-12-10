// Test helper for the shop: puts a fake shop context in the "set up" state (the seller's details are written, both legal pages are published, one payment module counts as ready
// and is the one the seller chose), so that the public pages and routes are open. `choose`: the id of the payment module the seller chose (null: none chosen).
// The answer "a payment module is ready" is kept for a few seconds by the shop (modules/shop/state.mjs); here it is written into that same memory, so the manual flow of the older tests is unchanged.
// Synchronous on purpose: `ctx.api.store` must already be the in-memory store (`memStore()`).
export const SELLER = { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels, Belgium", email: "contact@example.org", sellerKind: "person", vatStatus: "franchise", vatNumber: "", legalForm: "", companyNumber: "", mediation: "", privacyUrl: "" };
/** The two published pages of a set-up shop (invented texts); an order placed through the checkout must carry TERMS_ID. */
export const NOTICE_ID = "notice-1-00000001", TERMS_ID = "terms-1-00000001";
const TEXTS = { en: "## Who sells\n\nAtelier Lune Douce.", fr: "## Qui vend\n\nAtelier Lune Douce." };
export const LEGAL_SEED = [
  { collection: "legalVersions", key: NOTICE_ID, data: { doc: "notice", id: NOTICE_ID, at: "2026-12-01T10:00:00.000Z", texts: TEXTS, basis: "seed" } },
  { collection: "legalVersions", key: TERMS_ID, data: { doc: "terms", id: TERMS_ID, at: "2026-12-01T10:00:00.000Z", texts: TEXTS, basis: "seed" } },
  { collection: "config", key: "legal", data: { notice: { id: NOTICE_ID, at: "2026-12-01T10:00:00.000Z" }, terms: { id: TERMS_ID, at: "2026-12-01T10:00:00.000Z" }, seq: { notice: 1, terms: 1 } } },
];
const MEMO = Symbol.for("curiosa.shop.paymentReady");
export const FAKE_PROVIDER = "id-fake";   // the id the core's test context gives a provider whose instance is "fake"
export function openShop(ctx, { seller = true, payment = true, legal = true, choose = payment ? FAKE_PROVIDER : null } = {}) {
  if (seller) ctx.api.store.seed([{ collection: "config", key: "seller", data: SELLER }]);
  if (legal && ctx.api.store.dump("legalVersions").length === 0) ctx.api.store.seed(LEGAL_SEED);   // once per store: two contexts on one store share the pages
  const memo = (globalThis[MEMO] ??= new Map());
  if (payment) memo.set(ctx.instance.key, { at: Date.now() + 3_600_000, providers: [{ id: FAKE_PROVIDER, name: "Fake", mode: "test" }] });
  else memo.delete(ctx.instance.key);
  if (choose && !ctx.api.store.dump("config").some((r) => r.key === "payment")) ctx.api.store.seed([{ collection: "config", key: "payment", data: { providerId: choose, at: 0 } }]);
  return ctx;
}
