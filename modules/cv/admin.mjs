// Curriculum vitae: the administration. At the top, the "Identity" card (name, target job; place and contact details folded, each with its state): one summary line and one "Edit" button.
// Below, one list at a time (Experience, Education, Skills, Languages, Links); "Add" opens a window with two fields, the rest is folded under "More options".
// Experience and education follow their dates (setting "Order of experience and education"); in "Manual" mode, and for the other lists, the order changes with "Move up / Move down" (keyboard or mouse), never by a mandatory drag and drop.

// Each neighbouring file is imported WITH the version of the main file: otherwise a hot update would keep the old one (see docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { LIMITS, clean, isLocale, safeUrl, hrefOf, parsePeriod, periodText, periodLabel, emailOf, phoneOf, stateOf, techList, kindOf } = await import(`./text.mjs${v}`);
const { SECTIONS, LEVEL_KEY, KINDS, KIND_KEY, sectionOf } = await import(`./sections.mjs${v}`);
const { loadOrdered, byDate, addRow, updateRow, removeRow, moveRow, setShown, countAll, loadIdentity, saveIdentity, identityEmpty, summaryEmpty, printStyleOf, ensurePrintStyle } = await import(`./data.mjs${v}`);
const { exampleRows, exampleSummary } = await import(`./example.mjs${v}`);

/** The languages of the site, the default language first. */
export const localesOf = (ctx) => [ctx.defaultLocale, ...ctx.locales.filter((l) => l !== ctx.defaultLocale)].filter((l, i, a) => isLocale(l) && a.indexOf(l) === i);
const here = (ctx) => `/admin/instances/${ctx.instance.id}`;
const langName = (l, shown) => { try { return new Intl.DisplayNames([shown], { type: "language" }).of(l) ?? l.toUpperCase(); } catch { return l.toUpperCase(); } };

/** The title of a row: the language of the screen first, then the one of the site, then any. */
export function titleOf(ctx, row) {
  for (const l of [ctx.locale, ctx.defaultLocale, ...Object.keys(row.tr)]) if (row.tr[l]?.title) return row.tr[l].title;
  return ctx.t("untitled");
}

// ── The form of a row ────────────────────────────────────────────────────────────────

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
  // More options: what is rarely used, never mixed with the fields of the short path.
  for (const l of others) fields.push({ name: `title_${l}`, label: ctx.t("fieldTitleIn", { label: ctx.t(section.t.fieldTitle), lang: langName(l, ctx.locale) }), value: row?.tr[l]?.title ?? "", folded: true });
  if (section.period) fields.push({ name: "period", kind: "period", label: ctx.t("fieldPeriod"), value: row?.period ? periodText(row.period) : "", openEnded: true, folded: true, help: ctx.t("periodHelp") });
  if (section.kind) fields.push({ name: "kind", kind: "select", label: ctx.t("fieldKind"), value: row?.kind || "professional", options: KINDS.map((k) => ({ value: k, label: ctx.t(KIND_KEY[k]) })), folded: true });
  if (section.place) fields.push({ name: "place", label: ctx.t("fieldPlace"), value: row?.place ?? "", folded: true, example: ctx.t("examplePlace") });
  if (section.tech) fields.push({ name: "tech", label: ctx.t("fieldTech"), value: row?.tech ?? "", folded: true, example: ctx.t("exampleTech") });
  if (section.level && !section.levelRequired) fields.push({ name: "level", kind: "select", label: ctx.t("fieldLevel"), value: row?.level ?? "", options: section.level.map((o) => ({ value: o, label: o ? ctx.t(LEVEL_KEY[o]) : ctx.t("levelNone") })), folded: true });
  if (section.group) for (const l of langs) fields.push({ name: `text_${l}`, label: langs.length > 1 ? ctx.t("fieldGroupIn", { lang: langName(l, ctx.locale) }) : ctx.t("fieldGroup"), value: row?.tr[l]?.text ?? "", folded: true, example: ctx.t("exampleGroup") });
  if (section.text) for (const l of langs) fields.push({ name: `text_${l}`, kind: "textarea", label: langs.length > 1 ? ctx.t("fieldTextIn", { lang: langName(l, ctx.locale) }) : ctx.t("fieldText"), value: row?.tr[l]?.text ?? "", folded: true, example: ctx.t("exampleText"), help: ctx.t("helpText") });
  if (section.url && !section.urlRequired) fields.push({ name: "url", kind: "url", label: ctx.t("fieldUrl"), value: row?.url ?? "", folded: true, example: "https://www.exemple.org" });
  return {
    type: "adminForm", presentation: "dialog", action: "save", title: ctx.t(row ? section.t.editTitle : section.t.addTitle),
    submitLabel: ctx.t(section.t.saveButton), cancelHref: `?s=${section.id}`, fields,
    ...(row ? { secondaryAction: { label: ctx.t(section.t.removeButton), action: "remove", confirm: ctx.t(section.t.confirmRemove) } } : {}),
  };
}

