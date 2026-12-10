// SumUp payments (beta, trial only): offers the service "payment.provider". Knows no shop by name: when SumUp calls the notification address,
// the module only passes SumUp's own checkout reference to whoever offers "payment.consumer" (optional), which then asks back for the real state.
const v = new URL(import.meta.url).search;
const S = await import(`./service.mjs${v}`);
const L = await import(`./lib.mjs${v}`);
const A = await import(`./admin.mjs${v}`);

const text = (body, status) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
const empty = (status) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export default {
  routes: {
    /**
     * The address SumUp calls (POST, JSON `{ "event_type": "CHECKOUT_STATUS_CHANGED", "id": "<checkout>" }`). SumUp documents: no signature, an answer 2xx with an empty body,
     * retries after 1 minute, 5 minutes, 20 minutes and 2 hours. The body carries no state, so a forged call can never mark anything paid: the shop reads the real state back.
     * We answer 503 only when that state could not be read, so that SumUp tries again later.
     */
    async webhook(request, ctx) {
      if (request.method !== "POST") return text("Method not allowed", 405);
      const raw = await request.text();
      if (raw.length > 4000) return text("Too large", 413);
      let body = null;
      try { body = JSON.parse(raw); } catch { /* not JSON */ }
      if (!body || typeof body !== "object") return text("Bad request", 400);
      const id = L.checkoutId(body.id);
      if (!id) return text("Bad request", 400);
      if (body.event_type !== undefined && body.event_type !== "CHECKOUT_STATUS_CHANGED") return empty(200);   // UNVERIFIED: no other event type is documented; anything else is acknowledged and ignored
      const r = await ctx.api.services.call("payment.consumer", "notify", { providerRef: id });
      if (r.ok) return empty(200);
      if (r.reason === "unavailable" || r.reason === "no_method") return empty(200);   // no shop installed: nothing to do, and no reason for SumUp to retry
      return text("Try again later", 503);
    },
  },
  services: {
    "payment.provider": {
      describe: (ctx) => S.describe(ctx),
      createCheckout: (ctx, args) => S.createCheckout(ctx, args),
      getStatus: (ctx, args) => S.getStatus(ctx, args),
      refund: (ctx, args) => S.refund(ctx, args),
    },
  },
  adminPanel: A.adminPanel,
  adminActions: A.adminActions,
};
