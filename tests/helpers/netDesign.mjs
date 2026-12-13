// Test helper for the shop network (T-084 D1): the DESIGN of a product made by a workshop, negotiated through the modules' own actions before « Put on sale ».
// `S` is the workshop, `C` the shop that sells: { ctx } each, linked by a fake `ctx.api.net` (see netWorld.mjs) that serves the visual of `C`.
import assert from "node:assert/strict";

export const NO = await import("../../modules/shop/netorder.mjs");
export const ND = await import("../../modules/shop/netdesign.mjs");
const D = await import("../../modules/shop/data.mjs");
const def = (await import("../../modules/shop/index.mjs")).default;
const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);

/** Every outbox of both shops, twice (an answer may queue a message). */
export async function flushBoth(S, C) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(C.ctx); await NO.flush(S.ctx); await NO.settle(); } }
/** The design of a product of the shop that sells. */
export const shopDesign = async (C, productId) => ND.designOf(C.ctx, await D.getProduct(C.ctx, productId));
/** The workshop's copy of a design. */
export const workshopDesign = async (S, id) => (await ND.listDesigns(S.ctx)).find((d) => d.role === "workshop" && d.id === id) ?? null;
/** « Send the design to the workshop » (the shop that sells), delivered. → the workshop's copy */
export async function submitted(S, C, productId, { note = "Logo centred on the front" } = {}) {
  const r = await run(C, "designSubmit", { id: productId, note });
  assert.ok(r.ok, `submit: ${JSON.stringify(r)}`);
  await flushBoth(S, C);
  const cd = await shopDesign(C, productId);
  const sd = await workshopDesign(S, cd.id);
  assert.equal(sd?.state, "pending", "the workshop received the design");
  return sd;
}
/** The workshop answers (`result` and, for a change or a refusal, a reason and an idea), delivered. → the shop's design */
export async function answered(S, C, productId, values) {
  const cd = await shopDesign(C, productId);
  const sd = await workshopDesign(S, cd.id);
  const a = await run(S, "designAnswer", { id: sd._row, ...values });
  assert.ok(a.ok, `answer: ${JSON.stringify(a)}`);
  await flushBoth(S, C);
  return ND.getShopDesign(C.ctx, cd.id);
}
/** The whole negotiation in one step: sent, then validated by the workshop. → the shop's design */
export async function designValidated(S, C, productId, opts) {
  await submitted(S, C, productId, opts);
  const d = await answered(S, C, productId, { result: "validated" });
  assert.equal(d.state, "validated", "the shop that sells reads « validated »");
  return d;
}
/**
 * A fixture for tests that do not walk the negotiation (the floor, the quotes): the design of a product of the shop that sells, marked VALIDATED in its own store,
 * as the negotiation leaves it there. The workshop keeps no copy: an order of such a product is refused there (« design »). → the shop's design
 */
export async function seedValidated(C, productId) {
  const d = await ND.ensureDesign(C.ctx, productId);
  const look = ND.lookOf(await D.getProduct(C.ctx, productId), d.placement);
  assert.ok(look, "the product has a visual and a print zone");
  await C.ctx.api.store.update(d._row, { ...Object.fromEntries(Object.entries(d).filter(([k]) => k !== "_row")), state: "validated", version: 1, key: look.key, validatedKey: look.key, zone: look.zone });
  const row = await C.ctx.api.store.get(productId);
  await C.ctx.api.store.update(productId, { ...row.data, net: { ...row.data.net, design: { id: d.id, key: look.key } } });
  return ND.getShopDesign(C.ctx, d.id);
}
