// The administration page: a list of cards (yours; every card for a person with the right `cards.all`), a button to create one, the studio hand-over, the preview of the
// DRAFT picture with the publication line, and the three publication actions (publish / republish, unpublish). No script runs here (the core runs none on admin pages).
// Publishing is an action of the owner (`cards.create`, the card read again); `cards.all` may unpublish and delete any card but never publishes in someone's place.
// Every action reads the card again and checks the person (access.mjs): the buttons that are hidden for someone are also refused on the server.
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { LIMITS, defaultRecipe } = await import(`./schema.mjs${v}`);
const { listCards, getCard, createCard, removeCard, issueTicket, redeemTicket, issueToken, getImages, publishCard, unpublishCard } = await import(`./data.mjs${v}`);
const { creator, canSee, canDelete, canEdit, namesById, why, viewerOf } = await import(`./access.mjs${v}`);
const { altText } = await import(`./png.mjs${v}`);

const BAD = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const md = (s) => String(s ?? "").replace(/[\\`*_{}\[\]()#+\-.!|<>~&]/g, "\\$&"); // a name written in a markdown text stays text

function dateOf(ctx, ms) {
  try { return new Intl.DateTimeFormat(ctx.locale, { dateStyle: "medium", timeZone: ctx.timezone || "UTC" }).format(new Date(ms)); } catch { return ""; }
}

/** The card the person may see, from an address typed in the page: the card or null. */
async function visibleCard(ctx, id) {
  const found = typeof id === "string" && ID.test(id) ? await getCard(ctx, id) : null;
  return found && canSee(ctx, found.card) ? found.card : null;
}

/** The link to the studio, from a ticket: the ticket is used up, a fresh key is made and goes in the fragment of the link (never in a query). */
async function handOver(ctx, ticketRaw) {
  const who = viewerOf(ctx);
  const ticket = who ? await redeemTicket(ctx, ticketRaw) : null;
  const found = ticket && ticket.personId === who.id ? await getCard(ctx, ticket.cardId) : null;
  if (!found || !canEdit(ctx, found.card)) return [{ type: "banner", tone: "warning", text: ctx.t("admin.ticketGone") }];
  const key = await issueToken(ctx, { personId: who.id, cardId: found.card.slug });
  const base = `/${ctx.instance.basePath || "card"}/studio`;
  return [{ type: "links", touch: true, items: [{ label: ctx.t("admin.openStudio"), href: `${base}#t=${key}&c=${found.card.slug}` }] }];
}

/** The picture of the DRAFT of a card as a data: address (it never goes through a public address), the line that says what becomes public, and the one button that publishes. */
async function preview(ctx, id) {
  const card = await visibleCard(ctx, id);
  if (!card) return [{ type: "banner", tone: "warning", text: why(ctx, "see") }];
  const images = await getImages(ctx, card.slug);
  // The owner sees the draft (what "Publish" would make public); somebody who only holds `cards.all` sees what the public sees when the card is published.
  const pub = card.published ? images?.row?.published : null;
  const asPublic = !canEdit(ctx, card) && typeof pub?.front === "string";
  const front = asPublic ? pub.front : images?.row?.draft?.front;
  const close = { type: "links", touch: true, items: [{ label: ctx.t("admin.previewClose"), href: "?" }] };
  if (typeof front !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(front)) return [{ type: "markdown", text: ctx.t("admin.previewNone", { name: md(card.name || card.slug) }) }, close];
  const alt = altText(asPublic ? { name: pub.name, role: pub.role, phrase: pub.phrase } : { name: card.name, role: card.role, phrase: card.phrase }, ctx.locale);
  const blocks = [{ type: "html", html: `<img src="data:image/png;base64,${front}" alt="${esc(alt)}" style="display:block;max-width:100%;height:auto;border:1px solid var(--v-line,#888);border-radius:.4rem">` }];
  const same = images.row.published?.front === front;
  if (canEdit(ctx, card) && (!card.published || !same)) { // something to publish: say what becomes public, then the one button. Nothing to publish: nothing to say.
    blocks.push({ type: "markdown", text: ctx.t("admin.pub.line") });
    if (card.published) blocks.push({ type: "markdown", text: ctx.t("admin.pub.stale") });
    blocks.push({ type: "adminForm", action: "publish", submitLabel: ctx.t(card.published ? "admin.pub.republish" : "admin.pub.publish"), fields: [{ name: "id", kind: "hidden", value: card.slug }] });
  }
  const links = [];
  if (card.published) links.push({ label: ctx.t("admin.pub.open"), href: `/${ctx.instance.basePath || "card"}/${card.slug}` });
  links.push(close.items[0]);
  blocks.push({ type: "links", touch: true, items: links });
  return blocks;
}

function createForm(ctx) {
  const v = viewerOf(ctx);
  return { type: "adminForm", presentation: "dialog", action: "create", cancelHref: "?", title: ctx.t("form.title"), submitLabel: ctx.t("admin.create"),
    fields: [{ name: "name", label: ctx.t("form.name"), required: true, value: v?.name ?? "", example: ctx.t("form.nameExample") }] };
}

export async function panel(ctx, { query = {} } = {}) {
  const blocks = []; // the core writes the purpose of the module (its description) above the page: no second sentence here
  const maker = creator(ctx);
  if (query.open) blocks.push(...(await handOver(ctx, query.open)));
  if (query.preview) blocks.push(...(await preview(ctx, query.preview)));
  if (query.new && maker) blocks.push(createForm(ctx));
  if (maker) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("admin.create"), href: "?new=1", presentation: "dialog" }] });

  // Two tables, because the buttons of a table are the same on every row: the studio is offered on YOUR cards only, never drawn on another person's card (R35).
  const me = viewerOf(ctx);
  const all = !!me && ctx.can("cards.all");
  const cards = (await listCards(ctx)).map((c) => c.card).filter((c) => canSee(ctx, c)).sort((a, b) => b.updatedAt - a.updatedAt);
  const mine = maker ? cards.filter((c) => c.owner === me.id) : [];
  const others = all ? cards.filter((c) => !mine.includes(c)) : [];
  const names = others.length ? await namesById(ctx) : null;
  const owner = (c) => names.get(c.owner) ?? ctx.t("admin.owner.unknown");
  const cell = (c) => ({ text: c.name || c.slug, title: c.name || c.slug });
  // The switch of a row only shows the state (no word repeated on every row, R37); its accessible name keeps the card and the state. On somebody else's card it is there
  // only while the card is public: it can be turned off (cards.all unpublishes), and nothing is drawn for a card that is not published (a default says nothing, R14).
  const published = (c, theirs) => (theirs && !c.published ? "" : { text: "", switch: { on: c.published, action: "setPublished", label: ctx.t("admin.pub.label", { name: c.name || c.slug }), onText: ctx.t("admin.pub.on"), offText: ctx.t("admin.pub.off") } });
  const base = { type: "table", searchable: true, touch: true, truncate: [0], pageSize: 50 };
  const previewLink = { label: ctx.t("admin.preview"), href: "?preview={id}", inMenu: true };
  const unpublish = { label: ctx.t("admin.unpublish"), action: "unpublish", inMenu: true, confirm: ctx.t("admin.unpublishConfirm") };
  const remove = { label: ctx.t("admin.remove"), action: "remove", danger: true, confirm: ctx.t("admin.removeConfirm") };
  if (maker && others.length) blocks.push({ type: "heading", text: ctx.t("admin.mine") });
  if (maker || !others.length) {
    blocks.push({
      ...base, columns: [ctx.t("admin.col.card"), ctx.t("admin.col.public"), ctx.t("admin.col.updated")],
      rowIds: mine.map((c) => c.slug), rows: mine.map((c) => [cell(c), published(c, false), dateOf(ctx, c.updatedAt)]),
      rowActions: [{ label: ctx.t("admin.open"), action: "open" }, previewLink, unpublish, remove],
      empty: ctx.t(maker ? "admin.empty" : "admin.emptyView")
    });
  }
  if (others.length) {
    if (maker) blocks.push({ type: "heading", text: ctx.t("admin.others") }); // two tables: say which is which; a single one needs no title
    blocks.push({
      ...base, columns: [ctx.t("admin.col.card"), ctx.t("admin.col.owner"), ctx.t("admin.col.public"), ctx.t("admin.col.updated")],
      rowIds: others.map((c) => c.slug), rows: others.map((c) => [cell(c), owner(c), published(c, true), dateOf(ctx, c.updatedAt)]),
      rowActions: [previewLink, unpublish, remove]
    });
  }
  return blocks;
}