// ── The "Identity" card ──────────────────────────────────────────────────────────────────

const STATE_KEY = { both: "stateBoth", page: "statePage", hidden: "stateHidden" };
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
/** Escapes what would mean something in Markdown: the summary line shows text written by the person. */
const mdText = (t) => String(t ?? "").replace(/[\\`*_{}\[\]()<>#+!|~&]/g, "\\$&").replace(/^-/, "\\-");

async function identityForm(ctx, identity, sectionId) {
  const langs = localesOf(ctx);
  const [main, ...others] = langs;
  const options = ["both", "page", "hidden"].map((o) => ({ value: o, label: ctx.t(STATE_KEY[o]) }));
  const fields = [
    { name: "s", kind: "hidden", label: "s", value: sectionId },
    { name: "name", label: ctx.t("fieldName"), value: identity.name, example: ctx.t("exampleName"), help: ctx.t("helpIdentity") },
    { name: `title_${main}`, label: ctx.t("fieldHeadline"), value: identity.tr[main]?.title ?? "", example: ctx.t("exampleHeadline") },
    { name: `summary_${main}`, kind: "textarea", label: ctx.t("fieldSummary"), value: identity.summary[main] ?? "", example: ctx.t("exampleSummary"), help: ctx.t("helpSummary") },
  ];
  // More options: the place, the other languages, the contact details; each with its state ("Hidden" at the start).
  for (const l of others) fields.push({ name: `title_${l}`, label: ctx.t("fieldTitleIn", { label: ctx.t("fieldHeadline"), lang: langName(l, ctx.locale) }), value: identity.tr[l]?.title ?? "", folded: true });
  for (const l of others) fields.push({ name: `summary_${l}`, kind: "textarea", label: ctx.t("fieldTitleIn", { label: ctx.t("fieldSummary"), lang: langName(l, ctx.locale) }), value: identity.summary[l] ?? "", folded: true });
  fields.push({ name: "place", label: ctx.t("fieldPlace"), value: identity.place, folded: true, example: ctx.t("examplePlace") });
  fields.push({ name: "email", kind: "email", label: ctx.t("fieldEmail"), value: identity.email, folded: true, example: ctx.t("exampleEmail") });
  fields.push({ name: "emailState", kind: "segmented", label: ctx.t("stateEmail"), value: identity.emailState, options, folded: true, help: ctx.t("helpState") });
  fields.push({ name: "phone", label: ctx.t("fieldPhone"), value: identity.phone, folded: true, example: ctx.t("examplePhone") });
  fields.push({ name: "phoneState", kind: "segmented", label: ctx.t("statePhone"), value: identity.phoneState, options, folded: true, help: ctx.t("helpState") });
  fields.push({ name: "profile", kind: "url", label: ctx.t("fieldProfile"), value: identity.profile, folded: true, example: "https://www.example.org/camille-exemple" });
  fields.push({ name: "profileState", kind: "segmented", label: ctx.t("stateProfile"), value: identity.profileState, options, folded: true, help: ctx.t("helpState") });
  fields.push({ name: "printStyle", kind: "segmented", label: ctx.t("fieldPrintStyle"), value: await printStyleOf(ctx, identity), options: [{ value: "sober", label: ctx.t("printSober") }, { value: "site", label: ctx.t("printSite") }], folded: true, help: ctx.t("helpPrintStyle") });
  return {
    type: "adminForm", presentation: "dialog", action: "saveIdentity", title: ctx.t("identityTitle"),
    submitLabel: ctx.t("identitySave"), cancelHref: `?s=${sectionId}`, fields,
  };
}

/** The summary line: who, where, and for each written contact detail where it shows. Nothing is said when nothing is written. */
function identitySummary(ctx, identity) {
  const [main] = localesOf(ctx);
  const headline = [ctx.locale, ctx.defaultLocale, main, ...Object.keys(identity.tr)].map((l) => identity.tr[l]?.title).find(Boolean) ?? "";
  const who = [identity.name, headline].filter(Boolean).join(", ");
  const contact = (label, value, state) => (value ? `${ctx.t(label)} (${lower(ctx.t(STATE_KEY[state]))})` : "");
  const written = summaryEmpty(identity) ? "" : ctx.t("fieldSummary");
  return [who, identity.place, written, contact("fieldEmail", identity.email, identity.emailState), contact("fieldPhone", identity.phone, identity.phoneState), contact("fieldProfile", identity.profile, identity.profileState)].filter(Boolean).map(mdText).join(" · ");
}

// ── The panel ────────────────────────────────────────────────────────────────────────────

const levelText = (ctx, section, row) => (row.level ? ctx.t(LEVEL_KEY[row.level]) : "");

export async function adminPanel(ctx, { query } = {}) {
  const q = query ?? {};
  const blocks = [];
  const identity = await loadIdentity(ctx);
  const counts = {};
  for (const s of SECTIONS) counts[s.id] = await ctx.api.store.count(s.collection);
  if (Object.values(counts).every((n) => n === 0)) {
    blocks.push({ type: "markdown", text: ctx.t("emptyText") });
    blocks.push({ type: "adminForm", action: "seedExample", submitLabel: ctx.t("seedButton"), fields: [] });
  }
  const section = sectionOf(typeof q.s === "string" ? q.s : "") ?? SECTIONS[0];
  const rows = await loadOrdered(ctx, section);
  const dated = byDate(ctx, section);  // the order follows the dates: no Move up / Move down

  // The identity card: one line and one button; the fields live in the window.
  const blank = identityEmpty(identity) && summaryEmpty(identity);
  if (!blank) blocks.push({ type: "markdown", text: identitySummary(ctx, identity) });
  blocks.push({ type: "links", items: [{ label: ctx.t(blank ? "identityAdd" : "identityEdit"), href: `?s=${section.id}&identity=1`, presentation: "dialog" }] });
  if (q.identity === "1" || q.identity === 1) blocks.push(await identityForm(ctx, identity, section.id));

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
      ...(dated ? [] : [{ label: ctx.t("actUp"), action: "up", inMenu: true }, { label: ctx.t("actDown"), action: "down", inMenu: true }]),
      { label: ctx.t("actRemove"), action: "remove", confirm: ctx.t(section.t.confirmRemove), danger: true, inMenu: true },
    ],
  });
  return blocks;
}

// ── The actions ──────────────────────────────────────────────────────────────────────────

const ok = (ctx, s, key) => ({ ok: ctx.t(key), redirect: `?s=${s}` });

/** Reads the form of a row: returns { row } or { errors } (one error per field, saying what to do). */
export function readForm(ctx, section, values) {
  const langs = localesOf(ctx);
  const tr = {};
  for (const l of langs) {
    const title = clean(values[`title_${l}`], section.title.max);
    const text = section.text ? clean(values[`text_${l}`], LIMITS.text, true) : section.group ? clean(values[`text_${l}`], LIMITS.group) : "";
    if (title || text) tr[l] = { title, text };
  }
  const errors = {};
  // Too long: an error under the field with the number, never a silent cut (the text kept is what the person typed).
  const tooLong = (name, max) => { const n = String(values[name] ?? "").trim().length; if (n > max) errors[name] = ctx.t("errTooLong", { max, count: n }); };
  for (const l of langs) { tooLong(`title_${l}`, section.title.max); if (section.text) tooLong(`text_${l}`, LIMITS.text); if (section.group) tooLong(`text_${l}`, LIMITS.group); }
  if (section.org) tooLong("org", LIMITS.org);
  if (section.place) tooLong("place", LIMITS.place);
  if (section.tech) tooLong("tech", LIMITS.tech);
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
  // The kind of a job: "" (never sent: the row keeps the default) or one of the three values; anything else is refused, never guessed.
  let kind = "";
  if (section.kind) {
    const given = String(values.kind ?? "").trim();
    if (given && !KINDS.includes(given)) errors.kind = ctx.t("errKind");
    else kind = given === "professional" ? "" : kindOf(given);
  }
  if (Object.keys(errors).length) return { errors };
  return { row: { kind, tr, org: section.org ? clean(values.org, LIMITS.org) : "", place: section.place ? clean(values.place, LIMITS.place) : "", tech: section.tech ? techList(values.tech).join(", ") : "", period: parsed, level, url } };
}

/** Reads the identity form: returns { identity } or { errors } (one error per field, saying what to do). */
export function readIdentity(ctx, values) {
  const langs = localesOf(ctx);
  const errors = {};
  const tooLong = (name, max) => { const n = String(values[name] ?? "").trim().length; if (n > max) errors[name] = ctx.t("errTooLong", { max, count: n }); };
  tooLong("name", LIMITS.name);
  tooLong("place", LIMITS.place);
  const tr = {};
  const summary = {};
  for (const l of langs) {
    tooLong(`title_${l}`, LIMITS.headline); const title = clean(values[`title_${l}`], LIMITS.headline); if (title) tr[l] = { title };
    tooLong(`summary_${l}`, LIMITS.summary); const text = clean(values[`summary_${l}`], LIMITS.summary); if (text) summary[l] = text;
  }
  const email = String(values.email ?? "").trim();
  if (email && !emailOf(email) && !errors.email) errors.email = ctx.t("errEmail");
  const phone = String(values.phone ?? "").trim();
  if (phone && !phoneOf(phone) && !errors.phone) errors.phone = ctx.t("errPhone");
  const profileRaw = clean(values.profile, 1200);
  const href = profileRaw ? hrefOf(profileRaw) : "";
  if (profileRaw && !href) errors.profile = ctx.t("errUrl");
  else if (href.length > LIMITS.url) errors.profile = ctx.t("errTooLong", { max: LIMITS.url, count: href.length });
  if (Object.keys(errors).length) return { errors };
  return {
    identity: {
      name: clean(values.name, LIMITS.name), tr, summary, place: clean(values.place, LIMITS.place),
      email: emailOf(email), emailState: stateOf(values.emailState),
      phone: phoneOf(phone), phoneState: stateOf(values.phoneState),
      profile: href, profileState: stateOf(values.profileState),
      printStyle: values.printStyle === "sober" || values.printStyle === "site" ? values.printStyle : "",
    },
  };
}

/** The list of a row, found by what it carries (`s`): a record does not say its collection. */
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
    await ensurePrintStyle(ctx);
    const id = await addRow(ctx, section, read.row);
    return id ? ok(ctx, section.id, "added") : { error: ctx.t("errFull", { max: LIMITS.rows }) };
  },
  /** The identity and contact details: never read or written by the assistant tools. */
  async saveIdentity(ctx, values) {
    const read = readIdentity(ctx, values);
    if (read.errors) return { errors: read.errors };
    // A form that does not carry the choice keeps the one already made.
    if (!read.identity.printStyle) read.identity.printStyle = (await loadIdentity(ctx)).printStyle;
    await saveIdentity(ctx, read.identity);
    return { ok: ctx.t("saved"), redirect: `?s=${sectionOf(values.s)?.id ?? SECTIONS[0].id}` };
  },
  async remove(ctx, values) {
    const rec = await ctx.api.store.get(values.id);
    const section = sectionOfRecord(rec);
    if (!section) return { error: ctx.t("errGone") };
    await removeRow(ctx, values.id);
    return ok(ctx, section.id, "removed");
  },
  /** The "Show in the résumé" switch: the action SAYS the wanted state (`enabled`: "1" or "0"), it toggles nothing. */
  async setShown(ctx, values) {
    const rec = await ctx.api.store.get(values.id);
    const section = sectionOfRecord(rec);
    if (!section || !(await setShown(ctx, section, values.id, values.enabled === "1"))) return { error: ctx.t("errGone") };
    return { ok: ctx.t(values.enabled === "1" ? "shownDone" : "hiddenDone") };
  },
  async up(ctx, values) { return move(ctx, values.id, -1); },
  async down(ctx, values) { return move(ctx, values.id, 1); },
  /** The example (Camille Exemple), only while the résumé is still empty: never over someone's work. */
  async seedExample(ctx) {
    if ((await countAll(ctx)) > 0) return { error: ctx.t("errNotEmpty") };
    await ensurePrintStyle(ctx);
    for (const [id, rows] of Object.entries(exampleRows(localesOf(ctx)))) {
      const section = sectionOf(id);
      for (const row of rows) await addRow(ctx, section, row);
    }
    // The summary of the example: written only when the person has none (a summary already there is never replaced); the name and the job are left to the person.
    const identity = await loadIdentity(ctx);
    if (summaryEmpty(identity)) await saveIdentity(ctx, { ...identity, summary: exampleSummary(localesOf(ctx)) });
    return { ok: ctx.t("seeded"), redirect: "?s=experience" };
  },
};

async function move(ctx, id, step) {
  const rec = await ctx.api.store.get(id);
  const section = sectionOfRecord(rec);
  if (!section) return { error: ctx.t("errGone") };
  if (byDate(ctx, section)) return { error: ctx.t("errMoveByDate") };
  await moveRow(ctx, section, id, step);
  return { redirect: `?s=${section.id}` };
}
