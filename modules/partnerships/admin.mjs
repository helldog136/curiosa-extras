// Partnerships: the admin interface: overview, partner page (journal, linked contacts), and the windows to add, edit and delete.
const v = new URL(import.meta.url).search; // the module version propagates to the neighbouring files (otherwise the old code would stay cached after an update)
const { STATUSES, CLOSED, DAY, fail, clip, today, validDate, safeUrl, cleanPartner, parseCsv, importPartners, all, lastActivity, followUpDue, fmt, deletePartnerRecord, deletionPreview, loadArticles, pairArticles, HOOK_MAX, isPremium, cleanHook, cleanCommand, premiumSplit, setPremium, saveOnScreen, premiumLocked } = await import(`./data.mjs${v}`);
const { CONTACTS, MAX_LINKS, ID_MAX, esc, idOk, linksOf, person, book, bookAvailable, resolveLinks, healLinks, setLinks } = await import(`./contacts-link.mjs${v}`);

/** `ctx.can` does not exist on an old core (and stays false outside the administration): its absence counts as a refusal. */
const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const PREMIUM_RIGHT = "premium.edit";

export default {
  // ── Core dashboard: "n partners to follow up" ─────────────────────────────────────────────────
  // Same computation as the ⏰ of the overview (`followUpDue`: message sent, no news for "follow up after n days"). Storage reads only,
  // like the admin (1,000 files and 1,000 journal lines at most), never the network nor the address book; the journal is read only if a message was sent.
  dashboard: {
    tasks: {
      async "follow-up"(ctx) {
        const partners = await all(ctx, "partners");
        if (!partners.some((p) => p.data.status === "envoye")) return 0;
        const journal = await all(ctx, "journal");
        return partners.filter((p) => followUpDue(ctx, p, journal)).length;
      },
    },
  },

  // ── Admin panel ───────────────────────────────────────────────────────────────
  // Forms (new partner, edit, delete, journal entry) open in a WINDOW above the page (`presentation: "dialog"`, core 0.6.7): the module tabs stay what they are, tabs of the
  // whole module, and the list keeps its search, filter and place. The window is returned only when the address asks for it (`?new=1`, `?edit=<id>`, `?delete=<id>`,
  // `?partner=<id>&log=1`); the action answers `{ ok }` and the core closes the window.
  async adminPanel(ctx, { query }) {
    const t = ctx.t;
    const [partners, journal, hasBook, articles] = await Promise.all([all(ctx, "partners"), all(ctx, "journal"), bookAvailable(ctx), loadArticles(ctx)]);
    // Published articles: each file shows the state of its article, and an article no file stands for is a row of its own ("Add the file"). A row id "article:<id>" is such an article.
    const { byFile, orphans } = pairArticles(partners, articles);
    const virtuals = orphans.map((a) => ({ id: `article:${a.id}`, virtual: a, createdAt: new Date(Date.parse(a.publishedAt) || Date.now()), data: { brand: a.title, status: "publie", articleId: a.id } }));
    const articleHref = (a) => a.path || a.url || undefined;
    const statusOptions = STATUSES.map((s) => ({ value: s, label: t(`s_${s}`) }));
    const blocks = [];
    const byId = (id) => (typeof id === "string" && id ? partners.find((p) => p.id === id) ?? virtuals.find((p) => p.id === id) : undefined);
    const picked = byId(query.partner);
    const open = picked?.virtual ? undefined : picked; // an article without a file has no partner page: its row opens the "Add the file" window
    const back = open ? `?partner=${open.id}` : "?"; // where a window returns when it closes

    // The edit window: four fields in sight, the rare ones under "More options" (the core summarises what is already filled in there).
    const partnerForm = async (p) => { const locked = !!p && !p.virtual && isPremium(p) && !can(ctx, PREMIUM_RIGHT); return ({
      type: "adminForm",
      presentation: "dialog",
      action: "savePartner",
      title: p?.virtual ? t("addFromArticleTitle", { brand: p.data.brand }) : p ? `${t("edit")} — ${p.data.brand}` : t("add"),
      submitLabel: t(p?.virtual ? "addFromArticle" : p ? "saveSubmit" : "addSubmit"),
      cancelHref: back,
      // Core 0.12.0: the destructive button sits at the start of the window footer and asks first, saying what is lost. Older cores ignore the key; the row menu keeps its own "Delete the partner".
      ...(p && !p.virtual ? await (async () => { const { journal: n, contacts: k } = await deletionPreview(ctx, p); return { secondaryAction: { label: t("deleteBtn"), action: "removePartner", confirm: `${t(`deleteAsk${count(n)}`, { n })} ${t(`deleteKeep${count(k)}`, { n: k })}` } }; })() : {}),
      fields: [
        { name: "id", kind: "hidden", value: p?.virtual ? "" : p?.id ?? "" },
        ...(p?.virtual ? [{ name: "articleId", kind: "hidden", value: p.data.articleId }] : []),
        // A premium partner's name and logo go to the screen. Without `premium.edit` they are shown as what they are, a choice with a single value (the core has no disabled or read-only field,
        // and no text under a field but "For example: …"): the form still posts them unchanged, so saving the rest never gets refused, and the reason is the label and its "?".
        ...(locked ? [{ name: "brand", label: t("brandLocked"), kind: "select", help: t("premiumFieldDenied"), options: [{ value: p.data.brand ?? "", label: p.data.brand ?? "" }], value: p.data.brand ?? "" }]
          : [{ name: "brand", label: t("brand"), required: true, example: t("exBrand"), value: p?.data.brand ?? "" }]),
        { name: "status", label: t("status"), kind: "select", options: statusOptions, value: p?.data.status ?? "a_contacter" },
        { name: "chances", label: t("chances"), kind: "number", min: 0, max: 100, step: 1, unit: "%", value: String(p?.data.chances ?? "") },
        { name: "url", label: t("url"), kind: "url", example: t("exUrl"), value: p?.data.url ?? "" },
        { name: "sector", label: t("sector"), folded: true, example: t("exSector"), value: p?.data.sector ?? "" },
        { name: "country", label: t("country"), folded: true, example: t("exCountry"), value: p?.data.country ?? "" },
        { name: "contact", label: t("contact"), folded: true, help: t("contactHelp"), example: t("exContact"), value: p?.data.contact ?? "" },
        // A premium partner's logo stays in sight (never folded); without `premium.edit` it is a single-value choice, like the name above.
        ...(locked ? [{ name: "logo", label: t("logoLocked"), kind: "select", help: t("premiumFieldDenied"), options: [{ value: p.data.logo ?? "", label: t(p.data.logo ? "logoKept" : "logoNone") }], value: p.data.logo ?? "" }]
          : [{ name: "logo", label: t("logo"), kind: "image", folded: !(p && isPremium(p)), value: p?.data.logo ?? "" }]),
        { name: "products", label: t("products"), kind: "textarea", folded: true, example: t("exProducts"), value: p?.data.products ?? "" },
        { name: "benefits", label: t("benefits"), kind: "textarea", folded: true, example: t("exBenefits"), value: p?.data.benefits ?? "" },
        { name: "brief", label: t("brief"), kind: "textarea", folded: true, example: t("exBrief"), value: p?.data.brief ?? "" },
        { name: "mail", label: t("mail"), kind: "textarea", folded: true, value: p?.data.mail ?? "" },
        { name: "source", label: t("source"), folded: true, example: t("exSource"), value: p?.data.source ?? "" },
        // Which article stands for this file: empty = found by name. Only the articles no other file already has.
        ...(articles && p && !p.virtual ? [{ name: "articleId", label: t("articleField"), kind: "select", folded: true, value: p.data.articleId ?? "", options: [{ value: "", label: t("articleAuto") }, ...articles.items.filter((a) => a.id === p.data.articleId || !partners.some((q) => q.data.articleId === a.id)).map((a) => ({ value: a.id, label: a.title }))] }] : []),
      ],
    }); };

    // The "On screen" window (premium.edit): two fields in sight (hook, command), the split between the premium partners when there are two or more, the logo under "More options".
    // Nothing is required: an empty hook shows the logo alone, an empty command uses the bot's own.
    const canPremium = can(ctx, PREMIUM_RIGHT);
    const split = premiumSplit(ctx, partners);
    const screenForm = (p) => {
      const premium = partners.filter(isPremium).sort((a, b) => String(a.data.brand).localeCompare(String(b.data.brand)));
      return {
        type: "adminForm",
        presentation: "dialog",
        action: "saveScreen",
        title: t("screenTitle", { brand: p.data.brand }),
        submitLabel: t("screenSubmit"),
        cancelHref: back,
        fields: [
          { name: "id", kind: "hidden", value: p.id },
          { name: "hook", label: t("hook"), placeholder: t("hookHelp", { n: HOOK_MAX }), example: t("exHook"), value: p.data.hook ?? "" },
          { name: "command", label: t("command"), placeholder: t("commandHelp"), example: t("exCommand"), value: p.data.command ?? "" },
          ...(isPremium(p) && premium.length > 1 ? [{ name: "split", kind: "shares", label: t("shareLabel"), value: JSON.stringify(split), words: shareWords(t),
            shares: premium.map((q) => ({ id: q.id, label: q.data.brand, ...(q.data.logo ? { image: { src: q.data.logo, alt: q.data.brand } } : {}) })) }] : []),
          { name: "logo", label: t("logo"), kind: "image", folded: true, value: p.data.logo ?? "" },
        ],
      };
    };

    // The deletion window: says what is lost (counts) and what is not (the people in Contacts), and asks for a tick: nothing is deleted by opening it.
    const deleteForm = async (p) => {
      const { journal: n, contacts: k } = await deletionPreview(ctx, p);
      return {
        type: "adminForm",
        presentation: "dialog",
        action: "deletePartner",
        title: t("deleteTitle", { brand: p.data.brand }),
        submitLabel: t("deleteSubmit"),
        cancelHref: back,
        fields: [
          { name: "id", kind: "hidden", value: p.id },
          { name: "confirm", kind: "checkbox", required: true, label: t(`deleteConfirm${count(n)}`, { n }), help: t(`deleteKeep${count(k)}`, { n: k }) },
        ],
      };
    };

    const journalForm = (p) => ({
      type: "adminForm",
      presentation: "dialog",
      action: "addJournal",
      title: `${t("journalAdd")} — ${p.data.brand}`,
      submitLabel: t("journalAdd"),
      cancelHref: back,
      fields: [{ name: "partnerId", kind: "hidden", value: p.id }, { name: "date", label: t("date"), kind: "date", value: today() }, { name: "text", label: t("text"), kind: "textarea", required: true, example: t("exNote") }, { name: "link", label: t("link"), kind: "url", example: t("exLink") }],
    });

    // The window the address asks for, if any.
    const dialogs = [];
    if (query.new) dialogs.push(await partnerForm(null));
    else if (byId(query.edit)) dialogs.push(await partnerForm(byId(query.edit)));
    else if (canPremium && byId(query.screen) && !byId(query.screen).virtual) dialogs.push(screenForm(byId(query.screen)));
    else if (picked?.virtual) dialogs.push(await partnerForm(picked));
    else if (byId(query.delete) && !byId(query.delete).virtual) dialogs.push(await deleteForm(byId(query.delete)));
    else if (open && query.log) dialogs.push(journalForm(open));
    blocks.push(...dialogs);

    // Banner: Contacts module absent.
    const notices = [];
    if (!hasBook) notices.push({ type: "markdown", text: `**⚠ ${t("noBookTitle")}** ${t("noBookText")}` });

    // Partner page: details, journal, linked contacts, deletion
    if (open) {
      const d = open.data;
      const mine = journal.filter((j) => j.data.partnerId === open.id).sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
      const lines = [d.status && `**${t("status")}** : ${t(`s_${d.status}`)}${followUpDue(ctx, open, journal) ? ` ⏰ ${t("followUp")}` : ""}`, d.chances != null && `**${t("chances")}** : ${d.chances} %`, articles && `**${t("articleHead")}** : ${byFile.get(open.id) ? (articleHref(byFile.get(open.id)) ? `[${t("articlePublished")}](${articleHref(byFile.get(open.id))})` : t("articlePublished")) : t(d.status === "publie" ? "articleMissing" : "articleNone")}`, d.url && `**${t("url")}** : ${d.url}`, d.sector && `**${t("sector")}** : ${d.sector}`, d.country && `**${t("country")}** : ${d.country}`, d.contact && `**${t("contact")}** : ${d.contact}`, d.products && `**${t("products")}** : ${d.products}`, d.benefits && `**${t("benefits")}** : ${d.benefits}`, d.brief && `**${t("brief")}** :\n\n${d.brief}`].filter(Boolean);
      return [
        ...blocks,
        ...notices,
        { type: "markdown", text: `[${t("back")}](?)` },
        { type: "heading", text: d.brand },
        { type: "markdown", text: lines.join("\n\n") },
        { type: "links", items: [{ label: t("editPartner"), href: `?partner=${open.id}&edit=${open.id}`, presentation: "dialog" }] },
        { type: "heading", text: t("journal") },
        { type: "links", items: [{ label: t("journalNew"), href: `?partner=${open.id}&log=1`, presentation: "dialog" }] },
        { type: "table", columns: [t("date"), t("author"), t("text")], rows: mine.map((j) => [j.data.date, j.data.author, j.data.text + (j.data.link ? `\n${j.data.link}` : "")]), rowIds: mine.map((j) => j.id), searchable: true, truncate: [2], rowActions: [{ label: t("delete"), action: "deleteJournal", confirm: t("confirmJournal"), danger: true }] },
        ...(await contactsSection(ctx, open, hasBook)),
        // Apart, last, and named: what is lost and what stays (R3, R24).
        { type: "heading", text: t("dangerTitle") },
        { type: "markdown", text: t("dangerText") },
        { type: "links", items: [{ label: t("deleteBtn"), href: `?partner=${open.id}&delete=${open.id}`, presentation: "dialog" }] },
      ];
    }

    // Overview: premium partners first, then sorted by urgency (discussion > accepted > sent > to contact > published > closed)
    const rank = (s) => ({ discussion: 0, accepte: 1, envoye: 2, a_contacter: 3, publie: 4 })[s] ?? 5;
    const sorted = [...partners, ...virtuals].sort((a, b) => Number(isPremium(b)) - Number(isPremium(a)) || rank(a.data.status) - rank(b.data.status) || String(a.data.brand).localeCompare(String(b.data.brand)));
    // The article column exists only when the articles module is there; the number in the title is the number of rows of the table (what the search says "n of N" about).
    const articleCell = (p) => {
      if (p.virtual) return { text: t("articleOnly"), badge: "info", href: articleHref(p.virtual), title: p.virtual.title };
      const a = byFile.get(p.id);
      if (a) return { text: t("articlePublished"), badge: "ok", href: articleHref(a), title: a.title };
      return p.data.status === "publie" ? { text: t("articleMissing"), badge: "warn" } : "";
    };
    // The premium column: a switch for who may change it (the cell text only feeds the "Premium" filter and the search, the switch writes no word: R37), a written pill for the others.
    // A premium partner at 0 % stays premium and is never shown: the switch says so on that line only.
    const hasPremium = sorted.some(isPremium);
    const showPremium = canPremium || hasPremium;
    const premiumCell = (p) => {
      if (p.virtual) return "";
      const on = isPremium(p);
      if (!canPremium) return on ? { text: t("premium"), badge: "accent" } : "";
      return { text: on ? t("premium") : "", switch: { on, action: "setTier", label: p.data.brand, onText: t("premiumOn"), offText: t("premiumOff"), ...(on && Object.keys(split).length > 1 && split[p.id] === 0 ? { note: t("premiumZero") } : {}) } };
    };
    const premiumAt = 2; // column index, after the brand and the status
    blocks.push(
      ...notices,
      { type: "heading", text: `${t("overview")} (${sorted.length})` },
      { type: "links", items: [{ label: t("addBtn"), href: "?new=1", presentation: "dialog" }] },
      sorted.length
        ? {
            type: "table",
            columns: [t("brand"), t("status"), ...(showPremium ? [t("premium")] : []), ...(articles ? [t("articleHead")] : []), t("chances"), t("lastActivity"), t("followUpHead")],
            rows: sorted.map((p) => [p.data.brand, t(`s_${p.data.status}`), ...(showPremium ? [premiumCell(p)] : []), ...(articles ? [articleCell(p)] : []), p.data.chances != null ? `${p.data.chances} %` : "", dateCell(ctx, lastActivity(p, journal)), followUpDue(ctx, p, journal) ? `⏰ ${t("followUp")}` : ""]),
            rowIds: sorted.map((p) => p.id),
            searchable: true,
            filters: [{ column: 1, allLabel: t("allStatuses") }, ...(showPremium && hasPremium ? [{ column: premiumAt, allLabel: t("allPartners") }] : [])],
            truncate: [0],
            rowActions: [{ label: t("open"), href: "?partner={id}" }, { label: t("edit"), href: "?edit={id}", presentation: "dialog" }, ...(canPremium ? [{ label: t("onScreen"), href: "?screen={id}", presentation: "dialog", inMenu: true }] : []), { label: t("deleteBtn"), href: "?delete={id}", presentation: "dialog", danger: true, inMenu: true }],
          }
        : { type: "markdown", text: t("none") },
      { type: "adminForm", action: "importPartners", title: t("importTitle"), submitLabel: t("importSubmit"), fields: [{ name: "csv", label: t("importCsv"), kind: "textarea", required: true, help: t("importHelp"), example: t("importExample") }] },
    );
    return blocks;
  },

  adminActions: {
    async savePartner(ctx, v) {
      if (!clip(v.brand, 120)) return { error: ctx.t("brandRequired") };
      // An article id is only taken when it is a PUBLISHED article of the articles module (a draft or a removed article never makes a file "Published").
      let articleId = clip(v.articleId, 80);
      if (articleId) {
        const articles = await loadArticles(ctx);
        if (!articles?.items.some((a) => a.id === articleId)) return { error: ctx.t("articleGone") };
      }
      if (v.id) {
        const row = await ctx.api.store.get(v.id);
        if (!row) return { error: ctx.t("notFound") };
        const next = cleanPartner({ ...v, articleId: v.articleId === undefined ? undefined : articleId }, row.data);
        // A premium partner's name and logo go to the screen: changing them needs the right. The rest of the file stays open to everyone who may edit.
        const locked = can(ctx, PREMIUM_RIGHT) ? [] : premiumLocked(row, next);
        // The error sits under each field; the logo is a picture field the core cannot mark, so its refusal is also said next to the button, naming the field.
        if (locked.length) return { errors: Object.fromEntries(locked.map((k) => [k, ctx.t("premiumFieldDenied")])), ...(locked.includes("logo") ? { error: ctx.t("premiumLogoDenied") } : {}) };
        await ctx.api.store.update(v.id, { ...next, updatedBy: "admin" });
        return { ok: ctx.t("saved") };
      }
      // New file from an article ("Add the file"): replayed, it creates nothing twice.
      if (articleId && (await all(ctx, "partners")).some((p) => p.data.articleId === articleId)) return { ok: ctx.t("saved") };
      await ctx.api.store.add("partners", { ...cleanPartner({ ...v, articleId, status: v.status || "a_contacter" }), ...(articleId ? { fromArticle: true } : {}), updatedBy: "admin" });
      return { ok: ctx.t("saved") };
    },
    // The premium switch: the action says the state wanted (`enabled` "1" or "0"), it never flips anything. The shares of the premium partners are brought back to 100 at once.
    async setTier(ctx, v) {
      if (!can(ctx, PREMIUM_RIGHT)) return { error: ctx.t("premiumDenied") };
      const on = v.enabled === "1";
      if (v.enabled !== "1" && v.enabled !== "0") return { error: ctx.t("notFound") };
      const r = await setPremium(ctx, v.id, on, { by: "admin" });
      if (!r) return { error: ctx.t("notFound") };
      return { ok: ctx.t(on ? "premiumSet" : "premiumUnset") };
    },
    // The "On screen" window: hook, command, logo and the split between the premium partners. Errors sit under their field, with an example.
    async saveScreen(ctx, v) {
      if (!can(ctx, PREMIUM_RIGHT)) return { error: ctx.t("premiumDenied") };
      const hook = cleanHook(v.hook), command = cleanCommand(v.command);
      const errors = { ...(hook.error ? { hook: ctx.t(hook.error, { n: HOOK_MAX, example: ctx.t("exHook") }) } : {}), ...(command.error ? { command: ctx.t(command.error, { example: ctx.t("exCommand") }) } : {}) };
      if (Object.keys(errors).length) return { errors };
      // The shares field always posts readable text; anything else is a form that was not made by the window, and it must never become "equal shares" by accident.
      if (v.split !== undefined && String(v.split).trim()) { try { JSON.parse(v.split); } catch { return { error: ctx.t("shareInvalid") }; } }
      const r = await saveOnScreen(ctx, v.id, { hook: hook.value, command: command.value, logo: v.logo, split: v.split === undefined || !String(v.split).trim() ? undefined : v.split, by: "admin" });
      if (!r) return { error: ctx.t("notFound") };
      return { ok: ctx.t("saved") };
    },
    async importPartners(ctx, v) {
      const r = await importPartners(ctx, v.csv);
      if (r.error) return { error: ctx.t(r.error === "noBrand" ? "importNoBrand" : "importEmpty") };
      return { ok: ctx.t("importDone", { created: r.created, completed: r.completed, skipped: r.skipped }) };
    },
    // Deletes the file and its journal: NEVER a person of the Contacts module, only the reference goes away. Needs the tick of the confirmation window.
    async deletePartner(ctx, v) {
      if (v.confirm !== "on") return { error: ctx.t("deleteTick") };
      const r = await deletePartnerRecord(ctx, v.id);
      if (!r) return { error: ctx.t("notFound") };
      return { ok: ctx.t("deletedPartner", { brand: r.brand }), redirect: "?" };
    },
    // Same deletion from the edit window: the core's own confirmation box (which says what is lost) replaces the tick of the deletion window.
    async removePartner(ctx, v) {
      const r = await deletePartnerRecord(ctx, v.id);
      if (!r) return { error: ctx.t("notFound") };
      return { ok: ctx.t("deletedPartner", { brand: r.brand }), redirect: "?" };
    },
    async addJournal(ctx, v) {
      if (!(await ctx.api.store.get(v.partnerId)) || !clip(v.text, 5000)) return { error: ctx.t("notFound") };
      await ctx.api.store.add("journal", { partnerId: v.partnerId, date: validDate(v.date), author: "admin", text: clip(v.text, 5000), link: safeUrl(v.link) });
      return { ok: ctx.t("saved") };
    },
    async deleteJournal(ctx, v) {
      await ctx.api.store.remove(v.id);
      return { ok: ctx.t("deleted") };
    },

    // LINK an existing contact of the Contacts module (picked in the list, or found by name / email).
    async linkContact(ctx, v) {
      const partner = idOk(v.partnerId) ? await ctx.api.store.get(v.partnerId) : null;
      if (!partner || partner.data.brand === undefined) return { error: ctx.t("notFound") };
      if (!(await bookAvailable(ctx))) return { error: ctx.t("noBookText") };
      let target = clip(v.contactId, ID_MAX);
      if (!target) {
        const q = clip(v.search, 120);
        if (!q) return { error: ctx.t("linkChoose") };
        const found = await book(ctx, "find", { q, limit: 6 });
        if (!found.ok) return { error: ctx.t("noBookText") };
        if (!found.contacts.length) return { error: ctx.t("linkNone", { q }) };
        if (found.contacts.length > 1) return { error: ctx.t("linkSeveral", { names: found.contacts.map((c) => `${c.name}${c.email ? ` <${c.email}>` : ""}`).join(" ; ") }) };
        target = found.contacts[0].id;
      }
      const got = await book(ctx, "resolve", { ids: [target] });
      if (!got.ok) return { error: ctx.t("noBookText") };
      if (!got.contacts.length) return { error: ctx.t("linkMissing") };
      const ids = linksOf(partner);
      if (ids.includes(target)) return { ok: ctx.t("linkAlready", { name: got.contacts[0].name }) };
      if (ids.length >= MAX_LINKS) return { error: ctx.t("linkTooMany") };
      await setLinks(ctx, partner, [...ids, target], "admin");
      return { ok: ctx.t("linkDone", { name: got.contacts[0].name }) };
    },
    // CREATE a person in Contacts (through the service, no duplicate) then link them.
    async createContact(ctx, v) {
      const partner = idOk(v.partnerId) ? await ctx.api.store.get(v.partnerId) : null;
      if (!partner || partner.data.brand === undefined) return { error: ctx.t("notFound") };
      if (!clip(v.name, 120)) return { error: ctx.t("contactNameRequired") };
      if (!(await bookAvailable(ctx))) return { error: ctx.t("noBookText") };
      const res = await book(ctx, "create", { name: v.name, role: v.role, organisation: v.organisation, email: v.email, phone: v.phone, source: "partnerships" });
      if (res.unavailable) return { error: ctx.t("noBookText") };
      if (!res.ok) return { error: ctx.t(res.error === "invalid_email" ? "contactBadEmail" : "contactFailed") };
      const ids = linksOf(partner);
      if (!ids.includes(res.id)) {
        if (ids.length >= MAX_LINKS) return { error: ctx.t("linkTooMany") };
        await setLinks(ctx, partner, [...ids, res.id], "admin");
      }
      return { ok: ctx.t(res.created ? "contactCreated" : "contactExisting", { name: res.contact.name }) };
    },
    // UNLINK: the person stays in the address book. The row id is "partner~contact".
    async unlinkContact(ctx, v) {
      const [partnerId, contactId] = String(v.id ?? "").split("~");
      const partner = idOk(partnerId) ? await ctx.api.store.get(partnerId) : null;
      if (!partner || !idOk(contactId)) return { error: ctx.t("notFound") };
      await setLinks(ctx, partner, linksOf(partner).filter((id) => id !== contactId), "admin");
      return { ok: ctx.t("unlinked") };
    },
  }
};

