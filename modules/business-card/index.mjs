// Business cards: each person makes a card (name, role, a sentence, the site's colours and fonts, logo and QR code) in a studio that draws it in the
// browser and downloads it as a PDF for the printer or as a PNG. A card is private until its owner publishes it: then /card/<address> shows the
// published picture with two downloads (the PNG, and a PDF the visitor's browser makes from it). /card and /card/studio stay the studio (no public data).
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { studioPage } = await import(`./lib/shell.mjs${v}`);
const { studioRoutes } = await import(`./lib/routes.mjs${v}`);
const { publicPage, publicRoutes, notFound } = await import(`./lib/public.mjs${v}`);
const { panel, actions } = await import(`./lib/admin.mjs${v}`);
const { dailyTask } = await import(`./lib/tasks.mjs${v}`);

export default {
  // /card/studio is the studio (without its key it shows nothing); /card/<address> is a published card; /card and every other path is the 404 of the site.
  page: (ctx, { segments } = {}) => {
    if (!Array.isArray(segments) || segments.length !== 1) return notFound("page");
    return segments[0] === "studio" ? studioPage(ctx) : publicPage(ctx, segments[0]);
  },
  routes: { ...studioRoutes(), ...publicRoutes() },
  adminPanel: (ctx, view) => panel(ctx, view),
  adminActions: actions,
  tasks: { daily: { everyMinutes: 24 * 60, run: (ctx) => dailyTask(ctx) } }
};
