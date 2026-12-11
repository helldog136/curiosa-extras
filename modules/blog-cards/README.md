# Carousel cards

Prepares, from a published blog article, images ready for a carousel (JPEG for Instagram, or PNG), to download or to share from a phone.

## Use

1. Publish an article of the blog.
2. In the editor of the article, the section "Carousel cards" has one button, "Prepare the cards". It opens the page of the cards of this article.
3. The page draws the cards in a strip: an opening card (picture or site name, then the title), the cards of the text, and a closing card with the address of the site. The box "Add the closing card" (ticked) adds or removes the last one. Every card carries its page number "n/x" at the bottom right, where x counts every card, the closing card included ("6/6" on the last of six).
4. "Download as JPEG (Instagram)" (the main button) or "Download as PNG". On a phone that can share files, the cards go to the share sheet; elsewhere one zip, or one file for a single card.

What the page says:

- Under the buttons (a polite live region): the progress, the file downloaded, and the warnings of the download (see "Downloads").
- Above the strip: the warnings that need an action (a title too long, a picture from another site, a picture under 1080 px, fonts not loaded, a text too long for a card).
- While the cards are drawn: "Preparing the cards…". Once they are drawn, this message is emptied and hidden, so the page shows one status only (the one under the buttons). `.bc [hidden]` is forced to `display: none`, so a skin that shows every paragraph cannot bring it back.

**One setting**: the sentence of the closing card, one line per language of the site. Empty, it is the original sentence ("Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse]" in French, "Want to know more? Come to my site at [address]" in English). `[adresse]` or `[address]` becomes the address of the site, written as text (an image has no link).

## Only published articles

An article that is not published (a draft, an article taken back to draft, an article planned for later) gives no card: the section of the editor is not shown, and its address gives the same "page not found" as an address that does not exist. The page reads articles only through the core, which gives published articles only, and checks once more that the publication date has come. `tests/blog-cards-publication.test.mjs` proves the rule on the real core; `tests/blog-cards-page.test.mjs` proves the second check alone.

## How the cards are drawn

The page is `/cartes/<address of the article>` (or `/cartes/<blog>/<address>` when the site has several blogs), hidden from search engines and in no menu. The server cuts the article into cards (`split.mjs`) for every ceiling of words, from 45 down to 15. The script of the page (`scripts/cards.js`) waits for the fonts of the site (3 seconds at most), reads the look of the site on the probes, measures the real text, keeps the first ceiling whose text fits every card at 46 px or more, and draws each card in a 1080 × 1350 sRGB canvas. Nothing is sent and nothing is stored.

- `split.mjs`: sentences stay whole; a card holds 45 words, 280 characters and 2 paragraphs at most; a heading opens a card and is never the last line; a list stays whole when it fits; a quote keeps its author; a long article ends on its sixth card with "read more on the site". Abbreviations such as "M.", "Dr." or "etc." do not end a sentence. What a `<script>` or a `<style>` says is never kept. The ending "read more on the site" exists in French and English only; another language gets the English one.
- `closing.mjs` writes the closing card; `names.mjs` makes safe file names (`<address>-01.jpg`, `<address>-instagram-jpeg.zip`); `zip.mjs` writes a zip without compression; `contrast.mjs` measures the contrast of two colours (WCAG 2); `download.mjs` holds the choices of the download; `probes.mjs` writes the probes.

## Downloads

`scripts/export.js` makes the files in the browser, after `scripts/cards.js` has drawn the cards.

