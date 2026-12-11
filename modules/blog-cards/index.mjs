// Carousel cards: turns a published blog article into images ready for an Instagram carousel.
// The page of the cards draws them in the browser (page.mjs, scripts/cards.js); the editor of a published article links to it. The files are made in the browser too (scripts/export.js).
const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { cardsPage, cardsPanel } = await import(`./page.mjs${v}`);

export default {
  page: (ctx, view) => cardsPage(ctx, view),
  entryPanels: {
    cards: { render: (ctx, entry) => cardsPanel(ctx, entry) },
  },
};
