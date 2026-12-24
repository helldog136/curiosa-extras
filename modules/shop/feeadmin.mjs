// Shop (beta): the screens of the optional directory. With no directory configured nothing is drawn, with ONE exception: the window « Join the directory », reached only by its
// own address (`?fee=join`, a later lot puts its button on the page of the workshop). Everything else is ONE card (a `connection` block) and its windows, drawn only when a directory
// is configured and the person may set the shop up. The words are in the language files under the keys `fee*`.
// The figures shown (the rule, before a pairing and beside the tick box) are read from the signed rule; none is written here. The customer of a shop never sees any of it
// (the sentinel test reads every text a visitor can get).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const P = await import(`./feepolicy.mjs${v}`);
const Dir = await import(`./feedir.mjs${v}`);
const pairing = () => import(`./pairing.mjs${v}`);

const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
export const RIGHT = "setup";
const lang = (ctx) => String(ctx.locale ?? "en");
const STASH_MS = 15 * L.MIN;
const stash = (globalThis[Symbol.for("curiosa.shop.feeStash")] ??= new Map());   // what a person just read behind a link, for the next step only (memory, never the store)
const put = (ctx, data, now = Date.now()) => { const t = L.newToken(); for (const [k, x] of stash) if (x.until < now) stash.delete(k); stash.set(`${ctx.instance.key}|${t}`, { ...data, until: now + STASH_MS }); return t; };
const take = (ctx, t, now = Date.now()) => { const x = stash.get(`${ctx.instance.key}|${t}`); return x && x.until >= now ? x : null; };

