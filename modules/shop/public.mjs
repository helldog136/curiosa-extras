// Shop (EXPERIMENTAL prototype): the public page (catalogue) and the private order page. Everything a person typed goes through esc().
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { esc, formatMoney, currencyOf, isToken, num, labelOf, dateTimeText, pageHref } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const S = await import(`./stock.mjs${v}`);
const P = await import(`./payments.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const St = await import(`./state.mjs${v}`);
const Legal = await import(`./legal.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);
const { ORDER_STATES } = await import(`./lib.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);

const CSS = `.sh{max-width:56rem;display:grid;gap:1rem}.sh *{box-sizing:border-box}
.sh-grid{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))}
.sh-card{border:1px solid var(--v-line);border-radius:12px;background:var(--v-surface);color:var(--v-fg);padding:1rem;display:grid;gap:.5rem;align-content:start}
.sh-ph{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px;background:var(--v-bg)}.sh-th{display:flex;gap:.4rem;flex-wrap:wrap}.sh-th img{width:3rem;height:3rem;object-fit:cover;border-radius:6px;display:block}.sh-th a{display:block;border-radius:6px}.sh-th a:focus-visible{outline:3px solid var(--v-accent);outline-offset:2px}\n.sh-card h3{margin:0;font-size:1.05rem;overflow-wrap:anywhere}.sh-muted{color:var(--v-muted);margin:0;overflow-wrap:anywhere}
.sh-var{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;justify-content:space-between}
.sh-btn{min-height:44px;padding:.6rem 1.2rem;font:inherit;font-weight:600;border:1px solid transparent;border-radius:999px;background:var(--v-accent);color:var(--v-accent-fg);cursor:pointer}
.sh-btn:disabled{opacity:.6;cursor:not-allowed}.sh-btn-quiet{background:transparent;color:var(--v-fg);border-color:var(--v-line)}
.sh-btn:focus-visible,.sh-in:focus-visible{outline:3px solid var(--v-accent);outline-offset:2px}
.sh-in{width:100%;min-height:44px;padding:.6rem .75rem;font:inherit;color:var(--v-fg);background:var(--v-bg);border:1px solid var(--v-line);border-radius:8px}
.sh-badge{font-size:.85rem;font-weight:600;color:var(--v-warning)}.sh-msg{min-height:1.2em;margin:0}.sh-err{color:var(--v-danger)}
.sh-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}.sh-lines{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
.sh-lines li{display:flex;flex-wrap:wrap;gap:.25rem .75rem;align-items:center;justify-content:space-between}
.sh-lines .sh-row{display:grid;grid-template-columns:1fr auto;gap:.1rem .75rem;align-items:center;padding-block:.25rem}.sh-row .sh-rl{overflow-wrap:anywhere}.sh-row .sh-rp{text-align:right;white-space:nowrap}.sh-row .sh-btn{grid-column:1/-1;justify-self:start}
@media(min-width:40rem){.sh-lines .sh-row{grid-template-columns:1fr 6.5rem 11rem}.sh-row .sh-btn{grid-column:auto;justify-self:end}}
.sh-link,.sh-nav a{text-decoration:underline;text-underline-offset:.2em}.sh-link{display:inline-block;min-height:44px;line-height:44px}.sh-contact{margin:0}.sh-block{display:block}.sh-check{display:flex;gap:.6rem;align-items:center;min-height:44px;cursor:pointer}.sh-check input{width:1.4rem;height:1.4rem;flex:none}
.sh-promo summary{display:flex;align-items:center;justify-content:space-between;gap:.75rem;min-height:44px;padding:.25rem .75rem;border:1px solid var(--v-line);border-radius:8px;cursor:pointer;list-style:none}.sh-promo summary::-webkit-details-marker{display:none}
.sh-promo summary::after{content:"";flex:none;width:.55rem;height:.55rem;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translateY(-.15rem) rotate(45deg)}.sh-promo[open] summary::after{transform:translateY(.1rem) rotate(-135deg)}
.sh-promo summary:focus-visible{outline:3px solid var(--v-accent);outline-offset:2px}.sh-promo form{display:grid;gap:.5rem;margin-top:.5rem}
.sh-doc{line-height:1.6}.sh-doc h2{font-size:1.1rem;margin:1.25rem 0 .4rem}.sh-doc p,.sh-doc ul{margin:.4rem 0;overflow-wrap:anywhere}.sh-doc ul{padding-left:1.25rem}.sh-nav{display:flex;flex-wrap:wrap;gap:.5rem 1rem;margin:0;padding:0;list-style:none}.sh-nav a{display:inline-block;min-height:44px;line-height:44px}`;
const style = () => `<style>${CSS}</style>`;

/** How to reach the person who sells: the address of the legal notice, and only once that page is published (typing it in the setup publishes nothing). Empty otherwise: nothing is made up. */
async function contactLine(ctx) {
  if (!(await Legal.current(ctx, "notice"))) return "";
  const seller = await St.readSeller(ctx);
  if (!seller) return "";
  const link = `<a class="sh-link" href="mailto:${esc(seller.email)}">${esc(seller.email)}</a>`;
  return `<p class="sh-contact">${esc(ctx.t("contactLine", { email: "\u0001" })).replace("\u0001", () => link)}</p>`;
}

const stockNote = (ctx, a) => (a.available === Infinity ? "" : a.available <= 0 ? ctx.t("soldOut") : a.available <= num(ctx.setting("lowStock"), 2, 0, 100) ? ctx.t("fewLeft", { n: a.available }) : "");

export async function page(ctx, { segments = [] } = {}) {
  if (segments[0] === "track" && segments.length === 2) return trackPage(ctx, segments[1]);
  if (segments.length === 1 && Legal.docOfSlug(segments[0])) return legalPage(ctx, Legal.docOfSlug(segments[0]));
  if (segments.length) return { notFound: true };
  const legalNav = await legalLinks(ctx);
  if (!(await St.isOpen(ctx))) return { title: ctx.t("pageTitle"), description: ctx.t("pageDescription"), blocks: [{ type: "html", html: `${style()}<div class="sh"><div class="sh-card" role="status"><p class="sh-msg">${esc(ctx.t("shopClosed"))}</p>${await contactLine(ctx)}</div>${legalNav}</div>` }] };
  const currency = currencyOf(ctx), products = await D.listProducts(ctx, { published: true });
  const base = `/m/${ctx.instance.key}`;
  const announcement = String(ctx.setting("announcement") ?? "").trim();
  const cards = [];
  for (const p of products) {
    const rows = [];
    for (const v of p.variants) {
      const a = await S.availability(ctx, p, v);
      const note = stockNote(ctx, a);
      rows.push(`<form class="sh-var sh-add" method="post" action="${base}/add"><input type="hidden" name="productId" value="${esc(p.id)}"><input type="hidden" name="variantId" value="${esc(v.id)}"><input type="hidden" name="qty" value="1"><input class="sh-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`
        + `<span>${esc(labelOf(ctx, v))} <strong>${esc(formatMoney(v.price, currency, ctx.locale))}</strong>${note ? ` <span class="sh-badge">${esc(note)}</span>` : ""}</span>`
        + (a.available <= 0 ? "" : `<button class="sh-btn" type="submit">${esc(ctx.t("addToCart"))}</button>`) + `</form>`);   // sold out: the word "Sold out" is the whole answer, no button that cannot work
    }
    const photos = p.photos ?? [];
    const first = photos[0] ? `<img class="sh-ph" src="${esc(photos[0].src)}?c=1.3333_1_0.5_0.5_ffffff" alt="${esc(photos[0].alt || p.title)}" loading="lazy" width="640" height="480">` : "";
    const more = photos.length > 1 ? `<div class="sh-th">${photos.slice(1, 5).map((x, i) => `<a href="${esc(x.src)}"><img src="${esc(x.src)}?c=1_1_0.5_0.5_ffffff" alt="${esc(x.alt || `${p.title} ${i + 2}`)}" loading="lazy" width="48" height="48"></a>`).join("")}</div>` : "";
    const by = D.sourceOf(p);   // a product made by a workshop says by whom, everywhere a customer reads it
    cards.push(`<article class="sh-card">${first}${more}<h3>${esc(p.title)}</h3>${by ? `<p class="sh-muted">${esc(ctx.t("madeBy", { name: by.name }))}</p>` : ""}${p.description ? `<p class="sh-muted">${esc(p.description)}</p>` : ""}${customField(ctx, p)}${rows.join("")}</article>`);
  }
  const cfg = await Ship.readConfig(ctx);
  const shipData = JSON.stringify({ mode: cfg.mode, info: cfg.pickupInfo, countries: cfg.mode === "zones" ? Ship.countryOptions(ctx.locale).filter(([c]) => Ship.quote(cfg, c).ok) : [] });
  const t = JSON.stringify({ shipLabel: ctx.t("shipLabel"), shipFree: ctx.t("shipFree"), shipPickup: ctx.t("shipPickup"), shipNone: ctx.t("shipNone"), country: ctx.t("fCountry"), countryPick: ctx.t("countryPick"), countryToContinue: ctx.t("countryToContinue"), errCountry: ctx.t("errCountry"), cart: ctx.t("cartTitle"), empty: ctx.t("cartEmpty"), remove: ctx.t("remove"), total: ctx.t("total"), left: ctx.t("timeLeft"), expired: ctx.t("cartExpired"),
    by: ctx.t("madeBy", { name: "{name}" }), firstName: ctx.t("fFirstName"), lastName: ctx.t("fLastName"), email: ctx.t("fEmail"), address: ctx.t("fAddress"), order: ctx.t("placeOrder"), sold: ctx.t("soldOutNow"), errFirstName: ctx.t("errFirstName"), errLastName: ctx.t("errLastName"), errEmail: ctx.t("errEmail"), errAddress: ctx.t("errAddress"),
    rate: ctx.t("errRate"), generic: ctx.t("errGeneric"), qty: ctx.t("qtyLimit"), closed: ctx.t("shopClosed"),
    accept: ctx.t("acceptTerms"), readTerms: ctx.t("readTerms"), errTerms: ctx.t("errTerms"), errTermsChanged: ctx.t("errTermsChanged"),
    promoOpen: ctx.t("promoOpen"), promoLabel: ctx.t("promoLabel"), promoApply: ctx.t("promoApply"), promoRemove: ctx.t("promoRemove"), promoLine: ctx.t("promoLine", { code: "{code}" }), promoInvalid: ctx.t("promoInvalid"),
    customLine: ctx.t("customLine", { label: "{label}", text: "{text}" }), customCount: ctx.t("customCount", { n: "{n}", max: "{max}" }), customErrLong: ctx.t("customErrLong", { max: "{max}" }), customErrLine: ctx.t("customErrLine") });
  const promoOn = await Promo.anyEnabled(ctx);   // the field to type a code appears only when the shop has a code turned on
  const html = `${style()}<div class="sh">${announcement ? `<p class="sh-card" role="status">${esc(announcement)}</p>` : ""}`
    + (cards.length ? `<div class="sh-grid">${cards.join("")}</div>` : `<p class="sh-card">${esc(ctx.t("noProducts"))}</p>`)
    + `<section id="shop-cart" class="sh-card" aria-live="polite" data-base="${esc(base)}" data-page="${esc(pageHref(ctx))}" data-t="${esc(t)}"${promoOn ? ' data-promo="1"' : ""} data-ship="${esc(shipData)}"></section>${legalNav}</div>`;
  return { title: ctx.t("pageTitle"), description: ctx.t("pageDescription"), blocks: [{ type: "html", html }], scripts: ["shop.js"] };
}

