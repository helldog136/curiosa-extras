// Business cards: each person makes a card (name, role, a sentence, the site's colours and fonts, logo and QR code) in a studio that draws it in the
// browser and downloads it as a PDF for the printer or as a PNG. First version: nothing is public. There is no public address for a card (/card and
// /card/<anything> answer 404), no publication, and the only page the module adds to the site is the studio, which shows nothing without its key.
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { studioPage } = await import(`./lib/shell.mjs${v}`);
const { studioRoutes } = await import(`./lib/routes.mjs${v}`);
const { panel, actions } = await import(`./lib/admin.mjs${v}`);
const { dailyTask } = await import(`./lib/tasks.mjs${v}`);

export default {
  // Only /card/studio exists. /card and /card/<anything else> are the 404 of the site.
  page: (ctx, { segments } = {}) => (Array.isArray(segments) && segments.length === 1 && segments[0] === "studio" ? studioPage(ctx) : { notFound: true }),
  routes: studioRoutes(),
  adminPanel: (ctx, view) => panel(ctx, view),
  adminActions: actions,
  tasks: { daily: { everyMinutes: 24 * 60, run: (ctx) => dailyTask(ctx) } }
};