const idOf = (values) => (typeof values?.id === "string" && ID.test(values.id) ? values.id : "");

async function withTicket(ctx, who, card, message) {
  const ticket = await issueTicket(ctx, { personId: who.id, cardId: card.slug });
  return { ok: message, redirect: `?open=${ticket}` };
}

/** All three actions are open to anyone who can open the page (`right: "open"`): what each person may do is decided inside, from the card read again. */
export const actions = {
  create: {
    right: "open",
    run: async (ctx, values) => {
      const who = creator(ctx);
      if (!who) return { error: why(ctx, "create") };
      const name = String(values?.name ?? "").trim();
      if (!name) return { errors: { name: ctx.t("form.nameEmpty") } };
      if (Array.from(name).length > LIMITS.text) return { errors: { name: ctx.t("form.nameLong") } };
      if (BAD.test(name)) return { errors: { name: ctx.t("form.nameChars") } };
      const made = await createCard(ctx, { owner: who.id, recipe: defaultRecipe({ name }) });
      if (!made.ok) return { error: made.reason === "person-limit" ? ctx.t("limit.person", { max: LIMITS.perPerson }) : made.reason === "site-cards" ? ctx.t("limit.site") : ctx.t("limit.busy") };
      return withTicket(ctx, who, made.card, ctx.t("admin.created"));
    }
  },
  open: {
    right: "open",
    run: async (ctx, values) => {
      const found = idOf(values) ? await getCard(ctx, idOf(values)) : null;
      if (!found || !canSee(ctx, found.card)) return { error: ctx.t("gone") };
      const who = canEdit(ctx, found.card) ? viewerOf(ctx) : null;
      if (!who) {
        const name = (await namesById(ctx)).get(found.card.owner);
        return { error: name ? why(ctx, "edit", { name }) : why(ctx, "editUnknown") };
      }
      return withTicket(ctx, who, found.card, "");
    }
  },
  remove: {
    right: "open",
    run: async (ctx, values) => {
      const found = idOf(values) ? await getCard(ctx, idOf(values)) : null;
      if (!found) return { error: ctx.t("gone") };
      if (!canDelete(ctx, found.card)) return { error: why(ctx, "remove") };
      const done = await removeCard(ctx, found.card.slug);
      return done.ok ? { ok: ctx.t("admin.removed") } : { error: ctx.t("gone") };
    }
  },
  // The switch of the list says the state it wants (`enabled`): on = publish the draft as it is, off = unpublish.
  setPublished: {
    right: "open",
    run: async (ctx, values) => (values?.enabled === "1" ? publishAction(ctx, values) : unpublishAction(ctx, values))
  },
  publish: { right: "open", run: (ctx, values) => publishAction(ctx, values, `?preview=${idOf(values)}`) },
  unpublish: { right: "open", run: (ctx, values) => unpublishAction(ctx, values) }
};