/**
 * The customer text of a product whose shop turned it on (custom.mjs): ONE field, labelled with the shop's own words, above the « Add to cart » button(s); the
 * shop's hint (or an example), the short warning about personal data, a live count, and the place of its error. The page script sends it with « Add to cart »;
 * the cart checks it (one line, its longest length). Nothing for any other product.
 */
function customField(ctx, p) {
  const opt = D.netOf(p)?.custom;
  if (!opt) return "";
  const id = `sh-custom-${p.id}`;
  const help = opt.hint || ctx.t("customExample");
  return `<p class="sh-custom"><label for="${esc(id)}">${esc(opt.label)}</label><input class="sh-in" id="${esc(id)}" name="custom" type="text" autocomplete="off" spellcheck="false" data-max="${esc(opt.max)}" aria-describedby="${esc(id)}-help ${esc(id)}-note ${esc(id)}-count ${esc(id)}-err">`
    + `<span class="sh-muted sh-block" id="${esc(id)}-help">${esc(help)}</span><span class="sh-muted sh-block" id="${esc(id)}-note">${esc(ctx.t("customNoPersonal"))}</span>`
    + `<span class="sh-muted sh-block" id="${esc(id)}-count">${esc(ctx.t("customCount", { n: 0, max: opt.max }))}</span><span class="sh-err sh-block" id="${esc(id)}-err" role="alert"></span></p>`;
}