1. **Contrast.** `cards.js` writes on the page the colour of every text it drew and the solid colour behind it (`data-bc-pairs`). Before any file, every pair is measured against 4.5 (WCAG AA, normal text). A pair under 4.5, or a colour that cannot be measured, **does not block**: the first click writes a warning under the buttons (the part, such as "Card number", the measured contrast rounded down, 4.5, and "change its colour in the look of the site"), and the button clicked becomes "Download as JPEG anyway" (or PNG). A second click on it makes the files. Every new download asks again; a new drawing of the cards (the closing card ticked or unticked) forgets the confirmation. There is no blocking window.
2. **JPEG (Instagram)**: 1080 × 1350, sRGB, laid on white (a JPEG has no transparency), quality 0.92, then 0.85, 0.78, 0.7, 0.6 and 0.5 while a file weighs more than 8 MB. A card still over 8 MB at 0.5 gives no file and a message.
3. **PNG**: 1080 × 1350, as drawn. Its weight is not checked: a 1080 × 1350 picture holds 5.8 MB of raw pixels, and a PNG of it stays near that size at most, under the 8 MB of a JPEG.
4. **Hand-over.** On a touch screen whose browser can share these files (`navigator.canShare({ files })`), the image files go to the share sheet; a closed sheet does nothing more, a refused one gives the ordinary download. Elsewhere: one zip (`<address>-instagram-jpeg.zip` or `-png.zip`), or the file itself when there is only one card.

The core serves page scripts as plain files (no import in the browser). `scripts/export.js` therefore carries a copy of `zip.mjs`, `contrast.mjs` and `download.mjs`, between marks; `tests/blog-cards-download.test.mjs` fails when a copy differs from its file. After a change of one of them: `node tests/helpers/blogCardsBundle.mjs --write`. Both scripts must stay under 32 KB (the core serves no more).

## Skin parts (contract)

The module declares 12 parts, the most the core accepts. **Their ids are final**: skins refer to them, and a rename breaks every skin that styles them. A skin that styles none of them gives sober cards in the colours and fonts of the site.

| Part | Where | What the cards read on it |
|---|---|---|
| `blog-cards.card` | the background of every card | background (colour, pictures, linear gradients); its text colour and font reach the parts inside |
| `blog-cards.page` | a sheet laid on the background, 48 px from the edges | the box (background, border, rounded corners, one shadow); with no look, there is no sheet |
| `blog-cards.card-title` | the title of the opening card and the headings | colour, font, weight, letter spacing, capitals |
| `blog-cards.card-text` | the text of the cards and of the closing card | colour, font, weight, letter spacing, capitals |
| `blog-cards.card-number` | the plate of the page number "2/6" (bottom right), the site name (top left), the author of a quote | the box of the plate (background, pictures, border, rounded corners, one shadow, width, height, left padding); colour, font, weight, letter spacing, capitals of the three texts |
| `blog-cards.card-rule` | the line under a heading, the dots of a list | the box; width, and height from 2 to 40 px |
| `blog-cards.card-ornament` | a picture at the bottom of the cards of text | background pictures; height up to 240 px, taken from the room of the text |
| `blog-cards.card-corner` | the four corners, mirrored | background pictures, up to 200 px |
| `blog-cards.card-cover` | the picture of the article on the opening card | rounded corners, border, one shadow |
| `blog-cards.card-cta` | the address on the closing card; the box with the site name when the article has no picture | the box and the text (colour, font, capitals) |
| `blog-cards.card-logo` | the logo of the site on the opening card | height (96 px at most) |
| `blog-cards.card-quote` | the text of a quote | colour, font, italic, letter spacing, capitals |

### The page number (bottom right)

- **Zone**: a plate anchored at the bottom right of the card: right edge at 1080 − 90 px (− 96 px with a sheet), bottom at 1350 − 90 px (− 96 px). 160 × 72 px unless the skin sets `width` and `height` on `blog-cards.card-number`; 240 × 160 px at most, 48 px high at least.
- **Text**: "n/x", centred, 40 px; when it does not fit 240 px, down to 32 px. The plate grows up to 240 px when the number needs it. The left padding of the part counts, 14 px at most (a larger one is read as 14 px). Measured in Chromium (sans-serif, 40 px): "12/12" and "99/99" are 101 px wide, 129 px with the padding, so they fit 160 px; "999/999" (145 px) widens the plate to 173 px. A carousel has 8 cards at most (the opening card, six cards of text, the closing card).
- **Order of drawing**: the card background, the sheet, the corners (with the zone of the plate cut out), the ornament (lifted above the band of the number: 32 px above the plate), the texts (kept above the same band), then the plate and its number, last. Nothing covers the number.
- **With an ornament for this corner**: give it as the background picture of `blog-cards.card-number`; the number is written inside it.
- **Without a skin**: a discreet pill, `var(--v-surface)` background, 1 px `var(--v-line)` border, `var(--v-fg)` text. Its contrast is measured like every text on a solid colour (4.5 at least, "Card number"); on a picture or a gradient it is not measured (see "Limits").
- **Limit**: `blog-cards.card-number` also styles the site name and the author of a quote. A skin that styles it styles the plate AND these texts (the box is drawn for the plate only).
- **Why no part of its own**: the core accepts 12 skin parts per module at most (`src/core/modules/skinDecl.ts:21`, `MODULE_SKIN_MAX_PARTS = 12`, used at line 60). A 13th part makes the whole declaration invalid: every part of the module is then ignored, and the rules of the skins for these cards are taken out.

