// Captures of the window of ONE reward and of "other rewards" (T-133), not run by npm test. The blocks are rendered by the REAL components
// of the core (AdminTable, AdminBlockForm), without JavaScript; the states come from the REAL connector module behind the fake Twitch (revoked token, missing permission). Invented data.
//   cd $CURIOSA_DIR && node --import ./tests/helpers/register.mjs <this repository>/tests/visual/render-reaction-window.mjs <pages folder> <compiled app.css>
// then tests/visual/shoot-core.cjs for the captures (1280 and 390 px, light and dark).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { world as evWorld } from "../helpers/eventsWorld.mjs";
const alEn = JSON.parse(fs.readFileSync(new URL("../../modules/alerts-overlay/locales/en.json", import.meta.url), "utf8"));
const tw = await import("../../modules/alerts-overlay/twitch.mjs"), rx = await import("../../modules/alerts-overlay/reaction.mjs"), evRx = await import("../../modules/alerts-overlay/twitch/reaction.mjs");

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
const HYD = "92af127c-7326-4483-a52b-b0da0be61c01", FILES = [U(1, "gif"), U(2, "gif"), U(300, "mp3")];
async function scene(reward, { sound = true, errors } = {}) {
  tw.resetTwitchState();
  const w = evWorld({ locale: "en", uploads: [...FILES, U(301, "wav")].map((url) => ({ url, by: "u1" })) });
  if (reward) await rx.setReward(w.ctx, HYD, { title: reward.title, cost: reward.cost }, { variants: [FILES[0], FILES[1]].map((src) => ({ src })), audio: sound ? FILES[2] : "" });
  else await rx.set(w.ctx, "redeem", { variants: [{ src: FILES[0] }] });
  const d = await evRx.dialog(w.ctx, "redeem", reward ? { reward: { id: HYD, ...reward } } : {});
  return [errors ? { ...d, errors } : d];
}
write("1-reward-window", "Window of one reward: files and sound in one place", await scene({ title: "Hydrate", cost: 500 }));
write("2-reward-empty", "Window of one reward: nothing yet", await scene({ title: "Fais un compliment", cost: 1200 }, { sound: false }).then(async (b) => { tw.resetTwitchState(); const w = evWorld({ locale: "en" }); return [await evRx.dialog(w.ctx, "redeem", { reward: { id: HYD, title: "Fais un compliment", cost: 1200 } })]; }));
write("3-reward-error", "Window of one reward: two sounds", await scene({ title: "Hydrate", cost: 500 }, { errors: { variants: alEn.rx_err_one_sound } }));
write("4-others-window", "Window of the other rewards", await scene(null));
