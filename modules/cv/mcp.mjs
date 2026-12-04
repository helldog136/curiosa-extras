// Curriculum vitae : les outils de l'assistant IA.
// Il peut LIRE tout le CV, puis AJOUTER, MODIFIER, DÉPLACER et RETIRER une ligne de chacune des cinq listes. Il n'a aucune règle à lui : chaque écriture passe par la MÊME
// fonction de validation que l'éditeur (`readForm` de admin.mjs), puis par les mêmes fonctions de données (data.mjs).
// Garde-fous : une ligne ajoutée ou modifiée par une IA est MASQUÉE jusqu'à ce que la personne l'affiche (interrupteur « Afficher dans le CV ») ; ni l'identité (nom, métier,
// lieu) ni les coordonnées (courriel, téléphone, profil) ne passent dans un sens ni dans l'autre (la fiche d'identité n'a aucun outil, `cv_read` ne la renvoie pas) ; les écritures ne sont jamais accordées d'office (manifeste) ; le retrait est marqué destructif.

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { hasContact, maskContact, periodText } = await import(`./text.mjs${v}`);
const { SECTIONS, sectionOf } = await import(`./sections.mjs${v}`);
const { loadIdentity, loadRows, addRow, updateRow, removeRow, moveRow, ensurePrintStyle } = await import(`./data.mjs${v}`);
const { readForm, localesOf, sectionOfRecord } = await import(`./admin.mjs${v}`);

const refuse = (message) => Object.assign(new Error(message), { expose: true }); // `expose` : ce message peut être lu par l'assistant

/** Les champs que chaque liste connaît (les autres sont refusés avec la liste des bons). */
const fieldsOf = (section) => ["title", ...(section.text ? ["text"] : []), ...(section.org ? ["org"] : []), ...(section.place ? ["place"] : []), ...(section.period ? ["period"] : []), ...(section.level ? ["level"] : []), ...(section.url ? ["url"] : [])];
const FREE_TEXT = ["title", "text", "org", "place", "url"];
const HIDDEN_NOTE = "The row is hidden from the résumé until the person shows it with the switch \"Show in the résumé\" in the administration.";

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

/** Les valeurs d'un formulaire de l'éditeur : la ligne actuelle, puis ce que l'assistant change (la langue `locale` pour le titre et la description). */
function formValues(ctx, section, current, args) {
  const given = fieldsOf(section);
  for (const key of ["text", "org", "place", "period", "level", "url"]) {
    if (args[key] !== undefined && args[key] !== "" && !given.includes(key)) throw refuse(`The list "${section.id}" has no field "${key}". Its fields: ${given.join(", ")}.`);
  }
  for (const key of FREE_TEXT) if (typeof args[key] === "string" && hasContact(args[key])) throw refuse(`"${key}" contains an e-mail address or a phone number. Contact details never go through these tools: the person adds them in the administration.`);
  const langs = localesOf(ctx);
  const locale = args.locale ?? langs[0];
  if (!langs.includes(locale)) throw refuse(`Unknown language "${String(locale).slice(0, 12)}". Languages of the site: ${langs.join(", ")}.`);
  const values = { org: current?.org ?? "", place: current?.place ?? "", period: periodText(current?.period), level: current?.level ?? "", url: current?.url ?? "" };
  for (const l of langs) { values[`title_${l}`] = current?.tr[l]?.title ?? ""; values[`text_${l}`] = current?.tr[l]?.text ?? ""; }
  if (args.title !== undefined) values[`title_${locale}`] = args.title;
  if (args.text !== undefined) values[`text_${locale}`] = args.text;
  for (const key of ["org", "place", "period", "level", "url"]) if (args[key] !== undefined) values[key] = args[key];
  return values;
}

/** La validation de l'éditeur, une seule fois ; les erreurs sont renvoyées à l'assistant avec le nom de SES arguments. */
function validated(ctx, section, values) {
  const read = readForm(ctx, section, values);
  if (read.errors) {
    const name = (k) => k.replace(/^(title|text)_.+$/, "$1");
    throw refuse(`Not saved. ${Object.entries(read.errors).map(([k, m]) => `${name(k)}: ${m}`).join(" ")}`);
  }
  return read.row;
}

const outRow = (r, n) => {
  const row = { id: r.id, position: n + 1, shown: r.shown, texts: Object.fromEntries(Object.entries(r.tr).map(([l, t]) => [l, { title: maskContact(t.title), ...(t.text ? { text: maskContact(t.text) } : {}) }])) };
  if (r.org) row.org = maskContact(r.org);
  if (r.place) row.place = maskContact(r.place);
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
      const rows = await loadRows(ctx, section);
      sections.push({ id: section.id, fields: fieldsOf(section), ...(section.level ? { levels: section.level.filter(Boolean) } : {}), count: rows.length, rows: rows.map(outRow) });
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
    return { id, list: section.id, shown: false, note: HIDDEN_NOTE };
  },

  async cv_row_update(ctx, args) {
    const { section, current } = await rowArg(ctx, args.id);
    const row = validated(ctx, section, formValues(ctx, section, current, args));
    if (!(await updateRow(ctx, section, args.id, { ...row, shown: false }))) throw refuse("This row no longer exists. Read the résumé (cv_read).");
    return { id: args.id, list: section.id, shown: false, note: `A row changed by an assistant is hidden again. ${HIDDEN_NOTE}` };
  },

  async cv_row_move(ctx, args) {
    const { section } = await rowArg(ctx, args.id);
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
