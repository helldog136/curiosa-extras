// Test helper for the shop: puts a fake shop context in the "set up" state (the seller's details are written, one payment module counts as ready), so that the public pages and routes are open.
// The answer "a payment module is ready" is kept for a few seconds by the shop (modules/shop/state.mjs); here it is written into that same memory, so the manual flow of the older tests is unchanged.
// Synchronous on purpose: `ctx.api.store` must already be the in-memory store (`memStore()`).
export const SELLER = { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels, Belgium", email: "contact@example.org" };
const MEMO = Symbol.for("curiosa.shop.paymentReady");
export function openShop(ctx, { seller = true, payment = true } = {}) {
  if (seller) ctx.api.store.seed([{ collection: "config", key: "seller", data: SELLER }]);
  const memo = (globalThis[MEMO] ??= new Map());
  if (payment) memo.set(ctx.instance.key, { at: Date.now() + 3_600_000, providers: [{ id: "p-fake", name: "Fake", mode: "test" }] });
  else memo.delete(ctx.instance.key);
  return ctx;
}
