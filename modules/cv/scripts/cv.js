// Curriculum vitae: the page script. Two small jobs, each independent of the other.
// 1. The "Print or save as PDF" button opens the browser's print dialog (the print view of the page is the PDF). The button is hidden in the markup and shown here,
//    so that without JavaScript no dead button is drawn.
// 2. While printing, the title of the document is "First name Last name, job" (the browser proposes it as the name of the saved file); it is put back afterwards.
//    The title comes from the page itself (data-cv-print-title, written only when the person gave a name or a job); without it nothing changes.
(function cv() {
  "use strict";
  var button = document.querySelector("[data-cv-print]");
  if (button && typeof window.print === "function") {
    button.hidden = false;
    button.addEventListener("click", function () { window.print(); });
  }
  var root = document.querySelector("[data-cv]");
  var printTitle = root && root.getAttribute("data-cv-print-title");
  if (printTitle) {
    var kept = null;
    window.addEventListener("beforeprint", function () { if (kept === null) kept = document.title; document.title = printTitle; });
    window.addEventListener("afterprint", function () { if (kept !== null) { document.title = kept; kept = null; } });
  }
})();
