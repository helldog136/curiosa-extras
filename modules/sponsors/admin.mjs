// Sponsors: the "On screen" part of the administration: the section of the card editor, the tab with the table of the published cards, and their actions.
// Every action checks the right `premium.edit` ON THE SERVER: the actions of an editor section are open to the Editors by default, hiding is never the protection.
const v = new URL(import.meta.url).search; // the module version propagates to the neighbouring files (otherwise the old code would stay cached after an update)
const { HOOK_MAX, can, PREMIUM_RIGHT, cleanHook, cleanCommand, rows, published, isPremium, premiumSplit, counted, setPremium, saveOnScreen, pendingPartners } = await import(`./data.mjs${v}`);

const TAB = "screen";
const shareWords = (t) => ({ search: t("shareSearch"), noMatch: t("shareNoMatch"), never: t("shareNever") });

/** The two text fields shared by the editor section and the window: errors sit under their field, with an example. */
function readTexts(ctx, values) {
  const hook = cleanHook(values.hook), command = cleanCommand(values.command);
  const errors = { ...(hook.error ? { hook: ctx.t(hook.error, { n: HOOK_MAX, example: ctx.t("exHook") }) } : {}), ...(command.error ? { command: ctx.t(command.error, { example: ctx.t("exCommand") }) } : {}) };
  return { hook: hook.value, command: command.value, errors };
}

