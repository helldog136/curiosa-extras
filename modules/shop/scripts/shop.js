// Shop (EXPERIMENTAL prototype): cart panel. Texts come from the server (data-t); user data is only ever set as text, never as markup.
(function () {
  // The page is first server-rendered, then "woken up" by the framework. Touching the content before that makes the framework see a different page than the one it expects,
  // so everything waits until the page is complete (the cart is an enhancement: nothing is lost by starting a moment later).
  function whenAwake(fn) { if (document.readyState === "complete") setTimeout(fn, 250); else window.addEventListener("load", function () { setTimeout(fn, 250); }); }
  whenAwake(start);
  function start() {
  var root = document.getElementById("shop-cart");
  if (!root) return;
  var base = root.dataset.base, page = root.dataset.page || "", T = {};   // base: the routes (/m/<key>); page: the shop's own address, where its pages live (/shop)
  try { T = JSON.parse(root.dataset.t || "{}"); } catch (e) { T = {}; }
  var left = 0, timer = null, currency = "EUR", PROMO = root.dataset.promo === "1";
  function el(tag, props, kids) { var n = document.createElement(tag); Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else if (k === "class") n.className = props[k]; else n.setAttribute(k, props[k]); }); (kids || []).forEach(function (c) { n.appendChild(c); }); return n; }
  function money(c) { try { return new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "currency", currency: currency }).format(c / 100); } catch (e) { return (c / 100).toFixed(2) + " " + currency; } }
  function clock(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function say(text, bad) { var m = root.querySelector(".sh-msg"); if (m) { m.textContent = text || ""; m.className = "sh-msg" + (bad ? " sh-err" : ""); } }
  var SHIP = { mode: "none", countries: [], info: "" };
  try { SHIP = JSON.parse(root.dataset.ship || "{}"); } catch (e) { /* the default: pickup */ }
  var country = "";
  var why = el("p", { "class": "sh-muted", id: "sh-why", role: "status", "aria-live": "polite" }), whyText = "";   // the one line under the greyed button (see render)
  // What the visitor typed is kept here as it is typed: the cart is drawn again after every change (country, code, removal, end of the hold), and nothing typed may be lost with it.
  var draft = { firstName: "", lastName: "", email: "", address: "", code: "", promoOpen: false, terms: "" };
  root.addEventListener("input", function (e) {
    var n = e.target && e.target.name;
    if (n === "firstName" || n === "lastName" || n === "email" || n === "address" || n === "code") draft[n] = e.target.value;
  });
  root.addEventListener("change", function (e) { if (e.target && e.target.name === "terms") draft.terms = e.target.checked ? e.target.value : ""; });
  root.addEventListener("toggle", function (e) { if (e.target && e.target.className === "sh-promo") draft.promoOpen = e.target.open; }, true);
  function render(cart) {
    currency = cart.currency || currency; left = cart.secondsLeft || 0;
    var focused = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : "";
    root.textContent = "";
    root.appendChild(el("h3", { text: T.cart }));
    if (!cart.lines || !cart.lines.length) { root.appendChild(el("p", { "class": "sh-muted", text: cart.expired ? T.expired : T.empty })); root.appendChild(el("p", { "class": "sh-msg", role: "status" })); return; }
    // Every row (an item, the discount) has the same shape: what it is on the left, its amount on the right, its one action under it (beside it on a wide screen).
    var ul = el("ul", { "class": "sh-lines" });
    function row(label, amount, button) { return el("li", { "class": "sh-row" }, [el("span", { "class": "sh-rl", text: label }), el("span", { "class": "sh-rp", text: amount }), button]); }
    cart.lines.forEach(function (l) {
      var b = el("button", { type: "button", "class": "sh-btn sh-btn-quiet", text: T.remove, "aria-label": T.remove + " " + l.title });
      // The click removes the clicks that were on screen (their reservations), never one made since in another tab.
      b.addEventListener("click", function () { post("remove", { rid: l.rid, rids: (l.rids || [l.rid]).join(",") }); });
      // the customer's text, under its line, as text (never as markup)
      var typed = l.custom && l.custom.text ? (T.customLine || "{label}: {text}").replace("{label}", function () { return l.custom.label; }).replace("{text}", function () { return l.custom.text; }) : "";
      var li = ul.appendChild(row(l.qty + " \u00d7 " + l.title + (l.label ? " (" + l.label + ")" : "") + (l.by ? " \u00b7 " + T.by.replace("{name}", l.by) : ""), money(l.sum), b));
      if (typed) li.firstChild.appendChild(el("span", { "class": "sh-muted sh-block", text: typed }));
    });
    // A discount code: the row that says what it takes off (with the way to remove it), or the folded field to type one (only when the shop has a code turned on).
    if (cart.discount > 0) {
      var rm = el("button", { type: "button", "class": "sh-btn sh-btn-quiet", text: T.promoRemove, "aria-label": T.promoRemove + " " + cart.promoCode });
      rm.addEventListener("click", function () { applyPromo(""); });
      ul.appendChild(row((T.promoLine || "").replace("{code}", cart.promoCode), "\u2212" + money(cart.discount), rm));
    }
    root.appendChild(ul);
    if (cart.discount <= 0 && PROMO) root.appendChild(promoBox());
    var ship = cart.shipping || { ok: true, price: 0, pickup: true };
    if (SHIP.mode === "zones") {
      var sel = el("select", { "class": "sh-in", id: "sh-country", name: "country", "aria-label": T.country });
      sel.appendChild(el("option", { value: "", text: T.countryPick }));
      SHIP.countries.forEach(function (c) { var o = el("option", { value: c[0], text: c[1] }); if (c[0] === country) o.selected = true; sel.appendChild(o); });
      sel.addEventListener("change", function () { country = sel.value; load(); });
      root.appendChild(el("p", {}, [el("label", { "for": "sh-country", text: T.country }), sel]));
    }
    // No country chosen yet is not an error: the menu says "Choose a country" by itself. Only a country we do not serve is said here (the greyed button says why under it).
    var shipText = ship.ok ? (ship.pickup ? T.shipPickup + (ship.info ? ": " + ship.info : "") : (ship.price === 0 ? T.shipFree : T.shipLabel + " " + money(ship.price))) : (ship.reason === "undelivered" ? T.shipNone : "");
    if (shipText) root.appendChild(el("p", { "class": ship.ok ? "sh-muted" : "sh-err", role: "status", text: shipText }));
    root.appendChild(el("p", {}, [el("strong", { text: T.total + " " + money(cart.grand != null ? cart.grand : cart.total) })]));
    root.appendChild(el("p", { "class": "sh-muted", id: "sh-left", text: T.left + " " + clock(left) }));
    var f = el("form", { novalidate: "novalidate" });
    // The first name and the last name are two fields for everyone (a payment method may need them apart); the browser fills them from what it knows.
    [["firstName", "text", T.firstName, "given-name"], ["lastName", "text", T.lastName, "family-name"], ["email", "email", T.email, "email"]].forEach(function (d) { f.appendChild(field(d[0], d[1], d[2], d[3])); });
    if (SHIP.mode !== "none") {
      var ta = el("textarea", { "class": "sh-in", id: "sh-address", name: "address", rows: "3", required: "required", autocomplete: "street-address" });
      f.appendChild(el("p", {}, [el("label", { "for": "sh-address", text: T.address }), ta, el("span", { "class": "sh-err", id: "sh-err-address", role: "alert" })]));
    }
    f.appendChild(el("span", { "class": "sh-err", id: "sh-err-country", role: "alert" }));
    // The terms of sale: required before paying. The box carries the id of the version shown now; the server accepts only that one.
    if (cart.terms && cart.terms.id) {
      var cb = el("input", { type: "checkbox", id: "sh-terms", name: "terms", value: cart.terms.id, required: "required" });
      var lab = el("label", { "for": "sh-terms", "class": "sh-check" }, [cb, el("span", { text: T.accept })]);
      var read = el("a", { href: (page === "/" ? "" : page) + "/terms", target: "_blank", rel: "noopener", "class": "sh-link", text: T.readTerms });
      f.appendChild(el("div", {}, [lab, read, el("span", { "class": "sh-err sh-block", id: "sh-err-terms", role: "alert" })]));
    }
    f.appendChild(el("input", { "class": "sh-hp", type: "text", name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": "true" }));
    var go = el("button", { "class": "sh-btn", type: "submit", text: T.order });
    if (!ship.ok) go.disabled = true;
    f.appendChild(go);
    // The button is greyed because no country is chosen yet: the line under it says so (only then), tied to the button and read out politely.
    // A live region is announced only when its text changes AFTER it is in the page: ONE region, kept from one drawing to the next, put back empty
    // or with the text it already had, and its text changed a moment later (never inserted together with a new text).
    if (SHIP.mode === "zones") {
      whyText = !ship.ok && ship.reason === "country" ? T.countryToContinue || "" : "";
      if (whyText) go.setAttribute("aria-describedby", "sh-why");
      f.appendChild(why);
      if (why.textContent !== whyText) setTimeout(function () { if (why.textContent !== whyText) why.textContent = whyText; }, 100);   // the latest drawing wins
    }
    f.addEventListener("submit", function (e) { e.preventDefault(); checkout(f); });
    root.appendChild(f);
    root.appendChild(el("p", { "class": "sh-msg", role: "status" }));
    restore(f, cart, focused);
  }
  // Put back what was typed before the cart was drawn again (the terms only if the version they were ticked for is still the one shown).
  function restore(f, cart, focused) {
    ["firstName", "lastName", "email", "address"].forEach(function (k) { var i = f.elements[k]; if (i && draft[k]) i.value = draft[k]; });
    var box = f.elements.terms; if (box && draft.terms && cart.terms && draft.terms === cart.terms.id) box.checked = true;
    var code = document.getElementById("sh-promo"); if (code && draft.code) code.value = draft.code;
    var pd = root.querySelector(".sh-promo"); if (pd && draft.promoOpen) pd.open = true;
    if (focused) { var back = document.getElementById(focused); if (back && back.focus) back.focus(); }
  }
  function promoBox() {
    var input = el("input", { "class": "sh-in", id: "sh-promo", name: "code", type: "text", maxlength: "64", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", required: "required", "aria-label": T.promoLabel });   // the folded title is the one visible label
    var f = el("form", { novalidate: "novalidate" }, [input, el("button", { "class": "sh-btn", type: "submit", text: T.promoApply }), el("span", { "class": "sh-err", id: "sh-err-promo", role: "alert" })]);
    f.addEventListener("submit", function (e) { e.preventDefault(); applyPromo(input.value); });
    return el("details", { "class": "sh-promo" }, [el("summary", { text: T.promoOpen }), f]);
  }
  // ONE sentence for every refusal: the page carries it in the visitor's language (data-t), the browser only shows it under the field (nothing here guesses a reason).
  function applyPromo(code) {
    var s = document.getElementById("sh-err-promo"); if (s) s.textContent = "";
    post("promo", { code: code }, function (r) {
      if (r.body.ok) { draft.code = ""; draft.promoOpen = false; load(); return; }
      if (r.body.reason === "expired") { say(T.expired, true); load(); return; }
      if (r.body.reason === "closed") { say(T.closed, true); return; }
      var e = document.getElementById("sh-err-promo"), i = document.getElementById("sh-promo");
      var why = T.promoInvalid || T.generic;   // the sentence of the page's language (the server answers in the site's default one)
      if (e) e.textContent = why; else say(why, true);
      if (i) i.focus();
    });
  }
  function field(name, type, label, auto) { var id = "sh-" + name; return el("p", {}, [el("label", { "for": id, text: label }), el("input", { "class": "sh-in", id: id, name: name, type: type, required: "required", autocomplete: auto }), el("span", { "class": "sh-err", id: "sh-err-" + name, role: "alert" })]); }
  function post(route, data, done) {
    var fd = new FormData(); Object.keys(data).forEach(function (k) { fd.append(k, data[k]); });
    return fetch(base + "/" + route, { method: "POST", body: fd, credentials: "same-origin", headers: { accept: "application/json" } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, body: b }; }); })
      .then(function (r) { if (done) return done(r); if (r.body.cart) load(); if (r.body.reason === "closed") say(T.closed, true); else if (r.body.reason === "sold_out") say(T.sold, true); else if (r.body.reason === "quantity") say(T.qty, true); else if (r.body.reason === "rate") say(T.rate, true); else if (!r.body.ok && r.body.reason) say(T.generic, true); })
      .catch(function () { say(T.generic, true); });
  }
  function checkout(f) {
    ["firstName", "lastName", "email", "address", "country", "terms", "promo"].forEach(function (k) { var s = document.getElementById("sh-err-" + k); if (s) s.textContent = ""; });
    var data = {}; new FormData(f).forEach(function (v, k) { data[k] = v; }); data.country = country;
    post("checkout", data, function (r) {
      if (r.body.ok && r.body.url) { window.location.href = r.body.url; return; }
      var errs = r.body.errors || {}, first = null;
      if (errs.promo) { say(T.promoInvalid, true); load(); return; }   // the code stopped being good (dates, uses): the cart is read again without it
      Object.keys(errs).forEach(function (k) { var s = document.getElementById("sh-err-" + k); if (s) { s.textContent = (k === "terms" && errs[k] === "changed" ? T.errTermsChanged : T["err" + k.charAt(0).toUpperCase() + k.slice(1)]) || T.generic; first = first || document.getElementById(k === "address" ? "sh-address" : k === "country" ? "sh-country" : "sh-" + k); } });
      if (errs.terms === "changed") { fetch(base + "/cart?country=" + encodeURIComponent(country), { credentials: "same-origin" }).then(function (x) { return x.json(); }).then(function (c) { var b = document.getElementById("sh-terms"); if (b && c.terms) { b.value = c.terms.id; b.checked = false; draft.terms = ""; } }).catch(function () {}); }
      if (first) first.focus(); else { say(r.body.reason === "expired" ? T.expired : r.body.reason === "closed" ? T.closed : T.generic, true); load(); }
    });
  }
  function load() { return fetch(base + "/cart?country=" + encodeURIComponent(country), { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(render).catch(function () {}); }
  // The customer text of a product (when its shop turned it on): one field in the product's card, counted as it is typed, sent with « Add to cart »;
  // the server checks it (one line, its longest length) and its error is said under the field, which gets the focus.
  function chars(s) { return Array.from(s || "").length; }
  document.addEventListener("input", function (e) {
    var i = e.target; if (!i || i.name !== "custom" || !i.id) return;
    var c = document.getElementById(i.id + "-count"); if (c) c.textContent = (T.customCount || "{n} / {max}").replace("{n}", String(chars(i.value))).replace("{max}", i.dataset.max || "");
  });
  document.addEventListener("submit", function (e) {
    var f = e.target; if (!f.classList || !f.classList.contains("sh-add")) return;
    e.preventDefault();
    var data = {}; new FormData(f).forEach(function (v, k) { data[k] = v; });
    var card = f.closest ? f.closest(".sh-card") : null, ci = card ? card.querySelector("input[name=custom]") : null, ce = ci ? document.getElementById(ci.id + "-err") : null;
    if (ce) ce.textContent = "";
    if (ci) data.custom = ci.value;
    post("add", data, ci ? function (r) {
      var errs = r.body.errors || {};
      if (errs.custom && ce) { ce.textContent = errs.custom === "line" ? T.customErrLine : (T.customErrLong || "").replace("{max}", ci.dataset.max || ""); ci.focus(); return; }
      if (r.body.ok) { ci.value = ""; var c = document.getElementById(ci.id + "-count"); if (c) c.textContent = (T.customCount || "").replace("{n}", "0").replace("{max}", ci.dataset.max || ""); }
      if (r.body.cart) load();
      if (!r.body.ok) say(r.body.reason === "closed" ? T.closed : r.body.reason === "sold_out" ? T.sold : r.body.reason === "quantity" ? T.qty : r.body.reason === "rate" ? T.rate : T.generic, true);
    } : undefined);
  });
  timer = setInterval(function () { if (left > 0) { left -= 1; var c = document.getElementById("sh-left"); if (c) c.textContent = T.left + " " + clock(left); if (left === 0) load(); } }, 1000);
  load();
  }
})();
