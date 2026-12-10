# Carousel cards (not published yet)

Prepares, from a blog article, images ready for a carousel. **Today this module is only a skeleton and its building blocks.** It has no page, no screen and no setting, and it is not offered in the catalogue yet.

## What exists today

- `split.mjs` cuts the text of an article into cards: sentences stay whole, a card holds 45 words, 280 characters and 2 paragraphs at most, a heading opens a card and is never the last line, a list stays whole when it fits, a quote keeps its author, and a long article ends on its sixth card with "read more on the site". It returns the cards and a list of warning codes.
- `names.mjs` makes safe file names (`<address>-01.jpg`, `<address>-instagram-jpeg.zip`).
- `zip.mjs` writes a zip file without compression and without any library.
- `contrast.mjs` measures the contrast between two colours and picks a readable text colour.
- `probes.mjs` lists the skin parts below, for the page of a later step.

## Skin parts

The module declares 12 parts that a skin can style: `blog-cards.card`, `blog-cards.page`, `blog-cards.card-title`, `blog-cards.card-text`, `blog-cards.card-number`, `blog-cards.card-rule`, `blog-cards.card-ornament`, `blog-cards.card-corner`, `blog-cards.card-cover`, `blog-cards.card-cta`, `blog-cards.card-logo` and `blog-cards.card-quote`. Their names are final: skins refer to them.

## Rules for skins

- Put the ornaments that matter in a simple `border` or `box-shadow`, or in a background image. `outline` and stacked shadows are not read when the cards are generated.
- A font is added to a skin only with a written licence. This module embeds no font.

## Limits

- No cards are drawn and no file is made yet.
- Nothing is promised about the look or the date of a release.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-split.test.mjs tests/blog-cards-names.test.mjs tests/blog-cards-zip.test.mjs tests/blog-cards-contrast.test.mjs tests/blog-cards-module.test.mjs`. All articles in the tests are invented.