/** The rule of a document as one line: the share and the free part of a month. */
function ruleLine(ctx, doc) {
  const percent = new Intl.NumberFormat(lang(ctx), { style: "percent", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(doc.base.rateBp / 10_000);
  return ctx.t("feePreview", { rate: percent, threshold: L.formatMoney(doc.base.thresholdCents, doc.base.currency, lang(ctx)) });
}
/** The line shown before a pairing, from the rule in force (the newest version held): null with no directory or no rule. */
export async function previewText(ctx) {
  if (!(await Dir.configured(ctx))) return null;
  const doc = P.newest(await Dir.held(ctx));
  return doc ? ruleLine(ctx, doc) : null;
}
/**
 * The rule as the workshop AND the shop that sells read it BEFORE they pair: only when an introduction of the directory explains this pairing (a pairing made by a direct
 * link owes nothing, so says nothing). `p` = { role, peerUrl, peerKey?, createdAt }. → the line, or null.
 */
export async function previewFor(ctx, p) {
  if (!(await Dir.configured(ctx)) || !(await Dir.peekIntro(ctx, p))) return null;
  return previewText(ctx);
}

const tickBox = (ctx, line) => ({ name: "accept", label: ctx.t("feeFAccept"), kind: "checkbox", value: "", required: true, help: line });
/** The cards and windows. → [] when there is nothing to draw. */
export async function blocks(ctx, q = {}, now = Date.now()) {
  if (!can(ctx, RIGHT)) return [];
  const h = await Dir.health(ctx, now);
  const t = ctx.t, title = t("feeTitle");
  if (h.state === "off") {
    if (q?.fee === "join") return [{ type: "adminForm", presentation: "dialog", action: "feeInspect", cancelHref: "?", title: t("feeJoinTitle"), submitLabel: t("feeRead"),
      fields: [{ name: "link", label: t("feeFLink"), kind: "url", required: true, value: "", example: t("feeExLink") }] }];
    const s = q?.fee === "join2" ? take(ctx, String(q.t ?? "")) : null;
    if (!s) return [];
    return [{ type: "adminForm", presentation: "dialog", action: "feeJoin", cancelHref: "?", title: t("feeJoinTitle"), submitLabel: t("feeJoinButton"),
      fields: [{ name: "token", kind: "hidden", label: "token", value: String(q.t) }, { name: "presentation", label: t("feeFPresentation"), kind: "textarea", value: "", example: t("feeExPresentation") }, tickBox(ctx, ruleLine(ctx, s.newest))] }];
  }
  const again = { label: t("feeCheckAgain"), action: "feeRefresh" }, edit = { href: "?fee=edit" };
  const date = L.dayText(h.since, lang(ctx));
  const newest = P.newest(await Dir.held(ctx));
  const dialog = [];
  if (q?.fee === "edit") dialog.push({ type: "adminForm", presentation: "dialog", action: "feeRefresh", cancelHref: "?", title, submitLabel: t("feeCheckAgain"), fields: [] });
  if (q?.fee === "rule" && h.harder && newest) dialog.push({ type: "adminForm", presentation: "dialog", action: "feeAccept", cancelHref: "?", title: t("feeRuleTitle"), submitLabel: t("feeAcceptButton"), fields: [tickBox(ctx, ruleLine(ctx, newest))] });
  // a harder rule never applies before the workshop accepts it: the card says so and gives the way to read it
  if (h.harder) return [...dialog, { type: "connection", id: "directory", title, state: "degraded", reason: t("feeNewRule"), primary: { label: t("feeReviewRule"), href: "?fee=rule", presentation: "dialog" }, edit }];
  if (h.state === "degraded") return [...dialog, { type: "connection", id: "directory", title, state: "degraded", reason: t("feeStale", { date }), primary: again, edit }];
  return [...dialog, { type: "connection", id: "directory", title, state: "configured", summary: t("feeChecked", { date }), edit }];
}

const SAY = { link: "feeErrLink", address: "feeErrLink", fingerprint: "feeErrFingerprint", no_rule: "feeErrNoRule", network: "feeErrRead", signature: "feeErrRead", chain: "feeErrRead", core: "feeErrCore", already: "feeErrAlready" };
const fail = (ctx, code) => ({ error: ctx.t(SAY[code] ?? "feeErrRead") });
export const actions = {
  /** « Check again »: read the rule now. A failure is said where the person clicked. */
  async feeRefresh(ctx) {
    if (!can(ctx, RIGHT)) return { error: ctx.t("noRight") };
    if (!(await Dir.configured(ctx))) return { error: ctx.t("feeRefreshFailed") };
    const r = await Dir.refresh(ctx, Date.now(), { force: true });
    return r.ok ? { ok: ctx.t("feeRefreshed"), redirect: "?" } : { error: ctx.t("feeRefreshFailed") };
  },
  /** Step 1 of joining: read the keys and the whole rule behind the link. Nothing is kept; the next window shows the rule beside the tick box. */
  async feeInspect(ctx, values) {
    if (!can(ctx, RIGHT)) return { error: ctx.t("noRight") };
    if (await Dir.configured(ctx)) return fail(ctx, "already");
    const r = await Dir.inspect(ctx, values.link);
    if (!r.ok) return { errors: { link: fail(ctx, r.reason).error } };
    return { ok: ctx.t("feeRead"), redirect: `?fee=join2&t=${put(ctx, r)}` };
  },
  /** Step 2: the tick box is the agreement to the rule that was shown; without a rule read there is no registration. */
  async feeJoin(ctx, values) {
    if (!can(ctx, RIGHT)) return { error: ctx.t("noRight") };
    const s = take(ctx, String(values.token ?? ""));
    if (!s) return { error: ctx.t("feeErrExpired") };
    if (values.accept !== "on") return { errors: { accept: ctx.t("feeErrAccept") } };
    const key = await (await pairing()).myKey(ctx, { create: true });
    if (!key.ok) return { error: ctx.t("feeErrRead") };
    const sid = (await pairing()).keyHashOf(key.publicKey);
    const r = await Dir.register(ctx, { url: s.url, key: s.key, transportKey: s.transportKey, id: sid, presentation: L.clean(values.presentation, Dir.PRESENTATION_MAX, true) });
    if (!r.ok) return fail(ctx, r.reason);
    await Dir.accept(ctx, r.version);
    return { ok: ctx.t("feeJoined"), redirect: "?" };
  },
  /** « Accept the new rule »: the newest version becomes what the workshop owes at most (never before). */
  async feeAccept(ctx, values) {
    if (!can(ctx, RIGHT)) return { error: ctx.t("noRight") };
    if (values.accept !== "on") return { errors: { accept: ctx.t("feeErrAccept") } };
    const newest = P.newest(await Dir.held(ctx));
    if (!newest) return { error: ctx.t("feeErrRead") };
    const r = await Dir.accept(ctx, newest.version);
    return r.ok ? { ok: ctx.t("feeAccepted"), redirect: "?" } : { error: ctx.t("feeErrRead") };
  },
};
