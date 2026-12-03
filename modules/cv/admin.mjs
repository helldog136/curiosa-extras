// Curriculum vitae : l'administration. Une liste à la fois (Expérience, Formation, Compétences, Langues, Liens) ; « Ajouter » s'ouvre en fenêtre avec deux champs,
// le reste est replié sous « Plus d'options ». L'ordre se change par « Monter / Descendre » (au clavier comme à la souris), jamais par glisser-déposer obligatoire.

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { LIMITS, clean, isLocale, safeUrl, hrefOf, parsePeriod, periodText, periodLabel } = await import(`./text.mjs${v}`);
const { SECTIONS, LEVEL_KEY, sectionOf } = await import(`./sections.mjs${v}`);
const { loadRows, addRow, updateRow, removeRow, moveRow, setShown, countAll } = await import(`./data.mjs${v}`);
const { exampleRows } = await import(`./example.mjs${v}`);

/** Les langues du site, la langue par défaut d'abord. */
export const localesOf = (ctx) => [ctx.defaultLocale, ...ctx.locales.filter((l) => l !== ctx.defaultLocale)].filter((l, i, a) => isLocale(l) && a.indexOf(l) === i);
const here = (ctx) => `/admin/instances/${ctx.instance.id}`;
const langName = (l, shown) => { try { return new Intl.DisplayNames([shown], { type: "language" }).of(l) ?? l.toUpperCase(); } catch { return l.toUpperCase(); } };

/** Le titre d'une ligne : la langue de l'écran d'abord, puis celle du site, puis n'importe laquelle. */
export function titleOf(ctx, row) {
  for (const l of [ctx.locale, ctx.defaultLocale, ...Object.keys(row.tr)]) if (row.tr[l]?.title) return row.tr[l].title;
  return ctx.t("untitled");
}

// ── Le formulaire d'une ligne ────────────────────────────────────────────────────────

function rowForm(ctx, section, row) {
  const langs = localesOf(ctx);
  const [main, ...others] = langs;
  const fields = [
    { name: "s", kind: "hidden", label: "s", value: section.id },
    { name: "id", kind: "hidden", label: "id", value: row?.id ?? "" },
    { name: `title_${main}`, label: ctx.t(section.t.fieldTitle), value: row?.tr[main]?.title ?? "", required: !others.length, example: ctx.t(section.t.exampleTitle) },
  ];
  if (section.org) fields.push({ name: "org", label: ctx.t(section.t.fieldOrg), value: row?.org ?? "", example: ctx.t(section.t.exampleOrg) });
  if (section.urlRequired) fields.push({ name: "url", kind: "url", label: ctx.t("fieldUrl"), value: row?.url ?? "", required: true, example: "https://www.exemple.org" });
  if (section.levelRequired) fields.push({ name: "level", kind: "select", label: ctx.t("fieldLevel"), value: row?.level || section.level[2], options: section.level.map((o) => ({ value: o, label: ctx.t(LEVEL_KEY[o]) })) });
  // Plus d'options : ce qui sert rarement, jamais mélangé aux champs du chemin court.
  for (const l of others) fields.push({ name: `title_${l}`, label: ctx.t("fieldTitleIn", { label: ctx.t(section.t.fieldTitle), lang: langName(l, ctx.locale) }), value: row?.tr[l]?.title ?? "", folded: true });
  if (section.period) fields.push({ name: "period", kind: "period", label: ctx.t("fieldPeriod"), value: row?.period ? periodText(row.period) : "", openEnded: true, folded: true, help: ctx.t("periodHelp") });
  if (section.place) fields.push({ name: "place", label: ctx.t("fieldPlace"), value: row?.place ?? "", folded: true, example: ctx.t("examplePlace") });
  if (section.level && !section.levelRequired) fields.push({ name: "level", kind: "select", label: ctx.t("fieldLevel"), value: row?.level ?? "", options: section.level.map((o) => ({ value: o, label: o ? ctx.t(LEVEL_KEY[o]) : ctx.t("levelNone") })), folded: true });
  if (section.text) for (const l of langs) fields.push({ name: `text_${l}`, kind: "textarea", label: langs.length > 1 ? ctx.t("fieldTextIn", { lang: langName(l, ctx.locale) }) : ctx.t("fieldText"), value: row?.tr[l]?.text ?? "", folded: true });
  if (section.url && !section.urlRequired) fields.push({ name: "url", kind: "url", label: ctx.t("fieldUrl"), value: row?.url ?? "", folded: true, example: "https://www.exemple.org" });
  return {
    type: "adminForm", presentation: "dialog", action: "save", title: ctx.t(row ? section.t.editTitle : section.t.addTitle),
    submitLabel: ctx.t(section.t.saveButton), cancelHref: `?s=${section.id}`, fields,
    ...(row ? { secondaryAction: { label: ctx.t(section.t.removeButton), action: "remove", confirm: ctx.t(section.t.confirmRemove) } } : {}),
  };
}

