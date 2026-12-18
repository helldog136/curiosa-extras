// Hand-written streams — community module of Curiosa. For people without an online calendar: they write their streams here (title, day, time, games,
// "every week") and the streams are offered to the other modules like those of any calendar (topic `planning.slot`). It knows no consumer: the schedule shows them, the chat bot reads them, without knowing where they come from.
// The streams are kept in the module's storage. The pure logic (checks, repetition) is in schedule.mjs.
const V = new URL(import.meta.url).search;   // the same "version" for the neighbour files: never old code in memory after an update
const { cleanStream, slotsOf, parseDate } = await import(`./schedule.mjs${V}`);
const { isValidTimeZone } = await import(`./zone.mjs${V}`);
export { cleanStream, slotsOf };

const COLLECTION = "streams";
const MAX_STREAMS = 500;
const MAX_ITEMS = 200;
const DAY = 86_400_000;
const DEFAULT_ZONE = "Europe/Paris";
const text = (v) => String(v ?? "").trim();

/** Time zone of the typed times: the one of the setting, else the default one. */
function zoneOf(ctx) {
  const tz = text(ctx.setting("timezone"));
  return isValidTimeZone(tz) ? tz : DEFAULT_ZONE;
}
const rowsOf = async (ctx) => (await ctx.api.store.list(COLLECTION, { limit: MAX_STREAMS })).filter((r) => r?.data && typeof r.data === "object");

/** Asked range (Date) -> bounded [from, to]; without a range: now → +60 days, 400 days at most. */
function windowOf({ from, to } = {}, now = Date.now()) {
  const a = from instanceof Date && !Number.isNaN(from.getTime()) ? from : null, b = to instanceof Date && !Number.isNaN(to.getTime()) ? to : null;
  const lo = a ?? new Date(now);
  let hi = b ?? new Date(lo.getTime() + 60 * DAY);
  if (hi.getTime() < lo.getTime()) hi = lo;
  if (hi.getTime() - lo.getTime() > 400 * DAY) hi = new Date(lo.getTime() + 400 * DAY);
  return [lo, hi];
}

