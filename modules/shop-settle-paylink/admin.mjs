// Payment link between shops (beta, TEST MODE ONLY): the module's page, only for the right settlement.manage (sensitive; Administration yes, Editorial no).
// Top to bottom: one sentence (R1), the test-mode warning (always: this beta takes no real payment), ONE card only when something blocks (no payment module in
// test mode, or one in real-payment mode), ONE table of the payment links (live search, a filter on the state, the state as a pill). The one thing to do on a
// row is a link in the column « To do », only on the rows that need it (« New payment link » on a link that ended unpaid, « Check now » on a link that waits):
// never a button repeated on every row (R14, R16). Never on a screen: a key, a customer's name or address.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const S = await import(`./service.mjs${v}`);

export const RIGHT = "settlement.manage";
/** The title of a window: 40 characters at most (N10 visuals: a longer one was cut). */
export const TITLE_MAX = 40;
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const rowOk = (x) => /^[A-Za-z0-9_-]{1,80}$/.test(x);
const day = (ctx, ms) => { try { return new Intl.DateTimeFormat(ctx.locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(ms)); } catch { return new Date(ms).toISOString().slice(0, 10); } };
/** The state of a line in the person's words, with its tone. Money that arrived after the link was cut, or for an order that ended, says « To give back ». */
const PILL = { pending: ["state_pending", "warn"], paid: ["state_paid", "ok"], failed: ["state_failed", "danger"], cancelled: ["state_cancelled", "neutral"], held: ["state_giveBack", "danger"], giveBack: ["state_giveBack", "danger"] };
const pillOf = (ctx, l) => {
  const [k, tone] = PILL[l.giveBack ? "giveBack" : l.state] ?? PILL.pending;
  const tip = l.mismatch ? ctx.t("tipMismatch") : l.cause === "stopped" ? ctx.t("tipStopped") : l.cause === "expired" ? ctx.t("tipExpired") : "";
  return { text: ctx.t(k), badge: tone, ...(tip ? { title: tip } : {}) };
};
/** The one thing to do on this row, or an empty cell. */
const todoOf = (ctx, l) => (S.canRedo(l) ? { text: ctx.t("redo"), href: `?redo=${l._row}`, title: ctx.t("redoTip") } : l.state === "pending" ? { text: ctx.t("checkNow"), href: `?check=${l._row}` } : "");

/** What blocks this mode now, as ONE card (nothing when all is well: R33). */
async function stateCard(ctx) {
  const s = await S.pick(ctx);
  const card = { type: "connection", id: "paylink-provider", title: ctx.t("cardTitle") };
  if (s.live) {
    const live = s.list.find((x) => x.live);
    return { ...card, state: "degraded", summary: live?.name ?? "", reason: ctx.t("reasonLive"), primary: { label: ctx.t("openPaymentModule"), href: `/admin/instances/${live.id}` }, edit: { href: `/admin/instances/${live.id}` } };   // one destination: the core shows one button
  }
  if (s.provider) return null;
  if (s.list.length) return { ...card, state: "degraded", summary: s.list[0].name, reason: ctx.t("reasonNotReady"), primary: { label: ctx.t("openPaymentModule"), href: `/admin/instances/${s.list[0].id}` }, edit: { href: `/admin/instances/${s.list[0].id}` } };
  return { ...card, state: "notConfigured", reason: ctx.t("reasonMissing"), setup: [{ type: "suggestInstall", service: L.PROVIDER, reason: ctx.t("suggest") }] };
}

export async function adminPanel(ctx, { query } = {}) {
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("reserved") }];
  const q = query && typeof query === "object" ? query : {};
  const blocks = [];
  // a window over the list: the confirmation of the one thing to do on a row
  if (rowOk(one(q.redo))) blocks.push(...(await rowDialog(ctx, one(q.redo), "redo")));
  else if (rowOk(one(q.check))) blocks.push(...(await rowDialog(ctx, one(q.check), "check")));
  blocks.push({ type: "markdown", text: ctx.t("intro") });
  blocks.push({ type: "banner", tone: "warning", text: ctx.t("testOnlyBanner") });   // this beta takes no real payment: said on the page, always
  const card = await stateCard(ctx);
  if (card) blocks.push(card);
  const lines = await S.listLines(ctx);
  blocks.push({
    type: "table", touch: true, columns: [ctx.t("colOrder"), ctx.t("colShop"), ctx.t("colDate"), ctx.t("colAmount"), ctx.t("colState"), ctx.t("colTodo")], searchable: true, filters: [{ column: 4 }], truncate: [0, 1], pageSize: 50,
    empty: ctx.t("emptyLines"), rowIds: lines.map((l) => l._row),
    rows: lines.map((l) => [`${l.number} · ${ctx.t("lineWhat", { qty: l.qty, title: l.title || "—" })}`, l.peerName || "—", day(ctx, l.openedAt), L.money(l.totalCents, l.currency, ctx.locale), pillOf(ctx, l), todoOf(ctx, l)]),
  });
  return blocks;
}

/** The window of « New payment link » or « Check now »: what it does, ONE button. */
async function rowDialog(ctx, rowId, kind) {
  const l = await S.lineOfRow(ctx, rowId);
  if (!l) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  // N10 visuals: a short title (40 characters at most, never cut on a phone): the verb and the order number; the longer what (items, amount) is in the row of the list
  const full = ctx.t(kind === "redo" ? "redoTitle" : "checkTitle", { number: L.clean(l.number, 20) });
  const title = full.length <= TITLE_MAX ? full : ctx.t(kind === "redo" ? "redo" : "checkNow");
  return [{
    type: "adminForm", touch: true, presentation: "dialog", cancelHref: "?", action: kind === "redo" ? "redo" : "check", title,
    submitLabel: ctx.t(kind === "redo" ? "redo" : "checkNow"), fields: [{ name: "id", kind: "hidden", value: l._row }],
  }];
}

const fail = (ctx, key) => ({ error: ctx.t(key) });
const REDO_ERR = { state: "notToRedo", closed: "orderClosed", testOnly: "liveRefused", notReady: "reasonMissing", unavailable: "providerDown" };
export const adminActions = {
  redo: {
    right: RIGHT,
    async run(ctx, values) {
      if (!can(ctx)) return fail(ctx, "reserved");
      const l = await S.lineOfRow(ctx, String(values?.id ?? ""));
      if (!l) return fail(ctx, "notFound");
      const r = await S.redo(ctx, l);
      return r.ok ? { ok: ctx.t("redone"), redirect: "?" } : fail(ctx, REDO_ERR[r.reason] ?? "notToRedo");
    },
  },
  check: {
    right: RIGHT,
    async run(ctx, values) {
      if (!can(ctx)) return fail(ctx, "reserved");
      const l = await S.lineOfRow(ctx, String(values?.id ?? ""));
      if (!l) return fail(ctx, "notFound");
      if ((await S.providers(ctx)).live) return fail(ctx, "liveRefused");
      const y = await S.checkNow(ctx, l);
      return { ok: ctx.t(`checked_${y.state}`), redirect: "?" };
    },
  },
};
