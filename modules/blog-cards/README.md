# Carousel cards (not published yet)

Prepares, from a published blog article, images ready for a carousel. **The module is not offered in the catalogue yet**: the cards are drawn on a page, but no file can be downloaded yet.

## What exists today

- **A section in the editor of a blog article**, shown only when the article is published: one sentence and one button, "Prepare the cards", that opens the page of the cards of this article.
- **The page of the cards**, `/cartes/<address of the article>` (or `/cartes/<blog>/<address>` when the site has several blogs). It is hidden from search engines and is in no menu. It shows the cards in a strip, a box "Add the closing card" (ticked), and the warnings that need an action (a title too long, a picture from another site, fonts not loaded…).
- **One setting**: the sentence of the closing card, one line per language of the site. Empty, it is the original sentence ("Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse]" in French, "Want to know more? Come to my site at [address]" in English). `[adresse]` or `[address]` becomes the address of the site, written as text (an image has no link).

## Only published articles

An article that is not published (a draft, an article taken back to draft, an article planned for later) gives no card: the section of the editor is not shown, and its address gives the same "page not found" as an address that does not exist. The page reads articles only through the core, which gives published articles only, and checks once more that the publication date has come. `tests/blog-cards-publication.test.mjs` proves the rule on the real core; `tests/blog-cards-page.test.mjs` proves the second check alone, with a reading that would also return drafts and planned articles. The core gives the first 200 articles of the public list of a blog: an article further down has no page of cards.

## How the cards are drawn

The server cuts the article into cards (`split.mjs`) for every ceiling of words, from 45 down to 15. The script of the page (`scripts/cards.js`) waits for the fonts of the site, reads the look of the site on the probes below, measures the real text, keeps the first ceiling whose text fits every card at 46 px or more, and draws each card in a 1080 × 1350 canvas. Nothing is sent and nothing is stored.

- `split.mjs` cuts the text of an article into cards: sentences stay whole, a card holds 45 words, 280 characters and 2 paragraphs at most, a heading opens a card and is never the last line, a list stays whole when it fits, a quote keeps its author, and a long article ends on its sixth card with "read more on the site". Abbreviations such as "M.", "Dr." or "etc." do not end a sentence. What a `<script>` or a `<style>` says is never kept. The ending "read more on the site" exists in French and English only; another language gets the English one.
- `closing.mjs` writes the closing card from the setting and the address of the site.
- `names.mjs` makes safe file names (`<address>-01.jpg`, `<address>-instagram-jpeg.zip`), and `zip.mjs` writes a zip file without compression: both for the download of a later step.
- `contrast.mjs` measures the contrast between two colours and picks a readable text colour.
- `probes.mjs` lists the skin parts below and writes the probes of the page.

## Skin parts

The module declares 12 parts that a skin can style: `blog-cards.card`, `blog-cards.page`, `blog-cards.card-title`, `blog-cards.card-text`, `blog-cards.card-number`, `blog-cards.card-rule`, `blog-cards.card-ornament`, `blog-cards.card-corner`, `blog-cards.card-cover`, `blog-cards.card-cta`, `blog-cards.card-logo` and `blog-cards.card-quote`. Their names are final: skins refer to them. A skin that styles none of them gives sober cards in the colours and fonts of the site.

## Rules for skins

- Read on a card: colours, fonts, letter spacing, capitals, the background colour, background images (`url(skin:…)`) and linear gradients, in several layers, with their size, position and repetition, a simple border (solid, dashed, dotted, double), rounded corners and one simple shadow.
- Not read: `outline`, several shadows, inset shadows, radial gradients, filters and animations (a card is a still image). Font sizes come from the module.
- A font is added to a skin only with a written licence. This module embeds no font.

## Limits

- No file can be downloaded yet, and no font is embedded.
- A picture of the article from another site is left out: the first card then shows the name of the site.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-*.test.mjs`. All articles in the tests are invented.
