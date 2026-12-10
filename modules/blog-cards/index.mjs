// Carousel cards (not published yet): turns a published blog article into images ready for an Instagram carousel.
// The page of the cards draws them in the browser (page.mjs, scripts/cards.js); the editor of a published article links to it. No file is made yet.
import { cardsPage, cardsPanel } from "./page.mjs";

export default {
  page: (ctx, view) => cardsPage(ctx, view),
  entryPanels: {
    cards: { render: (ctx, entry) => cardsPanel(ctx, entry) },
  },
};
