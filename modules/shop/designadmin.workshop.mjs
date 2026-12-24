// Shop (beta): the WORKSHOP side of designadmin.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). designadmin.mjs imports this file and re-exports it.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network: pairingList, ticketRef, offerRead); the
// names it shares with designadmin.mjs and desk.mjs are copied below (checked by tests/shop-workshop-imports.test.mjs). A host that does not answer leaves out
// what it would have given (the other shop's name, the option, the link to the messages): the page is drawn, never an exception.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs, custom.mjs: T-088 T4-2)
const Custom = L;
const ND = await import(`./netdesign.workshop.mjs${v}`);   // the workshop's designs
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs; pairingList, ticketRef: T-088 T4-1)
// @verbatim designadmin.mjs
const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;

export const peerHtml = (s, max) => L.esc(L.clean(s, max, true)).replace(/\n/g, "<br>");

const GLYPH = { ok: "✓", warn: "▲", danger: "✕", info: "i", accent: "●", neutral: "–" };
const TONE = { ok: "bg-ok-soft text-ok-text", warn: "bg-warn-soft text-warn-text", danger: "bg-danger-soft text-danger-text", info: "bg-sky-500/15 text-sky-800", accent: "bg-accent-tint text-accent-text", neutral: "bg-neutral-soft text-neutral-text" };
export function pillHtml(tone, text) {
  return `<p><span data-pill="${L.esc(tone)}" class="inline-flex min-h-6 max-w-full items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium leading-5 ${TONE[tone]}"><span aria-hidden="true" class="mr-1 text-[0.7rem] leading-none">${GLYPH[tone]}</span>${L.esc(text)}</span></p>`;
}

export const WORKSHOP_TONE = { pending: "warn", change_requested: "info", refused: "danger", validated: "ok", withdrawn: "neutral" };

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

export const keepWhole = (text) => String(text).replace(/ (?=[\d%])|(?<=[\d%,]) (?=\d)/g, "\u00a0");

export const customSummary = (ctx, opt) => ctx.t("customSummary", { label: opt.label, max: opt.max });
// @end


// @verbatim desk.mjs
export const RIGHT = "network.orders";
// @end


/** The same frame on the workshop: its print zone as the design names it ("x,y,w,h"), the placement as a named box. */
export function workshopPreviewHtml(ctx, d) {
  const z = String(d?.zone ?? "").split(",").map(Number);
  const place = ND.placementOf(d?.placement);
  if (z.length !== 4 || !z.every((x) => Number.isSafeInteger(x)) || !place) return "";
  return frameHtml({ x: z[0], y: z[1], w: z[2], h: z[3] }, place, { label: placementText(ctx, place) });
}
// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
const namesOf = async (ctx) => new Map(((await host.pairingList(ctx))?.items ?? []).map((p) => [p.id, L.clean(p.peerName || p.host, L.LIMITS.name)]));
const ORDER = { pending: 0, change_requested: 1, refused: 2, validated: 3, withdrawn: 4 };
/** The tab of the module's page where this table lives (the Atelier tab, supplieradmin.mjs): the design's page leads back to it. */
export const TAB = "workshop", BACK = `?tab=${TAB}`;
/**
 * The table « Designs to validate » of the Atelier tab (right network.orders; T-088 T4-3, R30: its own table, with its own columns): the designs the other shops sent
 * to this workshop. Nothing until a shop is paired (`paired`) or has sent a design (R35). `names` is given when the caller read them already.
 */
export async function workshopSection(ctx, names, paired) {
  if (!can(ctx, RIGHT)) return [];
  const list = (await ND.listDesigns(ctx)).filter((d) => d.role === "workshop").sort((a, b) => (ORDER[a.state] ?? 9) - (ORDER[b.state] ?? 9) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  if (!list.length && paired !== true) return [];
  const shops = names ?? await namesOf(ctx);
  return [{ type: "heading", text: ctx.t("designsTitle"), tab: TAB }, {
    type: "table", touch: true, tab: TAB, empty: ctx.t("designsEmpty"), columns: [ctx.t("designColProduct"), ctx.t("netColShop"), ctx.t("designColVersion"), ctx.t("netColState")], searchable: true, filters: [{ column: 3 }], truncate: [0], pageSize: 50,
    rowIds: list.map((d) => d._row),
    rows: list.map((d) => { const what = L.clean(d.title, L.LIMITS.title); return [{ text: what, title: what }, shops.get(d.pairingId) ?? "", String(d.version), { text: ctx.t(`designWState_${d.state}`), badge: WORKSHOP_TONE[d.state] ?? "neutral" }]; }),
    rowActions: [{ label: ctx.t("open"), href: "?design={id}" }],
  }];
}
/** `?design=<row>`: a design sent to this workshop, a page of its own; `answer` = "change" | "refuse" opens its window. */
export async function workshopPage(ctx, rowId, answer = "") {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: BACK }] };
  if (!can(ctx, RIGHT)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }, back];
  const d = await ND.byRow(ctx, rowId);
  if (d?.role !== "workshop") return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  const name = (await namesOf(ctx)).get(d.pairingId) ?? "";
  const title = L.clean(d.title, L.LIMITS.title);
  const product = (await host.offerRead(ctx, { productId: d.workshopProductId }))?.product;   // its options (the offer of the product: host offerRead)
  // the option, when the product has several (its own label, or the core's word for the first one)
  const option = product?.variants?.length > 1 ? L.clean(L.labelOf(ctx, product.variants.find((x) => x.id === d.optionId)), L.LIMITS.title) : "";
  const t = (await host.ticketRef(ctx, { kind: "design", pairingId: d.pairingId, id: d.id }))?.ticket;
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
  if (t) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designSeeMessages"), href: `?ticket=${t.ref}` }] });
  return blocks;
}

