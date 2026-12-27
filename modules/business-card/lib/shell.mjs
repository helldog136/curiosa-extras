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
.cs-main{display:grid;gap:.75rem;grid-template-columns:minmax(0,1fr)}.cs-main>*{min-width:0}
.cs-view{position:sticky;top:0;z-index:5;display:grid;gap:.4rem;justify-items:center;padding:.5rem 0;background:var(--v-bg,#fff)}
.cs-frame{position:relative;width:100%;transition:width .15s}
.cs-canvas{display:block;width:100%;height:auto;border:1px solid var(--v-line,#888);border-radius:.4rem;background:#fff}
.cs-guides{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.cs-stuck .cs-frame{width:75%}.cs-kb .cs-frame,.cs-kb.cs-stuck .cs-frame{width:40%}
.cs-sides,.cs-notes{justify-self:stretch}.cs-sides{display:flex;gap:.5rem;flex-wrap:wrap;justify-content:center}
.cs-panel{display:grid;gap:1rem;align-content:start}
@media(min-width:56rem){.cs-main{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:1.5rem;align-items:start}.cs-view{top:1rem;padding:0;background:transparent}.cs-frame,.cs-stuck .cs-frame,.cs-kb .cs-frame,.cs-kb.cs-stuck .cs-frame{width:100%}}
.cs-lead{font-weight:600}
.cs-field{display:grid;gap:.35rem}.cs-field label,.cs-field legend,.cs-legend,.cs-sec h3{font-weight:600}
.cs-texts{display:grid;gap:.9rem}
.cs-input{box-sizing:border-box;width:100%;min-height:44px;padding:.5rem .75rem;border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-button,.5rem);background:var(--v-surface,transparent);color:inherit;font:inherit}
.cs-example{color:var(--v-muted,inherit);font-size:.9em}.cs-cutnote:empty{display:block;height:0;margin-top:-.35rem}
.cs-group{display:grid;gap:.4rem}.cs-pick{display:flex;flex-wrap:wrap;gap:.4rem;align-items:flex-start}
.cs-th{position:relative;display:grid;gap:.2rem;justify-items:center;align-content:center;box-sizing:border-box;min-width:44px;min-height:44px;padding:.3rem;border:1px solid var(--v-line,#888);border-radius:.6rem;background:var(--v-surface,transparent);color:inherit;font:inherit;font-size:.85rem;cursor:pointer}
.cs-th canvas{display:block;width:100%;height:auto;border-radius:.25rem}
.cs-th.cs-on{outline:3px solid var(--v-fg,#000);outline-offset:2px;font-weight:700}
.cs-th.cs-on::after{content:"✓";position:absolute;top:-9px;right:-9px;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--v-fg,#000);color:var(--v-bg,#fff);font-size:.8rem;line-height:1}
.cs-th-template{flex:1 1 0;min-width:4.5rem}.cs-th-theme.cs-card{flex:0 0 6.25rem}.cs-th-pair{flex:1 1 5rem}
.cs-dot{display:block;width:34px;height:34px;border-radius:50%;border:1px solid rgba(128,128,128,.8)}.cs-th-theme:not(.cs-card){width:44px;padding:.15rem}
.cs-aa{font-size:1.4rem;line-height:1.2}.cs-cap{font-size:.85rem}
.cs-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem}
.cs-btn{min-height:44px;min-width:44px;padding:.5rem 1.1rem;border-radius:var(--sk-radius-button,.6rem);border:1px solid var(--v-line,currentColor);background:transparent;color:inherit;font:inherit;cursor:pointer}
.cs-btn-main{flex:1 1 12rem;background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.cs-btn-quiet{border-color:transparent;text-decoration:underline;padding-inline:.75rem}
.cs-btn:disabled{opacity:.6;cursor:default}.cs-btn[aria-busy="true"]{cursor:progress}
.cs-btn:focus-visible,.cs-th:focus-visible,.cs-input:focus-visible,.cs summary:focus-visible,.cs-chip:focus-within,.cs-check:focus-within{outline:3px solid var(--v-accent,#e8a23b);outline-offset:2px}
.cs-bar{position:sticky;bottom:0;z-index:4;display:grid;gap:.2rem;padding:.6rem 0 calc(.6rem + env(safe-area-inset-bottom,0px));background:var(--v-bg,#fff);border-top:1px solid var(--v-line,#888)}
.cs-status,.cs-input,.cs-btn,.cs summary,.cs-th,.cs-check,.cs-chip{scroll-margin-bottom:5.5rem}.cs-status{min-height:1.5em}.cs-status:empty{min-height:0}.cs-status.cs-bad{border-left:4px solid var(--v-danger,var(--v-warning,var(--v-accent)));padding-left:.75rem}
.cs-notes{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}.cs-notes:empty{display:none}
.cs-notes li{border-left:4px solid var(--v-warning,var(--v-accent));padding:.4rem .75rem;background:var(--v-surface)}
.cs-more{border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-card,.6rem);padding:0 .75rem}
.cs-more summary{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .75rem;min-height:44px;padding-block:.35rem;box-sizing:border-box;cursor:pointer;font-weight:600}
.cs-more summary .cs-sum{font-weight:400;color:var(--v-muted,inherit);font-size:.9em}
.cs-more[open]{padding-bottom:.75rem}.cs-moreBody{display:grid;gap:.9rem}
.cs-sec{display:grid;gap:.7rem;padding-top:.75rem;border-top:1px solid var(--v-line,#888)}.cs-sec h3{margin:0;font-size:1rem}
.cs-seg{display:flex;flex-wrap:wrap;gap:.35rem;border:0;margin:0;padding:0;min-width:0}
.cs-chip{position:relative;display:inline-flex}
.cs-chip input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.cs-chip span{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;padding:.25rem .8rem;border:1px solid var(--v-line,#888);border-radius:var(--sk-radius-button,.6rem)}
.cs-chip input:checked+span{background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.cs-sw span{padding:0;width:44px;border-radius:50%;border-color:rgba(128,128,128,.8)}
.cs-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.cs-sw input:checked+span{box-shadow:0 0 0 3px var(--v-bg,#fff),0 0 0 6px var(--v-fg,#000)}
.cs-check{display:inline-flex;align-items:center;gap:.6rem;min-height:44px;cursor:pointer}.cs-check input{width:1.25rem;height:1.25rem;margin:0;accent-color:var(--v-accent)}
</style>`;

/** The page of the studio, in the language of the visitor. */
export function studioPage(ctx) {
  const t = Object.fromEntries(KEYS.map((k) => [k, ctx.t(k)]));
  const base = `/m/${ctx.instance.key}`;
  const html = `<meta name="referrer" content="no-referrer">${STYLE}`
    + `<div class="cs" id="card-studio" data-routes="${esc(base)}" data-lang="${esc(ctx.locale)}" data-t="${esc(JSON.stringify(t))}">`
    + `<p id="cs-boot" role="status">${esc(ctx.t("studio.boot"))}</p>`
    + `<noscript><p>${esc(ctx.t("page.noscript"))}</p></noscript></div>`;
  return { title: ctx.t("studio.title"), blocks: [{ type: "html", html }], scripts: ["pdf.js", "render.js", "studio.js"], robots: "noindex" };
}
