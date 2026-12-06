// Curriculum vitae: the tools of the AI assistant.
// It can READ the whole résumé, then ADD, CHANGE, MOVE, PUBLISH and REMOVE a row of each of the five lists. It has no rule of its own: every write goes through the SAME
// validation function as the editor (`readForm` of admin.mjs), then through the same data functions (data.mjs).
// Safeguards: a row added or changed by an assistant is HIDDEN until the person shows it (switch "Show in the résumé") or an assistant granted `cv_row_publish` shows it; neither the identity (name, job,
// place) nor the contact details (e-mail, phone, profile) pass in either direction (the identity sheet has no tool, `cv_read` does not return it); writes are never granted by default (manifest); removal is marked destructive.

// Each neighbouring file is imported WITH the version of the main file: otherwise a hot update would keep the old one (see docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { hasContact, maskContact, periodText } = await import(`./text.mjs${v}`);
const { SECTIONS, KINDS, sectionOf } = await import(`./sections.mjs${v}`);
const { loadIdentity, loadRows, loadOrdered, byDate, addRow, updateRow, removeRow, moveRow, setShown, ensurePrintStyle } = await import(`./data.mjs${v}`);
const { readForm, localesOf, sectionOfRecord } = await import(`./admin.mjs${v}`);

const refuse = (message) => Object.assign(new Error(message), { expose: true }); // `expose`: this message may be read by the assistant

/** The fields each list knows (the others are refused with the list of the right ones). */
const fieldsOf = (section) => ["title", ...(section.text ? ["text"] : []), ...(section.org ? ["org"] : []), ...(section.place ? ["place"] : []), ...(section.tech ? ["tech"] : []), ...(section.kind ? ["kind"] : []), ...(section.period ? ["period"] : []), ...(section.level ? ["level"] : []), ...(section.url ? ["url"] : [])];
const FREE_TEXT = ["title", "text", "org", "place", "tech", "url"];
const HIDDEN_NOTE = "The row is hidden from the résumé until the person shows it with the switch \"Show in the résumé\" in the administration.";
/** The next step the assistant proposes after a write that hid the row. Showing a job recomputes the header figures (years, positions) from the rows then shown. */
const NEXT_NOTE = "Next step: once the person has read the row, publish it with cv_row_publish (the figures in the header, years of experience and positions, are recomputed when a job is shown).";

function sectionArg(id) {
  const section = sectionOf(id);
  if (!section) throw refuse(`Unknown list "${String(id).slice(0, 20)}". Lists: ${SECTIONS.map((s) => s.id).join(", ")}.`);
  return section;
}

async function rowArg(ctx, id) {
  const rec = await ctx.api.store.get(id);
  const section = sectionOfRecord(rec);
  if (!section) throw refuse("No row has this id. Read the résumé (cv_read) to get the current ids.");
  const current = (await loadRows(ctx, section)).find((r) => r.id === id);
  if (!current) throw refuse("No row has this id. Read the résumé (cv_read) to get the current ids.");
  return { section, current };
}

/** The values of an editor form: the current row, then what the assistant changes (the `locale` language for the title and the description). */
function formValues(ctx, section, current, args) {
  const given = fieldsOf(section);
  for (const key of ["text", "org", "place", "tech", "kind", "period", "level", "url"]) {
    if (args[key] !== undefined && args[key] !== "" && !given.includes(key)) throw refuse(`The list "${section.id}" has no field "${key}". Its fields: ${given.join(", ")}.`);
  }
  for (const key of FREE_TEXT) if (typeof args[key] === "string" && hasContact(args[key])) throw refuse(`"${key}" contains an e-mail address or a phone number. Contact details never go through these tools: the person adds them in the administration.`);
  if (args.kind !== undefined && args.kind !== "" && !KINDS.includes(args.kind)) throw refuse(`Unknown kind "${String(args.kind).slice(0, 30)}". Kinds: ${KINDS.join(", ")} (professional is the default; only professional jobs count in the years and positions of the header).`);
  const langs = localesOf(ctx);
  const locale = args.locale ?? langs[0];
  if (!langs.includes(locale)) throw refuse(`Unknown language "${String(locale).slice(0, 12)}". Languages of the site: ${langs.join(", ")}.`);
  const values = { org: current?.org ?? "", place: current?.place ?? "", tech: current?.tech ?? "", kind: current?.kind || "professional", period: periodText(current?.period), level: current?.level ?? "", url: current?.url ?? "" };
  for (const l of langs) { values[`title_${l}`] = current?.tr[l]?.title ?? ""; values[`text_${l}`] = current?.tr[l]?.text ?? ""; }
  if (args.title !== undefined) values[`title_${locale}`] = args.title;
  if (args.text !== undefined) values[`text_${locale}`] = args.text;
  for (const key of ["org", "place", "tech", "period", "level", "url"]) if (args[key] !== undefined) values[key] = args[key];
  if (args.kind !== undefined) values.kind = args.kind || "professional";
  return values;
}

/** The editor validation, once; errors are returned to the assistant with the name of ITS arguments. */
function validated(ctx, section, values) {
  const read = readForm(ctx, section, values);
  if (read.errors) {
    const name = (k) => k.replace(/^(title|text)_.+$/, "$1");
    throw refuse(`Not saved. ${Object.entries(read.errors).map(([k, m]) => `${name(k)}: ${m}`).join(" ")}`);
  }
  return read.row;
}

/** Does the row, once validated, carry exactly the same TEXT and data as the stored one (everything but the kind)? */
const contentOf = (r) => JSON.stringify([r.tr, r.org, r.place, r.tech, periodText(r.period), r.level, r.url]);
const sameContent = (current, row) => contentOf(current) === contentOf(row);