export default {
  exports: {
    /** The slots of the asked range, cancelled ones included (with their status: the reader decides). */
    async "planning.slot"(ctx, { limit, from, to } = {}) {
      const [lo, hi] = windowOf({ from, to });
      const timeZone = zoneOf(ctx), untitled = ctx.t("untitled");
      const items = (await rowsOf(ctx)).flatMap((r) => slotsOf(r.id, r.data, { from: lo, to: hi, timeZone, untitled }));
      items.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id < b.id ? -1 : 1));
      return items.slice(0, Math.min(MAX_ITEMS, Math.max(1, Math.trunc(Number(limit)) || 50)));
    },
  },

  async adminPanel(ctx, { query } = {}) {
    const t = ctx.t, tz = zoneOf(ctx);
    const rows = await rowsOf(ctx);
    const form = (r) => {
      const d = r?.data ?? {};
      return {
        type: "adminForm", action: "save", title: r ? `${t("edit")} — ${d.title}` : t("add"), submitLabel: t("save"), ...(r ? { cancelHref: "?", presentation: "dialog" } : {}),
        fields: [
          { name: "id", kind: "hidden", value: r?.id ?? "" },
          { name: "title", label: t("fTitle"), required: true, value: d.title ?? "" },
          { name: "startDate", label: t("fDate"), kind: "date", required: true, value: d.startDate ?? "" },
          { name: "startTime", label: t("fStartTime"), help: t("hStartTime"), value: d.startTime ?? "" },
          { name: "endTime", label: t("fEndTime"), help: t("hEndTime"), value: d.endTime ?? "" },
          { name: "games", label: t("fGames"), help: t("hGames"), value: (d.games ?? []).join(", ") },
          { name: "partners", label: t("fPartners"), help: t("hPartners"), example: t("exPartners"), folded: true, value: (d.partners ?? []).join(", ") },
          { name: "allDay", label: t("fAllDay"), help: t("hAllDay"), kind: "switch", folded: true, value: d.allDay ? "on" : "" },
          { name: "repeat", label: t("fRepeat"), folded: true, kind: "select", options: [{ value: "none", label: t("repeatNone") }, { value: "weekly", label: t("repeatWeekly") }], value: d.repeat === "weekly" ? "weekly" : "none" },
          { name: "repeatUntil", label: t("fRepeatUntil"), help: t("hRepeatUntil"), folded: true, kind: "date", value: d.repeatUntil ?? "" },
          { name: "skip", label: t("fSkip"), help: t("hSkip"), folded: true, value: (d.skip ?? []).join(", ") },
          { name: "cancelled", label: t("fCancelled"), help: t("hCancelled"), kind: "switch", folded: true, value: d.cancelled ? "on" : "" },
        ],
      };
    };
    const editing = query?.edit && rows.find((r) => r.id === query.edit);
    if (editing) return [form(editing)];

    const dayFmt = new Intl.DateTimeFormat(ctx.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const when = (d) => {
      const day = parseDate(d.startDate);
      const label = day ? dayFmt.format(new Date(Date.UTC(day.y, day.m - 1, day.d))) : d.startDate;
      return d.allDay ? `${label} · ${t("allDay")}` : `${label} · ${d.startTime}${d.endTime ? `–${d.endTime}` : ""}`;
    };
    const repeat = (d) => (d.repeat === "weekly" ? (d.repeatUntil ? t("repeatWeeklyUntil", { date: d.repeatUntil }) : t("repeatWeekly")) : "");   // what is the same on every row (no repeat, planned) is not written (R14)
    const sorted = [...rows].sort((a, b) => String(a.data.startDate).localeCompare(String(b.data.startDate)) || String(a.data.startTime).localeCompare(String(b.data.startTime)));
    return [
      { type: "markdown", text: t("intro", { tz }) },
      { type: "heading", text: t("listTitle", { n: rows.length }) },
      sorted.length
        ? { type: "table", searchable: true, truncate: [1, 2, 3], columns: [t("colWhen"), t("colTitle"), t("colGames"), t("colWith"), t("colRepeat"), t("colState")], rows: sorted.map((r) => [when(r.data), r.data.title, (Array.isArray(r.data.games) ? r.data.games : []).join(", "), (Array.isArray(r.data.partners) ? r.data.partners : []).join(", "), repeat(r.data), r.data.cancelled ? t("stateCancelled") : ""]), rowIds: sorted.map((r) => r.id), rowActions: [{ label: t("actEdit"), href: "?edit={id}", presentation: "dialog" }, { label: t("actDelete"), action: "remove", confirm: t("confirmDelete"), danger: true, inMenu: true }] }
        : { type: "markdown", text: t("none") },
      form(null),
    ];
  },

  mcp: {
    /**
     * (1.5.0) The streams as they are stored, soonest day first: what the form shows, under the names of its fields. `stream_save` (the bridged Save button)
     * replaces a whole stream, so an assistant reads here first and sends every value back. Nothing private: the Twitch names of partners are those of the schedule.
     */
    async streams_list(ctx, args = {}) {
      const limit = Math.min(MAX_STREAMS, Math.max(1, Math.trunc(Number(args.limit)) || 100));
      const list = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string") : []);
      const rows = [...(await rowsOf(ctx))].sort((a, b) => String(a.data.startDate).localeCompare(String(b.data.startDate)) || String(a.data.startTime).localeCompare(String(b.data.startTime)));
      return {
        timezone: zoneOf(ctx), total: rows.length,
        streams: rows.slice(0, limit).map(({ id, data: d }) => ({
          id, title: String(d.title ?? ""), startDate: String(d.startDate ?? ""), startTime: String(d.startTime ?? ""), endTime: String(d.endTime ?? ""),
          games: list(d.games), partners: list(d.partners), allDay: d.allDay === true, repeat: d.repeat === "weekly" ? "weekly" : "none",
          repeatUntil: String(d.repeatUntil ?? ""), skip: list(d.skip), cancelled: d.cancelled === true,
        })),
      };
    },
  },

  adminActions: {
    async save(ctx, v) {
      const t = ctx.t;
      const r = cleanStream(v);
      if (r.error === "errPartners" || r.error === "errPartnersMax") return { errors: { partners: t(r.error, { pseudo: r.pseudo ?? "" }) } };
      if (r.error) return { error: t(r.error) };
      if (v.id) {
        if (!(await ctx.api.store.get(v.id))) return { error: t("notFound") };
        await ctx.api.store.update(v.id, r.stream);
      } else {
        if ((await ctx.api.store.count(COLLECTION)) >= MAX_STREAMS) return { error: t("errMax", { n: MAX_STREAMS }) };
        await ctx.api.store.add(COLLECTION, r.stream);
      }
      return v.id ? { ok: t("saved") } : { ok: t("saved"), redirect: "?" };   // the edit window closes by itself on success
    },
    async remove(ctx, v) {
      const row = v.id ? await ctx.api.store.get(v.id) : null;
      if (!row) return { error: ctx.t("notFound") };
      await ctx.api.store.remove(row.id);
      return { ok: ctx.t("removed") };
    },
  },
};
