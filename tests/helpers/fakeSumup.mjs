// A fake SumUp, built from what SumUp's developer pages state (read on 2026-12-10, developer.sumup.com: create checkout, get checkout, process checkout, webhooks):
//   base https://api.sumup.com · Bearer key · create: POST /v0.1/checkouts with checkout_reference (64 at most), amount (a number in the major unit), currency, merchant_code,
//   optional description, return_url, redirect_url, hosted_checkout { enabled } · answer carries id, status, hosted_checkout_url, transactions · the same checkout_reference twice gives 409 DUPLICATED_CHECKOUT ·
//   statuses PENDING, PAID, FAILED, EXPIRED · process: PUT /v0.1/checkouts/{id} with payment_type and personal_details, answers 202 with next_step · the webhook is a POST with
//   { event_type: "CHECKOUT_STATUS_CHANGED", id }, no signature, a 2xx answer with an empty body is expected, retries after 1 min, 5 min, 20 min, 2 h.
// ASSUMED, not stated in what was read: the text of the 401 answer, the list-by-reference filter and its array answer, the `timestamp` of a transaction, `valid_until`. Invented data only.
import crypto from "node:crypto";

export const FAKE_KEY = "demo-access-" + "Ab3dE5gH7jK9mN1pQ3sT5vX7zB9dF";
export const FAKE_MERCHANT = "MCAMILLE1";
export function fakeSumup({ keys = [FAKE_KEY], merchant = FAKE_MERCHANT } = {}) {
  const checkouts = new Map(), calls = [];
  const flags = { down: false, rateLimited: false, noList: false, processStatus: 202, nextStep: "get", hostedUrl: true };
  const err = (status, json) => ({ status, json, headers: { "content-type": "application/json" } });
  const ok = (status, json) => ({ status, json, headers: { "content-type": "application/json" } });
  const view = (c) => ({ id: c.id, checkout_reference: c.checkout_reference, amount: c.amount, currency: c.currency, merchant_code: c.merchant_code, description: c.description, status: c.status, date: c.date,
    ...(c.return_url ? { return_url: c.return_url } : {}), ...(c.redirect_url ? { redirect_url: c.redirect_url } : {}), ...(flags.hostedUrl ? { hosted_checkout_url: `https://checkout.sumup.com/pay/${c.id}` } : {}), valid_until: c.valid_until, transactions: c.transactions });
  const body = (init) => { try { return JSON.parse(init?.body ?? "{}"); } catch { return {}; } };
  const header = (init, name) => { const h = init?.headers; return h instanceof Headers ? h.get(name) : h?.[name] ?? h?.[name.toLowerCase()] ?? null; };

  async function handle(url, init) {
    const u = new URL(url), method = (init?.method ?? "GET").toUpperCase(), path = u.pathname;
    calls.push({ method, path, search: u.search, body: init?.body ? body(init) : null, auth: header(init, "authorization"), url: String(url) });
    if (flags.down) throw new TypeError("fetch failed");
    if (flags.rateLimited) return { status: 429, text: "", headers: { "retry-after": "60" } };
    const key = /^Bearer (.+)$/.exec(header(init, "authorization") ?? "")?.[1];
    if (!key || !keys.includes(key)) return err(401, { message: "Unauthorized", error_code: "NOT_AUTHORIZED" });
    if (method === "POST" && path === "/v0.1/checkouts") {
      const b = body(init);
      if (typeof b.checkout_reference !== "string" || !b.checkout_reference || b.checkout_reference.length > 64) return err(400, { error_code: "INVALID", param: "checkout_reference" });
      if (typeof b.amount !== "number" || !(b.amount > 0) || !/^[A-Z]{3}$/.test(b.currency ?? "")) return err(400, { error_code: "INVALID", param: "amount" });
      if (b.merchant_code !== merchant) return err(403, { error_code: "FORBIDDEN", message: "merchant" });
      if ([...checkouts.values()].some((c) => c.checkout_reference === b.checkout_reference)) return err(409, { error_code: "DUPLICATED_CHECKOUT", message: "A checkout with this reference exists" });
      const id = crypto.randomUUID();
      const c = { id, checkout_reference: b.checkout_reference, amount: b.amount, currency: b.currency, merchant_code: b.merchant_code, description: b.description ?? "", status: "PENDING", date: new Date().toISOString(),
        return_url: b.return_url ?? null, redirect_url: b.redirect_url ?? null, valid_until: new Date(Date.now() + 1_800_000).toISOString(), transactions: [], processed: null };
      checkouts.set(id, c);
      return ok(201, view(c));
    }
    if (method === "GET" && path === "/v0.1/checkouts") {
      if (flags.noList) return err(404, { error_code: "NOT_FOUND" });
      const ref = u.searchParams.get("checkout_reference");
      return ok(200, [...checkouts.values()].filter((c) => !ref || c.checkout_reference === ref).map(view));
    }
    const m = /^\/v0\.1\/checkouts\/([A-Za-z0-9-]+)$/.exec(path);
    if (method === "GET" && m) { const c = checkouts.get(m[1]); return c ? ok(200, view(c)) : err(404, { error_code: "NOT_FOUND" }); }
    if (method === "PUT" && m) {
      const c = checkouts.get(m[1]);
      if (!c) return err(404, { error_code: "NOT_FOUND" });
      const b = body(init);
      if (flags.processStatus !== 202) return err(flags.processStatus, { error_code: "ERROR" });
      if (b.payment_type !== "bancontact" || !b.personal_details?.first_name || !b.personal_details?.last_name || !b.personal_details?.country) return err(400, { error_code: "INVALID" });
      c.processed = b;
      const step = flags.nextStep === "get" ? { url: `https://bank.example.test/bancontact/${c.id}`, method: "GET", payload: {}, mechanism: ["browser"] }
        : flags.nextStep === "post" ? { url: `https://bank.example.test/bancontact/${c.id}`, method: "POST", payload: { token_like: "abc" }, mechanism: ["browser"] } : undefined;
      return ok(202, { id: c.id, status: "PENDING", ...(step ? { next_step: step } : {}) });
    }
    return err(404, { error_code: "NOT_FOUND" });
  }
  const set = (id, status) => { const c = checkouts.get(id); if (!c) throw new Error("unknown checkout"); c.status = status; return c; };
  return {
    routes: { "https://api.sumup.com/": handle }, checkouts, calls, flags, FAKE_KEY, FAKE_MERCHANT,
    pay: (id) => { const c = set(id, "PAID"); c.transactions = [{ id: crypto.randomUUID(), status: "SUCCESSFUL", amount: c.amount, currency: c.currency, timestamp: new Date().toISOString() }]; return c; },
    fail: (id) => set(id, "FAILED"), expire: (id) => set(id, "EXPIRED"), raw: (id, status) => set(id, status),
    /** What SumUp sends: POST, JSON, `{ event_type, id }`. Up to `retries` calls while the answer is not 2xx (the real intervals are not simulated). */
    async deliver(id, route, { retries = 4, event = "CHECKOUT_STATUS_CHANGED" } = {}) {
      let res;
      for (let i = 0; i < retries; i++) {
        res = await route(new Request("https://example.test/m/sumup1/webhook", { method: "POST", body: JSON.stringify({ event_type: event, id }), headers: { "content-type": "application/json" } }));
        if (res.status >= 200 && res.status < 300) break;
      }
      return res;
    },
    count: (method, path) => calls.filter((c) => c.method === method && (path instanceof RegExp ? path.test(c.path) : c.path === path)).length,
  };
}