export default {
  // ── Section of the card editor (`entryPanels` of the manifest): premium, hook and command of THIS card ──────────────
  entryPanels: {
    screen: {
      async render(ctx, entry) {
        // Every instance of this module provides the section: each one shows it only on its own cards.
        if (entry.instance !== ctx.instance.key) return [];
        if (!can(ctx, PREMIUM_RIGHT)) return [];
        const row = (await rows(ctx)).find((r) => r.data.entryId === entry.id);
        return [{
          type: "adminForm", action: "save", submitLabel: ctx.t("saveSubmit"),
          fields: [
            { name: "premium", kind: "checkbox", label: ctx.t("premiumField"), help: ctx.t("premiumHelp"), value: row && isPremium(row) ? "on" : "" },
            { name: "hook", label: ctx.t("hook"), help: ctx.t("hookHelp", { n: HOOK_MAX }), example: ctx.t("exHook"), value: row?.data.hook ?? "" },
            { name: "command", label: ctx.t("command"), help: ctx.t("commandHelp"), example: ctx.t("exCommand"), value: row?.data.command ?? "" },
          ],
        }];
      },
      actions: {
        async save(ctx, entry, values) {
          if (entry.instance !== ctx.instance.key) return { error: ctx.t("notFound") };
          if (!can(ctx, PREMIUM_RIGHT)) return { error: ctx.t("premiumDenied") };
          const { hook, command, errors } = readTexts(ctx, values);
          if (Object.keys(errors).length) return { errors };
          await setPremium(ctx, entry.id, values.premium === "on", { hook, command });
          return { ok: ctx.t(entry.published || values.premium !== "on" ? "saved" : "savedDraft") };
        },
      },
    },
  },

  // ── Tab "On screen": the published cards, who is premium, and the window of each ─────────────────────────────────
  async adminPanel(ctx, { query }) {
    const t = ctx.t;
    const [rowList, pub, pending] = await Promise.all([rows(ctx), published(ctx), pendingPartners(ctx)]);
    const pubIds = new Set(pub.map((e) => e.id));
    const split = premiumSplit(ctx, rowList, pubIds);
    const premiumCount = Object.keys(split).length;
    const rowOf = (id) => rowList.find((r) => r.data.entryId === id);
    const canPremium = can(ctx, PREMIUM_RIGHT);
    const blocks = [];

    // The window of one card: hook, command and (two premium cards or more) the split.
    const target = canPremium && typeof query.screen === "string" ? pub.find((e) => e.id === query.screen) : undefined;
    if (target) {
      const row = rowOf(target.id);
      const premium = counted(rowList, pubIds).map((r) => pub.find((e) => e.id === r.data.entryId)).filter(Boolean).sort((a, b) => String(a.title).localeCompare(String(b.title)));
      blocks.push({
        type: "adminForm", presentation: "dialog", action: "saveScreen", tab: TAB,
        title: t("screenTitle", { name: target.title }), submitLabel: t("screenSubmit"), cancelHref: "?",
        fields: [
          { name: "id", kind: "hidden", value: target.id },
          { name: "hook", label: t("hook"), help: t("hookHelp", { n: HOOK_MAX }), example: t("exHook"), value: row?.data.hook ?? "" },
          { name: "command", label: t("command"), help: t("commandHelp"), example: t("exCommand"), value: row?.data.command ?? "" },
          ...(row && isPremium(row) && premium.length > 1 ? [{ name: "split", kind: "shares", label: t("shareLabel"), value: JSON.stringify(split), words: shareWords(t),
            shares: premium.map((e) => ({ id: e.id, label: e.title, ...(e.cover ? { image: { src: e.cover, alt: e.title } } : {}) })) }] : []),
        ],
      });
    }

    blocks.push({ type: "markdown", text: t("screenIntro"), tab: TAB });
    // A premium partner that no card could be matched to: said once, with the way to the list. Nothing when there is none.
    if (pending.length) {
      blocks.push({ type: "markdown", tab: TAB, text: `**⚠** ${t(pending.length === 1 ? "pending1" : "pendingN", { n: pending.length, names: pending.map((p) => p.title).join(", ") })}` });
      blocks.push({ type: "links", tab: TAB, items: [{ label: t("openList"), href: "/admin/entries" }] });
    }
    if (!pub.length) { blocks.push({ type: "markdown", text: t("none"), tab: TAB }); return blocks; }

    const sorted = [...pub].sort((a, b) => Number(isPremium(rowOf(b.id)) && pubIds.has(b.id)) - Number(isPremium(rowOf(a.id)) && pubIds.has(a.id)) || String(a.title).localeCompare(String(b.title)));
    const premiumCell = (e) => {
      const on = isPremium(rowOf(e.id));
      if (!canPremium) return on ? { text: t("premium"), badge: "accent" } : "";
      return { text: on ? t("premium") : "", switch: { on, action: "setTier", label: e.title, onText: t("premiumOn"), offText: t("premiumOff"), ...(on && premiumCount > 1 && split[e.id] === 0 ? { note: t("premiumZero") } : {}) } };
    };
    blocks.push({
      type: "table", tab: TAB,
      columns: [t("colSponsor"), t("premium"), t("colShare")],
      rows: sorted.map((e) => [e.title, premiumCell(e), e.id in split ? `${split[e.id]} %` : ""]),
      rowIds: sorted.map((e) => e.id),
      searchable: true,
      filters: premiumCount ? [{ column: 1, allLabel: t("allSponsors") }] : [],
      truncate: [0],
      rowActions: canPremium ? [{ label: t("edit"), href: "?screen={id}", presentation: "dialog" }] : [],
    });
    return blocks;
  },

  adminActions: {
    // The premium switch: the action says the state wanted (`enabled` "1" or "0"), it never flips anything.
    async setTier(ctx, values) {
      if (!can(ctx, PREMIUM_RIGHT)) return { error: ctx.t("premiumDenied") };
      if (values.enabled !== "1" && values.enabled !== "0") return { error: ctx.t("notFound") };
      if (!(await published(ctx)).some((e) => e.id === values.id)) return { error: ctx.t("notFound") };
      await setPremium(ctx, values.id, values.enabled === "1");
      return { ok: ctx.t(values.enabled === "1" ? "premiumSet" : "premiumUnset") };
    },
    async saveScreen(ctx, values) {
      if (!can(ctx, PREMIUM_RIGHT)) return { error: ctx.t("premiumDenied") };
      const { hook, command, errors } = readTexts(ctx, values);
      if (Object.keys(errors).length) return { errors };
      // The shares field always posts readable text; anything else is a form the window did not make, and it must never become "equal shares" by accident.
      const raw = values.split === undefined || !String(values.split).trim() ? undefined : values.split;
      if (raw !== undefined) { try { JSON.parse(raw); } catch { return { error: ctx.t("shareInvalid") }; } }
      if (!(await published(ctx)).some((e) => e.id === values.id)) return { error: ctx.t("notFound") };
      await saveOnScreen(ctx, values.id, { hook, command, split: raw });
      return { ok: ctx.t("saved") };
    },
  },
};
