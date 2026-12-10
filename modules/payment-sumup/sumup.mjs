// SumUp payments (beta, trial only): the calls to SumUp, through the core's network client (timeouts, pauses on "too many requests", no retry of a POST).
// Shapes follow SumUp's own developer pages, read on 2026-12-10 (developer.sumup.com: create checkout, get checkout, process checkout, webhooks, payment methods).
// Whatever those pages do not state is marked UNVERIFIED and must never break the flow. The access code never appears in a log, an error or an answer: it is only put in the Authorization header.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { KEY_NAME, MERCHANT_NAME } = await import(`./lib.mjs${v}`);

const BASE = "https://api.sumup.com";
/** The sealed codes, or "" (nothing stored, or sealed by another server: both mean "not configured"). */
export const keyOf = async (ctx) => String((await ctx.api.secrets.get(KEY_NAME)) ?? "").trim();
export const merchantOf = async (ctx) => String((await ctx.api.secrets.get(MERCHANT_NAME)) ?? "").trim();

/** → { ok: true, status, json } | { ok: false, reason: "unavailable" | "rejected_key" | "not_found" | "rejected" | "duplicate" | "busy" | "not_ready", status? } */
async function call(ctx, method, path, body) {
  const key = await keyOf(ctx);
  if (!key) return { ok: false, reason: "not_ready" };
  const r = await ctx.api.net.request({ url: `${BASE}${path}`, method, headers: { authorization: `Bearer ${key}`, accept: "application/json" }, body, timeoutMs: 15_000, priority: "interactive" });
  if (!r.ok) return { ok: false, reason: r.error === "rate" || r.error === "busy" ? "busy" : "unavailable" };
  if (r.status >= 200 && r.status < 300 && r.json && typeof r.json === "object") return { ok: true, status: r.status, json: r.json };
  if (r.status === 401 || r.status === 403) return { ok: false, reason: "rejected_key", status: r.status };
  if (r.status === 404) return { ok: false, reason: "not_found", status: 404 };
  if (r.status === 409) return { ok: false, reason: "duplicate", status: 409 };       // DUPLICATED_CHECKOUT: the same checkout_reference was used before (create checkout page)
  if (r.status === 429) return { ok: false, reason: "busy", status: 429 };
  if (r.status === 422 || r.status === 400) return { ok: false, reason: "rejected", status: r.status };
  return { ok: false, reason: "unavailable", status: r.status };
}
export const createCheckout = (ctx, body) => call(ctx, "POST", "/v0.1/checkouts", body);
export const getCheckout = (ctx, id) => call(ctx, "GET", `/v0.1/checkouts/${encodeURIComponent(id)}`);
/** UNVERIFIED: the filter `checkout_reference` on the list of checkouts, and the shape of its answer (an array). Used only to find a checkout that already exists after a 409. */
export const findByReference = (ctx, ref) => call(ctx, "GET", `/v0.1/checkouts?checkout_reference=${encodeURIComponent(ref)}`);
/** Process checkout (alternative payment method). Documented: `payment_type`, `personal_details` (first name, last name, country), answer 202 with `next_step`. UNVERIFIED: that it works on a hosted checkout. */
export const processCheckout = (ctx, id, body) => call(ctx, "PUT", `/v0.1/checkouts/${encodeURIComponent(id)}`, body);

/**
 * SumUp's checkout statuses → the six the shop knows. Documented: PENDING, PAID, FAILED, EXPIRED. UNVERIFIED: whether there are others (a search summary listed three).
 * An unknown status is read as "open": the order stays unpaid and is read again later, never marked paid or failed on a guess. `canceled` and `pending` have no documented equivalent.
 */
export const STATE = { PENDING: "open", PAID: "paid", FAILED: "failed", EXPIRED: "expired" };
export const stateOf = (status) => STATE[String(status ?? "").toUpperCase()] ?? "open";
