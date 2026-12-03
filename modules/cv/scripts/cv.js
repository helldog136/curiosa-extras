// Curriculum vitae: the "Print or save as PDF" button opens the browser's print dialog (the print view of the page is the PDF).
// The button is hidden in the markup and shown here, so that without JavaScript no dead button is drawn.
(function cvPrint() {
  "use strict";
  var button = document.querySelector("[data-cv-print]");
  if (!button || typeof window.print !== "function") return;
  button.hidden = false;
  button.addEventListener("click", function () { window.print(); });
})();
