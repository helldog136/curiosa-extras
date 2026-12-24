/* The public page of a business card: "Download as PDF". The PDF is made HERE, in the browser of the visitor, from the same PNG the page shows, with the
 * same function as the studio (CardPdf.pdfFromPngs in pdf.js): the server draws and builds nothing. The PNG download is a plain link and needs no script. */
(function () {
  "use strict";
  var root = document.getElementById("card-public");
  var button = document.getElementById("cp-pdf");
  var status = document.getElementById("cp-status");
  if (!root || !button || !status || !globalThis.CardPdf) return;
  var t = {};
  try { t = JSON.parse(root.getAttribute("data-t") || "{}"); } catch (e) { t = {}; }
  function say(text, bad) { status.textContent = text; status.className = "cp-status" + (bad ? " cp-bad" : ""); }
  function words(key, vars) {
    var s = t[key] || "";
    Object.keys(vars || {}).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }
  function save(bytes, name) {
    var url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  async function onPdf() {
    if (button.disabled) return;
    if (!globalThis.CardPdf.canMakePdf()) { say(words("public.noBrowser"), true); return; }
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    say(words("public.working"));
    try {
      var res = await fetch(root.getAttribute("data-src"), { credentials: "omit" });
      if (!res.ok) throw new Error("fetch");
      var png = new Uint8Array(await res.arrayBuffer());
      var name = root.getAttribute("data-file") + ".pdf";
      save(await globalThis.CardPdf.pdfFromPngs([png]), name);
      say(words("public.ready", { name: name }));
    } catch (e) {
      say(words("public.failed"), true);
    }
    button.disabled = false;
    button.removeAttribute("aria-busy");
  }
  // The page is rendered by the site and then taken over by its own scripts: touch it only once that is done, or the site reports a mismatch in development.
  function start() {
    button.hidden = false;
    button.addEventListener("click", onPdf);
    root.setAttribute("data-ready", "1");
  }
  if (document.readyState === "complete") setTimeout(start, 300);
  else addEventListener("load", function () { setTimeout(start, 300); });
})();
