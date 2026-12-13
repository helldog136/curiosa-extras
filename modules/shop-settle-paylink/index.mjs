// Payment link between shops (beta, TEST MODE ONLY): offers the service "shop.settlement" (contract v1, modules/shop/README.md), mode "paylink". Knows no shop and
// no payment module by name: it is called by whichever module requires "shop.settlement", it asks whichever module offers "payment.provider" for a payment page,
// and it tells back through "shop.settlement.consumer" (optional). It never reads, asks for or keeps a key. See README.md for the limits.
const v = new URL(import.meta.url).search;
const S = await import(`./service.mjs${v}`);
const A = await import(`./admin.mjs${v}`);

export default {
  routes: {
    /**
     * Where the payment module sends the person back after paying. It says that the payment is being checked and CHANGES NOTHING: whatever the address carries
     * (a state, a ref), a payment is paid only once the payment module says so when it is asked (service.mjs reread).
     */
    async back(request, ctx) {
      if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { "content-type": "text/plain; charset=utf-8" } });
      return new Response(ctx.t("backText"), { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
    },
  },
  services: {
    "shop.settlement": {
      describe: (ctx) => S.describe(ctx),
      open: (ctx, args) => S.open(ctx, args),
      status: (ctx, args) => S.status(ctx, args),
      onEvent: (ctx, args) => S.onEvent(ctx, args),
      cancel: (ctx, args) => S.cancel(ctx, args),
    },
  },
  tasks: { watch: { everyMinutes: 2, run: (ctx) => S.watch(ctx) } },   // kill switches cut open links; payments read back; unpaid links end after their delay
  adminPanel: A.adminPanel,
  adminActions: A.adminActions,
};