// ── Le panneau ───────────────────────────────────────────────────────────────────────────

const levelText = (ctx, section, row) => (row.level ? ctx.t(LEVEL_KEY[row.level]) : "");

export async function adminPanel(ctx, { query } = {}) {
  const q = query ?? {};
  const blocks = [];
  const counts = {};
  for (const s of SECTIONS) counts[s.id] = await ctx.api.store.count(s.collection);
  if (Object.values(counts).every((n) => n === 0)) {
    blocks.push({ type: "markdown", text: ctx.t("emptyText") });
    blocks.push({ type: "adminForm", action: "seedExample", submitLabel: ctx.t("seedButton"), fields: [] });
  }
  const section = sectionOf(typeof q.s === "string" ? q.s : "") ?? SECTIONS[0];
  const rows = await loadRows(ctx, section);

  blocks.push({ type: "links", items: SECTIONS.map((s) => ({ label: `${ctx.t(s.t.tab)} (${counts[s.id]})`, href: `?s=${s.id}` })) });
  blocks.push({ type: "heading", text: ctx.t(section.t.tab) });
  blocks.push({ type: "links", items: [{ label: ctx.t(section.t.addButton), href: `?s=${section.id}&new=1`, presentation: "dialog" }] });

  const wanted = typeof q.edit === "string" ? rows.find((r) => r.id === q.edit) : undefined;
  if (wanted) blocks.push(rowForm(ctx, section, wanted));
  else if (q.new === "1" || q.new === 1) blocks.push(rowForm(ctx, section, null));

  const cols = [ctx.t(section.t.colTitle)];
  if (section.org) cols.push(ctx.t(section.t.colOrg));
  if (section.period) cols.push(ctx.t("colPeriod"));
  if (section.level) cols.push(ctx.t("colLevel"));
  if (section.urlRequired) cols.push(ctx.t("colUrl"));  // the address is a column only for the list of links; elsewhere it is a rare optional field
  // Long text is cut with « … » (full text in the tooltip): the title, the organisation and the address, never the period or the level. `truncate` takes column NUMBERS.
  const cut = [0, ...(section.org ? [1] : []), ...(section.urlRequired ? [cols.length - 1] : [])];
  cols.push(ctx.t("colShown"));  // last column: the switch that shows the row in the résumé (a row added by an assistant starts hidden)
  blocks.push({
    type: "table", columns: cols, searchable: true, truncate: cut,
    rows: rows.map((r) => {
      const out = [titleOf(ctx, r)];
      if (section.org) out.push(r.org);
      if (section.period) out.push(periodLabel(r.period, ctx.locale, ctx.t("since")));
      if (section.level) out.push(levelText(ctx, section, r));
      if (section.urlRequired) out.push(r.url);
      // R37: the usual state (shown) writes no word; only the exception ("Hidden") does. The accessible name keeps the object and the state.
      out.push({ text: r.shown ? "" : ctx.t("hiddenState"), switch: { on: r.shown, action: "setShown", label: titleOf(ctx, r), onText: ctx.t("switchOn"), offText: ctx.t("switchOff") } });
      return out;
    }),
    rowIds: rows.map((r) => r.id),
    rowActions: [
      { label: ctx.t("actEdit"), href: `?s=${section.id}&edit={id}`, presentation: "dialog" },
      { label: ctx.t("actUp"), action: "up", inMenu: true },
      { label: ctx.t("actDown"), action: "down", inMenu: true },
      { label: ctx.t("actRemove"), action: "remove", confirm: ctx.t(section.t.confirmRemove), danger: true, inMenu: true },
    ],
  });
  return blocks;
}

// ── Les actions ──────────────────────────────────────────────────────────────────────────

const ok = (ctx, s, key) => ({ ok: ctx.t(key), redirect: `?s=${s}` });

