// Shop (beta): the FRIEZE of a network order (N8): where the order is, as an ordered list of points, each one a SHAPE and a WORD (the colour is never alone).
// Requested → Proof to approve → In production → Shipped → Delivered. « Proof to approve » is left out (four points) when the visual was already approved for this
// workshop product (netorder.mjs `proofSkip`, set from `approvedArtworks`). An order refused, cancelled or not sent has no frieze: its state pill says it.
// With the way of settling « paylink » (beta, test only), « Payment » comes before « In production »: the order is made only once its payment is read back as paid.
// Drawn as an `html` block (the core shows it raw in the administration): every text goes through `esc`, nothing of the other shop is written in it, no script,
// no style attribute. Vertical by default (a phone), in a row from the `sm` width up. Pure: read by netorderadmin.mjs (proof page) and desknet.mjs (order tickets).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);

export const STEPS = ["requested", "proof", "payment", "production", "shipped", "delivered"];
const NO_FRIEZE = ["refused", "cancelled", "failed"];
const STAMP = { requested: "requested", proof: "proof", payment: "accepted", production: "accepted", shipped: "shipped", delivered: "delivered" };
const paylinkOf = (x) => x?.settlement?.mode === "paylink";
const SHAPE = { done: "✓", current: "●", next: "○" };

/** The point an order is at. A change asked after a proof: the next proof is awaited, so the order is back at « Proof to approve », not at « Requested ». */
function currentOf(x) {
  if (x.state === "requested") return x.change?.message ? "proof" : "requested";
  if (x.state === "accepted" && paylinkOf(x) && x.settlement.state !== "paid") return "payment";
  return { proof: "proof", accepted: "production", shipped: "shipped", delivered: "delivered" }[x.state] ?? null;
}

/** The points of one network order (either side), or null when it has none. → [{ key, mark: "done" | "current" | "next", at }] */
export function stepsOf(x) {
  if (!x || NO_FRIEZE.includes(x.state)) return null;
  const cur = currentOf(x);
  if (!cur) return null;
  const paylink = paylinkOf(x);
  const keys = STEPS.filter((k) => !(k === "proof" && x.proofSkip === true) && (k !== "payment" || paylink));
  const i = keys.indexOf(cur);
  const stamps = { requested: x.createdAt, ...(x.stamps ?? {}) };
  const stampOf = (key) => (paylink && key === "production" ? stamps.paid : stamps[STAMP[key]]);   // paylink: production starts when the payment is read back
  return keys.map((key, k) => ({ key, mark: k < i || (k === i && key === "delivered") ? "done" : k === i ? "current" : "next", at: k <= i ? Number(stampOf(key)) || null : null }));
}

const day = (ms, locale) => { try { return new Intl.DateTimeFormat(locale || "en", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(ms)); } catch { return new Date(ms).toISOString().slice(0, 10); } };

/** The `html` block of a frieze (or null). Each point: a shape hidden from screen readers, the word of its mark for them, its name, its date once reached. */
export function friezeBlock(ctx, steps) {
  if (!Array.isArray(steps) || !steps.length) return null;
  const items = steps.map((s) => {
    const when = s.at ? ` <time datetime="${L.esc(new Date(s.at).toISOString().slice(0, 10))}">${L.esc(day(s.at, ctx.locale))}</time>` : "";
    return `<li data-step="${L.esc(s.key)}" data-mark="${L.esc(s.mark)}"${s.mark === "current" ? ' aria-current="step"' : ""}><span aria-hidden="true">${SHAPE[s.mark]}</span> <span class="sr-only">${L.esc(ctx.t(`netFrieze_${s.mark}`))} </span>${s.mark === "current" ? "<strong>" : ""}${L.esc(ctx.t(`netStep_${s.key}`))}${s.mark === "current" ? "</strong>" : ""}${when}</li>`;
  });
  return { type: "html", html: `<ol class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-6" aria-label="${L.esc(ctx.t("netFriezeLabel"))}">${items.join("")}</ol>` };
}
