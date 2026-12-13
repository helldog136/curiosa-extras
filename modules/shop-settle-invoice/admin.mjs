// Statements between shops (beta): the module's page, only for the right settlement.manage (sensitive; Administration yes, Editorial no). Top to bottom: one
// sentence (R1), ONE table of the order lines (live search, a filter on the state; « Mark as paid » only on the rows « To be paid », in the column « To do », which
// opens its confirmation in a window: never a button repeated on every row, R14 and R16), the table of the statements (« Open » shows one statement with its
// file), and the file of all lines. Never on a screen: an address, a customer's name, a key.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const S = await import(`./service.mjs${v}`);

export const RIGHT = "settlement.manage";
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const day = (ctx, ms) => { try { return new Intl.DateTimeFormat(ctx.locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(ms)); } catch { return new Date(ms).toISOString().slice(0, 10); } };
const month = (ctx, period) => { try { return new Intl.DateTimeFormat(ctx.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${period}-01T00:00:00Z`)); } catch { return period; } };
/** The state of a line in the person's words: its key and its tone (a credit line says it is a credit). */
const PILL = { due: ["state_due", "warn"], paid: ["state_paid", "ok"], cancelled: ["state_cancelled", "neutral"], credit: ["state_credit", "info"] };
const pillOf = (ctx, l) => { const [k, tone] = PILL[l.kind === "credit" ? "credit" : l.state] ?? PILL.due; return { text: ctx.t(k), badge: tone }; };
const whatOf = (ctx, l) => ctx.t("lineWhat", { qty: l.qty, title: l.title || "—" });

export async function adminPanel(ctx, { query } = {}) {
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("reserved") }];
  const no = Number(query?.statement);
  if (Number.isSafeInteger(no) && no > 0) return statementPage(ctx, no);
  const [lines, statements] = await Promise.all([S.listLines(ctx), S.listStatements(ctx)]);
  const paid = typeof query?.paid === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(query.paid) ? await markPaidDialog(ctx, query.paid) : [];
  const blocks = [...paid, { type: "markdown", text: ctx.t("intro") }];
  const todo = (l) => (l.kind === "order" && l.state === "due" ? { text: ctx.t("markPaid"), href: `?paid=${l._row}` } : "");
  blocks.push({
    type: "table", touch: true, columns: [ctx.t("colOrder"), ctx.t("colShop"), ctx.t("colDate"), ctx.t("colAmount"), ctx.t("colState"), ctx.t("colTodo")], searchable: true, filters: [{ column: 4 }], truncate: [0, 1], pageSize: 50,
    empty: ctx.t("emptyLines"), rowIds: lines.map((l) => l._row),
    rows: lines.map((l) => [{ text: `${l.number} · ${whatOf(ctx, l)}`, title: l.statementNo ? ctx.t("inStatement", { no: L.noText(l.statementNo) }) : ctx.t("notInStatement") }, l.peerName || "—", day(ctx, l.date), L.money(l.totalCents, l.currency, ctx.locale), pillOf(ctx, l), todo(l)]),
  });
  blocks.push({ type: "heading", text: ctx.t("statementsTitle") });
  blocks.push({
    type: "table", touch: true, columns: [ctx.t("colStatement"), ctx.t("colShop"), ctx.t("colMonth"), ctx.t("colAmount")], searchable: true, truncate: [1], pageSize: 50,
    empty: ctx.t("emptyStatements"), rowIds: statements.map((s) => String(s.no)),
    rows: statements.map((s) => [L.noText(s.no), s.peerName || "—", month(ctx, s.period), L.money(s.totalCents, s.currency, ctx.locale)]),
    rowActions: [{ label: ctx.t("open"), href: "?statement={id}" }],
  });
  if (lines.length) blocks.push({ type: "download", name: "lines", label: ctx.t("downloadLines") });
  return blocks;
}

/** « Mark as paid » of one line « To be paid »: a window with what it is, what it does, and ONE button. */
async function markPaidDialog(ctx, rowId) {
  const l = await S.lineOfRow(ctx, rowId);
  if (!l || l.kind !== "order" || l.state !== "due") return [{ type: "banner", tone: "warning", text: ctx.t(l ? "notDue" : "notFound") }];
  return [{
    type: "adminForm", touch: true, presentation: "dialog", cancelHref: "?", action: "markPaid", title: ctx.t("markPaidTitle", { what: `${l.number} · ${whatOf(ctx, l)} · ${L.money(l.totalCents, l.currency, ctx.locale)}` }),
    submitLabel: ctx.t("markPaid"), fields: [{ name: "id", kind: "hidden", value: l._row }],
  }];
}

/** One statement: its number, shop, month and total in the title, its frozen lines, and its file. */
async function statementPage(ctx, no) {
  const s = await S.getStatement(ctx, no);
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!s) return [back, { type: "banner", tone: "warning", text: ctx.t("statementGone"), href: "?" }];
  return [
    { type: "heading", text: ctx.t("statementTitle", { no: L.noText(s.no), name: s.peerName || "—", month: month(ctx, s.period), total: L.money(s.totalCents, s.currency, ctx.locale) }) },
    back,
    { type: "download", name: "statement", label: ctx.t("downloadStatement"), params: { no: String(s.no) } },
    {
      type: "table", touch: true, columns: [ctx.t("colOrder"), ctx.t("colDate"), ctx.t("colItems"), ctx.t("colShipping"), ctx.t("colAmount")], truncate: [0], pageSize: 50,
      rows: s.lines.map((l) => [`${l.number} · ${l.kind === "credit" ? ctx.t("state_credit") : whatOf(ctx, l)}`, day(ctx, l.date), L.money(l.itemsCents, s.currency, ctx.locale), L.money(l.shipCents, s.currency, ctx.locale), L.money(l.totalCents, s.currency, ctx.locale)]),
    },
  ];
}

const fail = (ctx, key) => ({ error: ctx.t(key) });
export const adminActions = {
  markPaid: {
    right: RIGHT,
    async run(ctx, values) {
      if (!can(ctx)) return fail(ctx, "reserved");
      const l = await S.lineOfRow(ctx, String(values?.id ?? ""));
      if (!l) return fail(ctx, "notFound");
      const r = await S.markPaid(ctx, l);
      if (r.ok) return { ok: ctx.t("markedPaid"), redirect: "?" };
      return fail(ctx, { state: "notDue", closed: "pairingClosed", shop: "shopMissing" }[r.reason] ?? "notDue");
    },
  },
};

/** The files: one statement (its frozen copy) and every line. Text only, the amounts as plain numbers, the cells safe for a spreadsheet. */
const kindText = (ctx, l) => (l.kind === "credit" ? ctx.t("state_credit") : ctx.t("kind_order"));
const vatText = (ctx, x) => ctx.t(x === "charged" ? "vat_charged" : "vat_notCharged");
export const adminDownloads = {
  statement: {
    right: RIGHT, contentType: "text/csv",
    filename: (ctx, params) => `statement-${L.noText(Number(params?.no) || 0)}`,
    async *generate(ctx, params) {
      const s = await S.getStatement(ctx, Number(params?.no));
      if (!s) { yield L.row([ctx.t("statementGone")]); return; }
      yield L.row([ctx.t("colStatement"), L.noText(s.no)]);
      yield L.row([ctx.t("colShop"), s.peerName]);
      yield L.row([ctx.t("colMonth"), s.period]);
      yield L.row([ctx.t("colIssued"), new Date(s.issuedAt).toISOString().slice(0, 10)]);
      yield L.row([ctx.t("colCurrency"), s.currency]);
      yield L.row([ctx.t("colOrder"), ctx.t("colDate"), ctx.t("colKind"), ctx.t("colWhat"), ctx.t("colQty"), ctx.t("colUnit"), ctx.t("colItems"), ctx.t("colShipping"), ctx.t("colAmount"), ctx.t("colVat")]);
      for (const l of s.lines) yield L.row([l.number, new Date(l.date).toISOString().slice(0, 10), kindText(ctx, l), l.title, l.qty, L.plain(l.unitCents), L.plain(l.itemsCents), L.plain(l.shipCents), L.plain(l.totalCents), vatText(ctx, l.vatStatus)]);
      yield L.row([ctx.t("colTotal"), "", "", "", "", "", "", "", L.plain(s.totalCents), ""]);
    },
  },
  lines: {
    right: RIGHT, contentType: "text/csv",
    filename: () => "statement-lines",
    async *generate(ctx) {
      yield L.row([ctx.t("colOrder"), ctx.t("colShop"), ctx.t("colDate"), ctx.t("colKind"), ctx.t("colWhat"), ctx.t("colQty"), ctx.t("colAmount"), ctx.t("colCurrency"), ctx.t("colState"), ctx.t("colStatement")]);
      for (const l of await S.listLines(ctx)) yield L.row([l.number, l.peerName, new Date(l.date).toISOString().slice(0, 10), kindText(ctx, l), l.title, l.qty, L.plain(l.totalCents), l.currency, l.kind === "credit" ? "" : ctx.t(`state_${l.state}`), l.statementNo ? L.noText(l.statementNo) : ""]);
    },
  },
};
