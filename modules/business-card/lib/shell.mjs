// The page of the studio: /card/studio. The SAME shell for everybody and nothing in it that belongs to a person or a card: the key to the studio is in the
// address fragment (#t=…), which the browser never sends to the server, and the script reads the card from the route `studio-data` with it.
// Without a good key the page only says to open the studio again from the administration.
// The core lets a module page choose its robots tag (done here: "noindex") but not its response headers, so the privacy of the fragment is also asked
// from the browser with a referrer meta tag in the page; the key is removed from the address bar as soon as the script has read it.
import { readFileSync } from "node:fs";

const KEYS = Object.keys(JSON.parse(readFileSync(new URL("../locales/en.json", import.meta.url), "utf8"))).filter((k) => k.startsWith("studio.") || k === "page.noscript");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STYLE = `<style>
.cs{display:grid;gap:1rem;max-width:72rem;margin-inline:auto}.cs>*{min-width:0}.cs p{margin:0}.cs [hidden]{display:none!important}
.cs-main{display:grid;gap:1.25rem}.cs-ctl{display:grid;gap:.75rem}
.cs-ctl{grid-area:ctl}.cs-view{grid-area:view}.cs-groups{grid-area:grp}
.cs-main{grid-template-areas:"ctl" "view" "grp"}
@media(min-width:56rem){.cs-main{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-areas:"view ctl" "view grp";grid-template-rows:auto auto;align-content:start;align-items:start}.cs-view{position:sticky;top:1rem}}
.cs-view{display:grid;gap:.5rem}
.cs-canvas{display:block;width:100%;height:auto;border:1px solid var(--v-line,#888);border-radius:.4rem;background:#fff}
.cs-sides{display:flex;gap:.5rem;flex-wrap:wrap}
.cs-field{display:grid;gap:.35rem}.cs-field label,.cs-field legend{font-weight:600}
.cs-input{box-sizing:border-box;width:100%;min-height:44px;padding:.5rem .75rem;border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-button,.5rem);background:var(--v-surface,transparent);color:inherit;font:inherit}
.cs-example{color:var(--v-muted,inherit);font-size:.9em}
.cs-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem}
.cs-btn{min-height:44px;min-width:44px;padding:.5rem 1.1rem;border-radius:var(--sk-radius-button,.6rem);border:1px solid var(--v-line,currentColor);background:transparent;color:inherit;font:inherit;cursor:pointer}
.cs-btn-main{background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.cs-btn:disabled{opacity:.6;cursor:default}.cs-btn[aria-busy="true"]{cursor:progress}
.cs-btn:focus-visible,.cs-input:focus-visible,.cs summary:focus-visible,.cs-chip:focus-within{outline:3px solid var(--v-accent,#e8a23b);outline-offset:2px}
.cs-status{min-height:1.5em}.cs-status.cs-bad{border-left:4px solid var(--v-danger,var(--v-warning,var(--v-accent)));padding-left:.75rem}
.cs-notes{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}.cs-notes:empty{display:none}
.cs-notes li{border-left:4px solid var(--v-warning,var(--v-accent));padding:.4rem .75rem;background:var(--v-surface)}
.cs-groups{display:grid;gap:.5rem}
.cs details{border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-card,.6rem);padding:0 .75rem}
.cs summary{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .75rem;min-height:44px;padding-block:.35rem;box-sizing:border-box;cursor:pointer;font-weight:600}
.cs summary .cs-sum{font-weight:400;color:var(--v-muted,inherit);font-size:.9em}
.cs details[open]{padding-bottom:.75rem}.cs details>.cs-body{display:grid;gap:.9rem;padding-top:.25rem}
.cs-seg{display:flex;flex-wrap:wrap;gap:.35rem;border:0;margin:0;padding:0;min-width:0}
.cs-chip{position:relative;display:inline-flex}
.cs-chip input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.cs-chip span{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:.25rem .8rem;border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-button,.6rem)}
.cs-chip input:checked+span{background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.cs-sw span{padding:0;width:44px;border-radius:50%;border-color:rgba(128,128,128,.8)}
.cs-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.cs-sw input:checked+span{box-shadow:0 0 0 3px var(--v-bg,#fff),0 0 0 6px var(--v-fg,#000)}
.cs-check{display:inline-flex;align-items:center;gap:.6rem;min-height:44px;cursor:pointer}.cs-check input{width:1.25rem;height:1.25rem;margin:0;accent-color:var(--v-accent)}
.cs-probes{position:fixed;left:-30000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;pointer-events:none}
</style>`;

/** The page of the studio, in the language of the visitor. */
export function studioPage(ctx) {
  const t = Object.fromEntries(KEYS.map((k) => [k, ctx.t(k)]));
  const base = `/m/${ctx.instance.key}`;
  const html = `<meta name="referrer" content="no-referrer">${STYLE}`
    + `<div class="cs" id="card-studio" data-routes="${esc(base)}" data-lang="${esc(ctx.locale)}" data-t="${esc(JSON.stringify(t))}">`
    + `<p id="cs-boot" role="status">${esc(ctx.t("studio.boot"))}</p>`
    + `<noscript><p>${esc(ctx.t("page.noscript"))}</p></noscript></div>`
    + `<div class="cs-probes" aria-hidden="true"><span data-skin-part="module-html" id="cs-probe-text">Aa</span><b id="cs-probe-title" style="font-family:var(--sk-font-heading,var(--v-font,sans-serif))">Aa</b></div>`;
  return { title: ctx.t("studio.title"), blocks: [{ type: "html", html }], scripts: ["pdf.js", "render.js", "studio.js"], robots: "noindex" };
}
