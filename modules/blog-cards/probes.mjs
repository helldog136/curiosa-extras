// The probes: one small element per skin part. The page of the cards puts them in the page and reads their computed style (colours, borders, images, fonts) to draw the cards,
// so that the look of the cards follows the look of the site. Each name is written in full: the skin check reads them.

/** The 12 skin parts of this module, the same as `skin.parts` of module.json (a test keeps them equal). */
export const PART_IDS = Object.freeze([
  "blog-cards.card", "blog-cards.page", "blog-cards.card-title", "blog-cards.card-text", "blog-cards.card-number", "blog-cards.card-rule",
  "blog-cards.card-ornament", "blog-cards.card-corner", "blog-cards.card-cover", "blog-cards.card-cta", "blog-cards.card-logo", "blog-cards.card-quote",
]);

/**
 * The markup of the probes, hidden from people and from screen readers. They are nested like a card (the sheet in the background, the rest on the sheet)
 * so that a colour or a font set on the background reaches the parts inside it, as on the site. Each part appears once, in the order of PART_IDS.
 */
export const PROBES_HTML = [
  '<div data-skin-part="blog-cards.card" aria-hidden="true">',
  '<div data-skin-part="blog-cards.page">',
  '<div data-skin-part="blog-cards.card-title"></div>',
  '<div data-skin-part="blog-cards.card-text"></div>',
  '<div data-skin-part="blog-cards.card-number"></div>',
  '<div data-skin-part="blog-cards.card-rule"></div>',
  '<div data-skin-part="blog-cards.card-ornament"></div>',
  '<div data-skin-part="blog-cards.card-corner"></div>',
  '<div data-skin-part="blog-cards.card-cover"></div>',
  '<div data-skin-part="blog-cards.card-cta"></div>',
  '<div data-skin-part="blog-cards.card-logo"></div>',
  '<div data-skin-part="blog-cards.card-quote"></div>',
  "</div></div>",
].join("");
