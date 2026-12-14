// Shop (beta): the SCREENS of the design negotiated before « Put on sale » (T-084 D2). The rules are in netdesign.mjs; this file only draws and calls them.
// The shop that sells (right `manage`), on the page of a product made by a workshop (`?preview=<id>`, netproduct.mjs): a section « Design » that is the ONE way
// forward: a state pill (a shape AND a word), the visual in the print zone with its placement, what the workshop wrote back (a change asked, a refusal) in plain
// text, and the single next action:
//  - draft (or not sent): « Send the design to the workshop » (a note, the size folded);
//  - waiting for the workshop: nothing to do; « Withdraw the design » is a secondary button;
//  - change requested: « Send the changed design » (the visual and the note);
//  - refused or validated: « Change the design » opens a window (the visual and the note); a validated design says, right above it and always visible, what a
//    change loses: the product goes off sale (or must be validated again before the sale).
// « See the messages » leads to the design's ticket (desk.mjs: the thread, plain text) for the people who may read the messages (right network.orders).
// The workshop (right `network.orders`): a section « Designs » on the main page, ONE table (live search, a filter on the state, the shop, the product, the version,
// « Open »), and a page per design (`?design=<row>`): one sentence of purpose, the shop's visual as a link opened in a new tab, the product, option and placement,
// the shop's note; « Validate the design » is the one main button; « Ask for a change » (ideas required) and « Refuse » (a reason and ideas, a red button that says
// what it does) open a window each. An error is said once, under its field (the core draws the action's `errors`).
// Everything the other shop wrote (a note, ideas) is plain text: cleaned again here (control and direction characters out, bounded) and escaped; never Markdown.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);
const Desk = await import(`./desk.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);

const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** The other shop's words, as shown: plain text on one paragraph per line, bounded, escaped. */
export const peerHtml = (s, max) => L.esc(L.clean(s, max, true)).replace(/\n/g, "<br>");
/** A state pill outside a table: the same look as the core's StatusPill (a shape hidden from screen readers, then the word). */
const GLYPH = { ok: "✓", warn: "▲", danger: "✕", info: "i", accent: "●", neutral: "–" };
const TONE = { ok: "bg-ok-soft text-ok-text", warn: "bg-warn-soft text-warn-text", danger: "bg-danger-soft text-danger-text", info: "bg-sky-500/15 text-sky-800", accent: "bg-accent-tint text-accent-text", neutral: "bg-neutral-soft text-neutral-text" };
export function pillHtml(tone, text) {
  return `<p><span data-pill="${L.esc(tone)}" class="inline-flex min-h-6 max-w-full items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium leading-5 ${TONE[tone]}"><span aria-hidden="true" class="mr-1 text-[0.7rem] leading-none">${GLYPH[tone]}</span>${L.esc(text)}</span></p>`;
}
/** The state of a design of the shop that sells, as shown: a draft that could not leave reads « Not sent ». */
export const shopStateOf = (d) => (d.state === "draft" && d.notSent === true ? "notSent" : d.state);
export const SHOP_TONE = { draft: "neutral", notSent: "warn", pending: "info", change_requested: "warn", refused: "danger", validated: "ok" };
export const WORKSHOP_TONE = { pending: "warn", change_requested: "info", refused: "danger", validated: "ok", withdrawn: "neutral" };

// ── The shop that sells ───────────────────────────────────────────────────────────────────────────────────────
/**
 * The print zone on a neutral frame and the placement inside it (CSS only, static, no script; every value escaped or a number). With `img` the visual fills the
 * placement (the shop that sells: its own file); without, the placement is a hatched box named for screen readers (the workshop: the file is on another site).
 */
function frameHtml(zone, place, { img = null, label = "" } = {}) {
  const pc = (bp) => `${(bp / 100).toFixed(2)}%`;
  const inner = img
    ? `<img src="${L.esc(img.src)}" alt="${L.esc(img.alt)}" style="max-width:100%;max-height:100%;object-fit:contain;display:block">`
    : `<span role="img" aria-label="${L.esc(label)}" style="display:block;width:100%;height:100%;background:repeating-linear-gradient(45deg,var(--v-accent) 0 2px,transparent 2px 8px);outline:2px solid var(--v-accent)"></span>`;
  return `<div data-preview="" style="max-width:20rem;aspect-ratio:1/1;position:relative;border:1px solid var(--v-line);border-radius:12px;background:var(--v-surface)">`
    + `<div data-zone="" style="position:absolute;left:${pc(zone.x)};top:${pc(zone.y)};width:${pc(zone.w)};height:${pc(zone.h)};outline:2px dashed var(--v-muted)">`
    + `<div data-placement="" style="position:absolute;left:${pc(place.x)};top:${pc(place.y)};width:${pc(place.w)};height:${pc(place.h)};display:flex;align-items:center;justify-content:center;overflow:hidden">`
    + `${inner}</div></div></div>`;
}
/** The visual in the print zone, with its placement inside the zone (the whole zone by default). */
export function previewHtml(ctx, product, placement = ND.FULL) {
  const n = D.netOf(product);
  if (!n?.visual || !n.zone) return "";
  const place = ND.placementOf(placement) ?? { ...ND.FULL };
  return frameHtml(n.zone, place, { img: { src: n.visual, alt: ctx.t("makePreviewAlt", { name: product.title }) } });
}
/** The same frame on the workshop: its print zone as the design names it ("x,y,w,h"), the placement as a named box. */
export function workshopPreviewHtml(ctx, d) {
  const z = String(d?.zone ?? "").split(",").map(Number);
  const place = ND.placementOf(d?.placement);
  if (z.length !== 4 || !z.every((x) => Number.isSafeInteger(x)) || !place) return "";
  return frameHtml({ x: z[0], y: z[1], w: z[2], h: z[3] }, place, { label: placementText(ctx, place) });
}
/** The placement in the person's words: « Whole print zone », « Medium, at the top », or the exact rectangle (`exact`: the workshop reads the numbers too). */
export function placementText(ctx, pl, { exact = false } = {}) {
  const x = ND.placementOf(pl);
  if (!x || (x.x === 0 && x.y === 0 && x.w === 10_000 && x.h === 10_000)) return ctx.t("designPlaceWhole");
  const pc = (bp) => new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 2 }).format(bp / 100);
  const part = keepWhole(ctx.t("designPlacePart", { w: pc(x.w), h: pc(x.h), x: pc(x.x), y: pc(x.y) }));
  const preset = ND.presetOf(x);
  if (!preset) return part;
  const named = ctx.t("designPlacePreset", { size: ctx.t(`designSize_${preset.size}`), position: ctx.t(`designPos_${preset.position}`) });
  return exact ? `${named} · ${part}` : named;
}
/** A phrase of numbers that never breaks inside a number and its unit (« at 10 %, 15 % » stays on one line at 390 px): the spaces next to a number become no-break spaces. */
export const keepWhole = (text) => String(text).replace(/ (?=[\d%])|(?<=[\d%,]) (?=\d)/g, "\u00a0");
/** The ticket of a design, for « See the messages »: only for the people who may read the messages (R35). → its address or "" */
async function ticketHref(ctx, d) {
  if (!can(ctx, Desk.RIGHT) || (d.state === "draft" && !d.version)) return "";
  const t = await Desk.getTicket(ctx, d.pairingId, `g${d.id}`);
  return t ? `?ticket=${t._row}` : "";
}

/**
 * The section « Design » of a product made by a workshop (right manage; the caller checked it). `gate` = netdesign.mjs saleGate of the product (pairing first).
 * → blocks
 */
export async function shopSection(ctx, p, gate) {
  const d = (await ND.designOf(ctx, p)) ?? (await ND.ensureDesign(ctx, p.id));
  if (!d) return [];
  const s = shopStateOf(d);
  const parts = [pillHtml(SHOP_TONE[s], ctx.t(`designState_${s}`)), previewHtml(ctx, p, d.placement), `<p data-place-summary="">${L.esc(placementText(ctx, d.placement))}</p>`];
  // what the workshop wrote back, in plain text: the reason of a refusal, the ideas, its note
  // under ONE short label, so the person knows who wrote it (it is the workshop's own text, plain)
  const said = [];
  if (["change_requested", "refused"].includes(d.state) && d.refusal) {
    if (d.state === "refused") said.push(`<p><strong>${L.esc(ctx.t(`netReason_${d.refusal.reason}`))}</strong></p>`);
    said.push(`<p>${peerHtml(d.refusal.ideas, ND.IDEAS_MAX)}</p>`);
  }
  if (d.answerNote && ["change_requested", "refused", "validated"].includes(d.state)) said.push(`<p>${peerHtml(d.answerNote, ND.NOTE_MAX)}</p>`);
  if (said.length) parts.push(`<div data-from-workshop=""><p class="text-sm text-muted">${L.esc(ctx.t("designFromWorkshop"))}</p>${said.join("")}</div>`);
  // the placement is set in its own window (T-080), reachable in every state; a change of a design that was sent makes it a draft again (netdesign.mjs changeLook)
  // T-081: the customer text, part of the design: off by default; once on, ONE summary line (its name and longest length) and the same window to change it
  const opt = D.netOf(p)?.custom;
  if (opt) parts.push(`<p data-custom-summary="">${L.esc(customSummary(ctx, opt))}</p>`);
  const blocks = [{ type: "heading", text: ctx.t("designTitle") }, { type: "html", html: parts.filter(Boolean).join("") },
    { type: "links", touch: true, items: [{ label: ctx.t("designPlaceChange"), href: `?preview=${p.id}&place=1`, presentation: "dialog" },
      { label: ctx.t(opt ? "customChange" : "customAdd"), href: `?preview=${p.id}&custom=1`, presentation: "dialog" }] }];
  const thread = await ticketHref(ctx, d);
  const hidden = { name: "id", kind: "hidden", value: p.id };
  const sendable = ["draft", "change_requested", "refused"].includes(d.state);
  // the workshop already has OPEN_MAX designs of this shop to answer: nothing can be sent now; said once, where « Send » would be, with the way forward
  const full = sendable && (await ND.openCount(ctx, d.pairingId)) >= ND.OPEN_MAX;
  // the pairing does not run (or newer terms wait): nothing can be sent; the way forward is the tab « Paired shops »
  if (sendable && !gate.ok && (gate.reason === "pairing" || gate.reason === "terms")) blocks.push({ type: "banner", tone: "warning", text: ctx.t(gate.reason === "terms" ? "errNetTermsReview" : "designGate_pairing"), href: PA.HERE });
  else if (full) blocks.push({ type: "markdown", text: ctx.t("designErrTooManyOpen") });
  else if (d.state === "draft") blocks.push({ type: "adminForm", touch: true, action: "designSubmit", submitLabel: ctx.t("designSend"),
    fields: [hidden, { name: "note", label: ctx.t("designFNote"), kind: "textarea", value: d.note ?? "", example: ctx.t("designExNote") }, { name: "dims", label: ctx.t("designFSize"), value: d.artwork?.dims ?? "", example: ctx.t("designExSize"), folded: true }] });
  else if (d.state === "pending") blocks.push({ type: "adminForm", touch: true, action: "designWithdraw", submitLabel: ctx.t("designWithdraw"), submitStyle: "secondary", fields: [hidden] });
  else if (d.state === "change_requested") blocks.push({ type: "adminForm", touch: true, action: "designChange", submitLabel: ctx.t("designSendChanged"), fields: changeFields(ctx, p, d) });
  else {
    // refused or validated: the change opens a window; a validated design says, always visible, what a change loses (R24)
    if (d.state === "validated") blocks.push({ type: "html", html: `<p data-warning=""><span aria-hidden="true">▲ </span><strong>${L.esc(ctx.t(p.status === "published" ? "designWarnOnSale" : "designWarnValidated"))}</strong></p>` });
    blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designChange"), href: `?preview=${p.id}&change=1`, presentation: "dialog" }] });
  }
  if (thread) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designSeeMessages"), href: thread }] });
  return blocks;
}
/** The fields of « Send the changed design »: a NEW visual (empty = the current one stays, it is drawn in the preview above) and a note. Starting empty, the field
 *  never shows the core's « Maximum reached » tile of a one-picture gallery that is already full. */
function changeFields(ctx, p, d) {
  return [{ name: "id", kind: "hidden", value: p.id },
    { name: "visual", label: ctx.t("designFNewVisual"), kind: "gallery", accept: ["image"], max: 1, value: "[]", help: ctx.t(d.state === "validated" ? "designNewVisualHelpValidated" : "designNewVisualHelp") },
    { name: "note", label: ctx.t("designFNote"), kind: "textarea", value: "", example: ctx.t("designExNote") }];
}
/** `?preview=<id>&change=1`: the window « Change the design » (a refused or a validated design). */
export async function changeDialog(ctx, productId) {
  if (!can(ctx, "manage")) return [];
  const p = await D.getProduct(ctx, productId);
  const d = p && D.netOf(p) ? await ND.designOf(ctx, p) : null;
  if (!d || !["refused", "validated"].includes(d.state)) return [];
  if (d.state === "refused" && (await ND.openCount(ctx, d.pairingId)) >= ND.OPEN_MAX) return [];   // the page says why nothing can be sent now
  return [{ type: "adminForm", touch: true, presentation: "dialog", action: "designChange", cancelHref: `?preview=${p.id}`, title: ctx.t("designChange"), submitLabel: ctx.t("designSendChanged"), fields: changeFields(ctx, p, d) }];
}

/**
 * `?preview=<id>&place=1`: the window « Change the placement » (T-080). Two fields in view, each one control (R6): the position (five places: a list, R19) and the
 * size (four: side-by-side buttons). The exact rectangle is folded under « More options ». Plain form fields with their labels: the keyboard and a phone work alike.
 * A design that was validated says in the window what a change costs (the page says it too, always visible).
 */
export async function placeDialog(ctx, productId) {
  if (!can(ctx, "manage")) return [];
  const p = await D.getProduct(ctx, productId);
  if (!p || !D.netOf(p)) return [];
  const d = (await ND.designOf(ctx, p)) ?? (await ND.ensureDesign(ctx, p.id));
  if (!d) return [];
  const preset = ND.presetOf(d.placement);
  const exact = ND.exactText(d.placement, ctx.locale);
  const warn = d.state === "validated" ? ctx.t(p.status === "published" ? "designPlaceWarnOnSale" : "designPlaceWarnValidated") : d.state === "pending" ? ctx.t("designPlaceWarnPending") : "";
  const sizes = ND.SIZES.map((x) => ({ value: x, label: ctx.t(`designSize_${x}`) }));
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "designPlace", cancelHref: `?preview=${p.id}`, title: ctx.t("designPlaceChange"), submitLabel: ctx.t("designPlaceSave"),
    fields: [
      { name: "id", kind: "hidden", value: p.id },
      { name: "exactWas", kind: "hidden", value: exact },
      { name: "position", label: ctx.t("designFPosition"), kind: "select", required: true, value: preset?.position ?? "center", options: ND.POSITIONS.map((x) => ({ value: x, label: ctx.t(`designPos_${x}`) })), ...(warn ? { help: warn } : {}) },
      // a rectangle typed earlier is no size of the list: the choice starts on « Exact values » (a list then, since side-by-side buttons always check one)
      preset ? { name: "size", label: ctx.t("designFPlaceSize"), kind: "segmented", required: true, value: preset.size, options: sizes }
        : { name: "size", label: ctx.t("designFPlaceSize"), kind: "select", value: "", options: [{ value: "", label: ctx.t("designSizeExact") }, ...sizes] },
      { name: "exact", label: ctx.t("designFExact"), value: exact, example: "25; 25; 50; 50", help: ctx.t("designExactHelp"), folded: true },
    ],
  }];
}

/** The customer text option in the person's words: « Customer text: Name on the bag, 30 characters at most ». */
export const customSummary = (ctx, opt) => ctx.t("customSummary", { label: opt.label, max: opt.max });

/**
 * `?preview=<id>&custom=1`: the window « Customer text » (T-081, right manage). The switch (off by default), the field name the customer reads and the longest text
 * in view; the shop's own hint folded under « More options ». A design that was sent says what a change costs (the label and the length are in the design key).
 */
export async function customDialog(ctx, productId) {
  if (!can(ctx, "manage")) return [];
  const p = await D.getProduct(ctx, productId);
  if (!p || !D.netOf(p)) return [];
  const d = (await ND.designOf(ctx, p)) ?? (await ND.ensureDesign(ctx, p.id));
  if (!d) return [];
  const opt = D.netOf(p).custom ?? null;
  const warn = d.state === "validated" ? ctx.t(p.status === "published" ? "designPlaceWarnOnSale" : "designPlaceWarnValidated") : d.state === "pending" ? ctx.t("designPlaceWarnPending") : "";   // a warning that avoids a loss stays VISIBLE (R32, R24) as the label of a box to tick, directly above the save button: the core truncates a window title and shows `help` in grey
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "designCustom", cancelHref: `?preview=${p.id}`, title: ctx.t("customTitle"), submitLabel: ctx.t("customSave"),
    fields: [
      { name: "id", kind: "hidden", value: p.id },
      { name: "enabled", label: ctx.t("customFEnabled"), kind: "switch", value: opt ? "on" : "" },
      { name: "label", label: ctx.t("customFLabel"), value: opt?.label ?? "", ...(opt?.label ? {} : { example: ctx.t("customExLabel") }) },
      { name: "max", label: ctx.t("customFMax"), kind: "number", min: Custom.TEXT_MAX_MIN, max: Custom.TEXT_MAX_MAX, step: 1, unit: ctx.t("customUnit"), value: opt ? String(opt.max) : "", placeholder: String(Custom.DEFAULT_MAX) },
      { name: "hint", label: ctx.t("customFHint"), value: opt?.hint ?? "", ...(opt?.hint ? {} : { example: ctx.t("customExHint") }), folded: true },
      ...(warn ? [{ name: "ack", label: warn, kind: "checkbox", required: true }] : []),
    ],
  }];
}

// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
const namesOf = async (ctx) => new Map((await Pair.listPairings(ctx)).map((p) => [p.id, L.clean(p.peerName || PA.hostOf(p.peerUrl), L.LIMITS.name)]));
const ORDER = { pending: 0, change_requested: 1, refused: 2, validated: 3, withdrawn: 4 };
/** The section « Designs » of the main page (right network.orders): nothing until a shop has sent a design. */
export async function workshopSection(ctx) {
  if (!can(ctx, Desk.RIGHT)) return [];
  const list = (await ND.listDesigns(ctx)).filter((d) => d.role === "workshop").sort((a, b) => (ORDER[a.state] ?? 9) - (ORDER[b.state] ?? 9) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  if (!list.length) return [];
  const names = await namesOf(ctx);
  return [{ type: "heading", text: ctx.t("designsTitle") }, {
    type: "table", touch: true, columns: [ctx.t("designColProduct"), ctx.t("netColShop"), ctx.t("designColVersion"), ctx.t("netColState")], searchable: true, filters: [{ column: 3 }], truncate: [0], pageSize: 50,
    rowIds: list.map((d) => d._row),
    rows: list.map((d) => { const what = L.clean(d.title, L.LIMITS.title); return [{ text: what, title: what }, names.get(d.pairingId) ?? "", String(d.version), { text: ctx.t(`designWState_${d.state}`), badge: WORKSHOP_TONE[d.state] ?? "neutral" }]; }),
    rowActions: [{ label: ctx.t("open"), href: "?design={id}" }],
  }];
}
/** `?design=<row>`: a design sent to this workshop, a page of its own; `answer` = "change" | "refuse" opens its window. */
export async function workshopPage(ctx, rowId, answer = "") {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!can(ctx, Desk.RIGHT)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }, back];
  const d = await ND.byRow(ctx, rowId);
  if (d?.role !== "workshop") return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  const name = (await namesOf(ctx)).get(d.pairingId) ?? "";
  const title = L.clean(d.title, L.LIMITS.title);
  const product = await D.getProduct(ctx, d.workshopProductId);
  // the option, when the product has several (its own label, or the core's word for the first one)
  const option = product?.variants?.length > 1 ? L.clean(L.labelOf(ctx, product.variants.find((x) => x.id === d.optionId)), L.LIMITS.title) : "";
  const t = await Desk.getTicket(ctx, d.pairingId, `g${d.id}`);
  const pending = d.state === "pending";
  const blocks = [];
  const hidden = { name: "id", kind: "hidden", value: d._row };
  if (pending && answer === "change") blocks.push({ type: "adminForm", touch: true, presentation: "dialog", action: "designAnswer", cancelHref: `?design=${d._row}`, title: ctx.t("designAskChange"), submitLabel: ctx.t("designAskChange"),
    fields: [hidden, { name: "result", kind: "hidden", value: "change_requested" }, { name: "reason", kind: "hidden", value: "other" }, { name: "ideas", label: ctx.t("designFIdeas"), kind: "textarea", required: true, value: "", example: ctx.t("designExIdeas") }] });
  if (pending && answer === "refuse") blocks.push({ type: "adminForm", touch: true, presentation: "dialog", action: "designAnswer", cancelHref: `?design=${d._row}`, title: ctx.t("designRefuseTitle"), submitLabel: ctx.t("designRefuse"), danger: true,
    fields: [hidden, { name: "result", kind: "hidden", value: "refused" },
      { name: "reason", label: ctx.t("netFReason"), kind: "select", required: true, value: "", help: ctx.t("designRefuseHelp"), options: [{ value: "", label: ctx.t("netReasonPick") }, ...ND.REASONS.map((r) => ({ value: r, label: ctx.t(`netReason_${r}`) }))] },
      { name: "ideas", label: ctx.t("netFIdeas"), kind: "textarea", required: true, value: "", example: ctx.t("designExIdeas") }] });
  blocks.push({ type: "heading", text: `${title} · ${name}` });
  if (pending) blocks.push({ type: "html", html: `<p>${L.esc(ctx.t("designPagePurpose", { name }))}</p>` });
  blocks.push(back);
  // the shop's visual: a link to the shop's own site, opened in a new tab (the core shows no image of another site here); then what it is made for
  const facts = [pillHtml(WORKSHOP_TONE[d.state] ?? "neutral", ctx.t(`designWState_${d.state}`))];
  const url = typeof d.artwork?.url === "string" && /^https:\/\/[^\s"'<>]+$/.test(d.artwork.url) ? d.artwork.url : "";
  if (url && d.state !== "withdrawn") facts.push(`<p><a href="${L.esc(url)}" target="_blank" rel="noopener noreferrer" data-touch="" style="display:inline-flex;align-items:center;min-height:44px;min-width:44px;text-decoration:underline;text-underline-offset:2px">${L.esc(ctx.t("netOpenVisual"))}</a></p>`);
  // the facts in words first, the frame last (never a fact under or beside the frame); the placement as a short list, its numbers kept whole on a phone
  facts.push(`<p>${L.esc([title, option, ctx.t("designVersion", { n: d.version })].filter(Boolean).join(" · "))}</p>`, `<ul data-place-summary="" style="margin:0;padding-left:1.25rem">${placementText(ctx, d.placement, { exact: true }).split(" · ").map((x) => `<li>${L.esc(keepWhole(x))}</li>`).join("")}</ul>`);
  if (d.artwork?.dims) facts.push(`<p>${peerHtml(d.artwork.dims, ND.DIMS_MAX)}</p>`);
  if (d.note) facts.push(`<p>${peerHtml(d.note, ND.NOTE_MAX)}</p>`);
  // T-081: what the workshop validates about a customer text (its name and longest length); nothing when the shop did not turn it on
  const c = Custom.optionOf(d.custom);
  if (c) facts.push(`<p data-custom-summary="">${L.esc(customSummary(ctx, c))}</p>`);
  facts.push(workshopPreviewHtml(ctx, d));
  blocks.push({ type: "html", html: facts.join("") });
  if (pending) {
    blocks.push({ type: "adminForm", touch: true, action: "designAnswer", submitLabel: ctx.t("designValidate"), fields: [hidden, { name: "result", kind: "hidden", value: "validated" }] });
    blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designAskChange"), href: `?design=${d._row}&answer=change`, presentation: "dialog" }, { label: ctx.t("designRefuse"), href: `?design=${d._row}&answer=refuse`, presentation: "dialog" }] });
  }
  if (t) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designSeeMessages"), href: `?ticket=${t._row}` }] });
  return blocks;
}

// ── The action « Send the changed design » (right manage) ─────────────────────────────────────────────────────
const SUBMIT_REASON = { pairing: "designErrPairing", state: "designErrState", visual: "designErrVisual", tooManyOpen: "designErrTooManyOpen", limit: "designErrLimit", notFound: "notFound" };
export const actions = {
  /**
   * A new visual (and a note): the design becomes a draft (a validated one takes the product off sale at once, netdesign.mjs changeLook), then it is sent.
   * The same visual again is sent as it is after a change asked or a refusal; a validated design needs another visual.
   */
  async designChange(ctx, values) {
    if (!can(ctx, "manage") || !L.idOk(values.id)) return fail(ctx, "noRight");
    const p = await D.getProduct(ctx, values.id);
    const n = D.netOf(p);
    const d = n ? await ND.designOf(ctx, p) : null;
    if (!d) return fail(ctx, "notFound");
    if (!["change_requested", "refused", "validated"].includes(d.state)) return fail(ctx, "designErrState");
    const errors = {};
    // empty: the current visual stays (after a change asked or a refusal); a validated design needs another visual
    const photos = D.parsePhotos(values.visual ?? "[]");
    const picked = photos.ok && photos.list.length === 1 && D.VISUAL_URL.test(photos.list[0].src) ? photos.list[0].src : null;
    const visual = picked ?? (photos.ok && photos.list.length === 0 ? n.visual : null);
    if (!visual) errors.visual = ctx.t("makeErrVisual");
    else if (visual === n.visual && d.state === "validated") errors.visual = ctx.t("designErrSameVisual");
    const note = String(values.note ?? "");
    if (note.length > ND.NOTE_MAX) errors.note = ctx.t("designErrLong", { max: ND.NOTE_MAX });
    else if (ND.personalText(note)) errors.note = ctx.t("designErrPersonal");
    if (Object.keys(errors).length) return { errors };
    if (visual !== n.visual) {
      const c = await ctx.api.files.claim(visual);
      if (!c.ok && !(await ctx.api.files.owns(visual))) return { errors: { visual: ctx.t("errPhotoKept") } };
      const r = await ND.changeLook(ctx, p.id, { visual });
      if (!r.ok) return fail(ctx, "saveFailed");
    }
    const r = await ND.submit(ctx, p.id, { note, dims: d.artwork?.dims ?? "" });
    if (r.errors) return { errors: { note: ctx.t("designErrPersonal") } };
    return r.ok ? { ok: ctx.t("designSent") } : fail(ctx, SUBMIT_REASON[r.reason] ?? "saveFailed");
  },
};
/**
 * « Save the placement » (right manage, T-080): the position and size (or the exact rectangle) become the design's placement. Bounds are checked here (inside the
 * zone, MIN_SIDE_BP at least): an error is said under its field with an example. A design that was sent becomes a draft again (a validated one takes the product
 * off sale: netdesign.mjs changeLook); the answer says so.
 */
actions.designPlace = async (ctx, values) => {
  if (!can(ctx, "manage") || !L.idOk(values.id)) return fail(ctx, "noRight");
  const p = await D.getProduct(ctx, values.id);
  const d = p && D.netOf(p) ? await ND.ensureDesign(ctx, p.id) : null;
  if (!d) return fail(ctx, "notFound");
  const r = ND.placementFromForm(values, d.placement);
  if (!r.ok) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(code === "exact" ? "designErrExact" : "designErrPlaceChoice")])) };
  const c = await ND.changeLook(ctx, p.id, { placement: r.placement });
  if (c.errors) return { errors: { exact: ctx.t("designErrExact") } };
  if (!c.ok) return fail(ctx, "saveFailed");
  return { ok: ctx.t(c.reset ? "designPlacedReset" : "designPlaced") };
};
/**
 * « Save the customer text » (right manage, T-081): on (a name and a longest length, 1 to 60, empty = 30), off, or the hint alone. An error is said under its field
 * with an example. A change of the name or the length on a design that was sent makes it a draft again (a validated one takes the product off sale: changeLook).
 */
actions.designCustom = async (ctx, values) => {
  if (!can(ctx, "manage") || !L.idOk(values.id)) return fail(ctx, "noRight");
  const p = await D.getProduct(ctx, values.id);
  const d = p && D.netOf(p) ? await ND.ensureDesign(ctx, p.id) : null;
  if (!d) return fail(ctx, "notFound");
  const r = Custom.optionFromForm(values);
  const ERR = { label: "customErrLabel", labelLong: "customErrLabelLong", max: "customErrMax", hint: "customErrHint" };
  if (!r.ok) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(ERR[code], { max: k === "hint" ? Custom.HINT_MAX : Custom.LABEL_MAX, min: Custom.TEXT_MAX_MIN, top: Custom.TEXT_MAX_MAX })])) };
  const c = await ND.changeLook(ctx, p.id, { custom: r.option });
  if (!c.ok) return fail(ctx, "saveFailed");
  return { ok: ctx.t(c.reset ? "customSavedReset" : "customSaved") };
};
export const RIGHTS = { designChange: "manage", designPlace: "manage", designCustom: "manage" };
