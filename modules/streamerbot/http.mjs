// The public addresses Streamer.bot calls: /m/<instance>/pair, /pull, /ack (the copied code) and /event/<secret> (Fetch URL in GET,
// or a POST from C#). Common rules: JSON in UTF-8, body of 4 KB at most, never an internal detail in an error,
// never a secret in an answer or a log, nothing cached.
const v = new URL(import.meta.url).search; // the module version is passed on to neighbour files (otherwise an update would keep the old code in cache)
const B = await import(`./bridge.mjs${v}`);
const S = await import(`./store.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);

export const MAX_BODY = 4096;
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });
const tooMany = (seconds) => json(429, { ok: false, error: "rate_limited" }, { "Retry-After": String(Math.max(1, seconds)) });
const notAllowed = (allow) => json(405, { ok: false, error: "method_not_allowed" }, { Allow: allow });
const unauthorized = () => json(401, { ok: false, error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });

/** Reads the JSON body, stopping at 4 KB. Returns { body } (an object) or { status } (400 or 413). */
export async function readJson(request) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) return { status: 413 };
  let raw = "";
  try {
    if (request.body && typeof request.body.getReader === "function") {
      const reader = request.body.getReader();
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY) { reader.releaseLock(); return { status: 413 }; }   // stop reading, never cancel (see the Home Assistant connector)
        chunks.push(value);
      }
      raw = Buffer.concat(chunks).toString("utf8");
    } else raw = await request.text();
  } catch { return { status: 400 }; }
  if (raw.length > MAX_BODY) return { status: 413 };
  try {
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body) ? { body } : { status: 400 };
  } catch { return { status: 400 }; }
}
const badBody = (r) => json(r.status, { ok: false, error: r.status === 413 ? "too_large" : "bad_request" });

const fail = (e, ctx, where) => {
  console.error(`[streamerbot] ${ctx.instance.key}: ${where} failed (${e?.name ?? "error"})`);   // never the message: it could quote a value
  return json(503, { ok: false, error: "unavailable" }, { "Retry-After": "5" });
};

/** The token check shared by pull and ack: the state document, or a ready-made answer (401 / 429). */
async function guard(request, ctx, scope, now) {
  const who = ctx.api.visitor.fingerprint(request, scope);
  if (B.authBlocked(ctx, who, now)) return { answer: tooMany(60) };
  const core = await B.authenticate(ctx, request);
  if (core) return { core };
  const wait = B.failedAuth(ctx, who, now);
  return { answer: wait ? tooMany(wait) : unauthorized() };
}

/* ───────────── POST pair ───────────── */

export async function pair(request, ctx, now = Date.now()) {
  if (request.method !== "POST") return notAllowed("POST");
  try {
    const wait = B.takePair(ctx, ctx.api.visitor.fingerprint(request, "pair"), now);
    if (wait) return tooMany(wait);
    const r = await readJson(request);
    if (!r.body) return badBody(r);
    if (typeof r.body.code !== "string" || r.body.code.length > 32) return json(400, { ok: false, error: "bad_request" });
    const out = await B.redeemCode(ctx, { code: r.body.code }, { now });
    if (!out.ok) return json(400, { ok: false, error: "invalid_code" });
    return json(200, { ok: true, token: out.token, pollSeconds: settingsOf(ctx).pollSeconds });
  } catch (e) { return fail(e, ctx, "pairing"); }
}

/* ───────────── GET pull ───────────── */

const intParam = (url, name, def, min, max) => {
  const raw = url.searchParams.get(name);
  if (raw === null || raw === "") return { value: def };
  if (!/^\d{1,12}$/.test(raw)) return { bad: true };
  return { value: Math.min(max, Math.max(min, Number(raw))) };
};

export async function pull(request, ctx, now = Date.now()) {
  if (request.method !== "GET") return notAllowed("GET");
  try {
    const g = await guard(request, ctx, "pull", now);
    if (g.answer) return g.answer;
    const wait = B.takePull(ctx, now);
    if (wait) return tooMany(wait);
    const url = new URL(request.url);
    const cursor = intParam(url, "cursor", 0, 0, Number.MAX_SAFE_INTEGER), limit = intParam(url, "limit", 10, 1, 10);
    if (cursor.bad || limit.bad) return json(400, { ok: false, error: "bad_request" });
    return json(200, await B.pull(ctx, { cursor: cursor.value, limit: limit.value }, now));
  } catch (e) { return fail(e, ctx, "poll"); }
}

/* ───────────── POST ack ───────────── */

export async function ack(request, ctx, now = Date.now()) {
  if (request.method !== "POST") return notAllowed("POST");
  try {
    const g = await guard(request, ctx, "ack", now);
    if (g.answer) return g.answer;
    const wait = B.takeAck(ctx, now);
    if (wait) return tooMany(wait);
    const r = await readJson(request);
    if (!r.body) return badBody(r);
    const { id, status, code } = r.body;
    if (typeof id !== "string" || !B.ID_RE.test(id) || typeof status !== "string" || typeof code !== "string") return json(400, { ok: false, error: "bad_request" });
    const out = await B.ack(ctx, { id, status, code }, now);
    return out.ok ? json(200, out) : json(400, out);
  } catch (e) { return fail(e, ctx, "acknowledgement"); }
}

/* ───────────── Signals: GET/POST event/<secret> ───────────── */

async function signal(raw, ctx, now) {
  const wait = B.takeEvent(ctx, now);
  if (wait) return tooMany(wait);
  const out = await B.recordSignal(ctx, raw, now);
  return out.ok ? json(200, { ok: true }) : json(400, { ok: false, error: out.error });
}

/**
 * The fields of a GET signal. `value`, when it comes last, is read up to the end of the address: a value Streamer.bot did not encode ("Jeu & Chat")
 * is kept whole instead of being cut at "&". A "#" never reaches the site (the browser part of an address): use the C# code for such names.
 */
export function queryOf(href) {
  const url = new URL(href);
  const out = { kind: url.searchParams.get("kind") ?? "", name: url.searchParams.get("name") ?? "", value: url.searchParams.get("value") ?? "" };
  const query = url.search.slice(1), at = query.search(/(^|&)value=/);
  if (at >= 0) {
    const tail = query.slice(query.indexOf("value=", at) + "value=".length);
    const others = tail.split("&").slice(1);
    if (others.length && !others.some((p) => /^(kind|name)=/.test(p))) {   // only when value is the last field: otherwise the usual reading is right
      try { out.value = decodeURIComponent(tail.replace(/\+/g, " ")); } catch { out.value = tail; }
    }
  }
  return out;
}

/** Fetch URL (GET, `?kind=scene&value=…`) or a POST JSON, on the secret event address. */
export async function eventBySecret(request, ctx, now = Date.now()) {
  if (request.method !== "GET" && request.method !== "POST") return notAllowed("GET, POST");
  try {
    const who = ctx.api.visitor.fingerprint(request, "event");
    if (B.authBlocked(ctx, who, now)) return tooMany(60);
    const core = await S.peek(ctx, "core");
    if (!B.eventAuth(core, ctx.params?.slug)) {
      const wait = B.failedAuth(ctx, who, now);
      return wait ? tooMany(wait) : json(404, { ok: false, error: "not_found" });   // a wrong address looks like no address
    }
    let raw;
    if (request.method === "GET") {
      raw = queryOf(request.url);
    } else {
      const r = await readJson(request);
      if (!r.body) return badBody(r);
      raw = r.body;
    }
    return await signal(raw, ctx, now);
  } catch (e) { return fail(e, ctx, "signal"); }
}