// ── Page pieces ──────────────────────────────────────────────────────────────────────────────────────
/** "Contacts" section of a partner page: linked people (resolved by the service), link / create / unlink. */
async function contactsSection(ctx, partner, hasBook) {
  const t = ctx.t;
  let ids = linksOf(partner);
  const links = await resolveLinks(ctx, ids);
  if (Object.keys(links.moved).length) { await healLinks(ctx, partner, links.moved); ids = linksOf(partner); } // a person merged into another: the link follows
  const out = [{ type: "heading", text: t("contacts") }];
  const rows = [], rowIds = [];
  if (!links.available) for (const id of ids) { rows.push([t("unavailableName"), "", `(${id})`, ""]); rowIds.push(`${partner.id}~${id}`); }
  else {
    for (const c of links.cards) { rows.push([c.name, c.role ?? "", c.email ?? "", c.phone ?? ""]); rowIds.push(`${partner.id}~${c.id}`); }
    for (const id of links.missing) { rows.push([t("missingName"), "", `(${id})`, ""]); rowIds.push(`${partner.id}~${id}`); }
  }
  if (!hasBook && ids.length) out.push({ type: "markdown", text: t("linksKept", { n: ids.length }) });
  if (rows.length) {
    out.push({ type: "table", columns: [t("name"), t("role"), t("email"), t("phone")], rows, rowIds, rowActions: [{ label: t("unlink"), action: "unlinkContact" }] });
    const open = links.cards.map((c) => `[${esc(c.name)}](${c.adminPath})`);
    if (open.length) out.push({ type: "markdown", text: `${t("openInContacts")} → ${open.join(" · ")}` });
  } else out.push({ type: "markdown", text: t("noLinkedContacts") });

  if (hasBook) {
    const linked = new Set(ids);
    const found = await book(ctx, "find", { limit: 200 });
    const options = found.ok ? found.contacts.filter((c) => !linked.has(c.id)).sort((a, b) => String(a.name).localeCompare(String(b.name))).map((c) => ({ value: c.id, label: `${c.name}${c.organisation ? ` — ${c.organisation}` : ""}${c.email ? ` (${c.email})` : ""}` })) : [];
    out.push(
      { type: "adminForm", action: "linkContact", title: t("linkTitle"), submitLabel: t("linkSubmit"), fields: [{ name: "partnerId", kind: "hidden", value: partner.id }, { name: "contactId", label: t("linkPick"), kind: "select", options: [{ value: "", label: t("linkPickNone") }, ...options] }, { name: "search", label: t("linkSearch"), help: t("linkSearchHelp"), example: t("exSearch") }] },
      { type: "adminForm", action: "createContact", title: t("contactAdd"), submitLabel: t("contactAdd"), fields: [{ name: "partnerId", kind: "hidden", value: partner.id }, { name: "name", label: t("name"), required: true }, { name: "role", label: t("role") }, { name: "organisation", label: t("organization") }, { name: "email", label: t("email"), kind: "email", help: t("contactAddHelp") }, { name: "phone", label: t("phone") }] },
    );
  }
  return out;
}

/** A date as the person's locale writes it ("20/12/2026", "12/20/2026"): digits and slashes only, so it never breaks on two lines. The ISO form stays in the cell title, which the live search reads too. */
const dateCell = (ctx, ms) => {
  let text;
  try { text = new Intl.DateTimeFormat(ctx.locale || "en", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms)); } catch { text = fmt(ms); }
  return { text, title: fmt(ms) };
};

/** The words of the shares field, in the partners' own terms (already translated: the core does not translate them). */
const shareWords = (t) => ({ search: t("shareSearch"), noMatch: t("shareNoMatch"), never: t("shareNever") });

/** Picks the text variant for a count: none, one, several (the language files have `…0`, `…1` and `…N`). */
const count = (n) => (n === 0 ? "0" : n === 1 ? "1" : "N");