const journal = (ctx, action, id, data = {}) => ctx.api.log?.write({ action, target: id, data: { id, ...data } }); // the address of the card, never what is on it

/** Publishes (or republishes) the DRAFT of a card of the person: the card is read again, the owner is checked, the picture is checked again. */
async function publishAction(ctx, values, redirect) {
  const found = idOf(values) ? await getCard(ctx, idOf(values)) : null;
  if (!found || !canSee(ctx, found.card)) return { error: ctx.t("gone") };
  const who = canEdit(ctx, found.card) ? viewerOf(ctx) : null;
  if (!who) {
    const name = (await namesById(ctx)).get(found.card.owner);
    return { error: name ? why(ctx, "edit", { name }) : why(ctx, "editUnknown") };
  }
  const done = await publishCard(ctx, found.card.slug);
  if (!done.ok) {
    const text = { "no-draft": "admin.pub.noDraft", "bad-draft": "admin.pub.badDraft", "site-bytes": "admin.pub.quota", gone: "gone" }[done.reason] ?? "limit.busy";
    return { error: ctx.t(text) };
  }
  await journal(ctx, "card.publish", found.card.slug, { again: done.republished });
  const ok = ctx.t(done.republished ? "admin.republished" : "admin.published");
  return redirect ? { ok, redirect } : { ok };
}

/** Takes a card off the site: its owner, or a person who holds `cards.all`. */
async function unpublishAction(ctx, values) {
  const found = idOf(values) ? await getCard(ctx, idOf(values)) : null;
  if (!found) return { error: ctx.t("gone") };
  if (!canDelete(ctx, found.card)) return { error: why(ctx, "unpublish") };
  const done = await unpublishCard(ctx, found.card.slug);
  if (!done.ok) return { error: ctx.t(done.reason === "gone" ? "gone" : "limit.busy") };
  await journal(ctx, "card.unpublish", found.card.slug);
  return { ok: ctx.t("admin.unpublished") };
}
