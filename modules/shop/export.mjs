// Shop (not published): the data of one customer, for a request to see their data. A file for the administration only (the right to see customers' contact details),
// served by the core to a signed-in person: never by a public route. It holds only what this shop stores about that customer's orders: nothing from other customers.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, HOUR, limited, idOk } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const R = await import(`./refunds.mjs${v}`);

const safe = (o) => ({
  number: o.number, date: o.at instanceof Date ? o.at.toISOString() : String(o.at ?? ""), state: o.state, currency: o.currency, total: o.total, includedTax: o.includedTax ?? 0,
  lines: o.lines.map((l) => ({ title: l.title, option: l.label, quantity: l.qty, unit: l.unit, sum: l.sum, ...(l.custom?.text ? { customText: { label: String(l.custom.label ?? ""), text: String(l.custom.text) } } : {}) })),   // the customer's own text: part of their order
  shipping: o.shipping ? { pickup: o.shipping.pickup, country: o.shipping.country, price: o.shipping.price } : null,
  name: o.customer?.name ?? "", ...(o.customer?.firstName || o.customer?.lastName ? { firstName: o.customer.firstName ?? "", lastName: o.customer.lastName ?? "" } : {}), email: o.customer?.email ?? "", address: o.customer?.address ?? "", trackingNumber: o.tracking ?? "",
  termsAccepted: o.terms ? { version: o.terms.id, at: o.terms.at } : null,
  refunds: R.refundsOf(o).map((r) => ({ amount: r.amount, at: r.at, reason: r.reason })),
  personalDataErased: o.erased?.at ?? null,
});

/** All the orders placed with the same e-mail address as order `id`, as plain data. An order whose details were erased cannot be matched any more: only itself is returned. */
export async function customerData(ctx, id) {
  const first = await D.getOrder(ctx, id);
  if (!first) return null;
  const email = String(first.customer?.email ?? "").toLowerCase();
  const found = [first];
  if (email) await D.eachOrder(ctx, (o) => { if (o.id !== first.id && String(o.customer?.email ?? "").toLowerCase() === email) found.push(o); });
  return { exportedAt: new Date().toISOString(), orders: found.sort((a, b) => a.at - b.at).map(safe) };
}

export const adminDownloads = {
  customerData: {
    right: "email.view",
    contentType: "application/json",
    filename: () => "customer-data",
    async *generate(ctx, params) {
      const id = String(params?.id ?? "");
      if (!idOk(id)) { yield JSON.stringify({ error: "unknown order" }); return; }
      if (limited(`export|${ctx.instance.key}`, LIMITS.exportsPerHour, HOUR)) { yield JSON.stringify({ error: "too many exports, try again in an hour" }); return; }
      const data = await customerData(ctx, id);
      yield JSON.stringify(data ?? { error: "unknown order" }, null, 2);
    },
  },
};