### Rules for skins

- Read: colours, fonts, letter spacing, capitals, the background colour, background images (`url(skin:…)`) and linear gradients, in several layers, with their size, position and repetition, a simple border (solid, dashed, dotted, double), rounded corners and one simple shadow.
- Not read: `outline`, several shadows, inset shadows, radial gradients, filters and animations (a card is a still image). Font sizes come from the module.
- A picture must come from the site itself: a picture from another site is left out.
- A font is added to a skin only with a written licence (see "Fonts").

## Fonts

The module embeds no font file and loads nothing from another site. The cards use, exactly:

- `var(--v-font)`: the font of the site, for the text, the numbers and the site name;
- `var(--sk-font-heading)`, else `var(--v-font)`: the font of the headings of the skin, for the titles, the closing address and the quotes;
- `sans-serif`: the generic family of the browser, only when the site gives neither. It is a keyword of CSS, not a font file: the browser picks a font of the device.

The module names no font family of its own, so it carries no font licence. The families behind `--v-font` and `--sk-font-heading` are chosen by the site (core and skin); their licences belong to the core or to the skin that serves them and are **not checked here**. When the fonts are not loaded after 3 seconds, the page says so and the cards are drawn with what the browser has.

## Limits

- **Contrast not measured**: a text on a picture or on a gradient (there is no solid colour behind it), and the shadow or border of a text box. A colour outside sRGB (`display-p3`, `oklch`…) is not measured either: the page says so with a warning, and the download waits for a second click.
- **A translucent sheet** (`blog-cards.page`) is laid on the colour of the card under it only when both are sRGB colours and the card has no picture or gradient; otherwise the check lays it on white, which can differ from what the card shows.
- **Fonts**: the module embeds none; the licences of the fonts of the site and of the skin are not checked here (see "Fonts").
- **PNG weight** is not checked (see "Downloads": a 1080 × 1350 PNG stays near 5.8 MB at most).
- The JPEG files come from an sRGB canvas; whether a browser writes a colour profile in them is not checked (a file without one is read as sRGB).
- The share sheet of a phone needs the click to be recent: after a long preparation a browser can refuse it, and the cards are then downloaded.
- A picture of the article from another site is left out: the first card then shows the name of the site.
- The core gives the 200 most recent published articles of a blog: an older one has no page of cards.

## Tests

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-*.test.mjs`. All articles, names and sites in the tests are invented.

`tests/blog-cards-render.test.mjs` compares the drawing with references in `tests/golden/blog-cards/`:

- **Everywhere**: `cards.js` runs on a stand-in of the page with a recording 2D context; every drawing call (shape, text, font, colour, position) of six cards (opening, text, heading, list, quote, closing) must equal `draw-log.json`. Text widths come from a rule (characters × size × 0.55), not from a real font.
- **Where Chromium and Playwright exist**: the real page is drawn in Chromium, each card is shrunk to 108 × 135 and compared with `card-<n>.png` (mean difference 4/255 at most, 2 % of pixels far apart at most). Elsewhere this part is skipped, said in the test output.
- **Not measured**: the real pixels at full size, the rendering of a given font (fonts differ between machines, hence the tolerance), a small change of colour on a small area in Chromium (the recorded drawing catches it), pictures, skins with pictures, and other browsers than Chromium.

After a wanted change of the drawing: `BLOG_CARDS_WRITE_REFS=1 CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-render.test.mjs`, then look at the pictures before committing them.