const outRow = (r, n, section) => {
  const row = { id: r.id, position: n + 1, shown: r.shown, texts: Object.fromEntries(Object.entries(r.tr).map(([l, t]) => [l, { title: maskContact(t.title), ...(t.text ? { text: maskContact(t.text) } : {}) }])) };
  if (r.org) row.org = maskContact(r.org);
  if (r.place) row.place = maskContact(r.place);
  if (r.tech) row.tech = maskContact(r.tech);
  if (section.kind) row.kind = r.kind || "professional";
  if (r.period) row.period = periodText(r.period);
  if (r.level) row.level = r.level;
  if (r.url) row.url = maskContact(r.url);
  return row;
};

export const mcp = {
  async cv_read(ctx, args) {
    const wanted = args?.section ? [sectionArg(args.section)] : SECTIONS;
    const sections = [];
    for (const section of wanted) {
      const rows = await loadOrdered(ctx, section);  // position = the place shown on the résumé
      sections.push({ id: section.id, fields: fieldsOf(section), ...(section.level ? { levels: section.level.filter(Boolean) } : {}), count: rows.length, rows: rows.map((r, n) => outRow(r, n, section)) });
    }
    // The summary is the hook under the header: read-only for assistants (the person writes it), with any e-mail or phone masked. The name, job and contact details are never returned.
    const { summary } = await loadIdentity(ctx);
    return { languages: localesOf(ctx), ...(Object.keys(summary).length ? { summary: Object.fromEntries(Object.entries(summary).map(([l, s]) => [l, maskContact(s)])) } : {}), sections };
  },

  async cv_row_add(ctx, args) {
    const section = sectionArg(args.section);
    const row = validated(ctx, section, formValues(ctx, section, null, args));
    await ensurePrintStyle(ctx);
    const id = await addRow(ctx, section, { ...row, shown: false });
    if (!id) throw refuse("This list is full (200 rows at most). Remove a row first.");
    return { id, list: section.id, shown: false, note: `${HIDDEN_NOTE} ${NEXT_NOTE}` };
  },

  async cv_row_update(ctx, args) {
    const { section, current } = await rowArg(ctx, args.id);
    const row = validated(ctx, section, formValues(ctx, section, current, args));
    // Approval safeguard: what an assistant WRITES (any text, dates, level, address) goes back to hidden until the person reads it. A change of classification alone (the kind) writes no
    // text, so it keeps the row as it is, shown or hidden: sorting a published job as "During studies" must not take it off the résumé.
    const classificationOnly = sameContent(current, row);
    const shown = classificationOnly ? current.shown : false;
    if (!(await updateRow(ctx, section, args.id, { ...row, shown }))) throw refuse("This row no longer exists. Read the résumé (cv_read).");
    if (classificationOnly) return { id: args.id, list: section.id, shown: current.shown, note: current.shown ? "Only the kind changed: the row keeps its visibility. It is SHOWN, so the figures of the public header (years of professional experience, professional positions) change immediately, with no review. Tell the person." : "Only the kind changed: the row stays hidden; the figures of the header will change when the person shows it (cv_row_publish)." };
    return { id: args.id, list: section.id, shown: false, next: "cv_row_publish", note: `A row changed by an assistant is hidden again. ${HIDDEN_NOTE} ${NEXT_NOTE}` };
  },

  /**
   * Shows ONE row on the résumé: the only write is `shown: true` (no text is touched, nothing is validated again: the row went through the editor rules when it was written).
   * Never granted by default: the owner ticks it one by one, which is the approval of this module (the core's request flow of `<instance>__publish` is reserved to content modules and has no
   * manifest key for a module tool, see the README). The header figures are not stored: they are computed from the shown rows at each view, so they follow at once.
   */
  async cv_row_publish(ctx, args) {
    const { section, current } = await rowArg(ctx, args.id);
    const log = (changed) => ctx.api.log?.write({ action: "row.published", data: { id: args.id, list: section.id, changed } });   // the id and the list only, never a text; never throws
    if (current.shown) { await log(false); return { id: args.id, list: section.id, shown: true, changed: false, note: "The row was already shown: nothing changed." }; }
    if (!(await setShown(ctx, section, args.id, true))) throw refuse("This row no longer exists. Read the résumé (cv_read).");
    await log(true);
    // The tool only looks at the visibility: it cannot tell a row hidden by an assistant's edit from one the person hid on purpose, so it says so.
    return { id: args.id, list: section.id, shown: true, changed: true, note: "This also shows a row the person may have hidden on purpose. " + (section.id === "experience" ? "The row is now on the public résumé. The figures in the header (years of experience, positions) are recomputed from the jobs shown. Tell the person." : "The row is now on the public résumé.") };
  },

  async cv_row_move(ctx, args) {
    const { section } = await rowArg(ctx, args.id);
    if (byDate(ctx, section)) throw refuse(`The list "${section.id}" follows the dates of its rows (newest first), so a row cannot be moved. Change its period with cv_row_update, or ask the person to set "Order of experience and education" to "Manual" in the module settings.`);
    const step = args.direction === "up" ? -1 : 1;
    let moved = 0;
    for (let n = 0; n < (args.steps ?? 1); n++) { if (!(await moveRow(ctx, section, args.id, step))) break; moved++; }
    const position = (await loadRows(ctx, section)).findIndex((r) => r.id === args.id) + 1;
    return { id: args.id, list: section.id, moved, position };
  },

  async cv_row_remove(ctx, args) {
    const { section } = await rowArg(ctx, args.id);
    await removeRow(ctx, args.id);
    return { removed: args.id, list: section.id };
  },
};