/** The two legal pages as links, under the shop (only the ones that are published). */
async function legalLinks(ctx) {
  const links = [];   // the pages of the shop live under its own address (/shop/legal), never under /m/<key>/ (routes only)
  for (const d of Legal.DOCS) if (await Legal.current(ctx, d)) links.push(`<li><a href="${esc(pageHref(ctx, Legal.SLUG[d]))}">${esc(ctx.t(`legal_${d}`))}</a></li>`);
  return links.length ? `<nav aria-label="${esc(ctx.t("legalNav"))}"><ul class="sh-nav">${links.join("")}</ul></nav>` : "";
}

/** A legal page: the text of the current version in the language of the visit, and the version it is. Open whether the shop is open, paused or closed. */
async function legalPage(ctx, doc) {
  const version = await Legal.current(ctx, doc);
  if (!version) return { notFound: true };
  const base = pageHref(ctx), other = Legal.DOCS.find((d) => d !== doc);
  const otherLink = (await Legal.current(ctx, other)) ? `<nav aria-label="${esc(ctx.t("legalNav"))}"><ul class="sh-nav"><li><a href="${esc(pageHref(ctx, Legal.SLUG[other]))}">${esc(ctx.t(`legal_${other}`))}</a></li><li><a href="${esc(base)}">${esc(ctx.t("backToShop"))}</a></li></ul></nav>` : `<nav><ul class="sh-nav"><li><a href="${esc(base)}">${esc(ctx.t("backToShop"))}</a></li></ul></nav>`;
  const html = `${style()}<div class="sh"><article class="sh-card sh-doc">${Legal.renderText(Legal.pickText(version, ctx.locale))}<p class="sh-muted">${esc(ctx.t("legalVersion", { id: version.id, date: version.at.slice(0, 10) }))}</p></article>${otherLink}</div>`;
  return { title: ctx.t(`legal_${doc}`), description: ctx.t(`legalDescription_${doc}`), blocks: [{ type: "html", html }] };
}

