// Captures of the window of ONE reward and of "other rewards" (T-133), not run by npm test. The blocks are rendered by the REAL components
// of the core (AdminTable, AdminBlockForm), without JavaScript; the states come from the REAL connector module behind the fake Twitch (revoked token, missing permission). Invented data.
//   cd $CURIOSA_DIR && node --import ./tests/helpers/register.mjs <this repository>/tests/visual/render-reaction-copy.mjs <pages folder> <compiled app.css>
// then tests/visual/shoot-core.cjs for the captures (1280 and 390 px, light and dark).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { world as evWorld, mod as evMod, S as evS } from "../helpers/eventsWorld.mjs";
import { fakeRewardsApi } from "../helpers/fakeRewards.mjs";
const alEn = JSON.parse(fs.readFileSync(new URL("../../modules/alerts-overlay/locales/en.json", import.meta.url), "utf8"));
const tw = await import("../../modules/alerts-overlay/twitch.mjs"), rx = await import("../../modules/alerts-overlay/reaction.mjs"), rwo = await import("../../modules/alerts-overlay/rewards.mjs"), evRx = await import("../../modules/alerts-overlay/twitch/reaction.mjs");

const CORE = process.env.CURIOSA_DIR ?? process.cwd();
const req = createRequire(`${CORE}/package.json`);
const { renderToStaticMarkup } = req("react-dom/server");
const React = req("react");
const h = React.createElement;
const OUT = path.resolve(process.argv[2]);
const CSS = fs.readFileSync(process.argv[3], "utf8");
const { adminThemeCss } = await import("@/core/adminTheme");
const { HelpTipProvider } = await import("@/components/admin/HelpTip");
const kit = await import("@/components/site/adminKit");
const { formLabels, tableLabels } = await import("@/components/admin/kitLabels");
const { makeTranslator } = await import("@/core/i18n/dictionary");
fs.mkdirSync(OUT, { recursive: true });
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const tone = { info: "border-line", success: "border-success", warning: "border-warning" };
function renderBlock(b, locale) {
  const tr = makeTranslator(locale);
  switch (b.type) {
    case "heading": return `<h2 class="text-xl font-semibold">${esc(b.text)}</h2>`;
    case "markdown": return `<p class="text-[15px] leading-relaxed">${esc(b.text)}</p>`;
    case "links": return `<p class="text-[15px]">${b.items.map((i) => `<a class="underline" href="${esc(i.href)}">${esc(i.label)}</a>`).join(" · ")}</p>`;
    case "html": return `<div>${b.html}</div>`;
    case "copy": return `<p class="text-sm text-muted">${esc(b.label)}: <code>${esc(b.text)}</code></p>`;
    case "banner": return `<div class="rounded-xl border ${tone[b.tone ?? "info"]} bg-surface px-4 py-3 text-[15px]">${esc(b.text)}</div>`;
    case "netHealth": return `<p class="text-sm text-muted">${b.items.map((i) => esc(i.label)).join(" · ")}</p>`;
    case "table": return renderToStaticMarkup(h(kit.AdminTable, { block: b, instanceId: "i1", labels: tableLabels(tr) }));
    case "adminForm": return renderToStaticMarkup(h(HelpTipProvider, { label: "?" }, h(kit.AdminBlockForm, { instanceId: "i1", block: b, labels: formLabels(tr, locale, b) })));
    default: return "";
  }
}
const page = (title, body, theme) => `<!doctype html><html lang="en" data-admin-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${CSS}</style><style>${adminThemeCss()}</style></head>
<body class="min-h-screen bg-bg text-fg antialiased"><main class="mx-auto max-w-5xl space-y-6 p-4 md:p-6"><h1 class="text-2xl font-semibold">${title}</h1>${body}</main></body></html>`;
function write(name, title, blocks) {
  const body = blocks.map((b) => renderBlock(b, "en")).join("\n");
  for (const theme of ["light", "dark"]) fs.writeFileSync(path.join(OUT, `${name}-${theme}.html`), page(title, body, theme));
  console.log(name, blocks.length, "blocks");
}





const U = (n, ext) => `/uploads/${String(n).padStart(8, "0")}-0123-4567-89ab-0123456789ab.${ext}`;
const HYD = "92af127c-7326-4483-a52b-b0da0be61c01", CONF = "5f1c7e2a-0b8d-4a51-9a3e-0e7c2d4b9f10", FILES = [U(1, "gif"), U(2, "gif"), U(300, "mp3")];
async function scene() {
  tw.resetTwitchState(); rwo.resetRewardCache();
  const api = fakeRewardsApi({ foreign: [{ id: HYD, title: "Hydrate", cost: 500 }, { id: CONF, title: "Fais un compliment", cost: 1200 }] });
  const w = evWorld({ locale: "en", uploads: FILES.map((url) => ({ url, by: "u1" })), tw: { rewardsApi: api } });
  await evS.updateState(w.ctx, (x) => { x.enabled = { ...(x.enabled ?? {}), redeem: true }; });
  await rx.setReward(w.ctx, HYD, { title: "Hydrate", cost: 500 }, { variants: [FILES[0], FILES[1]].map((src) => ({ src })), audio: FILES[2], text: "Hydrate {name}" });
  await rx.set(w.ctx, "follow", { variants: [{ src: FILES[0] }] });
  return w.ctx;
}
const only = (blocks) => blocks.filter((b) => b.presentation === "dialog");
const ctx = await scene();
const panel = async (q) => only(await evMod.adminPanel(ctx, { query: { tab: "rewards", ...q } }));
write("1-copy-empty", "Copy: destination without a reaction", await panel({ copy: CONF }));
write("2-copy-replace", "Copy: destination with a reaction", await panel({ copy: HYD }));
write("3-copy-error", "Copy: nothing confirmed", (await panel({ copy: HYD })).map((b) => ({ ...b, errors: { replace: alEn.rx_copy_replace_err } })));
const win = await panel({ reaction: HYD });
write("4-phrase-unfolded", "Window of a reward, Sentence field unfolded", win.map((b) => ({ ...b, fields: b.fields.map((f) => (f.folded ? { ...f, folded: false } : f)) })));
