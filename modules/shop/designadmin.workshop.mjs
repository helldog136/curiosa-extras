// Shop (beta): the WORKSHOP side of designadmin.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). designadmin.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const ND = await import(`./netdesign.mjs${v}`);
const Desk = await import(`./desk.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs; pairingList, ticketRef: T-088 T4-1)
let WORKSHOP_TONE, can, customSummary, frameHtml, keepWhole, peerHtml, pillHtml, placementText;   // from designadmin.mjs (wire)
export function wire(shared) { ({ WORKSHOP_TONE, can, customSummary, frameHtml, keepWhole, peerHtml, pillHtml, placementText } = shared); }

/** The same frame on the workshop: its print zone as the design names it ("x,y,w,h"), the placement as a named box. */
export function workshopPreviewHtml(ctx, d) {
  const z = String(d?.zone ?? "").split(",").map(Number);
  const place = ND.placementOf(d?.placement);
  if (z.length !== 4 || !z.every((x) => Number.isSafeInteger(x)) || !place) return "";
  return frameHtml({ x: z[0], y: z[1], w: z[2], h: z[3] }, place, { label: placementText(ctx, place) });
}
// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
const namesOf = async (ctx) => new Map((await host.pairingList(ctx)).items.map((p) => [p.id, L.clean(p.peerName || p.host, L.LIMITS.name)]));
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
  const t = (await host.ticketRef(ctx, { kind: "design", pairingId: d.pairingId, id: d.id })).ticket;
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

