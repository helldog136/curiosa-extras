// Shop (beta): the LINES and the MONTHLY STATEMENTS of the optional directory (feedir.mjs). One line per network order that the workshop signed as shipped, for a pairing that an
// introduction explains; one statement per civil month, signed by this shop. Nothing is collected by this shop: a statement says what is owed to the directory, `collectedCents`
// is always 0. A line and a statement hold NO name, address or text of a customer: only hashed identifiers, instants and amounts (the test of the sentinel lists the allowed fields).
//  - A line is due when the workshop's « shipped » is signed (the order's `stamps.shipped`); a refusal or a cancellation before that makes none. A refund later is a CREDIT, written
//    on the statement of the month it is made and never changing the month it comes from (the franchise stays used).
//  - Writes are conditional (feestore.mjs): the same order again, or the same task run twice, gives the same single line and the same statement.
//  - The figures of a statement are worked out by fees.mjs from the signed rule and what the workshop accepted. This shop knows only ITS lines; the directory totals them all.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const crypto = await import("node:crypto");
const Net = await import(`./net.mjs${v}`);
const F = await import(`./fees.mjs${v}`);
const S = await import(`./feestore.mjs${v}`);
const Dir = await import(`./feedir.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);
const pairing = () => import(`./pairing.mjs${v}`);
const orders = () => import(`./netorder.mjs${v}`);
const settlement = () => import(`./settlement.mjs${v}`);

export const LINE_DOMAIN = "curiosa:shop:fees:line:v1";
export const STATEMENT_DOMAIN = "curiosa:shop:dir:statement:v1";
/** The fields a line and a statement may hold: nothing else is ever written (the sentinel test reads this list). */
export const LINE_FIELDS = ["id", "role", "intro", "workshop", "month", "shippedAt", "baseCents", "currency", "credit"];
export const STATEMENT_FIELDS = ["v", "month", "shop", "role", "currency", "policyVersions", "lines", "credits", "baseCents", "totalCents", "collectedCents"];
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/** The identifier of a line: the hash of the order's shared id (the same on both shops, a random id: never a customer's detail). */
export const lineIdOf = (netOrderId) => crypto.createHash("sha256").update(`${LINE_DOMAIN}|${String(netOrderId)}`).digest("hex");

/** The workshop and the figures the workshop accepted, for the shop that holds this order: its own on a workshop, the introduction's on a shop that sells. */
async function sideOf(ctx, role, binding, cfg) {
  if (role === "workshop") return { workshop: cfg.id, joinedAt: cfg.joinedAt, accepted: await Dir.acceptedOf(ctx) };
  const intro = (await S.read(ctx, "feeIntros", binding.introId))?.doc;
  return { workshop: intro?.workshop?.id ?? null, joinedAt: null, accepted: intro?.workshopAccepted ?? null };
}

/**
 * Write the line of one network order record `x` (collection `netOrders`) once its « shipped » is signed. Safe to call again and again.
 * → { ok: true, created: boolean } | { ok: false, reason: "off" | "core" | "not_shipped" | "not_introduced" | "quote" | "side" }
 */
export async function recordShipped(ctx, x, now = Date.now()) {
  const cfg = await Dir.configOf(ctx);
  if (!cfg) return { ok: false, reason: "off" };
  const shippedAt = Number(x?.stamps?.shipped);
  if (!isObj(x) || !["workshop", "client"].includes(x.role) || !["shipped", "delivered"].includes(x.state) || !Number.isSafeInteger(shippedAt)) return { ok: false, reason: "not_shipped" };
  const p = await (await pairing()).getPairing(ctx, x.pairing);
  const binding = p ? await Dir.bindingOf(ctx, p) : { introduced: false };
  if (!binding.introduced || binding.workshop !== (x.role === "workshop")) return { ok: false, reason: "not_introduced" };
  const quote = NP.quoteBody(x.quote);
  const frozen = x.role === "workshop" ? await (await settlement()).frozenQuote(ctx, x) : quote;   // on the workshop, the quote must still match the digest kept when it was issued
  const base = quote && frozen ? F.baseOf({ unitCents: quote.unitCents, qty: x.qty }) : null;
  if (base === null) return { ok: false, reason: "quote" };
  const side = await sideOf(ctx, x.role, binding, cfg);
  if (!side.workshop) return { ok: false, reason: "side" };
  const held = await Dir.held(ctx);
  const line = { id: lineIdOf(x.id), role: x.role, intro: binding.introId, workshop: side.workshop, month: F.monthAt(held, shippedAt), shippedAt, baseCents: base, currency: quote.currency };
  return S.create(ctx, "feeLines", line.id, line);
}

/** Every shipped network order that has no line yet gets one. Cheap when the directory is off (nothing is read). → { created } */
export async function sweep(ctx, now = Date.now()) {
  if (!(await Dir.configured(ctx))) return { created: 0 };
  let created = 0;
  for (const x of await (await orders()).listNetOrders(ctx)) {
    if (!["shipped", "delivered"].includes(x.state)) continue;
    const r = await recordShipped(ctx, x, now);
    if (r.ok && r.created) created++;
  }
  return { created };
}

/** After a refund the fee of that line is credited, on the statement of the month the credit is made. Idempotent. → { ok: true, changed } | { ok: false, reason } */
export async function credit(ctx, netOrderId, now = Date.now()) {
  const r = await S.patch(ctx, "feeLines", lineIdOf(netOrderId), (cur) => (cur.credit ? null : { ...cur, credit: { at: now } }));
  return r.ok ? { ok: true, changed: r.changed } : r;
}

/** The lines of a civil month (those that count in it). */
export const linesOfMonth = async (ctx, month) => (await S.all(ctx, "feeLines")).filter((l) => l.month === month);

/** The month before `now` in the rule's zone is the last one that can be declared: a month is declared once it is over. */
export const closed = (held, month, now) => month < F.monthAt(held, now);

/**
 * The body of the statement of one month, worked out from the lines, the signed rule and what the workshop accepted. Pure given the store.
 * → { ok: true, body } | { ok: false, reason: "off" | "open" | "empty" | "key" | "rule" }
 */
export async function bodyOf(ctx, month, now = Date.now()) {
  const cfg = await Dir.configOf(ctx);
  if (!cfg) return { ok: false, reason: "off" };
  const held = await Dir.held(ctx);
  if (held.length === 0) return { ok: false, reason: "rule" };
  if (!closed(held, month, now)) return { ok: false, reason: "open" };
  const lines = await linesOfMonth(ctx, month);
  const allLines = await S.all(ctx, "feeLines");
  const credited = allLines.filter((l) => l.credit && F.monthAt(held, l.credit.at) === month);
  if (lines.length === 0 && credited.length === 0) return { ok: false, reason: "empty" };
  const roles = new Set([...lines, ...credited].map((l) => l.role));
  const role = roles.size === 1 ? [...roles][0] : "workshop";
  const compute = async (list, m) => {
    const out = [];
    const byWorkshop = new Map();
    for (const l of list) byWorkshop.set(l.workshop, [...(byWorkshop.get(l.workshop) ?? []), l]);
    for (const [workshop, ls] of byWorkshop) {
      const first = ls[0];
      const side = await sideOf(ctx, first.role, { introId: first.intro }, cfg);
      const r = F.computeMonth({ held, accepted: side.accepted, workshop, joinedAt: side.joinedAt, month: m, orders: ls.map((l) => ({ id: l.id, shippedAt: l.shippedAt, baseCents: l.baseCents })) });
      if (!r.ok) return null;
      out.push(...r.lines.map((x) => ({ ...x, workshop })));
    }
    return out;
  };
  const done = await compute(lines, month);
  if (!done) return { ok: false, reason: "rule" };
  const credits = [];
  for (const m of [...new Set(credited.map((l) => l.month))].sort()) {
    const fees = await compute(allLines.filter((l) => l.month === m), m);
    for (const l of credited.filter((c) => c.month === m)) { const f = fees?.find((x) => x.id === l.id); if (f && f.feeCents > 0) credits.push({ id: l.id, feeCents: f.feeCents }); }
  }
  credits.sort((a, b) => (a.id < b.id ? -1 : 1));
  const rows = done.map((l) => ({ id: l.id, workshop: l.workshop, shippedAt: l.shippedAt, baseCents: l.baseCents, rateBp: l.rateBp, feeCents: l.feeCents, version: l.version }));
  const total = rows.reduce((s, l) => s + l.feeCents, 0) - credits.reduce((s, c) => s + c.feeCents, 0);
  const currency = [...lines, ...credited][0]?.currency ?? "";
  const versions = [...new Set(rows.map((l) => l.version).filter((x) => x > 0))].sort((a, b) => a - b);
  return { ok: true, body: { v: 1, month, shop: cfg.id, role, currency, policyVersions: versions, lines: rows, credits, baseCents: rows.reduce((s, l) => s + l.baseCents, 0), totalCents: total, collectedCents: 0 } };
}

const signedText = (month, revision, digest) => `${STATEMENT_DOMAIN}|${month}|${revision}|${digest}`;
/** Check a statement against a shop's public key (the directory's side; here for tests). */
export const verifyStatement = (publicKey, st) => isObj(st) && isObj(st.body) && Net.verifySignature(publicKey, signedText(st.body.month, st.revision, Net.digestOf(st.body)), st.sig);

/**
 * Write the signed statement of a month (a month that is over). The same lines give the same statement and no write; changed lines (a credit, a late order) give the next
 * revision, to be sent again. → { ok: true, created | revised | unchanged: true, statement } | { ok: false, reason }
 */
export async function issue(ctx, month, now = Date.now()) {
  if (!S.supported(ctx)) return { ok: false, reason: "core" };
  const b = await bodyOf(ctx, month, now);
  if (!b.ok) return b;
  const key = await (await pairing()).myKey(ctx);
  if (!key.ok) return { ok: false, reason: "key" };
  const digest = Net.digestOf(b.body);
  const make = (revision, sentAt) => ({ month, revision, body: b.body, digest, sig: Net.sign(key.privateKey, signedText(month, revision, digest)), keyId: key.keyId, issuedAt: now, sentAt });
  const first = make(1, null);
  const w = await S.create(ctx, "feeStatements", month, first);
  if (w.created) return { ok: true, created: true, statement: first };
  let result = null;
  const r = await S.patch(ctx, "feeStatements", month, (cur) => {
    if (cur.digest === digest) { result = { unchanged: true, statement: cur }; return null; }
    const next = make(cur.revision + 1, null);
    result = { revised: true, statement: next };
    return next;
  });
  return r.ok && result ? { ok: true, ...result } : { ok: false, reason: r.reason ?? "conflict" };
}

/**
 * Declare a month to the directory: read the rule again first, write the statement, send it once (a repeat is a no-op once sent). Never throws.
 * → { ok: true, sent: boolean } | { ok: false, reason }
 */
export async function declare(ctx, month, now = Date.now()) {
  const cfg = await Dir.configOf(ctx);
  if (!cfg) return { ok: false, reason: "off" };
  await Dir.refresh(ctx, now, { force: true });
  const i = await issue(ctx, month, now);
  if (!i.ok) return i;
  if (i.statement.sentAt) return { ok: true, sent: false };
  const o = Net.checkPeerAddress(cfg.url);
  if (!o.ok) return { ok: false, reason: "address" };
  let r;
  try { r = await ctx.api.net.request({ url: `${o.origin}/dir/v1/declare`, method: "POST", timeoutMs: 8000, maxBytes: 4096, retry: 0, body: { statement: i.statement } }); } catch { r = null; }
  if (!r?.ok || Math.floor(r.status / 100) !== 2) return { ok: false, reason: "network" };
  const revision = i.statement.revision;
  await S.patch(ctx, "feeStatements", month, (cur) => (cur.revision === revision && !cur.sentAt ? { ...cur, sentAt: now } : null));
  return { ok: true, sent: true };
}

/** The task: with no directory configured it returns at once (one read, no network). Otherwise lines are made, the rule is read (daily) and every closed month is declared. */
export async function tick(ctx, now = Date.now()) {
  if (!(await Dir.configured(ctx))) return { off: true };
  await Dir.refresh(ctx, now);
  await Dir.introSync(ctx, now).catch(() => {});   // the workshop asks the directory about the shops that asked to pair; each side tells it a pairing is bound
  const made = await sweep(ctx, now);
  const held = await Dir.held(ctx);
  const sent = [];
  const months = new Set((await S.all(ctx, "feeLines")).flatMap((l) => [l.month, ...(l.credit ? [F.monthAt(held, l.credit.at)] : [])]));
  for (const m of [...months].sort()) {
    if (!closed(held, m, now)) continue;
    const b = await bodyOf(ctx, m, now);
    if (!b.ok) continue;
    const st = await S.read(ctx, "feeStatements", m);
    if (st?.sentAt && st.digest === Net.digestOf(b.body)) continue;   // sent, and the lines have not changed since
    const r = await declare(ctx, m, now);
    if (r.ok && r.sent) sent.push(m);
  }
  return { off: false, created: made.created, sent };
}
