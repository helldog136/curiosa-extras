// Statements between shops (beta): offers the service "shop.settlement" (contract v1, modules/shop/README.md), mode "invoice". Knows no shop by name: it is called
// by whichever module requires the service, and it tells back through "shop.settlement.consumer" (optional) when a person marks an order as paid.
// No money moves through any site. See README.md for the limits.
const v = new URL(import.meta.url).search;
const S = await import(`./service.mjs${v}`);
const A = await import(`./admin.mjs${v}`);

export default {
  services: {
    "shop.settlement": {
      describe: () => S.describe(),
      open: (ctx, args) => S.open(ctx, args),
      status: (ctx, args) => S.status(ctx, args),
      onEvent: (ctx, args) => S.onEvent(ctx, args),
      cancel: (ctx, args) => S.cancel(ctx, args),
    },
  },
  tasks: { statements: { everyMinutes: 60, run: (ctx) => S.issueDue(ctx) } },   // the statement of the month before, on the first pass of a month
  adminPanel: A.adminPanel,
  adminActions: A.adminActions,
  adminDownloads: A.adminDownloads,
};