/** Lit le formulaire d'une ligne : renvoie { row } ou { errors } (une erreur par champ, avec ce qu'il faut faire). */
export function readForm(ctx, section, values) {
  const langs = localesOf(ctx);
  const tr = {};
  for (const l of langs) {
    const title = clean(values[`title_${l}`], section.title.max);
    const text = section.text ? clean(values[`text_${l}`], LIMITS.text, true) : "";
    if (title || text) tr[l] = { title, text };
  }
  const errors = {};
  // Too long: an error under the field with the number, never a silent cut (the text kept is what the person typed).
  const tooLong = (name, max) => { const n = String(values[name] ?? "").trim().length; if (n > max) errors[name] = ctx.t("errTooLong", { max, count: n }); };
  for (const l of langs) { tooLong(`title_${l}`, section.title.max); if (section.text) tooLong(`text_${l}`, LIMITS.text); }
  if (section.org) tooLong("org", LIMITS.org);
  if (section.place) tooLong("place", LIMITS.place);
  if (!Object.values(tr).some((t) => t.title) && !Object.keys(errors).length) errors[`title_${langs[0]}`] = ctx.t(section.t.errTitle);
  const period = section.period ? String(values.period ?? "").trim() : "";
  const parsed = period ? parsePeriod(period) : null;
  if (period && !parsed) errors.period = ctx.t("errPeriod");
  const urlRaw = section.url ? clean(values.url, 1200) : "";
  const href = urlRaw ? hrefOf(urlRaw) : "";
  // The address as it will be written (normalised, accents encoded): it is its length that counts, and it is never cut.
  if (href && href.length > LIMITS.url) errors.url = ctx.t("errTooLong", { max: LIMITS.url, count: href.length });
  const url = urlRaw && !errors.url ? safeUrl(urlRaw) : "";
  if (urlRaw && !url && !errors.url) errors.url = ctx.t("errUrl");
  else if (section.urlRequired && !url && !errors.url) errors.url = ctx.t("errUrl");
  let level = "";
  if (section.level) {
    level = String(values.level ?? "");
    if (!section.level.includes(level)) level = section.levelRequired ? section.level[2] : "";
  }
  if (Object.keys(errors).length) return { errors };
  return { row: { tr, org: section.org ? clean(values.org, LIMITS.org) : "", place: section.place ? clean(values.place, LIMITS.place) : "", period: parsed, level, url } };
}

/** La liste d'une ligne, retrouvée par ce qu'elle porte (`s`) : un enregistrement ne dit pas sa collection. */
export const sectionOfRecord = (rec) => (rec && typeof rec.data?.s === "string" ? sectionOf(rec.data.s) : null);

export const adminActions = {
  async save(ctx, values) {
    const section = sectionOf(values.s);
    if (!section) return { error: ctx.t("errUnknown") };
    const read = readForm(ctx, section, values);
    if (read.errors) return { errors: read.errors };
    if (values.id) {
      const done = await updateRow(ctx, section, values.id, read.row);
      return done ? ok(ctx, section.id, "saved") : { error: ctx.t("errGone") };
    }
    const id = await addRow(ctx, section, read.row);
    return id ? ok(ctx, section.id, "added") : { error: ctx.t("errFull", { max: LIMITS.rows }) };
  },
  async remove(ctx, values) {
    const rec = await ctx.api.store.get(values.id);
    const section = sectionOfRecord(rec);
    if (!section) return { error: ctx.t("errGone") };
    await removeRow(ctx, values.id);
    return ok(ctx, section.id, "removed");
  },
  /** L'interrupteur « Afficher dans le CV » : l'action DIT l'état voulu (`enabled` : « 1 » ou « 0 »), elle n'inverse rien. */
  async setShown(ctx, values) {
    const rec = await ctx.api.store.get(values.id);
    const section = sectionOfRecord(rec);
    if (!section || !(await setShown(ctx, section, values.id, values.enabled === "1"))) return { error: ctx.t("errGone") };
    return { ok: ctx.t(values.enabled === "1" ? "shownDone" : "hiddenDone") };
  },
  async up(ctx, values) { return move(ctx, values.id, -1); },
  async down(ctx, values) { return move(ctx, values.id, 1); },
  /** L'exemple (Camille Exemple), seulement quand le CV est encore vide : jamais par-dessus le travail de quelqu'un. */
  async seedExample(ctx) {
    if ((await countAll(ctx)) > 0) return { error: ctx.t("errNotEmpty") };
    for (const [id, rows] of Object.entries(exampleRows(localesOf(ctx)))) {
      const section = sectionOf(id);
      for (const row of rows) await addRow(ctx, section, row);
    }
    return { ok: ctx.t("seeded"), redirect: "?s=experience" };
  },
};

async function move(ctx, id, step) {
  const rec = await ctx.api.store.get(id);
  const section = sectionOfRecord(rec);
  if (!section) return { error: ctx.t("errGone") };
  await moveRow(ctx, section, id, step);
  return { redirect: `?s=${section.id}` };
}
