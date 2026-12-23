// Shop (EXPERIMENTAL prototype, not for release): catalogue, stock by reservations, cart with a 5-minute timer, manual orders.
// Read in this order: lib → stock → data → cart → orders → routes → public → admin. See docs/ideas/BOUTIQUE.md.
const v = new URL(import.meta.url).search;
const L = await import(`./lib.mjs${v}`);
const S = await import(`./stock.mjs${v}`);
const C = await import(`./cart.mjs${v}`);
const O = await import(`./orders.mjs${v}`);
const P = await import(`./public.mjs${v}`);
const R = (await import(`./routes.mjs${v}`)).default;
const A = await import(`./admin.mjs${v}`);
const Pay = await import(`./payments.mjs${v}`);
const Mail = await import(`./mail.mjs${v}`);
const Ret = await import(`./retention.mjs${v}`);
const X = await import(`./export.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);
const Pairing = await import(`./pairing.mjs${v}`);
const PairAdmin = await import(`./pairadmin.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);
const Desk = await import(`./desk.mjs${v}`);
const Settle = await import(`./settlement.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);
const Fees = await import(`./feelines.mjs${v}`);   // the optional directory: lines and statements (does nothing while no directory is configured)
const Network = await import(`./network.mjs${v}`);   // the contract shop.network v1, offered to the module shop-custom-items only (T-088 T2b)
const Workshop = await import(`./workshop.mjs${v}`);   // the workshop's dashboard counts, through the switch (contract shop.workshop, T-088 T2)

/** Housekeeping, safe to replay: dead carts, old dead reservations, orders whose hold ended, ended uses of discount codes. */
export async function cleanup(ctx, now = Date.now()) {
  const out = { carts: await C.sweepCarts(ctx, now), reservations: await S.purgeDead(ctx, now), expiredOrders: await O.expireOrders(ctx, now), mailLog: await Mail.purge(ctx, now) };
  await Promo.purge(ctx, now);   // ended uses of discount codes and quiet counters of failed tries (after the orders: an expired order releases its use first)
  await Pairing.cleanupNetwork(ctx, now);   // the shop network: expired nonces and ids, old invites, unfinished requests, approvals to send again
  await Fees.tick(ctx, now).catch(() => {});   // the optional directory: one local read and nothing else while none is configured
  return out;
}

export default {
  page: P.page,
  routes: R,
  adminPanel: A.adminPanel,
  adminActions: A.adminActions,
  adminBadge: A.adminBadge,
  adminDownloads: X.adminDownloads,
  dashboard: { tasks: { pairings: (ctx) => PairAdmin.taskCount(ctx), "workshop-price": async (ctx) => (await Cat.priceChangedCount(ctx)) + (await ND.toReviewCount(ctx)), "net-accept": (ctx) => Workshop.count(ctx, "toMake"), "net-designs": (ctx) => Workshop.count(ctx, "toValidate"), "net-refund": (ctx) => NO.toRefundCount(ctx), "desk-waiting": (ctx) => Desk.waitingCount(ctx) } },   // requests to approve and pairings to confirm again (right network.pair); workshop products to check: paused because a workshop's price went up, or a design the workshop sent back (right manage); network orders to make: an order to accept or to ship, and designs to validate (network.orders); money to give back after a workshop refused (setup). The core allows six tasks.
  services: { "payment.consumer": { notify: (ctx, args) => Pay.consumer.notify(ctx, args) }, "shop.settlement.consumer": { check: (ctx, args) => Settle.consumer.check(ctx, args), notify: (ctx, args) => Settle.consumer.notify(ctx, args) }, "shop.network": Network.service },
  tasks: { cleanup: { everyMinutes: 5, run: (ctx) => cleanup(ctx) }, payments: { everyMinutes: 5, run: async (ctx) => { await Pay.pollOpenPayments(ctx); await Pay.pollOtherAttempts(ctx); } }, retention: { everyMinutes: 60, run: (ctx) => Ret.runRetention(ctx) }, mail: { everyMinutes: 2, run: (ctx) => Mail.flush(ctx) }, netQuotes: { everyMinutes: 360, run: (ctx) => Cat.refreshQuotes(ctx) }, netOrders: { everyMinutes: 2, run: async (ctx) => { await NO.flush(ctx); await Settle.sync(ctx); } }, desk: { everyMinutes: 2, run: (ctx) => Desk.flush(ctx) }, deskRetention: { everyMinutes: 60, run: (ctx) => Desk.runRetention(ctx) } },   // quotes of products made by a workshop that end soon; the outbox of the network orders
  hooks: { async onInstanceDelete(ctx) { L.forgetInstance(ctx.instance.key); } },
};