async function trackPage(ctx, token) {
  let order = isToken(token) ? await D.findOrderByToken(ctx, token) : null;
  if (!order) return { notFound: true };
  // Coming back from the payment page: ask the provider for the real state (at most every 20 s per order, never the customer's word).
  if (order.payment?.providerRef && ["open", "pending"].includes(order.payment.state) && ["awaiting_payment", "expired"].includes(order.state) && Date.now() - (order.payment.checkedAt ?? 0) > 20_000) {
    try { await P.refreshOrder(ctx, order); order = (await D.findOrderByToken(ctx, token)) ?? order; } catch { /* the page still shows what we know */ }
  }
  const money = (c) => formatMoney(c, order.currency, ctx.locale);
  const sh = order.shipping;
  const shipLine = !sh ? "" : sh.pickup ? `<li><span>${esc(ctx.t("shipPickup"))}</span><span></span></li>` : `<li><span>${esc(ctx.t("shipLabel"))}${sh.country ? ` (${esc(Ship.countryName(sh.country, ctx.locale))})` : ""}</span><span>${esc(sh.price === 0 ? ctx.t("shipFree") : money(sh.price))}</span></li>`;
  // the text the customer typed (their own words, plain text): under its line, escaped
  const typed = (l) => { const c = Custom.lineOf(l.custom); return c ? `<span class="sh-muted sh-block" data-custom="">${esc(ctx.t("customLine", { label: c.label, text: c.text }))}</span>` : ""; };
  const lines = order.lines.map((l) => `<li><span>${esc(l.qty)} × ${esc(l.title)}${l.label ? ` (${esc(l.label)})` : ""}${D.sourceOf(l) ? ` · ${esc(ctx.t("madeBy", { name: D.sourceOf(l).name }))}` : ""}${typed(l)}</span><span>${esc(money(l.sum))}</span></li>`).join("") + shipLine;
  const pay = order.payment, waiting = order.state === "awaiting_payment" && order.holdUntil > Date.now();
  // A new payment page is a new checkout: while the shop is closed the button is replaced by the plain sentence (a payment page already open is not touched).
  const open = await St.isOpen(ctx);
  const again = (key) => (open ? `<form method="post" action="/m/${esc(ctx.instance.key)}/pay"><input type="hidden" name="t" value="${esc(token)}"><button class="sh-btn" type="submit">${esc(ctx.t(key))}</button></form>` : `<p role="status">${esc(ctx.t("shopClosed"))}</p>`);
  const contact = await contactLine(ctx);   // a payment that did not go through leaves a way to reach the shop besides trying again
  // No module can take the payment of this order any more (the one it started with is not ready): the customer reads that, and what they can do (try later, reach the shop).
  const unavailable = P.paymentUnavailable(order);
  const payBlock = !pay || !waiting ? "" : ["failed", "canceled", "expired"].includes(pay.state)
    ? `<p role="status">${esc(ctx.t(unavailable ? "payUnavailable" : "payFailed"))}</p>${again("tryAgain")}${contact}`
    : `<p><a class="sh-btn" style="display:inline-block;text-decoration:none;line-height:1.6" href="${esc(pay.checkoutUrl)}" rel="noopener">${esc(ctx.t("payNow"))}</a></p><p class="sh-muted">${esc(ctx.t("payPending"))}</p>`;
  const startFailed = order.state === "awaiting_payment" && !pay && order.history.some((h) => h.s === "payment_start_failed")
    ? `<p role="status">${esc(ctx.t(unavailable ? "payUnavailable" : "payStartFailed"))}</p>${again("tryAgain")}${contact}` : "";
  // The present state is the title (with its date): the list holds only the steps before it, so no state is written twice.
  const steps = order.history.filter((h) => ORDER_STATES.includes(h.s)), last = steps[steps.length - 1];
  const nowAt = last && last.s === order.state ? last : null;
  const hist = (nowAt ? steps.slice(0, -1) : steps).map((h) => `<li>${esc(ctx.t(`state_${h.s}`))} <time datetime="${esc(h.at)}">${esc(dateTimeText(h.at, ctx.locale))}</time></li>`).join("");
  const html = `${style()}<div class="sh"><section class="sh-card"><h3>${esc(ctx.t("orderNumber", { n: order.number }))}</h3><p role="status"><strong>${esc(ctx.t(`state_${order.state}`))}</strong>${nowAt ? ` <time class="sh-muted" datetime="${esc(nowAt.at)}">${esc(dateTimeText(nowAt.at, ctx.locale))}</time>` : ""}</p>`
    + (order.state === "awaiting_payment" && !pay ? `<p class="sh-muted">${esc(ctx.t("awaitingHelp"))}</p>${String(ctx.setting("manualPayment") ?? "").trim() ? `<p style="white-space:pre-line">${esc(String(ctx.setting("manualPayment")).trim())}</p>` : ""}` : "") + payBlock + startFailed
    + `<ul class="sh-lines">${lines}</ul><p><strong>${esc(ctx.t("total"))} ${esc(money(order.total))}</strong>${order.includedTax ? ` <span class="sh-muted">${esc(ctx.t("includesTax", { amount: money(order.includedTax) }))}</span>` : ""}</p>`
    + (order.tracking ? `<p>${esc(ctx.t("trackingNumber"))} <strong>${esc(order.tracking)}</strong></p>` : "")
    + (hist ? `<ul class="sh-lines">${hist}</ul>` : "") + `</section></div>`;
  return { title: ctx.t("trackTitle"), blocks: [{ type: "html", html }], robots: "noindex" };
}
