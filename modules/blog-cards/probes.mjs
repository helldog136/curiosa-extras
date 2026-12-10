// The probes: one small element per skin part. The page of the next step puts them in the page and reads their computed style (colours, borders, images, fonts) to draw the cards,
// so that the look of the cards follows the look of the site. Each name is written in full: the skin check reads them.

/** The 12 skin parts of this module, the same as `skin.parts` of module.json (a test keeps them equal). */
export const PART_IDS = Object.freeze([
  "blog-cards.card", "blog-cards.page", "blog-cards.card-title", "blog-cards.card-text", "blog-cards.card-number", "blog-cards.card-rule",
  "blog-cards.card-ornament", "blog-cards.card-corner", "blog-cards.card-cover", "blog-cards.card-cta", "blog-cards.card-logo", "blog-cards.card-quote",
]);

/** The markup of the probes: an empty element for each part, hidden from people and from screen readers. */
export const PROBES_HTML = [
  '<div data-skin-part="blog-cards.card" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.page" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-title" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-text" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-number" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-rule" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-ornament" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-corner" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-cover" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-cta" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-logo" aria-hidden="true"></div>',
  '<div data-skin-part="blog-cards.card-quote" aria-hidden="true"></div>',
].join("");
