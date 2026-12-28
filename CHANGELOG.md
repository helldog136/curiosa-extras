# Changelog

Ce que chaque version de ce dépôt change pour vous. Chaque version est une étiquette (`vX.Y.Z`) : c'est elle que le Catalogue de Curiosa propose à l'installation, et son texte devient celui de la release GitHub.

**Comment c'est écrit** : pour quelqu'un qui n'est pas technicien. Un point = une à trois phrases, qui disent ce que ça change pour vous.

## 1.136.1 — 2026-12-27

*In short: Sponsor ticker 1.10.1 and Sponsors 1.4.1. In the "Premium partners" frame, a sponsor that has a chat command but no tagline now goes from its logo to its command, instead of staying on its logo for ever. Nothing else changes.*

### Improvements

- **Premium partners: the command shows without a tagline.** A premium sponsor with a chat command (typed on its page, or the command of the Twitch bot) and no tagline used to show its logo only. It now shows its logo, then its command. This changes the frame of every premium sponsor that has a command and no tagline; a sponsor with neither still shows its logo alone, and the time of the command page is unchanged (5 seconds at least).
- **The element option "Logo alone without a tagline" is removed.** It was on by default and hid the command page of a sponsor without a tagline. A value already stored by an element that used it is ignored: nothing to do in the overlay.
- **Sponsors: the help of the tagline field says what an empty tagline does.** "Empty: no page."

### Known limits

- Sponsor ticker needs Curiosa 0.57.0 or later and Sponsors needs 0.63.0 or later (both unchanged).

### For developers

- `sponsor-ticker` 1.10.0 → 1.10.1 and `sponsors` 1.4.0 → 1.4.1 (`minCore` unchanged, no new permission, no new setting): see `docs/changelog-parts/sponsor-ticker-command-without-tagline.md`. `pagesOf(item)` adds the command page when the item has a command, whatever its tagline; `logoOnly` is gone from `module.json`, the page configuration and `premium_carousel_read`. `catalogue/index.json` is pinned on `v1.136.1`; `catalogue/unpublished.json` still lists only the shop modules and `catalogue/beta.json` the two payment modules.

## 1.136.0 — 2026-12-27

*In short: Business cards 1.2.0. The four cards are redrawn, the studio is one screen with a large preview, there are nine themes (the first is your site), and the card can take the whole background of your site under a veil that keeps the text readable. Nothing changes on a site that does not use the module.*

### Improvements

- **Business cards: four redrawn layouts and nine themes.** Classic, Centred, Band and Poster now differ by their composition. "My site" comes first (its colours, fonts and logo), then eight ready-made themes; every pair of colours is checked for contrast.
- **Business cards: one screen.** The preview stays in view, you choose a layout, a theme and fonts on thumbnails, fill in three fields and click **Download the card**. "Save" is quiet; colours, logo, QR code and printing are folded under "More options". Cards already saved open as before.
- **Business cards: the background of your site on the card.** With "Use the site background" the card is painted like your page (your background and the one of your skin), under a veil computed so that the text and the accent stay readable. On a core older than 0.68.0, or for a skin that does not describe its background, the card keeps the plain colour.
- **Business cards: pictures, weight and print checks.** A picture under 1000 × 650 px is refused, one under 1075 × 721 px is flagged as borderline for print, and a heavy picture is simplified (on the background only) to stay under the 1.5 MB limit. The preview can show the safe zone and the bleed.
- **Business cards: a card with the "Gradient" background can be saved.** Its picture was too heavy and the site refused it; it is now five to seven times lighter and looks the same.
- **Carousel cards: the French admin reads a French presentation.** Only the text of the module sheet changes; the module itself is the same.

### Known limits

- A card saved with Business cards 1.1.0 or later is not read by 1.0.x: do not roll the module back once a card has been saved with it.
- The card needs core 0.66.0 or later. The background of a skin and the library fonts of the three pairings need core 0.68.0 or later; on an older core the card uses the plain colour and the system fonts.
- Fine patterns are drawn at the scale of a 1280 px screen and can differ by a few pixels from the page; a skin background with a mask or a blend mode is approximated.

### For developers

- `business-card` 1.0.0 → 1.2.0 (`minCore` stays 0.66.0, no new permission, no new setting): see `docs/changelog-parts/business-card-gradient-weight.md`, `business-card-redesign.md` and `business-card-site-background.md`. `catalogue/index.json` is pinned on `v1.136.0`; `catalogue/unpublished.json` still lists only the shop modules and `catalogue/beta.json` the two payment modules.
- The module reads `ctx.theme.background` and `ctx.api.fonts.library()` when the core gives them (core 0.68.0); the three page scripts stay under 32 KB (margins of 469, 472 and 691 bytes, guarded by tests).

## 1.135.0 — 2026-12-24

*In short: a new module, Business cards. Each person makes a business card in the colours and fonts of the site, downloads it as a PDF for the printer or as a PNG, and can give its page on the site to anyone. Nothing changes on a site that does not install it.*

### Improvements

- **New module: Business cards.** One sentence and one button are enough: the card takes the colours, the fonts and the logo of the site and shows its address with a QR code. Eight folded groups hold the rest: identity, layout, colours, text, logo, background, QR code and printing (recto only or recto and verso, with or without bleed).
- **The card is a PDF ready for the printer, or a PNG.** 85 x 55 mm with a 3 mm bleed, at 600 dpi; the PDF carries its trim and bleed boxes.
- **Each person makes and keeps their own cards.** The right "create your own business card" is given to the Administration and to the Editors; "see and delete every business card" to the Administration. An editor still needs the module page opened to them (the site owner grants it to a role in one click).
- **A card is private until its owner publishes it.** Then it has its own page, `/card/<name>-<6 signs>`, with the picture, "Download the image" and "Download as PDF"; a switch takes it off the site, and the Administration can do so for any card. Publishing says what becomes public: the picture you see, the name, the role, the sentence and the address of the site; never an e-mail or a phone number.

### Known limits

- The needed core is 0.66.0 or later.
- The public page of a card has no limit of attempts per visitor (the core gives a page of the site no request); the address is a name plus 6 random signs among 32 (1,073,741,824 endings for one name) and nothing lists the cards, and the picture route limits the unknown addresses (30, then a refusal).
- On a site with 200 login accounts or more, the card of a deleted account stays public until it is unpublished.

### For developers

- `business-card` 1.0.0 enters the stable catalogue, `minCore` 0.66.0; `catalogue/index.json` and `catalogue/beta-index.json` are pinned on `v1.135.0`; `catalogue/unpublished.json` lists only the shop and its settlement modules, `catalogue/beta.json` is unchanged.
- The card is drawn in the visitor's browser (canvas, three page scripts of 32 KB at most) and checked by the server before it is kept (signature, CRC, allowed chunks, exact size). `ctx.viewer` (core 0.66.0) names the owner of a card.

## 1.134.0 — 2026-12-24

*In short: premium sponsors are set on the Sponsoring page, the live banner announces your next stream while you are offline, the delivery e-mail of a commission can ask for a review, and the reaction window takes a sound, copies a reaction and delays the sound. Eight modules change; nothing changes on a site that does not use these features.*

### Improvements

- **Premium sponsors are set on the Sponsoring page.** Each sponsor page has an "On screen" part: tick "Premium sponsor", write a short hook and, if you want, a chat command. With two premium sponsors or more, the shares of the screen time always add up to 100. A new right, "choose the premium sponsors and their on-screen text" (Administration yes, Editors no), protects what goes to your stream. (Sponsors 1.4.0.)
- **Partnerships shows a "Premium" pill and a link to the Sponsoring page** instead of the switch and the "On screen" window. Your premium partners stay premium, and the page of the partner says where to change it. (Partnerships 2.9.0.)
- **The "Premium partners" element reads the sponsor pages first.** A premium partner that has a sponsor page is replaced by that page; one without a page stays on screen as before. Nothing is counted twice. (Sponsor ticker overlay 1.10.0.)
- **Offline, the live banner announces your next stream.** For example "Next stream: Thursday 24 December at 20:00 UTC+1 · Zelda", with a link to the planning; only an upcoming stream that is not cancelled, within 30 days. The setting "Announce the next stream when offline" is on by default; off, nothing changes. (Live status 1.7.0, Stream schedule 2.13.0.)
- **The delivery e-mail of a commission can ask for a review.** The setting "Ask for a review at delivery" (under "More options", off by default) adds the "Leave a review" link of the Testimonials module to the e-mail you already send, never twice for one commission. Without the Testimonials module nothing changes. (Commissions 1.3.0, Testimonials 1.8.0.)
- **A reaction takes a sound in its gallery, and can be copied.** The sound is dropped like a picture, the title of a reward window says its price, and "Copy a reaction" in the ⋯ menu of a reward copies pictures, sounds, order, sentence and placed texts (the minimum, the switch and the voice of the reward stay). A new option "Sound delay" starts the sound 0 to 10 seconds after the card appears. (Alerts overlay 1.25.0.)

### Known limits

- The new right of Sponsors is not given to Editors: they still change, publish and unpublish a sponsor page, premium or not.
- Premium partners of Partnerships move to their sponsor page by themselves only when the page is linked to them or is the only one with their exact name.

### For developers

- Two read-only services, each with an optional need on the other side: `planning.next` (Stream schedule, read by Live status) and `testimonials.invite` (Testimonials, read by Commissions); answers kept 60 seconds, 2.5 seconds of waiting at most, nothing in the background.
- Modules call the core API members that exist since core 0.2.0 directly (no guard): `ctx.can`, `ctx.api.services.*`, the store reads, `ctx.api.net` and the others (no change of behaviour, no version change).
- `catalogue/index.json` and `catalogue/beta-index.json` are pinned on `v1.134.0`. `catalogue/unpublished.json` and `catalogue/beta.json` are unchanged: the shop and its payment modules stay out of the stable catalogue, and the business cards module stays unpublished.

## 1.133.1 — 2026-12-22

*In short: the logo of a premium partner is now always shown whole on the plate of the "Premium partners" element, whatever its shape. Only Sponsor ticker (1.9.1) changes.*

### Fixed

- **The logo of a premium partner is always shown whole on the plate, whatever its shape.** It was allowed a little more height than the plate leaves it once its padding is taken out, so a tall logo could run into the padding. It is now scaled down to the room the plate leaves it, never cut, never stretched and never enlarged. The name written out when the image fails to load, the tagline, the command, the pace and the size of the frame are unchanged.

## 1.133.0 — 2026-12-22

*In short: premium partners. Partnerships can mark a partner as premium, give it a tagline and a chat command and share the screen time between premium partners, and Sponsor ticker gets a new overlay element "Premium partners" that shows them one after the other. Nothing appears on stream until you add the element to an overlay page.*

### Improvements

- **A "Premium" switch on each partner line in Partnerships.** Premium partners come first in the list and a "Premium" filter keeps only them. Only a person with the right "premium.edit" (below) can change the switch; the others see a written "Premium" pill.
- **A new window "On screen" in the line menu.** Write a tagline (45 characters at most) and, if you want, a chat command (empty: the bot's own). With two premium partners or more, the same window sets the share of each one.
- **The shares of the premium partners always add up to 100 %.** A new premium partner takes an equal part and the others give in proportion; one that leaves gives its part back. 0 % keeps a partner premium without showing it, unless every premium partner is at 0 %: they then come round equally. A partner that is not premium has no share.
- **New right "choose the premium partners and their on-screen text"** (Administration yes, Editors no). The name and the logo of a premium partner need it, because they go to your stream; the "?" next to the field says who can help. The rest of the file stays open to everyone who can edit partners. In the edit window, the logo of a premium partner stays in sight, and the two locked fields are shown as locked instead of being refused after saving.
- **The assistant can set a premium partner** with the new tool "Set a premium partner", not granted by default. It cannot change the name or the logo of a premium partner, and the list of partners can be limited to premium ones.
- **The chat command of a sponsor can be read by other modules** (new topic `sponsor.command` of the Twitch bot): only commands that are on now. The reply text and the settings of the command stay private.
- **New overlay element "Premium partners".** Each premium partner takes a turn of its logo, its tagline, then its chat command; an empty page is skipped. Its share sets how often it comes round, never how long it stays. No premium partner: nothing on screen, and a partner at 0 % is never sent to the public page (unless every premium partner is at 0 %: they then come round equally). Options: pace, how a page arrives, a single pulse of the command, logo alone without a tagline, and a dark plate by default (or light). The seconds per page are under "More options".
- **The "Length of the movement" of the sponsor banner is now 0.25 s by default, 0.8 s at most.** A value you saved between 0.8 and 2 seconds is still used, but the settings form will ask for 0.8 or less the next time you save.
- **New assistant tool "premium_carousel_read"** (read only): who comes round, how often, what each turn shows.

### Known limits

- In the partner table, a click on the "Premium" column header does not sort: premium first is the order of the rows.
- The "On screen" window has no preview of the frame and no character counter for the tagline.
- The motion tests of the new element run in Chromium; the CI installs none, so they are skipped there and were measured on a machine that has it.

### For developers

- `partnerships` 2.7.2 → 2.8.2, `sponsors` 1.2.0 → 1.3.0, `twitch-bot` 1.29.2 → 1.30.0, `sponsor-ticker` 1.8.2 → 1.9.0. `minCore` unchanged: 0.63.0 (`partnerships`, `twitch-bot`), 0.57.0 (`sponsor-ticker`). No migration.
- `partnerships`: optional fields `tier`, `hook`, `command`, `share`; the `partnership.partner` topic adds them for a premium partner only; right `premium.edit`; tool `partner_premium_set`, filter `tier` on the partner list.
- `sponsors`: `sponsor.card` gains an optional `partner`. `twitch-bot`: topic `sponsor.command` `{ sponsorId, name }` (`sponsorCommand.mjs`).
- `sponsor-ticker`: `premium.mjs`, element `premium`, routes `premium` and `premium/data`.
- Details: `docs/changelog-parts/partnerships-premium.md`, `partnerships-premium-rights.md`, `sponsors-bot-command-topic.md`, `sponsor-ticker-premium.md`.
- `catalogue/index.json` (81 modules) and `catalogue/beta-index.json` are pinned on `v1.133.0`. `shop`, `shop-settle-invoice` and `shop-settle-paylink` stay in `catalogue/unpublished.json`; `payment-sumup` and `payment-mollie` stay in beta.

## 1.132.0 — 2026-12-21

*In short: the assistant can put a contact card in categories and find a person by account, and a few texts in Audience, Stream story and the Twitch bot no longer say "this tab". Nothing changes in what the assistant can do on a site that gives it no access to Contacts.*

### Improvements

- **The assistant can put a card in categories when it creates or changes it.** An unknown category is refused with its name, never ignored. Categories are not created this way.
- **New assistant tool "Find or create a card by account".** Give a network and a handle (or a profile link): the card that owns the account is returned, or created with its account and categories. Two requests at the same time never make two cards. Like the other writing tools, it is not granted by default.
- **A card read by the assistant shows its categories by name.** The assistant reveals no more than before.
- **Clearer texts in Audience, Stream story and the Twitch bot.** Four messages no longer point to "this tab" when the thing is elsewhere on the page.

### Known limits

- The shop modules are still not offered, not even in beta. A site that installed the shop 0.3.2 keeps it.

### For developers

- `contacts` 2.9.2 → 2.10.0, `minCore` unchanged (0.63.0), no migration. `book.resolveCategories` and `book.findOrCreateByAccount` (one `withLock`); `contact_create` and `contact_update` take `categories` (`contact_update` also `addCategories`); results carry `categories: [{ id, label }]`. See `docs/changelog-parts/contacts-mcp-categories.md`.
- Texts only, no version change: `audience`, `stream-story` and `twitch-bot` locale strings reworded for the core 0.65.0 text gate.
- `catalogue/index.json` (81 modules) and `catalogue/beta-index.json` are pinned on `v1.132.0`. `shop`, `shop-settle-invoice` and `shop-settle-paylink` stay in `catalogue/unpublished.json`; `payment-sumup` and `payment-mollie` stay in beta.

## 1.131.0 — 2026-12-18

*In short: the assistant tools of 42 modules follow the rights of their person and wait until you grant the new actions. 39 of these modules require Curiosa 0.63.0: update the site first, then the modules.*

### What you need to do

- **Update Curiosa to 0.63.0 first, then the modules.** On an older Curiosa, 39 modules keep their installed version: in Modules › Updates their line has no update button and says "Update the site first". "Update all" leaves them out, and the catalogue cannot install them. Résumé, Discord bot connector and Sponsor ticker still update on an older Curiosa.
- **Check the keys you gave all powers before you click "Grant the new actions".** Once granted, such a key can use the changes and deletions of these modules within your own rights, without a tick and without a confirmation.
- **If an assistant used one of the 15 reads about people listed below, tick it again** on the page of that access (Admin › AI assistants). A tick you already gave is kept.

### Improvements

- **Nothing new reaches an assistant until you click "Grant the new actions" in AI assistants.** Then each tool follows the right of its module: opening the module for a read, the module's own right for a change.
- **Confidentiality first: 15 reads about people are no longer granted by default.** The address book list and card, the people of a partnership file, the commission requests, the supporters list, the reviews list, the idea box list, the audience journal, the guestbook list, the Home Assistant journal, the YouTube live journal, the game suggestions list, the prize draw state, the people of the thanks wall and the questions typed by visitors in the FAQ. Grant them one by one on the page of the access.
- **Changes, deletions and sensitive reads stay off until someone grants them, as before.**
- **Each module says its area** (content, audience, live, partners, people, connections). An access set by area gives each action the level of its area.
- **The pages of assistant rights name each action in plain words, in your language**, for example "List the polls" instead of "polls_list". The long description stays behind the "?".
- **An assistant can press some admin buttons of four modules for you, once you grant them.** Twitch activity: turn an alert or a reward alert on or off, check the Twitch listening, remove a reaction or a journal line. Streamer.bot: stop everything, resume, remove an allowed action, clear the log. On-screen chat: show or hide the chat page for phones. Hand-written streams: schedule, change or delete a stream.
- **Every deletion, resuming Streamer.bot, showing the chat page and scheduling or changing a stream wait for your approval of each call.** The emergency stop of Streamer.bot runs at once, without approval: whoever holds its right can cut everything.
- **The new actions that write are not granted by default. The list of hand-written streams is.** It only reads the streams that the public schedule already shows, and an assistant reads it before it changes a stream.

### Fixed

- **Twitch activity, once taken over by the alerts overlay, runs no admin action any more.** It answers with the sentence of its page, which says where everything went.

### Known limits

- The shop modules are not offered in this release, not even in beta. A site that installed the shop 0.3.2 keeps it.

### For developers

- `minCore` 0.63.0 for 39 manifests: the 34 modules and `examples/guestbook` whose `mcp[]` tools gained a `right`, plus `twitch-events`, `streamerbot`, `chat-overlay` and `calendar-manual`. Not raised: `cv` (0.53.0), `discord-connector` (0.46.0), `sponsor-ticker` (0.57.0). A core before 0.63.0 would open these actions without the owner's agreement.
- Every `mcp[]` tool declares `right` (190 rights, no new module right), root key `mcpCategory`, and a `label` in English and French (199 actions). `default` turned off, a narrowing on purpose, for `contacts_list`, `contact_get`, `partner_get`, `commissions_list`, `supporters_list`, `testimonials_list`, `idea_box_list`, `audience_journal`, `guestbook_list`, `ha_journal`, `youtube_live_journal`, `game_suggestions_list`, `draw_status`, `wall_people`, `faq_asked_list`. `testimonials_delete` declares `category: "people"`.
- `assistantActions` (the core's bridge) in `twitch-events`, `streamerbot`, `chat-overlay` and `calendar-manual`; every destructive action has `request: true`. `streamerbot` `stop` is direct (`request: false`, right `sb.stop`); `start` asks. `calendar-manual` `save` (`stream_save`) asks every time; new read tool `streams_list`, on by default, right `open`. `twitch-events` refuses every admin action once retired.
- 42 stable modules change: `guestbook` 1.0.7 → 1.1.2, `alerts-overlay` 1.23.0 → 1.24.2, `audience` 1.12.3 → 1.13.2, `calendar-manual` 1.4.0 → 1.5.0, `chat-overlay` 1.1.0 → 1.1.1, `commissions` 1.1.2 → 1.2.2, `community-stats` 1.4.2 → 1.5.2, `contacts` 2.8.0 → 2.9.2, `content-planner` 1.2.0 → 1.3.2, `countdown` 1.4.3 → 1.5.2, `cv` 0.5.0 → 0.5.2, `daily-game` 1.3.0 → 1.4.2, `directory` 1.3.0 → 1.4.2, `discord-connector` 1.1.1 → 1.1.3, `events` 1.5.3 → 1.6.2, `faq` 1.3.0 → 1.4.2, `gallery` 1.3.2 → 1.4.2, `game-covers` 1.6.0 → 1.7.2, `game-suggestions` 1.11.4 → 1.12.2, `home-assistant` 1.5.1 → 1.6.2, `idea-box` 1.1.3 → 1.2.2, `legal-pages` 1.1.4 → 1.2.2, `map` 1.3.0 → 1.4.2, `mascot` 1.5.3 → 1.6.2, `partnerships` 2.6.1 → 2.7.2, `planning` 2.11.0 → 2.12.2, `platform-links` 1.2.2 → 1.3.2, `polls` 1.9.3 → 1.10.2, `sponsor-ticker` 1.8.0 → 1.8.2, `stream-goals` 1.1.1 → 1.2.2, `stream-story` 2.16.0 → 2.17.2, `streamerbot` 0.1.0 → 0.1.1, `supporters` 1.4.0 → 1.5.2, `testimonials` 1.6.0 → 1.7.3, `thanks-wall` 1.5.1 → 1.6.2, `twitch-bot` 1.28.0 → 1.29.2, `twitch-channel` 2.6.3 → 2.7.2, `twitch-connector` 1.8.1 → 1.9.2, `twitch-events` 1.15.2 → 1.15.3, `twitch-raid` 2.6.4 → 2.7.2, `videos` 1.3.0 → 1.4.2, `youtube-live-actions` 1.5.0 → 1.6.2. No `dataVersion` changes.
- `catalogue/index.json` (81 modules) and `catalogue/beta-index.json` are pinned on `v1.131.0`. `shop` 0.5.1, `shop-settle-invoice` 0.1.0 and `shop-settle-paylink` 0.1.0 move from `catalogue/beta.json` to `catalogue/unpublished.json`: `shop` leaves `beta-index.json` and the showcase. `payment-sumup` and `payment-mollie` 0.1.0 are unchanged and stay in beta. See `docs/changelog-parts/mcp-themes-modules.md`, `mcp-action-labels-modules.md`, `mcp-bridge-modules.md`, `mcp-rights-mincore.md` and `testimonials-delete-people.md`.

## 1.130.0 — 2026-12-11

*In short: a new module, Carousel cards, turns a published blog article into images ready for Instagram. Nothing changes on a site that does not install it.*

### Improvements

- **New module: Carousel cards.** From a published article of your blog, it prepares images ready for Instagram, in JPEG or PNG, to download.
- **Every card carries its page number at the bottom right, such as 2/6.** The last card is numbered too.
- **On a phone that allows it, the cards go straight to the share menu.** Otherwise they are downloaded.
- **A text too pale on a plain background is pointed out before the download.**

### Known limits

- The contrast of a text on a picture or on a gradient is not checked.
- The cards use the fonts of your site. The module brings no font of its own.
- Only the 200 most recent published articles of a blog have a page of cards.

### For developers

- `blog-cards` 1.0.0 enters the stable catalogue, `minCore` 0.59.0. `catalogue/index.json` and `catalogue/beta-index.json` are pinned on `v1.130.0`. `shop` 0.3.2, `payment-sumup` and `payment-mollie` are unchanged and stay in beta. See `docs/changelog-parts/blog-cards.md`.

## 1.129.0 — 2026-12-11

*In short: the shop (beta) now asks you to choose its payment method and stays closed until you do. After the update, an existing shop is closed until you choose it. Nothing changes on a site that does not use the shop.*

### What you need to do

- **After the update, an existing shop closes until you choose its payment method.** This only concerns the shop, which is in beta. Open the shop and choose the method once, even if only one payment module is ready: the shop opens again.

### Improvements

- **The shop asks you to choose its payment method.** It stays closed until a method is chosen. You can change the choice later.
- **The payment card of the shop says what is missing.** It shows "Degraded" or "Not configured" with the reason, and the usual "Edit" button.
- **At the checkout, the customer writes a first name and a last name in two fields.** Orders placed before keep their one name.
- **With delivery zones, a line under the greyed order button says "Choose a country to continue".** It goes away once a country is chosen.
- **You can choose SumUp payments (beta) as the payment method of the shop.**
- **The legal pages of the shop say what the payment provider receives.** Use "Start again from my details" to write this sentence into your published pages.

### Fixed

- **The links to the legal notice and the terms of sale of the shop now open the pages.** They pointed at an address that did not exist.

### Known limits

- The shop and the payment modules are still beta modules. Try them first with the test account of the payment provider.

### For developers

- `shop` 0.1.0 to 0.3.2; `payment-sumup` and `payment-mollie` stay 0.1.0, `minCore` stays 0.59.0. No module of the stable catalogue changes. `catalogue/index.json` and `catalogue/beta-index.json` are pinned on `v1.129.0`; `blog-cards` is listed in `catalogue/unpublished.json` (not offered in the catalogue). See `docs/changelog-parts/shop-payment-choice.md`, `shop-choice-label.md`, `shop-country-hint.md` and `payment-sumup.md`.

## 1.128.0 — 2026-12-10

*In short: a shop and two payment modules (Mollie and SumUp) arrive in beta. They are hidden by default in the catalogue, ask you to confirm before installing, and need Curiosa 0.59.0 or later. Nothing changes on a site that does not install them.*

### Improvements

- **A shop arrives in beta.** It is made to be tried: it has never been used with a real account. It is not offered like the other modules.
- **Two payment modules arrive in beta: Mollie and SumUp.** The same applies: they have never been used with a real account.
- **Beta modules are hidden by default in the catalogue.** You show them with a switch, and you confirm before installing one. Installing needs Curiosa 0.59.0 or later; an older Curiosa does not see them.

### Known limits

- The shop and the payment modules are beta modules. Try them first with the test account of the payment provider, and read the limits written in the description of each module before you install it.

### For developers

- No module of the stable catalogue changes. `shop`, `payment-mollie` and `payment-sumup` are listed in `catalogue/beta.json`: `catalogue/index.json` leaves them out and `catalogue/beta-index.json` lists them (same format, pinned on `v1.128.0`). They leave `catalogue/unpublished.json`. See `docs/changelog-parts/shop-beta.md`.

## 1.127.0 — 2026-12-06

*In short: your résumé page now uses the full width of your site, and an AI assistant can show a row of your résumé that it has written, if you allow it. The width changes as soon as you update the module; the new tool does nothing until you give it to an assistant.*

### Improvements

- **The résumé uses the full width of the content of your site.** It follows the width of the content of your site. Lines of text keep a comfortable reading length. Printing is unchanged.
- **Curriculum vitae 0.5.0: a new tool for the AI assistant, `cv_row_publish`, shows a row you have read.** Until now every row written by an assistant stayed hidden until you opened the administration and turned its switch on. Now you can let the assistant do it. **This tool shows a row as soon as the access allows it, even if the access is set to "Ask me first". It is never granted by default: you tick it for an access, one by one, and that choice is your approval.** It also shows a row you hid yourself. Each call leaves a line in the history of the site (the row and what changed, no text).
- **A row changed by an assistant is still hidden again, and the answer now says what to do next:** publish it once you have read it. The figures in the header (years of experience, positions) are recomputed when a job is shown. This covers a new title or place as well as any text.

### Known limits

- There is no "approve in one click" request for this tool yet. Ticking the tool for an access is the only approval.
- Checked in Chromium on three skins, light and dark, at 390 and 1280 px (and wider screens for the width). Not checked in Firefox and Safari, with a screen reader, or with the keyboard and reduced motion. The screen where you grant tools shows this tool as destructive.

### For developers

- `cv` 0.4.0 to 0.5.0. `cv_row_publish` (`id` only) calls `setShown`; declared `destructive: true`; logs `row.published`. `.cv{max-width:none}` in `view.mjs`; reading measures stay in characters. Tests: `tests/cv-publish.test.mjs`, one more in `tests/cv-display.test.mjs`. See `docs/changelog-parts/cv-publish.md`.
- The modules `shop` and `payment-mollie` stay in `catalogue/unpublished.json` and are not offered in the catalogue.

## 1.126.0 — 2026-12-06

*In short: each job of your résumé can now be marked "During studies" or "Volunteer or community", and only professional jobs count in the figures of the header. The "years of experience" figure is now computed on the union of the professional periods, for every résumé, and can go down if your jobs have gaps between them.*

### Improvements

- **Curriculum vitae 0.4.0: a new optional field "Type of job"** (under "More options"): "Professional" (the default), "During studies" or "Volunteer or community". A job that is not professional stays on the page and in the PDF with a small label in text ("During studies"; in print "(During studies)"); a professional job has no label.
- **The header counts professional jobs only.** "13 years of experience · 5 positions" counts the professional jobs; as soon as one shown job is not professional, the header says "8 years of professional experience · 5 professional positions". A résumé with no professional job shows neither figure. The bar of your career shows the counted jobs only.
- **The years are now the union of the professional periods, for every résumé.** Jobs that overlap are counted once, and gaps between jobs no longer count. Your figure can therefore go down after the update, even if you choose no type: before, years were counted from your first start to your last end.
- **Every existing job stays professional.** Nothing you stored is rewritten; the order and the periods are unchanged.
- **The AI assistant can set the type of a job.** Changing only the type of a row keeps it shown or hidden as it is; on a shown row the public figures change at once, and the assistant tells you. Any other change made by an assistant still hides the row until you show it.
- **The readable backup** has a new last column `kind` in `experience.csv`.

### Known limits

- Checked in Chromium on three skins, light and dark, at 390 and 1280 px. Not checked in Firefox and Safari, with a screen reader, or with the keyboard and reduced motion.
- An ongoing volunteer job is listed first with the large "Ongoing" style, before an older professional job: the order is by date, as chosen.

### For developers

- `cv` 0.3.0 to 0.4.0. Row field `kind` (experience only): stored `"study"` or `"volunteer"`, absent means professional. `factsOf` counts the professional rows and merges their periods (`unionMonths`). `cv_row_add`, `cv_row_update` and `cv_read` carry `kind`; `cv_row_update` keeps `shown` when only `kind` differs. New test file `tests/cv-kind.test.mjs`. See `docs/changelog-parts/cv-kind.md`.
- The modules `shop` and `payment-mollie` stay in `catalogue/unpublished.json` and are not offered in the catalogue.

## 1.125.0 — 2026-12-06

*In short: the résumé module sorts your experience and education by date for you, and its public page is redesigned. You choose a timeline or cards. Every existing résumé now switches to the automatic order; one setting brings back your hand-made order.*

### Improvements

- **Curriculum vitae 0.3.0: experience and education sort themselves, newest first.** Ongoing jobs come first, then the latest end date; rows without dates come last. This applies to the page, the PDF and the administration list. Every existing résumé switches to this order when the module is updated. The new setting "Order of experience and education" has "By date" (the default) and "Manual". In "Manual" the order is the one you set with "Move up" and "Move down"; nothing you stored is changed, so switching back gives your order back.
- **A redesigned public page, with two looks to choose from.** The new setting "Presentation" has "Timeline" (the default: dates on the left, a line and a dot per job) and "Cards" (one card per job). Each job shows its company, its years and its computed duration, an "Ongoing" badge when it has no end date, its achievements as bullets and its technologies as chips.
- **A header with figures computed for you.** Under the title: your summary, then for example "13 years of experience · 5 positions" (computed from your dates, up to your last end date or today if a job is ongoing; never typed), the place and the contact details you chose. A résumé with no name, no summary and no place has no header.
- **New optional details.** A job can list its technologies (under "More options"). Skills without a category are listed under "Other" when other skills have one. Under "More options" of the module settings: "Career overview" adds a bar of your positions in proportion to their length, and "Format of periods" writes years and duration (the default) or short dates.
- **The PDF is the same for both looks:** one plain column, no timeline, no bar, with "Technologies:" written before the list.
- **While the order is "By date", "Move up" and "Move down" are hidden for experience and education.** Skills, languages and links keep their own order and buttons. The assistant tool that moves a row answers with a message in that case.

### Known limits

- Checked on three skins in Chromium, light and dark, at 390 and 1280 px. Not checked in Firefox and Safari, with a screen reader, with 15 jobs or more, or with a job that has no date.
- The page title of the core joins your name and headline in one line, which takes four lines at 390 px.

### For developers

- `cv` 0.2.x to 0.3.0. Sorting: `compareByDate`, `orderRows`, `loadOrdered` in `modules/cv/data.mjs`; `loadRows` keeps the position order. Display: one markup and one of two sheets (`sheetOf(look)`), identical print rules; the classes of 0.2.x (`cv-item`, `cv-period`…) are gone, stored data is untouched. Settings `order`, `look`, `overview`, `periodFormat`; new optional row field `tech` (also in `experience.csv`, last column). See `docs/changelog-parts/cv-sort.md`.
- Behind the scenes: the modules `shop` and `payment-mollie` stay in `catalogue/unpublished.json` and are not offered in the catalogue.

## 1.124.0 — 2026-12-05

*In short: fewer settings on screen for the FAQ, the stream schedule and the daily game. Five settings of the FAQ are folded under "Advanced settings" and three look settings of the stream schedule move to advanced mode. No setting is removed and every value you chose is kept.*

### Improvements

- **FAQ 1.3.0: five settings are folded under "Advanced settings".** "It helped / Not really" buttons, questions written in another language, help for search engines, an e-mail when a new question arrives, and a link in the site footer. "Let visitors ask a question" stays visible. Everything works as before.
- **Stream schedule 2.11.0: three look settings move to advanced mode**: density, "In 3 h"-style indications and game covers. Same default values and same effect on the page, the home block and the overlay elements. The choice of the look stays visible.
- **Daily game 1.3.0: nothing changes on screen.** The form that adds a question no longer accepts the former one-field-per-answer layout: answers are one field, one per line, as the page has shown for a long time. Saved questions are unchanged.

### Known limits

- Same as 1.123.0 (Twitch and OBS not checked with real traffic). The folded settings were checked by tests, not on a real screen.

### For developers

- `faq` 1.2.x to 1.3.0: `votes`, `fallback`, `markup`, `notify`, `footerLink` are `rare`. `planning` to 2.11.0: `density`, `showRelative`, `showCovers` are `advanced`; the reference file `tests/golden/planning-1.25.0.json` follows the manifest. `daily-game` to 1.3.0: `quiz.fromForm` reads `answers_<lang>` only (the `a1_fr`… branch is removed); `gameType` is untouched. New tests: `faq-fold-rare`, `planning-fold-look`, `daily-game-answers-field`.

## 1.123.0 — 2026-12-05

*In short: fewer settings to understand for the Twitch bot and the alerts overlay. Five technical settings of the bot and the silence warning of the alerts become fixed values, and four settings are folded under "Advanced settings". Your own values are kept and the protections do not change.*

### Improvements

- **Twitch bot 1.28.0: five advanced settings less, with a fixed value instead.** Default wait between two answers of a command (20 seconds), default wait for each person (60 seconds), at most 12 answers per 30 seconds, at most 6 word-trigger answers per minute, a message from Twitch older than 10 minutes is refused. The waits of each command are still set in its window. If you had changed one of these settings, your value is still read and still applies, within the same limits as before; it is never rewritten (a shorter age limit, for example 3 minutes, stays 3 minutes).
- **Twitch bot: "Tell the chat when points are given back" is folded under "Advanced settings"** in the Rewards tab. It works as before.
- **Alerts overlay 1.23.0: the silence warning is fixed at 3 hours.** The window "Journal and e-mails" has two fields now. A value you had chosen (0 to 48 hours) is still read and still applies; the warning, the "Degraded" state and the e-mail do not change.
- **Alerts overlay: three settings are folded under "Advanced settings"**: the accent colour, the seconds on screen and the pause between two alerts. They work as before.
- **The protections do not change.** A replayed message from Twitch is still refused, the bot still stays far below Twitch's limit, and word triggers still cannot flood the chat. Channel point rewards and Home Assistant keep their "live" check.

### Known limits

- Same as 1.122.0 (core bricks under 44 px in the On-screen chat page; Twitch and OBS not checked with real traffic).

### For developers

- `twitch-bot` 1.27.0 to 1.28.0: `cooldownGlobal`, `cooldownUser`, `maxPer30s`, `wordsPerMinute`, `toleranceMinutes` removed from `module.json` and listed in `legacySettings`; `readSettings` reads a saved value with the old bounds and keeps it one minute in instance memory; `rewardsNotice` is `rare`. `alerts-overlay` 1.22.3 to 1.23.0: `silentHours` fixed at 3 (a stored value is still read and handed over, never rewritten); `accentColor`, `durationSeconds`, `minGapSeconds` are `rare`. New test: `tests/twitch-bot-fixed-values.test.mjs`.

## 1.122.0 — 2026-12-05

*In short: fewer settings to understand for YouTube and Discord announcements. Seven technical settings (delays, limits) become fixed values, and two choices are folded under "More options". Your own values are kept and the protections do not change.*

### Improvements

- **Discord announcements 1.6.0: three advanced settings less.** Only announce recent content (24 hours), time between two live announcements (2 hours) and time between two YouTube checks (10 minutes) are now fixed. If you had changed one, your value is still read and still applies; it is never rewritten.
- **YouTube live actions 1.5.0: three advanced settings less.** Reading the chat at most every 15 seconds, using at most 50 % of the daily limit and ignoring messages older than 120 seconds are now fixed. The "Budget" state no longer offers a button that only opened the settings.
- **YouTube live actions: two choices are folded under "More options"** (what happens when a Super Chat message is refused, and reading the chat without Home Assistant). They work as before.
- **YouTube connector 1.6.0: the daily limit is fixed (9,000).** The site still stops before YouTube's daily limit.
- **The protections do not change.** An old item is never announced, two close lives give one message, an old donation never turns your lights on, and the site stops before the daily limit of YouTube.

### Known limits

- Same as 1.121.0 (core bricks under 44 px in the On-screen chat page; Twitch and OBS not checked with real traffic).

### For developers

- `discord-announcer` 1.5.0 to 1.6.0, `youtube-live-actions` 1.4.0 to 1.5.0, `youtube-connector` 1.5.2 to 1.6.0: seven settings removed from `module.json` and listed in `legacySettings`; the code reads a saved value with `ctx.legacy.get` (same bounds as before; never written or cleared) and falls back to the fixed value. `set_limit` (a link to the settings) removed from the "budget" state. No MCP tool takes these values as input; `youtube_live_status` still returns `limit.budgetPercent`.

## 1.121.0 — 2026-12-04

*In short: the Twitch bot now works whether or not you are live. Commands, timers, word triggers and giveaway entries answer outside your streams too, so you can try them without going live. Channel point rewards and Home Assistant still check that you are live.*

### Improvements

- **Twitch bot 1.27.0: commands, timers, word triggers and giveaway entries work outside your streams too.** You can test the bot without going live.
- **Twitch bot: one setting less.** "Answer only while I am live" is gone from the settings, and "When it repeats" (live only / always) is gone from the repeat of a command. The setting was on by default: if your bot answered only while you were live, it now answers outside your streams too, and there is no setting to go back. If you counted on the bot staying quiet offline, that is no longer the case: press "Emergency stop" on the bot page (and "Switch answers back on" to resume), or turn off the switch of a command, word or timer in its list. A timer saved as "live only" now runs like "always".
- **Twitch bot: channel point rewards and Home Assistant keep their "live" check.** Offline, a home reward is still refused ("not live") and its points are given back, so your audience cannot switch your lights on outside a stream.
- **Twitch bot: the card "Chat for other modules" no longer turns "Degraded" when the chat stays quiet for 10 minutes.** A quiet chat is normal, live or not.

### Known limits

- Same as 1.120.0: the "Copy" button and some buttons of the core's cards are smaller than the 44 px target in the On-screen chat page (core 0.58, card T-042); not checked with a real Twitch bot nor in a real OBS.
- Your AI assistant can still send the old `repeatWhen` / `when` of a timer: it is accepted and ignored.

### For developers

- `twitch-bot` 1.26.2 to 1.27.0: removed the setting `onlyWhenLive` (a stored value is inert, never read, never rewritten), the live guards of commands, words and giveaway, `liveGate` and `timing.liveStaleMs`, the repeat field `when`, the form field `repeatWhen`, the admin summary "Answers during your streams" and the degraded state `silent` of the chat sharing. `readRepeat` reads an old `repeat.when` and ignores it; the document is not modified on reading; MCP schemas keep `repeatWhen` / `when` described "Ignored (deprecated)". `readLive` and `liveState` stay (variables `{game}`, `{title}`, `{uptime}`, `{viewers}`); `redeem.mjs`, `rewards.mjs`, `rewardsService.mjs` and the `rw_*` texts are unchanged. `chat.status` never sends `no_message` any more (still in the closed list for consumers of an older bot).

## 1.120.0 — 2026-12-04

*In short: the On-screen chat no longer asks for a size or saves its look. You build a link (font, colours, direction, number of messages…), copy it into OBS, and set the size of the source in OBS; the chat follows it. One link per scene.*

### Improvements

- **On-screen chat 1.1.0: the page of the module is a link generator.** Choose the look, see the preview, copy one link into OBS. Nothing is saved: a second scene with another look (light, newest at the top; dark, newest at the bottom) is a second link of the same source. You can also edit the link by hand; the options are listed in the module's README and in the help of the page.
- **On-screen chat: no more "OBS source size", no width and height to copy.** The chat follows the size of the source, live, and two sources of different sizes with the same link each draw their own size. The preview has its own size, which you can drag, and it is never saved.
- **On-screen chat: if you used 1.0, the 11 saved settings are gone.** The saved look is not taken over: copy the new link. An old address still works, with the default look (display time 1 minute, number of messages from its old size).

### Known limits

- In the On-screen chat page, the "Copy" buttons and some buttons of the core's cards are smaller than the 44 px target; fix planned in core 0.58 (card T-042). The live link builder (preview and link updating while you click) is also planned for core 0.58 (card T-046): for now "Update the preview" reloads the page.
- Not checked with a real Twitch bot (real Twitch traffic) nor in a real OBS.

### For developers

- `chat-overlay` 1.0.1 to 1.1.0: the look is read from the arguments of the address (`f`, `s`, `c`, `bg`, `d`, `n`, `t`, `a`, `b`, `nc`, `sh`), checked against a closed list with bounds on the server and again in the page; an unknown argument is ignored and never written back; `k` stays the only secret. The 11 settings of `module.json`, `PRESETS`, `FREE_BOUNDS` and the "size" section are removed; the old `size=` of an address only gives the default number of messages. The preview uses `demo=1` and its own arguments (`pv`, `pw`, `ph`, `pf`), never in the link. The phone page accepts the same arguments without `k`; colours, background and shadow follow the theme of the phone.

## 1.119.1 — 2026-12-04

*In short: the Twitch bot and the On-screen chat now find each other. The bot offers to add the On-screen chat, and the On-screen chat says why there is no chat and what to do. Nothing else changes.*

### Improvements

- **On-screen chat 1.0.1: when the chat does not show, the page tells you why and what to do.** "The Twitch bot module is not installed" comes with "Add the Twitch bot" (the module's page in the catalogue); "Chat sharing is off in the Twitch bot" comes with "Open the Twitch bot". When all is well, nothing more is written.
- **Twitch bot 1.26.2: a line to add the On-screen chat.** Under the card "Chat for other modules", "Add the On-screen chat module" opens the module's page in the catalogue. It shows only while the chat sharing is on and the module is not installed.

### Known limits

- Same as 1.119.0: some buttons of the On-screen chat admin page are under 44 px (core components, fix planned in core 0.58); not checked with a real Twitch bot nor in a real OBS.

### For developers

- `chat-overlay` 1.0.0 to 1.0.1: `admin.mjs` looks for the Twitch bot with `ctx.api.instances.list({ module: "twitch-bot" })`; when the call fails, nothing is claimed about the bot. The add link is `/admin/extensions/add/details?id=twitch-bot` (the core ignores `?q=`). The feed, the removals, the phone page and the safety rules are unchanged.
- `twitch-bot` 1.26.1 to 1.26.2: one line under the sharing card, with the same `instances.list` check; no other change (card, topics and switches unchanged).

## 1.119.0 — 2026-12-04

*In short: a new module, On-screen chat, shows your Twitch chat in OBS at any size, with an optional page for phones. The Sponsor ticker lets you choose how often each sponsor appears, and shows the sponsor the Twitch bot promotes in the chat. The Twitch bot can now share the chat with other modules. Everything new is off by default: your settings are kept and nothing changes until you turn it on.*

### New

- **On-screen chat 1.0.0 (new module): your Twitch chat in OBS, at any size.** Choose a ready size (side column 400 × 1080, bottom banner 1920 × 300, full screen 1920 × 1080) or your own: the page gives the address and the exact width and height to type in OBS, with a preview at that size. The text follows the size of the source; no message is cut in half and there is no scroll bar.
- **On-screen chat: moderation shows within three seconds.** A deleted message, the messages of a banned person or a cleared chat leave the screen in less than three seconds, with a short fade.
- **On-screen chat: a page for phones, off by default.** Once shown, anyone with its address sees the same chat, light or dark depending on the phone, with "Freeze".
- **On-screen chat: the look in seven settings** (font, text size, text colour, background, direction, messages shown, display time), and four more under "Advanced settings". Needs the Twitch bot (1.26.1 or later for the page to tell the state of the sharing).
- **Sponsor ticker 1.8.0: choose how often each sponsor appears.** A slider per sponsor, in "Appearance frequency". The total is always 100 %; moving one slider adjusts the others, a padlock keeps a share, "Split evenly" starts again, and a sponsor at 0 % is never shown. Until you save a split, every sponsor appears as often as the others, in the same order as before.
- **Sponsor ticker: the split is exact.** In each round of 100 displays a sponsor appears exactly as many times as its percent, spread out. The overlay page and the "Sponsor on screen" information of Home Assistant give the same answer. A new sponsor takes an equal part; a removed one gives its share back to the others in proportion.
- **Sponsor ticker: your AI assistant can read the split (granted by default) and change it (not granted by default).** Same rules and same messages as the screen.
- **Sponsor ticker: the sponsor the Twitch bot promotes in the chat shows on the banner at once.** Setting "Chat promotion" under "Advanced settings", off by default; 20 seconds on screen by default (from 5 to 300). The rotation waits, then goes on where it stood. The same sponsor again prolongs it (twice the time at most); another one waits its turn (3 at most). Needs the Twitch bot 1.26.0 or later with "Tell the sponsors overlay when a partner is promoted" on.
- **Twitch bot 1.26.0: the chat, readable by other modules (off by default).** A switch "Make the chat available to other modules". Commands, known bots and the bot's own messages are left out. The last messages stay in the memory of the site for 5 minutes at most, never in storage or in the journal. Once on, a card on the bot page says Configured, Degraded (with what to do) or Not configured. No new permission to give at Twitch.
- **Twitch bot: a second switch "Tell the sponsors overlay when a partner is promoted" (off by default).**
- **Twitch bot 1.26.1: the sharing status for other modules.** A chat overlay can tell whether the sharing is off, working or degraded, instead of showing "Not configured" until a message arrives. It is the state of the card "Chat for other modules".

### Known limits

- In the On-screen chat admin page, some buttons are smaller than the 44 px target: size chips (35 px), "Show/Change the address" (35 px), "Copy" (26 px). They come from core components; the fix is planned in core 0.58.
- Not checked with a real Twitch bot (real Twitch traffic) nor in a real OBS.
- Sponsor ticker: a restart forgets the shift of the rotation after a promotion, so the order jumps once.
- Sponsor ticker: the promotion time can be changed even while "Chat promotion" is off.

### For developers

- Sponsor ticker 1.8.0 needs Curiosa 0.57.0 (field `shares`); new permissions: administration, storage and assistant tools. `rotation.mjs`: `weightedPick(weights, ids, slot)` and `scheduledId(ids, now, period, hold, weights?, shift?)`; `shares.mjs` copies the core split rules (59 shared vectors). The split is stored in `shares` / `main`; tools `sponsor_shares_read` and `sponsor_shares_set` (right `shares.edit`, one sponsor per call). `promo.mjs`: pure rules, state in memory only; consumed topic `sponsor.promo`; the `items` route adds `promo` and `shift` and answers `?promo=1` only while the setting is on (off: page script unchanged byte for byte). Tests: `tests/sponsor-ticker-shares.test.mjs`, `tests/sponsor-ticker-promo.test.mjs`; page hashes of `tests/sponsor-ticker-qr.test.mjs` re-pinned on purpose.
- New module `chat-overlay` 1.0.0 (`minCore` 0.48.0, type `overlay`, `instances: multiple`, permissions `routes`, `storage`, `overlay`, `admin`, `topics`, `secrets`). Consumes `chat.message`, `chat.remove`, `chat.clear` (twitch-bot 1.26.0) and `chat.status` (1.26.1). OBS address `/overlays/<key>?k=<secret>&size=col|band|full|free`, secret sealed with `ctx.api.secrets` and checked by SHA-256 in constant time. Routes `feed` (150 per minute per visitor) and `chat` (phone page, 404 while off, strict CSP with a nonce). The chat is untrusted: checked on the server and written with `textContent` only; emote pictures from one constant template (`EMOTE_URL`); the person `key` and `login` never leave the server. Tests: `tests/chat-overlay.test.mjs`, `tests/chat-overlay-browser.test.mjs` (real Chromium, four sizes).
- Twitch bot 1.26.0 / 1.26.1: topics provided `chat.message`, `chat.remove`, `chat.clear`, `sponsor.promo`, `chat.status` (`docs/TOPICS.md`); in-memory buffer `chatfeed.mjs` (100 messages, 100 removals, 50 promotions, 5 minutes); `eventsub.mjs` adds `parseRemove` and the subscriptions `channel.chat.message_delete`, `channel.chat.clear_user_messages`, `channel.chat.clear`; `listen.mjs` `ensureFeedListening`; settings `chatShare` and `sponsorPromo`; `shareState` is the single decision for the card and the topic. Tests: `twitch-bot-chat-feed`.
- `chat-overlay` removed from `catalogue/unpublished.json`; catalogue index regenerated.

## 1.118.1 — 2026-12-04

*In short: one fix for the Curriculum vitae page. On many skins the text of each section touched the edge of its panel; it now has room, and the lines are easier to read. The PDF is unchanged.*

### Fixes

- **Curriculum vitae 0.2.1: the text no longer touches the edge of a panel.** Each section has its own space inside (32 px, 16 px on a phone), a panel you can see on every skin we checked, and lines that are not too long.
- **Curriculum vitae: with a centred page title, the identity line and the summary are centred too.** The PDF (print view) keeps its page margins only, as before.

### For developers

- `modules/cv/view.mjs`: `.cv-section` padding 2rem (1rem under 40rem), surface background, 1px line, radius; `.cv-text` 52ch on screen, none in print; pills `color-mix`; `padding:0!important` and no frame in the print sheet. `tests/cv.test.mjs` locks the padding; the 0.1.0 golden pages are compared on their markup only. README of the module: "PDF style" wording made exact. Showcase entry of `cv` re-read for 0.2.1.

## 1.118.0 — 2026-12-04

*In short: the Curriculum vitae module (0.2.0) is ready for a real résumé: your name and job, contact details you place where you choose, a summary and bullet achievements, skills by category, and a plain PDF that does not depend on the skin of your site. A résumé that is already filled in keeps its look.*

### New

- **Curriculum vitae 0.2.0: your name and job are on the résumé.** They make the title of the page and of the PDF ("Name, job"), which is also the name your browser proposes when you save it. Add a place if you want.
- **Curriculum vitae: you choose where each contact detail shows.** E-mail, phone and online profile are hidden at the start. For each one, choose the page and the PDF, or the page only.
- **Curriculum vitae: a short summary and achievements as bullets.** The summary (400 characters) sits under the title. A line that starts with "- " in a description becomes a bullet, and the example shows how to write one.
- **Curriculum vitae: a plain PDF that does not depend on the skin of your site.** A new résumé starts with fixed system fonts, black and one accent colour, and skills and languages written with commas. "Site skin" keeps the look of your site, and a résumé already filled in keeps it without you doing anything.
- **Curriculum vitae: skills by category.** An optional "Category" per skill, such as "Tools" or "Practices", gives one block per category on the page and one line per category in the plain PDF.
- **Curriculum vitae: the column follows a centred title.** When the skin of your site centres the title of the page, the résumé and its button are centred too.

### For developers

- Module `cv` 0.2.0: store collection `cv_identity` (one sheet: name, headline and summary per language, place, e-mail, phone and profile with their state, `printStyle`), `identity.csv` in the readable backup, skills with a category (`section.group`, stored in `tr[lang].text`, 40 characters).
- Print: `data-cv-print-title` (document title while printing) and `data-cv-axis` (set by `scripts/cv.js` when the page title is centred); `data-print="sober"` and its stylesheet only when the plain print is in force. `printStyle` unset = "site" for a résumé that has rows, "sober" for an empty one; `ensurePrintStyle` records "sober" before the first row of a new résumé (editor, example or assistant tool).
- Known limits (Chromium only, six skins of the catalogue): not checked in Firefox, Safari, on a real printer or in an English PDF; the plain print needs `:has()` (Chrome 105, Firefox 121, Safari 15.4); "Verre doux" keeps 24 px of right margin in the plain print; "Globe-trotter" dark is at 4.54:1 on screen. See the README of the module.
- Contact details never go through the assistant tools; `cv_read` masks any e-mail or phone found in a text.
- Tests: `tests/cv.test.mjs`; the golden pages of 0.1.0 (`tests/fixtures/cv/page-0.1.0.*.json`) are compared minus the axis lines. Showcase entry of `cv` re-read for 0.2.0.

## 1.117.0 — 2026-12-03

*In short: two new modules. Curriculum vitae (first version) keeps your résumé, lets an AI assistant fill it in, and offers a public page with a print view. "Curiosa" adds a button to another Curiosa site. Your settings are kept and nothing changes until you add them.*

### New

- **Curriculum vitae 0.1.0 (new): a résumé that is easy to keep.** Add a job, an education, a skill, a language or a link with two fields; dates, place and description are under "More options". Texts exist in each language of the site. A text that is too long is refused with a message that gives the limit, never cut silently. One click adds an example.
- **Curriculum vitae: an AI assistant can fill it in.** Five tools: read the résumé, add, change, move or delete a row. Writing is never granted by default. A row an assistant adds or changes stays hidden until you turn on "Show in the résumé" on its line. E-mail addresses and phone numbers are refused by the tools.
- **Curriculum vitae: a public page and a print view.** The page `/cv` shows only the rows you chose to show. "Print or save as PDF" opens the print dialog on an A4 view with the fonts and accent colour of your skin. The page has no contact details. It was checked on six skins, in light and dark where the skin has both, at computer and phone width, and in print preview, in a Chrome-type browser only.
- **Curiosa 1.0.0 (new network): a button to another Curiosa site.** Paste the address of the site, for example `https://mysite.example`, and a "Curiosa · mysite.example" button appears in the header, with a "C" icon. Only the full address of a site is accepted (https, no page, no account name).

### For developers

- New module `cv` 0.1.0: `module.json` (`page`, `basePath: "cv"`, permission `pages`), `index.mjs`, `text.mjs`, `sections.mjs`, `data.mjs`, `example.mjs`, `admin.mjs`, `locales/`. Five store collections (`cv_experience`, `cv_education`, `cv_skills`, `cv_languages`, `cv_links`); each row carries its list (`s`) because a store record does not say its collection.
- Admin: `table` with `rowActions` in a dialog, up/down actions (no drag and drop), `period` field with `openEnded` (a start date alone = ongoing), `folded` fields.
- MCP: block `mcp` (5 tools, `right: "open"`, `i18n.fr` descriptions), `mcp.mjs`; the tools reuse `readForm` and `data.mjs`. New data field `shown` (`false` = hidden, absent = shown) and `setShown` admin action behind the row switch (`switch` cell, R37). `contact` filter in `text.mjs` (`hasContact`, `maskContact`). The readable backup has a `shown` column.
- Tests: `tests/cv.test.mjs` (34), helper `tests/helpers/cvKit.mjs`; catalogue index entry added.
- Public page: `page()` in `index.mjs`, `view.mjs` (one `html` block: stylesheet with `@media print`, A4 `@page`, regions `header`/`footer`/`banner`/`backdrop`/`tray` hidden by `data-skin-region`), `scripts/cv.js` loaded by `page.scripts` (same origin, no inline script; the button is `hidden` until the script shows it). Title through the core (`title`). Only rows with `shown` are written. Tests added to `tests/cv.test.mjs`.
- New module `curiosa` 1.0.0, generated like the other network modules: one entry in `scripts/social-networks.mjs` (`template: null`, `hosts: null`, one shape that reads the host name; `icon: "curiosa"`), `node scripts/gen-social.mjs`, showcase entry, catalogue index.
- The table now accepts four optional fields per network: `minCore` (this network's own minimum core version, default `0.6.0`), `detect`, `describe` and `readme` (texts for a network whose address is not a profile).
- `minCore` is the core version that contains the `curiosa` icon (`resolveIcon`, core PR #371): an older core would show the word "curiosa" instead of the C.
- `detect: false` in the `social` block of the network (core PR #372) and, for older cores, the block is **not copied into the catalogue index** (`build-index.mjs` skips a `social` block with `detect: false`): the paste box of the Social page never proposes "Curiosa" for a bare site address (a blog or shop link would otherwise become a false Curiosa button). Cores older than the one that has the key ignore it, and are the reason the entry needs `minCore`.
- Tests: `tests/social-curiosa.test.mjs` (new); counts updated in `social-generated`, `social-block`, `content` and `places`.

## 1.116.0 — 2026-12-03

*In short: a new Streamer.bot connector (first version) lets your channel rewards run your Streamer.bot actions, and lets Streamer.bot tell your site the scene, the game or an event. Streamer.bot is an independent program, not made by or affiliated with Curiosa. Your settings are kept. The Twitch bot gets one new reward type.*

### New

- **Streamer.bot connector 0.1.0: your rewards run your Streamer.bot actions.** Pair Streamer.bot in three steps: an action, the code to paste, a timer. Choose the actions your site may run, or create a reward "Run a Streamer.bot action" in the Twitch bot. Streamer.bot comes to fetch the orders: nothing is opened on your computer. The site sends the name of an allowed action with the viewer's name, the reward and the message, never code. Streamer.bot runs on Windows; on Linux and macOS it is experimental and not officially supported by Streamer.bot.
- **Streamer.bot connector: Streamer.bot tells your site the scene, the game or an event.** It uses a secret address: a short C# code to paste for the scene and the game, "Fetch URL" for a named event. Other modules can read it.
- **Streamer.bot connector: you stay in control.** Actions run only while you are live, and for 5 minutes after. One not run within 60 seconds is given up and the points are given back. "Stop everything" cuts everything. A log (100 lines, 7 days) shows the latest actions.
- **Twitch bot 1.25.0: a reward can run a Streamer.bot action.** Choose "Run a Streamer.bot action" when you create a reward. The Twitch bot works without the connector.

### For developers

- New module `streamerbot` 0.1.0 (`minCore` 0.53.0, permissions `routes`, `storage`, `admin`, `topics`, `secrets`): service `streamerbot.bridge` v1 (`enqueue({ name, viewer?, reward?, text?, ref, test? })`, `status`, `stop`, `start`), topics provided `streamerbot.result`, `streamerbot.state`, `streamerbot.signal`, topic consumed `streamerbot.actions`. Routes `pair`, `pull`, `ack`, `event/:slug`. Token kept as a SHA-256 hash; the event address secret sealed with `ctx.api.secrets`.
- Twitch bot 1.25.0: a named action may carry `target: "streamerbot"` (key unchanged, `perso:<name>`); redemptions go to `streamerbot.bridge`, results read from `streamerbot.result` (reasons `sb_*`); new export `streamerbot.actions`; optional requirement `streamerbot.bridge`. Home pausing (`applyHouseState`) and `home.actions` leave Streamer.bot actions out. Commands engine untouched.
- Tests: `tests/streamerbot.test.mjs` (21), `tests/twitch-bot-streamerbot.test.mjs` (7, both real modules wired); version, topics and module count updated in the existing tests.

## 1.115.1 — 2026-11-30

*In short: the Partnerships page has shorter texts. Your settings are kept and there is nothing to set up.*

### Improvements

- **Partnerships 2.6.1: the page no longer repeats what you already know.** The sentence above the list is gone and an empty list just says "No partner.".
- **Partnerships 2.6.1: the import is one block.** The explanation of the columns sits under the "CSV" field, with an example, instead of in a paragraph below the form.
- **Partnerships 2.6.1: two help texts are shorter** (import and adding a contact). Their meaning is unchanged.

### For developers

- `partnerships` 2.6.0 to 2.6.1: texts and the import form only (`help` and `example` on the `csv` field, `importExample` key in EN and FR). No data, setting or permission change. Details in `docs/changelog-parts/partnerships-shorter-texts.md`. Every catalogue entry is pinned on the new tag `v1.115.1`.

## 1.115.0 — 2026-11-28

*In short: Partnerships shows, for each partner file, whether its article is published, lists published articles that have no file, and its two counters now agree. Your settings are kept and there is nothing to set up.*

### Improvements

- **Partnerships 2.6.0: each file says whether its article is published.** The overview gets an "Article" column: "Published" with a link, or "No published article" for a file marked Published. It works with the articles module named "sponsoring".
- **Partnerships 2.6.0: a published article without a file appears in the list.** It counts as Published and "Add the file" creates the file from it in one click. An "Article" choice in the edit window links a file by hand.
- **Partnerships 2.6.0: the two numbers of the overview agree.** The number in the title and the "n of N" of the search both count the rows of the table.

### For developers

- `partnerships` 2.5.1 to 2.6.0: `articleId` and `fromArticle` on a file, `loadArticles` and `pairArticles` in `data.mjs` (read only, `ctx.api.entries.list`, 200 articles at most), advanced setting `articlesKey` (default `sponsoring`). `minCore` unchanged: an older core keeps the old table. Details in `docs/changelog-parts/partnerships-articles.md`; test `tests/partnerships-articles.test.mjs`. Every catalogue entry is pinned on the new tag `v1.115.0`.

## 1.114.0 — 2026-11-27

*In short: the Commissions state is one control, Twitch activity gets a tab on the Twitch page, the Blog and Pages shortcuts say their right, and every text says "module". Legal pages, Twitch bot and Thanks wall get plainer wording. Your settings are kept and there is nothing to set up.*

### Improvements

- **Commissions: the state is one control.** "Open", "Full" and "Closed" are three buttons side by side with the current one selected, in the same form as the places, the reopening date and the message. One "Save" saves it all. The explanation sits in the "?" bubble. Commissions now needs Curiosa 0.6.0.
- **Twitch activity: a tab on the Twitch page.** On Curiosa 0.31.0 and later, the journal and the event types also show on "Twitch > Activity". The module keeps its own entry in the menu, and an older Curiosa shows it where it was.
- **Blog and Pages: the dashboard shortcut says its right.** "Write an article" and "Add a page" now declare the module right "write". Administration only, so who sees them does not change.
- **One word for what you install: "module".** Messages, help and tool descriptions of 18 modules no longer say "extension" or "feature" for something installed from the catalogue.
- **Legal pages 1.1.4, Twitch bot 1.24.5, Thanks wall 1.5.1: plainer texts.** Long sentences are split, exclamation marks and trailing colons are gone. Legal facts in the Legal pages templates are unchanged.

### For developers

- Commissions: field `kind: "segmented"` in the `saveQueue` form, `minCore` 0.2.5 to 0.6.0. Twitch activity: `places` on `networks.twitch.events`, and `catalogue/places.json` gives `networks.twitch` the tabs `main` and `events`. Blog and Pages: `rights[write]` and `dashboard.quickActions[].right: "write"`.
- `docs/ERGONOMIE-ADMIN.md` is again a copy of the core's (R34 to R37). New tests `tests/r34-retired-terms.test.mjs`, `tests/twitch-events-place.test.mjs`, `tests/dashboard-core-link-right.test.mjs`. The known gaps of `tests/ergonomics-baseline.json` go from 478 to 335.
- Versions: legal-pages 1.1.4, twitch-bot 1.24.5, thanks-wall 1.5.1, home-assistant 1.5.1 and discord-connector 1.1.1 (the word "module" in two texts, R34); the other changes ship with the next release of each module. Details in `docs/changelog-parts/admin-redesign-modules.md`, `docs/changelog-parts/vocab-module.md` and `docs/changelog-parts/plain-wording-pass.md`. Every catalogue entry is pinned on the new tag `v1.114.0`.

## 1.113.0 — 2026-11-26

*In short: the sponsor banner animation is calmer and cleaner. It lands without snapping, leaves softly, and its content follows the card. Your settings are kept and there is nothing to set up.*

### Improvements

- **Sponsor ticker 1.7.0: the banner lands cleanly and leaves softly.** It still slides in fast with a very slight bounce, but stops dead instead of snapping into place. On the way out it starts slowly, speeds up and fades.
- **Sponsor ticker 1.7.0: the logo, the text and the QR code follow the card.** They appear one after the other, a split second after the plate. The shine and the floating wait for the card to land, and the shine is rarer.
- **Sponsor ticker 1.7.0: with reduced motion on the device, the banner fades in and out without sliding or looping.** Before, the default entrance still slid.
- **Sponsor ticker 1.7.0: the neon look now shows its glow around the card.** It was hidden by the diagonal cut of the card. The "jiggle" wobble turns smoothly and "fade" uses its whole length. The other looks are unchanged.

### For developers

- `sponsor-ticker` 1.7.0: new exports `ENTER_CURVE`, `EXIT_CURVE`, `FLOAT`, `SHINE`, `STAGGER` in `modules/sponsor-ticker/index.mjs`; the page script gets `tune(phase, mode)`, `follow(card)` and the `tk-idle` class; the card `box-shadow` is replaced for the neon look by a static `div.ticker-glow` sibling. `scripts/overlay-transition.mjs` and the other overlays are untouched. No change in the core, no new permission, no new setting, `minCore` unchanged. Details in `docs/changelog-parts/sponsor-animations-polish.md` and `docs/SPONSOR-MOTION-AUDIT.md`; test: `tests/sponsor-ticker-motion.test.mjs`. Every catalogue entry is pinned on the new tag `v1.113.0`.

## 1.112.1 — 2026-11-26

*In short: on a video alert, the text now follows the video instead of the moment the card appears, and the video is no longer cut before its end. If you tuned the times of a text on a video, add about 0.5 s to each. Nothing else changes.*

### Fixed

- **Alerts overlay 1.22.3: on a video, the times of a placed text are seconds of the video.** "Enters at 1 s" now means one second after the video really starts, on every machine and in OBS. Before, the text started when the card appeared, 0.6 to 0.8 s before the picture could be seen, so it came and left too early.
- **Alerts overlay 1.22.3: the end of the video is no longer cut.** The length of the alert counts from the start of the video, and a video played once always goes to its end, plus a short margin.
- **Alerts overlay 1.22.3: a text is never lost.** If a video has not started after about a second (refused, stuck, broken), the text starts anyway. Pictures and GIFs do not change.
- **If you adjusted the times of a text on a video, add about 0.5 s to each time.** The old values included about 0.5 s of compensation for the loading time. Your saved texts are not modified.

### For developers

- `alerts-overlay` 1.22.3: `VIDEO_CLOCK` (`cmpClock(card, secs, rearm)`) and `composeMount(fx)` replace the former `COMPOSE_MOUNT` in `modules/alerts-overlay/index.mjs`. After `CuriosaCompose.mount` the animations of the boxes are paused; on the video's `playing` event they are set to `video.currentTime` and resumed, `waiting` pauses and the next `playing` resynchronises. The length of the alert is re-armed from that moment (at least `duration + 0.3 s` for `play: "once"`, capped at 120 s). Fallback: 1.2 s (3 s while the video is loading), and `error` starts the text at once. No video: no code path changes. No change in the core, no new permission, `minCore` unchanged. Details in `docs/changelog-parts/alerts-overlay-video-clock.md`; test: `tests/alerts-overlay-video-clock.test.mjs`. Every catalogue entry is pinned on the new tag `v1.112.1`.

## 1.112.0 — 2026-11-25

*In short: the French title of the ready-made overlays page is now "Overlays prédéfinis". Nothing else changes and there is nothing to set up.*

### Improvements

- **The ready-made overlays page is titled "Overlays prédéfinis" in French.** The English title stays "Ready-made overlays". No module changes and no new permission.

### For developers

- `catalogue/places.json`: only the `fr` title of `obs.overlays` changed; the fixture `tests/fixtures/places-menus.json` follows. Every catalogue entry is pinned on the new tag `v1.112.0`; no module version changes.

## 1.111.0 — 2026-11-24

*In short: a new Discord connector lets one bot serve your site, and the stream schedule can now be posted to your Discord server. Contacts gets cards for your login accounts, the content notebook keeps video scripts, and Announcement story makes a video of the whole week.*

### New

- **Discord connector 1.1.0 (new): one Discord bot for your site.** Register your bot once and every module that talks to Discord can use it. The card says Configured, Degraded or Not configured, "Test the connection" says what works, and the secret code is never shown again. Messages are silent by default and nobody is ever pinged.
- **Discord connector: choose where the bot may write.** Pick the channels with a live search; until you choose, the bot may write in every text channel, as before. Other modules that let you pick a channel only offer the ones you chose.
- **Stream schedule 2.10.0: the week's planning on your Discord server.** Turn on the option and choose a channel: the whole week appears as one message that the site edits as your schedule changes. It is silent unless you choose "Notify members". It needs the Discord connector; without it the schedule works as before.
- **Discord 1.5.0: your member count from your own bot.** When the connector is set up and the account is your own server, the count comes from your bot instead of the public invitation. Without a connector nothing changes, and visitors never see a difference.
- **Contacts 2.8.0: your login accounts are in your address book.** You and your team each get a card with name, e-mail and an "Account · role" badge, kept up to date. A card with the same e-mail is linked, never duplicated, and a linked card cannot be deleted while its account exists. Needs Curiosa 0.47.0 or later; older versions keep working and the feature stays idle.
- **Content notebook 1.2.0: documents in every idea.** Keep the script of a video, in versions ("v1", "v2", "final"), inside the idea. Documents stay private, with no page or link on your site. Your AI assistant can read, add and change them, never delete them.
- **Announcement story 2.16.0: "The week".** A second kind of story lists the events of 7 days in one video, in the 14 styles. Choose the days: next 7 days, this week, next week or the week of a date. A busy week is split or says "and N more"; an empty week offers no video.

### For developers

- New service `discord.api` version 1 (`discord-connector` 1.0.0, then 1.1.0): REST only, answers `{ ok: true, … }` or `{ ok: false, reason }` with a closed `reason` list, no secret in any answer. The core does not tell a service who calls it: `upsertManagedMessage` takes the module id as `owner` (advisory). The bot code is stored as text in the database; the README says so. Details in `docs/changelog-parts/discord-connector.md`.
- `discord-connector` 1.1.0: when the owner chose channels, every write answers `{ ok: false, reason: "forbidden", scope: "channel" }` unless the channel (or the parent of a thread) is chosen; nothing chosen keeps the 1.0.0 behaviour. New collection `discordAllow`, actions with the right `bot.manage`, `status` adds `channelLimit`.
- `planning` 2.10.0 and `discord` 1.5.0 consume `discord.api` as an optional need (`minCore` unchanged, 0.11.0 and 0.6.0). `planning` calls `upsertManagedMessage` only when the digest of the week changed; `discord` calls only `status` and `guildStats`, with a short delay and a closed fallback.
- `contacts` 2.8.0: optional `consumes` of the core topic `core.user` and the `topics` permission, new file `accounts.mjs`, task `accounts` (every 5 minutes), `minCore` unchanged (0.38.0). On older cores the topic is empty and the feature stays idle.
- `content-planner` 1.2.0: new collection `ideaDocs` (no migration, `dataVersion` stays 1), `minCore` 0.2.5 to 0.6.0, new files `documents.mjs` and `docsAdmin.mjs`, MCP tools `idea_doc_list`, `idea_doc_get`, `idea_doc_add`, `idea_doc_update` and `documentCount` in `idea_get`.
- `stream-story` 2.16.0: new read-only tool `story_week`; `story_prepare` accepts `kind: "week"`, `range`, `date`, `weekPart` and `weekTitle`. No new permission, `minCore` unchanged (0.6.7), no migration.

## 1.110.0 — 2026-11-23

*In short: Home Assistant can now show small pieces of information from your other modules, starting with the sponsor currently on screen.*

### New

- **Home Assistant connector 1.5.0: information from your other modules.** The connector now hands Home Assistant small pieces of display information provided by your other modules (a name, a number, a yes or no). Nothing changes if no module provides any, and nothing from your home is ever sent to Curiosa.
- **Sponsor ticker 1.6.0: "Sponsor on screen" in Home Assistant.** The site now decides which sponsor is on screen, from its own clock, and gives it to Home Assistant. Every sponsor comes once per round, in a shuffled order, never twice in a row. The overlay page computes the same answer and sends nothing back; the page you add in OBS stays the same, and a page that is closed or loaded late still shows the planned sponsor.

### For developers

- New optional topic `home.info` (`docs/TOPICS.md`, since 1.110.0): items `{ key, label, value, unit? }`, 20 at most. `home-assistant` consumes it in the new `info.mjs` (5 s cache, 15 s retry after a failure, 1.5 s at most, texts cleaned with `clean`, `cleanInfo`) and `pull` adds the additive field `info` (always present, not filtered by `enabled` or `live`); see `docs/ideas/home-assistant-contract.md` (section 1.2, section 3, section 5 item 11).
- `sponsor-ticker` provides `home.info` (`key` `sponsor-ticker.<instance>`, `value` the name of the sponsor scheduled now during its display time, else `null`). The schedule is pure and deterministic (`rotation.mjs`: `rotationPick(ids, slot)`, `slotMs(period, hold)`, `scheduledId`): slot = floor(server time / slot length), slots grouped in rounds of n sponsors, each round a shuffle of the sorted ids seeded by the round number, the first of a round never the last of the previous one. The `items` route adds `serverTime` (ms); the overlay page injects the same functions and offsets its clock by `serverTime`. Nothing is sent by the page and there is no route to report. The test page, `?dev=1` and `?seed=N` keep their random choice (config flag `free`).

## 1.109.2 — 2026-11-20

*In short: a few buttons of Twitch bot and Game suggestions did nothing on the admin pages they share with other modules. They work again. Nothing else changes.*

### Fixed

- **Twitch bot 1.24.4: "Set the mode", "Add" and "Add this timer" did nothing.** On the Chat page of the admin, these buttons brought you back to the same list instead of opening their window. They open it again.
- **Game suggestions 1.11.4: "Add several games at once" showed the same form.** On the Games page of the admin, this button, and the link back to the single-game form, brought you back to the same screen. They work again.
- **Content notebook 1.1.3.** Its tabs, cards and back links also keep working if another module is added to the Notebook page one day.

### For developers

- **twitch-bot 1.24.4, game-suggestions 1.11.4, content-planner 1.1.3.** Same cause as contacts 2.7.1: on a place page shared by several modules the core gives each module its own URL namespace (`<instance>.edit=3`) and reads unprefixed parameters only when the module is the sole contributor of the whole page. It rewrites the `?...` links written in block keys (`href`, `cancelHref`...), never those inside a raw `html` block. Each module now writes its html links with its namespace and reads both forms (`placeLinks.mjs`: `scopeHtmlLinks` on the way out, `unscopeQuery` on the way in); the core leaves an already prefixed link untouched. Content notebook is the only contributor of its page today, so nothing was broken there. New regression tests replay the core's own `sectionQuery` and `scopeBlocks` (`tests/*-place-links.test.mjs`).

## 1.109.1 — 2026-11-20

*In short: the "Add a person" button of Contacts works again on the Contacts page of the admin. Nothing else changes.*

### Fixed

- **Contacts 2.7.1: "Add a person" did nothing.** On the Contacts page, the button, the tabs (Organisations, Categories, Duplicates, Import / export), the filters and "See more" brought you back to the same list. They work again.

### For developers

- **contacts 2.7.1.** The contact form shares the page `community.contacts` with Contacts, so the core gives each module its own URL namespace (`contacts.new=person`) and reads unprefixed parameters for nobody. It rewrites only the `?...` links written in block keys (`href`, `cancelHref`...), never those inside a raw `html` block, so the panel's links arrived without their parameters. The panel now writes its html links with the namespace (`scopeHtmlLinks`) and reads both forms (`unscopeQuery`) in `ui.mjs`; the core leaves an already prefixed link alone. New test: `tests/contacts-place-links.test.mjs` (replays the core's `sectionQuery` and `scopeBlocks`); six existing assertions now expect the namespaced links.

## 1.109.0 — 2026-11-20

*In short: a page can now be shown with a skin other than the site's, so a showcase can have one page per skin. Needs Curiosa 0.45.0.*

### New

- **Pages 1.3.0: "Skin for this page".** In the page editor, under "Options", choose one of the installed skins for that page only. "Same as the site" stays the default. The setting only shows when at least two skins are installed, and a removed skin falls back to the site's.
- The page is a real preview of the skin: header, menu and footer included, with your "Customize" settings for that skin.
- AI assistants can choose the skin when they write a page draft; the page stays a draft.

### For developers

- `modules/pages/module.json`: `"skin"` in `content.features` and `"minCore": "0.45.0"` (an older core keeps the old Pages and does not offer it). All the logic is in the core (column `Entry.skin`, `docs/PAGE-SKIN.md`). New test: `tests/pages-skin.test.mjs`.

## 1.108.2 — 2026-11-19

*In short: Home Assistant 1.4.2 refuses an oversized request body more cleanly. Nothing changes for you.*

### For developers

- **home-assistant 1.4.2.** `readJson` (pair, pull, ack) no longer calls `reader.cancel()` when a body exceeds 4 KB; it releases the reader and answers 413. Cancelling closed the stream while Node's fetch (undici) kept enqueueing the chunks of a multipart (`FormData`) body, which raised `ERR_INVALID_STATE: ReadableStream is already closed` as an unhandled rejection. Node 24 reports it as "generated asynchronous activity after the test ended" and failed `tests/conformance.test.mjs` and `tests/hot-update-all.test.mjs` intermittently. New test: `tests/home-assistant.test.mjs` ("un corps multipart trop gros…").
- **`tests/hot-update-all.test.mjs`**: while an already published release is replayed (home-assistant 1.4.1 still cancels the reader), cancelling a body reader only releases it, so the same undici rejection no longer fails the N-1 → N replay on Node 24.

## 1.108.1 — 2026-11-19

*In short: nothing changes for you. The repository's tests and automated checks now run on Node 24.*

### For developers

- **CI and starter CI on Node 24.** `ci.yml`, `release.yml` and `starter/.github/workflows/ci.yml` use `node-version: 24`; `actions/checkout` and `actions/setup-node` move from v4 to v5 (the first majors that run on Node 24; v4 ran on Node 20, which GitHub deprecates). No module changes.
- **`tests/overlay-idle.test.mjs` no longer hangs on Node 24.** Cause: the browser was closed by a root-level `test.after`, and the file awaits imports (top-level await) between its first test and the idle tests; a root hook runs as soon as the tests registered so far are done, which on Node 24 was before the idle tests launched Chromium, so it closed nothing and Chromium kept the test process alive. The close is now an `after` hook of the suite that holds those tests, and Chromium gets its own temporary folder (it removed its `.org.chromium.Chromium.*` folder just after `close()` and sometimes tripped the TMPDIR guard, on Node 22 too).
- **`tests/twitch-events-dock-layout.test.mjs`**: the "one replay" check now clicks the same button twice (a handle, not a selector); on Node 24 the second click by selector reached the new first row and sent a second replay.
- **`scripts/test.mjs`** accepts `TEST_REPORTER` (for example `tap`) for the inner `node --test`: Node 24 prints the `spec` report when output is not a terminal, and `tests/tmp-hygiene.test.mjs` reads the TAP summary.

## 1.108.0 — 2026-11-19

*In short: the Link list now has its own entry in the Content section of the admin menu, instead of being hidden under Extensions.*

### Improvements

- **Link list.** Its entry is in the admin menu, in "Content" next to Blog and Pages, so you find the list of links (and rename a button) without searching in Extensions. If you had chosen "Only in Extensions" for a list, pick it again on the list's page: the core cannot tell that choice from the old default. Needs Curiosa 0.13.0 to take effect; on an older Curiosa nothing changes. No setting, no new permission.

## 1.107.0 — 2026-11-19

*In short: secrets (Discord address, Rawg code, platform access code) live behind "Edit" instead of a field; live search on the long lists; one switch per row where a verb button stood; fewer fields on the Calendar and Thanks wall forms.*

### New

- **Discord announcements, Game covers, Supporters.** Once set, the sending address, the access code and the platform code are no longer a field of the Settings tab: the card shows one line and one "Edit" button that opens a window ("Leave empty to keep the current one"). A value already saved is carried over by itself.
- **FAQ, Videos, Directory, Supporters, Thanks wall, Testimonials, Map.** The lists have a live "Search" field (no button). Paged lists ask the server (needs core 0.38.0; FAQ needs 0.6.0).

### Improvements

- **YouTube live actions.** A rule's state is a switch; one visible action ("Edit", in a window) and the deletion in the "⋯" menu. Two fields of the simulation form no longer share a name with the rule form, so each label points to its own field.
- **Directory.** Hiding a person is a switch in the one list of people (hidden people stay listed, switch off).
- **FAQ.** One table for all published questions, with the category as a coloured column and quick filters.
- **Calendar (manual).** Five fields visible; all-day, cancelled, repeat and skipped dates are folded; the list is searchable; "Planned" is no longer written on every row.
- **Thanks wall.** Five settings visible; the second to sixth groups, the name style and the photos are folded.
- **Testimonials, Map.** At most two visible actions per row, the others in the "⋯" menu. Videos: the add forms of categories and series no longer share field names.

### Not done in this release

- Calendar (online) keeps its address as a setting (the Planning migration installs it at its own core version): see the pull request.

## 1.106.0 — 2026-11-19

*En bref : la liste de Contacts se recherche en direct sur tout le carnet (cœur 0.38) ; fin des « pour le moment » à l'écran ; le formulaire de règle des Actions du direct YouTube replie ses réglages rares.*

*In short: the Contacts list is searched live across the whole address book (core 0.38); no more "for now" on screen; the Live actions rule form folds its rare settings.*

### Nouveautés

- **Contacts.** La liste est un tableau avec un champ « Rechercher » qui filtre en direct tout le carnet (pas seulement la page affichée), sans accents ni majuscules. Les pages gardent la recherche et les filtres. Nécessite le cœur 0.38.0.

### Améliorations

- **Audience, Sondages, Compte à rebours, Jeu du jour, Annuaire, Événements, FAQ, Jaquettes de jeux, Suggestions de jeux, Carte, Idées, Histoire du stream, Avis, Bot Twitch, Chaîne Twitch, Raid Twitch, Vidéos.** Les phrases d'état disent ce qui est vrai (« Aucun sondage. », « Twitch ne répond pas. ») sans « pour le moment » ; une personne en sourdine apprend pourquoi elle ne peut pas voter ou changer de pseudo.
- **Actions du direct YouTube.** Le formulaire d'une règle montre quatre champs (nom, type, seuil, action) ; devise, attente, action personnalisée et lecture du message sont repliés.

### Pour les développeurs

- Le kit de test du cœur 0.38.0 (`tests/helpers/ergonomics.mjs`) et `docs/ERGONOMIE-ADMIN.md` sont recopiés : la règle R33e refuse aussi « pour le moment », « for now », « for the moment » dans tous les textes visibles.

## 1.105.5 — 2026-11-19

*En bref : fin de la passe sur les mots d'état : « pour l'instant », « pour le moment » (messages d'erreur), « Reprise » et les rappels « Pensez à… » disparaissent des écrans des extensions restantes ; chaque texte dit ce qui est vrai maintenant.*

*In short: end of the pass on state wording: "for now", "right now" (error messages), a bare "Resumed" and "Remember to…" reminders are gone from the remaining extensions; each text states what is true now.*

### Améliorations

- **Journal des alertes, Événements Twitch, Bot Twitch, Jaquettes de jeux, Soutiens, Chaîne Twitch, Connecteur YouTube, Actions du direct YouTube, Audience, Pages légales.** Un journal vide dit « Aucun événement. », une erreur dit « Google ne répond pas. » ou « Twitch limite les demandes. » sans « pour l'instant », « Vous n'apparaissez pas sur la page. » remplace « Pour l'instant, vous n'apparaissez pas… », « Reprise : » devient « Alertes reprises : », et le rappel « Pensez à faire le ménage… » devient une consigne précise.

*(English)*

- **Alerts journal, Twitch events, Twitch bot, Game covers, Supporters, Twitch channel, YouTube connector, YouTube live actions, Audience, Legal pages.** An empty journal says "No event.", an error says "Google is not answering." or "Twitch is limiting requests." without "for now", "You do not appear on the page." replaces "For now, you do not appear…", a bare "Resumed:" becomes "Alerts resumed:", and the "Remember to clean up…" reminder becomes a precise instruction.

## 1.105.4 — 2026-11-19

*En bref : une dernière passe sur les écrans d'administration que la vérification indépendante avait trouvés encore trop bavards : plus de « pour l'instant », de « en principe » ni de phrases qui rassurent, et chaque réserve qui reste est expliquée par écrit.*

*In short: a last pass over the administration screens that the independent check still found too wordy: no more "for now", "in principle" or reassuring sentences, and every remaining exception is explained in writing.*

### Améliorations

- **Contacts, Cahier de contenu, Témoignages, Galeries photos, Annuaire, Sondages, Compte à rebours.** Plus de phrase qui rassure (« Votre carnet est privé… »), plus de compteur à 0, plus de paragraphe d'explication sous un écran qui marche. La recherche de Contacts n'a plus de bouton : Entrée la lance. Les fuseaux horaires du Compte à rebours se lisent sans leur nom technique.
- **Tous les textes visibles disent l'état exact.** « Pour l'instant », « en principe », « peut-être » et les états « Prêt » ou « repris » sont remplacés par ce qui est vrai maintenant, dans 24 extensions.
- **Moins de bandeaux sans action.** Les bandeaux qui ne demandaient rien deviennent une ligne simple ou un avertissement.

### Pour les développeurs

- `tests/helpers/ergonomicsPending.mjs` est supprimé (plus aucun test ne l'utilise). Chaque ligne R33 qui reste dans `tests/ergonomics-baseline.json` et chaque bannière de `tests/banners-baseline.json` porte maintenant une raison écrite (`justified`) ; un test l'exige. La base d'ergonomie passe de 536 à 485 lignes, dont 4 lignes R33 (réglages secrets déclarés dans le manifeste), et la base des bannières de 13 à 1. Le kit d'ergonomie et le document `docs/ERGONOMIE-ADMIN.md` sont recopiés à l'identique depuis le cœur 0.37.0 (règle R19 : au plus 10 pastilles par groupe).

*(English)*

- **Contacts, Content notebook, Reviews, Photo galleries, Directory, Polls, Countdown.** No more reassuring sentences ("Your address book is private…"), no more counters at 0, no more explanation paragraphs under a working screen. The Contacts search has no button any more: Enter runs it. The Countdown time zones read without their technical name.
- **Every visible text states the exact state.** "For now", "in principle", "maybe" and the "Ready" or "taken over" states are replaced by what is true now, in 24 extensions.
- **Fewer banners without an action.** Banners that asked for nothing become a plain line or a warning.
- `tests/helpers/ergonomicsPending.mjs` is deleted (no test uses it). Every R33 line left in `tests/ergonomics-baseline.json` and every banner in `tests/banners-baseline.json` now has a written reason (`justified`), and a test requires it. The ergonomics baseline goes from 536 to 485 lines, 4 of them R33 (secret settings declared in the manifest), and the banners baseline from 13 to 1. The ergonomics kit and `docs/ERGONOMIE-ADMIN.md` are copied identically from core 0.37.0 (rule R19: at most 10 chips per group).

## 1.105.3 — 2026-11-19

*En bref : les cartes d'état disent l'état réel de leur source, les compteurs à zéro et les sections vides disparaissent, et les mots internes (« repris ») quittent les écrans des modules Twitch, YouTube, Discord, Soutiens et Jaquettes.*

*In short: the state cards tell the real state of their source, zero counters and empty sections disappear, and internal words ("carried over") leave the screens of the Twitch, YouTube, Discord, Supporters and Covers modules.*

### Améliorations

- **Connecteur Twitch 1.8.1.** La phrase sous la case e-mail est retirée ; la fenêtre « Modifier » ne dit plus « Repris depuis… » ; « Oublier l'application reprise » devient « Oublier l'application ».
- **Ma Chaîne Twitch 2.6.1.** « Mes directs » n'est plus « Configuré » quand l'application Twitch n'est pas réglée (la carte de connexion dit pourquoi). Les sections « meilleur jeu » et « vidéos » vides disparaissent. « Oublier la chaîne reprise » devient « Oublier la chaîne ». Description sur une ligne.
- **Statut du live 1.6.1.** La carte Twitch passe en « Dégradé », avec la raison et un lien, quand Twitch ne répond pas ou refuse l'application du site.
- **Connecteur YouTube 1.5.1.** Le code d'accès tient en une ligne (« Code …xxxx ») ; la limite du jour n'apparaît que lorsqu'elle est presque atteinte. Le compte YouTube facultatif devient un seul lien « Connecter un compte YouTube » (le guide s'ouvre à la demande) au lieu d'une carte « Non configuré » à quatre étapes. « Code prêt », « reprise à 8 h » et « Oublier le code repris » disparaissent.
- **Actions du live YouTube 1.3.1.** « Tout est repris » devient « Tout est remis en marche ». La part de la limite du jour n'est montrée que près de la limite ; plus de titre ni de phrase pour un journal vide ; l'avertissement « gardez cette page ouverte » seulement quand le chat est lu ; plus de double « Ouvrir Home Assistant ».
- **Annonces Discord 1.4.1.** Le journal écrit « échec (404) · 2 essais » sans deux-points pendant ; sans adresse réglée, le guide s'ouvre dans l'onglet Réglages, à côté du champ.
- **Soutiens 1.3.1.** La ligne de compteurs ne montre que ce qui n'est pas à zéro (rien s'il n'y a personne) ; les phrases de réassurance sur les paliers, les sections vides et l'introduction de l'import (passée dans l'info-bulle du champ) disparaissent.
- **Jaquettes de jeux 1.5.1.** Description sur une ligne ; plus de section « Aucune jaquette à vérifier ».

### Pour les développeurs

- Tests à trois états étendus (Statut du live avec Twitch en panne ou refusé, Ma Chaîne Twitch sans application, Discord, compte YouTube facultatif, compteurs des Soutiens). Les bases d'ergonomie et de bannières ne grandissent pas ; les lignes R33b restantes (adresse Discord, code des Soutiens, code RAWG) demandent de ranger ces champs derrière « Modifier ».

*(English)*

- **Twitch connector 1.8.1.** The sentence under the e-mail switch is removed; the "Modify" window no longer says "Taken from…"; "Forget the carried-over application" becomes "Forget the application".
- **My Twitch channel 2.6.1.** "My lives" is no longer "Configured" when the Twitch application is not set up (the connection card says why). Empty "best game" and "videos" sections disappear. "Forget the carried-over channel" becomes "Forget the channel". One-line description.
- **Live status 1.6.1.** The Twitch card becomes "Degraded", with the reason and a link, when Twitch does not answer or refuses the site's application.
- **YouTube connector 1.5.1.** The access code is one line ("Code …xxxx"); the daily allowance only shows when nearly used up. The optional YouTube account is a single "Connect a YouTube account" link (the guide opens on request) instead of a four-step "Not configured" card. "Code ready", "restarts at 8" and "Forget the carried-over code" are gone.
- **YouTube live actions 1.3.1.** "Everything is resumed" becomes "Everything is switched back on". The share of the daily allowance only shows near the limit; no heading or sentence for an empty journal; the "keep this page open" warning only while the chat is read; no double "Open Home Assistant".
- **Discord announcer 1.4.1.** The journal reads "failed (404) · 2 tries" without a dangling colon; with no address set, the guide opens in the Settings tab, next to the field.
- **Supporters 1.3.1.** The counters line only shows what is not zero (nothing when nobody is there); the reassurance sentences about tiers, empty sections and the import introduction (moved into the field tooltip) are removed.
- **Game covers 1.5.1.** One-line description; no "No cover to check" section.
- Three-state tests extended (Live status with Twitch down or refused, My Twitch channel without application, Discord, optional YouTube account, Supporters counters). The ergonomics and banners baselines do not grow; the remaining R33b lines (Discord address, Supporters code, RAWG code) need those fields moved behind "Modify".

## 1.105.2 — 2026-11-19

*En bref : les pages du Bot Twitch, de l'Overlay d'alertes, d'Événements Twitch et de Home Assistant n'affichent plus ce qui ne sert à rien : une seule rangée de filtres, plus de colonne ni d'étiquette identiques sur chaque ligne, un seul bouton pour le mode collaboration, plus de journal ni de phrase vides.*

*In short: the Twitch bot, Alerts overlay, Twitch events and Home Assistant pages no longer show what is of no use: one row of filters, no column or label that is the same on every line, one button for collaboration mode, no empty journal or sentence.*

### Améliorations

- **Bot Twitch 1.24.1.** Les commandes n'ont qu'une rangée de filtres, et seulement quand elle a deux choix ; la colonne « Origine » disparaît quand toutes les commandes viennent du même endroit ; « Active » n'est plus écrit à côté de chaque interrupteur (les timers et les récompenses de même). Le mode collaboration éteint n'a qu'un bouton, « Activer le mode collaboration ». Le journal vide, son sous-titre et « Aucune commande reconnue. » disparaissent. Les états des timers sont dits exactement (« Compte à partir du prochain message du chat » au lieu de « Prêt »). Les titres qui répétaient le nom de l'onglet sont retirés.
- **Overlay d'alertes 1.22.1.** « Journal et e-mails » n'est plus un formulaire déplié avec trois champs déjà remplis : une ligne de résumé et une fenêtre. Les phrases sur le code d'envoi et sur les Super Chats YouTube, le cadre vide « Aucun événement… » (une phrase et une action à la place), « Allumé » sur chaque alerte et les titres qui répétaient leur bouton sont retirés.
- **Événements Twitch 1.15.1.** Un seul message pour dire que tout est dans l'Overlay d'alertes et qu'il faut retirer cette extension.
- **Home Assistant 1.4.1.** La phrase sous le test (« Simule un échange… ») et « leurs points rendus » sont retirées ; le journal vide ne montre plus rien ; « Repris » devient « Tout remis en marche ».

### Pour les développeurs

- `tests/ergonomics-baseline.json` perd une ligne, `tests/banners-baseline.json` en perd deux. Tests à trois états pour le Bot Twitch, l'Overlay d'alertes et Home Assistant.
- L'adresse de la source navigateur OBS (« URL de la source navigateur OBS : … ») est dessinée par le cœur pour tout module d'overlay : elle ne peut pas être masquée depuis ce dépôt.

*(English)*

- **Twitch bot 1.24.1.** Commands have one row of filters, and only when it has two choices; the "Origin" column disappears when all the commands come from the same place; "Active" is no longer written next to every switch (timers and rewards too). Collaboration mode when off has one button, "Start collaboration mode". The empty journal, its subtitle and "No command recognized." are gone. Timer states are exact ("Starts counting at the next chat message" instead of "Ready"). Titles that repeated the tab name are removed.
- **Alerts overlay 1.22.1.** "Journal and e-mails" is no longer an unfolded form with three filled fields: one summary line and a window. The sentences about the push code and YouTube Super Chats, the empty box "No event…" (one sentence and one action instead), "On" on every alert and the titles that repeated their button are removed.
- **Twitch events 1.15.1.** One message to say everything is in the Alerts overlay and that this extension can be removed.
- **Home Assistant 1.4.1.** The sentence under the test ("Simulates…") and "their points given back" are removed; the empty journal shows nothing; "Resumed" becomes "Everything back on".
- For developers: `tests/ergonomics-baseline.json` loses one line, `tests/banners-baseline.json` two. Three-state tests for the Twitch bot, the Alerts overlay and Home Assistant. The OBS browser source address ("OBS browser source URL: …") is drawn by the core for every overlay module: it cannot be hidden from this repository.

## 1.105.1 — 2026-11-19

*En bref : la page d'administration de la Mascotte n'affiche plus que ce qui sert : plus de bandeau « publiée », plus de phrases d'explication, des champs seulement quand ils attendent une saisie.*

*In short: the Mascot administration page now shows only what is useful: no more "published" banner, no explanation sentences, fields only when they wait for input.*

### Améliorations

- **Mascotte 1.5.3.** Une mascotte publiée n'affiche plus de bandeau : le bouton « Remettre en brouillon » et le lien vers le site le disent. Les avertissements (brouillon, aucune phrase publiée, aucune page listée) restent, avec un lien vers l'onglet à corriger. L'image, sa description et sa forme n'apparaissent qu'avec « Ma propre image » ; le nom est une option repliée. L'animation ne demande que ce que son mode utilise. Les phrases ont une recherche, un interrupteur « Publiée / Brouillon » et s'ouvrent dans une fenêtre ; le formulaire d'ajout tient en trois champs. Disparus : les quatre bandeaux de la voix, les paragraphes d'explication des gabarits et de l'adresse de rappel, les étiquettes répétées sur chaque ligne.

### Pour les développeurs

- `tests/helpers/ergonomicsPending.mjs` est supprimé : plus aucune page n'ignore R33a et R33d. `tests/ergonomics-baseline.json` perd 19 lignes (la Mascotte n'en a plus), `tests/banners-baseline.json` deux.

*(English)*

- **Mascot 1.5.3.** A published mascot no longer shows a banner: the "Put back to draft" button and the link to the site say it. Warnings (draft, no published sentence, no page listed) stay, with a link to the tab to fix. The picture, its description and its shape only show with "My own picture"; the name is a folded option. The animation only asks for what its mode uses. Sentences have a search, a "Published / Draft" switch and open in a window; the add form is three fields. Gone: the four voice banners, the explanation paragraphs of the templates and of the reminder address, labels repeated on each row.
- `tests/helpers/ergonomicsPending.mjs` is deleted: no page skips R33a and R33d any more. `tests/ergonomics-baseline.json` loses 19 lines (the Mascot has none left), `tests/banners-baseline.json` two.

## 1.105.0 — 2026-11-19

*En bref : l'interrupteur de chaque type d'événement Twitch choisit désormais seulement l'alerte ; votre site écoute et enregistre toujours tout. Fin des faux e-mails « aucun événement pendant votre direct ».*

*In short: the switch of each Twitch event type now only chooses the alert; your site always listens to and records everything. No more false "no event during your stream" e-mails.*

### Corrections

- **Overlay d'alertes 1.22.0 et Événements Twitch 1.15.0.** Éteindre une alerte n'arrête plus l'écoute : l'événement est enregistré (compteurs, objectifs) mais pas joué. Le début et la fin du direct sont toujours écoutés. Une permission n'est demandée que pour les alertes allumées. Un type qui était éteint garde son alerte éteinte et se met à être écouté tout seul, sans rien faire. L'avertissement de silence n'a lieu que si le direct est connu comme en cours (début de moins de 48 h) ; la fin du direct l'efface, sans e-mail de retour. Le texte de l'e-mail et du bandeau est plus court et dit quoi faire ; le tableau des types n'affiche l'état que des lignes qui diffèrent des autres.

*(English)*

- **Alerts overlay 1.22.0 and Twitch events 1.15.0.** Switching an alert off no longer stops the listening: the event is recorded (counters, goals) but not played. Stream start and end are always listened to. A permission is only asked for alerts that are on. A type that was off keeps its alert off and starts being listened to on its own, with nothing to do. The silence warning only runs when the stream is known to be live (start under 48 hours old); the end of the stream clears it, with no "back" e-mail. The e-mail and banner texts are shorter and say what to do; the types table only shows the state of the rows that differ from the others.

## 1.104.0 — 2026-11-19

*En bref : Home Assistant, le Bot Twitch, l'Overlay d'alertes et Événements Twitch montrent un état en trois mots (Configuré, Dégradé, Non configuré), une ligne de résumé et un seul bouton « Modifier ». Les bandeaux « Tout va bien », les étapes déjà faites et les tableaux de consignes disparaissent.*

*In short: Home Assistant, the Twitch bot, the Alerts overlay and Twitch events show a state in three words (Configured, Degraded, Not configured), one summary line and a single "Edit" button. The "Everything is fine" banners, the steps already done and the instruction tables are gone.*

### Améliorations

- **Home Assistant 1.4.0.** Une carte de connexion : « Maison · vu il y a 3 min » quand tout va bien, la raison et la marche à suivre sinon. Le changement d'appareil et la dissociation sont dans une fenêtre ; la page se met à jour toute seule. Disparus : la pastille d'appareil, les quatre paragraphes « Direct », l'étape suivante en bloc, le grand bouton d'arrêt tant que rien n'est associé.
- **Bot Twitch 1.24.0.** La barre « Le bot écoute » devient une carte « Chat Twitch » : une ligne quand il répond, la raison et le lien « Autoriser de nouveau » sinon. Le mode de collaboration s'ouvre dans une fenêtre. Disparus : « Rien à faire », « Rien n'est cassé », l'étiquette « Prête », le tableau des trois étapes des récompenses.
- **Overlay d'alertes 1.21.0.** Une carte « Écoute de Twitch » (types d'événements reçus, dernier événement), vérifiée à l'ouverture de la page. L'adresse du dock OBS est dans une fenêtre. Disparus : le bandeau d'état, le bouton « Vérifier maintenant », le tableau Fait / À faire, « La voix est prête ».
- **Événements Twitch 1.14.0.** Même carte, même fenêtre de dock et mêmes mots que l'Overlay d'alertes.

### Pour les développeurs

- Bloc `connection` du cœur 0.36.0 : `minCore` 0.36.0 pour les quatre modules. Un test à trois états (`assertConnectionStates`) par module ; les tests de `channel-rewards` et `alerts-twitch-merge` repassent au kit strict ; `tests/ergonomics-baseline.json` perd 57 lignes de plus et `tests/banners-baseline.json` neuf.

*(English)*

- **Home Assistant 1.4.0.** One connection card: "Home · seen 3 min ago" when all is well, the reason and the fix otherwise. Changing the device and unpairing are in a window; the page updates itself. Gone: the device mark, the four "Live" paragraphs, the next-step block, the big stop button while nothing is paired.
- **Twitch bot 1.24.0.** The "The bot is listening" bar becomes a "Twitch chat" card: one line when it answers, the reason and the "Authorize again" link otherwise. The collaboration mode opens in a window. Gone: "Nothing to do", "Nothing is broken", the "Ready" label, the three-step table of the rewards.
- **Alerts overlay 1.21.0.** A "Listening to Twitch" card (event types received, last event), checked when the page opens. The OBS dock address is in a window. Gone: the status banner, the "Check now" button, the Done / To do table, "The voice is ready".
- **Twitch events 1.14.0.** The same card, dock window and wording as the Alerts overlay.

## 1.103.0 — 2026-11-18

*En bref : les pages du Connecteur Twitch, de Ma Chaîne Twitch, du Connecteur YouTube et des Actions du live YouTube montrent un état en trois mots (Configuré, Dégradé, Non configuré), une ligne de résumé et un seul bouton « Modifier ». Plus de « Reprise », plus de consigne déjà faite, plus de tableau d'adresses à garder, plus d'état répété.*

*In short: the pages of the Twitch connector, My Twitch channel, the YouTube connector and YouTube live actions show a state in three words (Configured, Degraded, Not configured), one summary line and a single "Edit" button. No more "Carried over", no instruction that is already done, no table of addresses to keep, no repeated state.*

### Améliorations

- **Connecteur Twitch 1.8.0.** Une carte « Application Twitch » : Configuré (« Client ID …a1b2 »), Dégradé (une ligne, depuis quand, et le bouton « Autoriser de nouveau ») ou Non configuré (le guide et l'adresse à copier, seulement tant que l'application n'est pas enregistrée). « Modifier » ouvre une fenêtre : une valeur déjà réglée s'affiche comme réglée (« Laisser vide pour garder l'actuel »), et « Oublier l'application reprise » est dans cette fenêtre. Disparus : l'état « Reprise », l'explication de l'adresse de retour, le tableau des adresses des chaînes, « Twitch répond normalement » (deux fois), « Cela se fait en 5 minutes ». Les comptes connectés sont une seule colonne avec « Déconnecter ».
- **Ma Chaîne Twitch 2.6.0.** Une carte « Connexion à Twitch » (compte, depuis quand, followers) et une carte « Mes directs » (depuis quand la mesure tourne, « Effacer les mesures » dans son menu). Disparus : le tableau « Reprise », les paragraphes d'explication, les phrases « rien à faire », la zone « Effacer les mesures » à trois éléments. Une chaîne reprise d'un autre module s'écrit « Chaîne etoile_nord ».
- **Connecteur YouTube 1.5.0.** Deux cartes : « Code d'accès YouTube » (une ligne : la limite du jour) et « Compte YouTube » (étapes seulement tant que l'ID client n'est pas enregistré). Le code d'accès, l'ID client et le code secret se saisissent dans des fenêtres « Modifier ».
- **Actions du live YouTube 1.3.0.** Deux cartes (lecture du chat, Home Assistant) au lieu de bandeaux ; « Tout reprendre » est dans la carte. Disparus : « Je lis le chat… », « Home Assistant est connecté… », « Ce qu'il faut savoir », la limite du jour en paragraphe, le rappel de rechargement.

### Pour les développeurs

- Bloc `connection` du cœur 0.36.0 : `minCore` 0.36.0 pour les quatre modules. Les réglages `appClientId`, `appSecret` (Twitch) et `apiKey`, `oauthClientId`, `oauthClientSecret` (YouTube) deviennent `legacySettings` ; `dataVersion` 2 et une migration les rangent dans le stockage (`twitchApp`, `credential`) ; le champ `carried` liste les valeurs reprises d'un autre module.
- Un test à trois états (`assertConnectionStates`) par module ; `tests/ergonomics-baseline.json` perd 80 lignes.

*(English)*

- **Twitch connector 1.8.0.** One "Twitch application" card: Configured ("Client ID …a1b2"), Degraded (one line, since when, and the "Authorize again" button) or Not configured (the guide and the address to copy, only until the application is registered). "Edit" opens a window: a value that is set shows as set ("Leave empty to keep the current one"), and "Forget the carried-over application" lives in that window. Gone: the "Carried over" state, the redirect address explanation, the table of channel addresses, "Twitch answers normally" (twice), "It takes 5 minutes". Connected accounts are one column with "Disconnect".
- **My Twitch channel 2.6.0.** A "Twitch connection" card (account, since when, followers) and a "My lives" card (since when it measures, "Erase the measurements" in its menu). Gone: the "Carried over" table, the explanation paragraphs, the "nothing to do" sentences, the three-part "Erase" area.
- **YouTube connector 1.5.0.** Two cards: "YouTube access code" (one line: the daily allowance) and "YouTube account" (steps only until the client ID is registered). The access code, the client ID and the secret are typed in "Edit" windows.
- **YouTube live actions 1.3.0.** Two cards (chat reading, Home Assistant) instead of banners; "Resume everything" is in the card. Gone: "I am reading the chat…", "Home Assistant is connected…", "What to know", the daily allowance paragraph, the reload reminder.
## 1.102.0 — 2026-11-18

*En bref : sept extensions (Jaquettes de jeux, Annonces Discord, Soutiens, Statut du live, Statistiques de la communauté, Raid Twitch, Agenda en ligne) n'affichent plus que ce qui sert. Les connexions montrent un seul état (Configuré, Dégradé ou Non configuré) avec un seul bouton « Modifier » ; plus de « Tout fonctionne », de rappels ni de consignes une fois la mise en place faite.*

*In short: seven extensions (Game covers, Discord announcements, Supporters, Live status, Community statistics, Twitch raid, Online calendar) now show only what is useful. Connections show one state (Configured, Degraded or Not configured) with a single "Modifier" button; no more "Everything works", reminders or instructions once the set-up is done.*

### Améliorations

- **Jaquettes de jeux** : une carte « Sources des jaquettes » remplace la bannière « Tout fonctionne », la ligne des sources, la date de la dernière jaquette et le tableau « Repris ». « Tester le code » passe dans le menu ⋯ de la carte ; le guide Rawg n'apparaît que sans source.
- **Annonces Discord** : une carte « Salon Discord » (Dégradé quand le dernier envoi a échoué) ; plus de phrase sur YouTube, ni de titre de journal vide.
- **Soutiens** : une carte de connexion par plateforme (Ko-fi reste « Non configuré » avec l'adresse à coller tant qu'aucune notification n'est arrivée) ; plus de bandeau « page publique éteinte » ni de phrases de réassurance.
- **Statut du live** : une carte par source (Twitch, YouTube), avec la raison et le lien pour corriger.
- **Agenda en ligne** : les étapes pour obtenir l'adresse ne s'affichent que tant qu'elle manque ; plus de liste d'erreurs fréquentes ; « Relire l'agenda » remplace « Tester l'adresse ».
- **Statistiques de la communauté** : plus d'introduction sur l'IA, de promesse « bientôt », de phrases répétées sur chaque carte ni de « rien à faire » ; le rappel d'un chiffre ancien mène au formulaire.
- **Raid Twitch** : une phrase d'introduction en haut, les étapes OBS repliées, plus de « Tout fonctionne » ni d'encadrés d'information.

### Pour les développeurs

- Jaquettes de jeux 1.5.0, Annonces Discord 1.4.0, Soutiens 1.3.0 et Statut du live 1.6.0 utilisent le bloc `connection` du cœur 0.36.0 (`minCore` 0.36.0, tests des trois états). Agenda en ligne 1.2.1 reste à `minCore` 0.2.5 (le Planning l'installe), Statistiques de la communauté 1.4.1 et Raid Twitch 2.6.2 : texte seulement.
- `tests/ergonomics-baseline.json` perd 66 lignes (758 → 692), `tests/banners-baseline.json` 9. Il reste 4 lignes R33b (réglages secrets du manifeste). Empreintes du dock de Raid Twitch (pages) et référence de Statistiques de la communauté réenregistrées.

*(English)*

- **Game covers**: a "Cover sources" card replaces the "Everything works" banner, the sources line, the last cover date and the "Taken over" table. "Test the code" moves to the card's ⋯ menu; the Rawg guide only shows when no source works.
- **Discord announcements**: a "Discord channel" card (Degraded when the last send failed); no more YouTube sentence or empty log title.
- **Supporters**: one connection card per platform (Ko-fi stays "Not configured" with the address to paste until a first notification arrives); no more "public page is off" banner or reassurance sentences.
- **Live status**: one card per source (Twitch, YouTube), with the reason and the link to fix it.
- **Online calendar**: the steps to get the address only show while it is missing; no more list of frequent errors; "Read the calendar again" replaces "Test the address".
- **Community statistics**: no more AI introduction, "coming soon" promise, sentences repeated on every card or "nothing to do"; the reminder of an old number leads to the form.
- **Twitch raid**: one introduction sentence at the top, OBS steps folded, no more "Everything works" or information boxes.

## 1.101.1 — 2026-11-18

*En bref : aucun changement visible dans vos pages. Le dépôt contrôle désormais sept nouvelles règles de clarté (états en mots simples, champs déjà remplis, formulations conditionnelles, phrases de remplissage), pour que les prochains nettoyages ne puissent que réduire les écarts connus.*

*In short: nothing changes on your pages. The repository now checks seven new clarity rules (plain-word states, already-filled fields, conditional wording, filler sentences), so the next cleanups can only reduce the known gaps.*

### Pour les développeurs

- Copie du kit du cœur 0.36.0 (`tests/helpers/ergonomics.mjs`, règles R33a à R33g) et de `docs/ERGONOMIE-ADMIN.md`. Aucune extension ne change : `dataVersion`, `minCore` et `apiVersion` ne bougent pas.
- `tests/ergonomics-baseline.json` passe en version 2 avec les 109 écarts R33 connus de 30 extensions : c'est la seule croissance autorisée, la base ne fait plus que rétrécir.
- `tests/helpers/ergonomicsPending.mjs` : 12 tests de pages ignorent R33a et R33d tant que leur extension n'est pas nettoyée.

*(English)*

- Copy of the core 0.36.0 kit (`tests/helpers/ergonomics.mjs`, rules R33a to R33g) and of `docs/ERGONOMIE-ADMIN.md`. No extension changes: `dataVersion`, `minCore` and `apiVersion` do not move.
- `tests/ergonomics-baseline.json` goes to version 2 with the 109 known R33 gaps of 30 extensions: the only allowed growth, the baseline only shrinks from now on.
- `tests/helpers/ergonomicsPending.mjs`: 12 page tests skip R33a and R33d until their extension is cleaned.

## 1.101.0 — 2026-11-18

*En bref : les pages des 20 extensions de réseaux et de statistiques (Instagram, GitHub, Discord, YouTube, Bluesky, Mastodon, Reddit et les autres) n'affichent plus que ce qui sert : plus d'aide qui répète le libellé, plus de tableau pour un seul chiffre, plus de « rien à faire ». Rien d'autre ne change.*

*In short: the pages of the 20 network and statistics extensions (Instagram, GitHub, Discord, YouTube, Bluesky, Mastodon, Reddit and the others) now show only what is useful: no more help that repeats the label, no table for a single figure, no "nothing to do". Nothing else changes.*

### Améliorations

- **Adresse du profil.** Bandcamp, Facebook, Instagram, Kick, Ko-fi, Patreon, Pinterest, Snapchat, SoundCloud, Steam, Telegram, Threads, TikTok, X, GitHub et Bluesky n'ajoutent plus « Collez le lien de votre page » sous le champ : l'exemple suffit. Mastodon et Reddit gardent seulement ce que le libellé ne dit pas (« Ou @nom@serveur », « Une communauté convient aussi »).
- **Discord** : le champ s'appelle « Votre lien d'invitation » ; l'invitation facultative devient « Invitation pour compter les membres », sans phrase conditionnelle.
- **Chiffres suivis** (Bluesky, GitHub, Mastodon, Reddit, Discord, chaîne YouTube) : une ligne par chiffre (« Followers GitHub : 1 234 ») au lieu d'un titre et d'un tableau à deux colonnes. Quand rien ne peut être lu, la raison n'est écrite qu'une fois (trois lignes identiques pour YouTube deviennent une).
- **Messages d'état** : « GitHub ne répond pas. », « GitHub limite les demandes anonymes. » : l'état, sans « rien à faire » ni « on réessaie automatiquement ». Les remarques « nombre approximatif » (Discord) et « YouTube arrondit le nombre de followers » passent dans l'info-bulle de « Suivre mes statistiques ».
- **Chaîne YouTube** : l'aide du code de la chaîne tient sur une ligne, avec l'exemple et l'endroit où le trouver.

### Pour les développeurs

- Correctif de texte seulement : `dataVersion`, `minCore` et `apiVersion` ne bougent pas. Version +0.0.1 pour chacune des 20 extensions.
- `scripts/social-networks.mjs` : l'aide du réglage du profil devient facultative (`help`), le libellé peut être propre à un réseau (`label`) ; `node scripts/gen-social.mjs` réécrit les 20 modules.
- Le panneau des chiffres est un bloc `markdown` (`stat_line`) : les clés `stats_title`, `col_stat`, `col_value`, `stats_note` disparaissent des 6 modules.
- `tests/ergonomics-baseline.json` perd 2 lignes (chaîne YouTube) ; la base des encadrés n'a aucune ligne pour ces modules. `docs/ERGONOMIE-ADMIN.md` reprend la règle R33 du cœur.

*(English)*

- **Profile address.** Bandcamp, Facebook, Instagram, Kick, Ko-fi, Patreon, Pinterest, Snapchat, SoundCloud, Steam, Telegram, Threads, TikTok, X, GitHub and Bluesky no longer add "Paste the link to your page" under the field: the example is enough. Mastodon and Reddit keep only what the label does not say ("Or @name@server", "A community works too").
- **Discord**: the field is called "Your invitation link"; the optional invitation becomes "Invitation used to count members", without a conditional sentence.
- **Tracked figures** (Bluesky, GitHub, Mastodon, Reddit, Discord, YouTube channel): one line per figure ("GitHub followers: 1,234") instead of a title and a two-column table. When nothing can be read, the reason is written once (three identical YouTube lines become one).
- **Status messages**: "GitHub is not answering.", "GitHub is limiting anonymous requests.": the state, without "nothing to do" or "we try again automatically". The notes "approximate number" (Discord) and "YouTube rounds the follower count" move into the tooltip of "Follow my statistics".
- **YouTube channel**: the help of the channel code fits on one line, with the example and where to find it.

## 1.100.1 — 2026-11-18

*En bref : les pages d'administration de 26 extensions n'affichent plus que ce qui sert : plus de phrases de réassurance, de conditions du type « si ce n'est pas déjà fait » ni de lignes en double. Rien d'autre ne change.*

*In short: the admin pages of 26 extensions now show only what is useful: no more reassurance sentences, no "if not already done" conditions and no duplicate lines. Nothing else changes.*

### Améliorations

- **Textes exacts, sans remplissage.** Participation, Calendrier manuel, Commandes, Formulaire de contact, Contacts, Cahier de contenu, Comptes à rebours, Jeu du jour, Annuaire, Événements, Questions fréquentes, Galeries, Suggestions de jeux, Boîte à idées, Mentions légales, Carte, Mascotte, Overlay labyrinthe, Partenaires, Planning, Liens de plateformes, Sondages, Story d'annonce, Témoignages, Mur des remerciements et Vidéothèque : chaque phrase affichée dit un état exact ou une action ; les « rien n'est perdu », « ce n'est pas grave », « tout seul » et les doublons sont retirés. Les avertissements qui évitent une perte restent.
- **Planning** dit d'où viennent les streams quand la liste est vide, sans question « c'est déjà fait ? ».
- **Avertissements au bon ton.** Les messages qui demandent une action (Contacts injoignable, maximum atteint, albums sans description…) sont des avertissements, et le rappel « idées à relire » de la Boîte à idées mène à la liste concernée.

### Pour les développeurs

- Correctif de texte seulement : `dataVersion`, `minCore` et `apiVersion` ne bougent pas. Version +0.0.1 pour chaque extension touchée.
- `tests/banners-baseline.json` passe de 70 à 51 entrées, `tests/ergonomics-baseline.json` de 705 à 651 écarts connus.
- Les tests de non-régression de `places` et de Planning comparent la structure des manifestes sans leurs textes.

*(English)*

- **Exact texts, no filler.** The extensions listed above show only an exact state or an action; reassurance, "that is fine", "by itself" and duplicate lines are gone. Warnings that prevent a loss stay.
- **Planning** says where streams come from when the list is empty, without the "already done?" question.
- **Warnings with the right tone.** Messages that ask for an action are warnings, and the "ideas to review" reminder of the Idea box links to the list.

## 1.100.0 — 2026-11-18

*En bref : sur un site en Curiosa 0.31.0 ou plus récent, presque toutes les extensions rangent maintenant leurs réglages par tâche : « Communauté », « Agenda », « En direct », « Réseaux », « OBS » et « Contenu ». Les entrées une à une (Planning, Contacts, Sondages, Discord, Instagram…) disparaissent du menu, remplacées par une page par tâche. Sur un cœur plus ancien, rien ne change.*

*In short: on a site with Curiosa 0.31.0 or later, nearly every extension now puts its settings by task: "Community", "Calendar", "Live", "Networks", "OBS" and "Content". The one-by-one entries (Schedule, Contacts, Polls, Discord, Instagram…) leave the menu, replaced by one page per task. On an older core, nothing changes.*

### Nouveautés

- **Communauté.** « Contacts » (avec le formulaire de contact), « Partenaires » (avec les sponsors), « Soutiens » (avec le mur des remerciements), « Témoignages », « Boîte à idées », « Jeux » (suggestions, jeu du jour, jaquettes) et « Commandes ».
- **Agenda.** « Planning » (créneaux, apparence, agendas en ligne, streams saisis à la main), « Événements », « Comptes à rebours », « Story d'annonce » et « Cahier de contenu ».
- **En direct.** « Participation » (sondages, salles et pseudos, tirage au sort) et « Passage en direct », qui réunit le statut du live et l'annonce Discord. Les actions du live YouTube rejoignent « Chat » et « Alertes ».
- **Réseaux.** « YouTube », « Discord » et « Autres comptes » (Instagram, TikTok, GitHub et les autres, plus les autres plateformes). Les chiffres suivis de chaque réseau, et les statistiques de la communauté, sont sur « Chiffres ».
- **OBS.** « Overlays tout prêts » : labyrinthe, sponsors et bandeau défilant.
- **Contenu.** « Questions fréquentes », « Galeries photos », « Vidéothèque », « Carte », « Annuaire » et « Kit presse ».
- **Rien ne bouge ailleurs.** Vos réglages, vos listes, les outils des assistants et les éléments d'overlay restent les mêmes. La page de chaque extension reste dans Extensions. Le Bandeau d'accueil et les Mentions légales gardent leur entrée tant que le cœur ne les montre pas sur ses propres pages.
- **Community.** "Contacts" (with the contact form), "Partners" (with the sponsors), "Supporters" (with the thank-you wall), "Reviews", "Idea box", "Games" (suggestions, daily game, covers) and "Commissions".
- **Calendar.** "Schedule" (slots, look, online calendars, hand-written streams), "Events", "Countdowns", "Announcement story" and "Content notebook".
- **Live.** "Audience games" (polls, rooms and nicknames, prize draw) and "Going live", which gathers the live status and the Discord announcement. The YouTube live actions join "Chat" and "Alerts".
- **Networks.** "YouTube", "Discord" and "Other accounts" (Instagram, TikTok, GitHub and the others, plus the other platforms). The figures followed on each network, and the community statistics, are on "Figures".
- **OBS.** "Ready-made overlays": maze, sponsors and ticker.
- **Content.** "FAQ", "Photo galleries", "Video library", "Map", "Directory" and "Press kit".
- **Nothing moves elsewhere.** Your settings, your lists, the assistants' tools and the overlay elements stay the same. Each extension's page stays in Extensions. The Home banner and the Legal pages keep their entry until the core shows them on its own pages.

### Pour les développeurs

- **Places.** 59 modules (new `places[]` with `fromTab`, minor version bump each, no `minCore` change, `adminMenu` / `menuGroup` untouched): a core older than 0.31.0 ignores the key and shows exactly the manifest of 1.99.0 (test from the real tag). Only Overlay alertes and the other Twitch extensions (1.96.0), Mascot, Twitch activity (bridge version) and the content-only modules (Blog, Pages, Links, Codes, Collection) declare nothing new.
- **Vocabulary.** `catalogue/places.json` is unchanged: the pages and tabs of 1.96.0 already covered every module.
- **Limits found.** Mascot has five tabs with their own blocks and the core allows 3 sections of one module per page: it keeps its own entry. A section on a page of the core (`site.home.banners` for Hero, `site.general.privacy` for Legal pages) is accepted but not shown by the core yet, so those two keep their entry.
- **Tests.** `tests/places.test.mjs`: the table of sections of every module, every module of `modules/` placed or listed with its reason, the real manifests of 1.95.1 and 1.99.0, the kits `places.valid` / `places.budget` / `compat.minCore`, and the sidebar of the four live sites (`tests/fixtures/places-menus.json`).

## 1.99.1 — 2026-11-18

*En bref : « Prochain stream » ne montre plus le stream en cours. Dès que l'heure de début est passée, ce stream n'est plus « le prochain » : c'est celui d'après.*

*In short: "Next stream" no longer shows the stream that is running. As soon as its start time has passed, that stream is no longer "the next one": the one after it is.*

### Corrections

- **Planning 2.8.1 : le prochain stream est toujours à venir.** L'élément d'overlay « Prochain stream », la carte « Prochain stream » de l'accueil et l'apparence « À la une + à suivre » (page et accueil) montraient le stream déjà commencé, avec « En cours ». Ils passent maintenant au suivant dès la minute du début. Le stream en cours reste dans les listes (« Prochains streams », semaine, « À suivre ») avec sa pastille « En cours ». Un stream sur toute la journée reste « le prochain » pendant sa journée. S'il n'y a rien d'autre à venir, l'élément d'overlay reste vide.
- **Planning 2.8.1: the next stream is always still to come.** The "Next stream" overlay element, the "Next stream" card on the home page and the "Spotlight + up next" look (page and home) showed the stream that had already started, marked "Happening now". They now move on to the following one the minute the start time passes. The stream under way stays in the lists ("Next streams", week, "Up next") with its "Happening now" mark. A whole-day stream stays "the next one" during its day. When nothing else is coming, the overlay element stays empty.

### Pour les développeurs

- `slots.mjs` : `notStarted(slot, now, tz)` et `nextSlot(slots, now, tz)`, la règle commune (début strictement après maintenant ; journée entière : pendant son jour dans le fuseau d'affichage). Le modèle des apparences donne `toCome` par créneau et `model.next` n'est jamais un stream commencé. Les autres lecteurs de `planning.slot` suivaient déjà cette règle (bot Twitch, Story d'annonce).
- `slots.mjs`: `notStarted(slot, now, tz)` and `nextSlot(slots, now, tz)`, the shared rule (start strictly after now; whole day: during its own day in the display zone). The appearance model gives `toCome` per slot and `model.next` is never a stream that has started. The other readers of `planning.slot` already followed this rule (Twitch bot, announcement story). The `planning_upcoming` tool still lists streams under way (its answer is unchanged).
- Tests : `tests/planning-next.test.mjs` (début -1 min, +1 min, +29 min, +31 min, minuit, changements d'heure, journée entière, sans heure de fin).

## 1.99.0 — 2026-11-18

*En bref : fini les bandeaux et phrases de réassurance qui ne demandent rien. « Oublier l'application reprise » n'est plus un gros bouton.*

*In short: no more banners and reassuring sentences that ask for nothing. "Forget the carried-over application" is no longer a big button.*

### Nouveautés

- **Connecteur Twitch 1.7.1 : l'application reprise tient en un mot.** Le bandeau violet est remplacé par « Reprise » (le détail est dans l'info-bulle). « Oublier l'application reprise » passe dans un menu discret et demande confirmation en disant ce qui sera perdu.
- **Même ménage ailleurs.** Ma chaîne Twitch (chaîne reprise, déconnexion), Jaquettes (code repris), Alertes (vider la file), Maison connectée et Live YouTube (vider le journal), Compte à rebours (supprimer les masqués) : ces actions rares ne sont plus de gros boutons et confirment ce qui sera perdu.
- **Moins de phrases inutiles.** « Rien à faire », « rien n'est perdu », « gardé en sécurité » et quelques explications en fin de bandeau ont disparu.
- **The connector's carried-over application is one word.** The purple banner is replaced by "Carried over" (details in a tooltip). "Forget the carried-over application" moves to a discreet menu and asks for confirmation, saying what will be lost.
- **Same tidy-up elsewhere.** My Twitch channel (carried-over channel, disconnect), Game covers (picked-up code), Alerts (empty the queue), Home Assistant and YouTube live (clear the log), Countdown (delete hidden events): these rare actions are no longer big buttons and confirm what will be lost.
- **Fewer useless sentences.** "Nothing to do", "nothing is lost", "kept safe" and a few explanations at the end of banners are gone.

### Pour les développeurs

- Nouveau contrôle R32 : une bannière « info » ou « succès » sans lien échoue au test, sauf si elle est dans `tests/banners-baseline.json` (la liste ne fait que rétrécir).
- Exports morts retirés ; versions corrigées en patch pour les 20 modules touchés.
- New R32 check: an info or success banner without a link fails the test unless it is in `tests/banners-baseline.json` (the list only shrinks). Dead exports removed; patch versions for the 20 touched modules.

## 1.98.0 — 2026-11-18

*En bref : dans « Objectifs du live », vous choisissez maintenant combien de temps ajoute un sub de palier 1, 2 ou 3 dans le subathon.*

*In short: in "Live goals", you now choose how much time a tier 1, 2 or 3 sub adds to the subathon.*

### Nouveautés

- **Objectifs du live 1.1.0 : le temps d'un sub selon son palier se règle.** Trois nouveaux réglages, repliés dans l'onglet « Subathon » sous « Plus d'options » : un sub de palier 1, 2 ou 3 compte pour autant de subs (de 0 à 20). Par défaut 1, 2 et 5 : rien ne change pour vous tant que vous n'y touchez pas. Les subs offerts sont toujours comptés une seule fois.
- **Live goals 1.1.0: the time of a sub by tier is now a setting.** Three new settings, folded in the "Subathon" tab under "More options": a tier 1, 2 or 3 sub counts as that many subs (0 to 20). The defaults are 1, 2 and 5, so nothing changes until you touch them. Gifted subs are still counted once.

## 1.97.0 — 2026-11-18

*En bref : nouvelle extension « Objectifs du live » : une barre d'objectif et un subathon dont le temps grandit à chaque sub, bits ou follow. Overlay alertes 1.20.0 ajoute le train de la hype et le compteur du live animés. Il faut Curiosa 0.30.0 pour les éléments animés.*

*In short: new extension "Live goals": a goal bar and a subathon whose time grows with each sub, bits or follow. Alerts overlay 1.20.0 adds an animated hype train and live counter. The animated elements need Curiosa 0.30.0.*

### Nouveautés

- **Objectifs du live 1.0.0.** Deux éléments pour vos pages d'overlay. La barre d'objectif compte vos followers, vos abonnements payants ou un nombre que vous tenez à la main. Le subathon est un compte à rebours : chaque sub, bits ou follow ajoute du temps, selon vos règles, et « +5:00 » s'écrit à l'écran.
- **Le chemin court.** Dans « En direct › Objectifs » : onglet « Objectif » (ce qui compte, l'objectif), onglet « Subathon » (le début, la durée de départ). Le reste est replié : temps par sub, par 100 bits, par follow, durée maximale.
- **Sans Twitch, ça marche aussi.** Réglez la valeur et le temps à la main. Avec Overlay alertes, chaque événement fait bouger la barre en 2 à 4 secondes. Avec Ma chaîne Twitch, la barre part du vrai nombre.
- **Rien n'est compté deux fois**, même avec deux pages d'overlay ouvertes ou après un rechargement. Une nouvelle lecture du vrai nombre recale la barre en douceur, sans fête. Un test ne compte jamais.
- **Overlay alertes 1.20.0 : train de la hype et compteur du live.** Le train montre son niveau, sa progression et son temps restant, et se cache sans train. Le compteur montre les subs, bits ou follows depuis le début du live.
- **L'allure suit le skin de la page d'overlay.** Tous les skins marchent ; ceux qui ont une recette d'animation (vitrail, néon) seront plus riches une fois publiés.
- **Live goals 1.0.0.** Two elements for your overlay pages. The goal bar counts your followers, your paid subs, or a number you keep by hand. The subathon is a countdown: each sub, bits or follow adds time, by your rules, and "+5:00" is written on screen.
- **The short path.** In "Live › Goals": tab "Goal" (what counts, the target), tab "Subathon" (the start, the starting length). The rest is folded: time per sub, per 100 bits, per follow, longest length.
- **It works without Twitch too.** Set the value and the time by hand. With Alerts overlay, each event moves the bar within 2 to 4 seconds. With My Twitch channel, the bar starts from the real number.
- **Nothing is counted twice**, even with two overlay pages open or after a reload. A new reading of the real number puts the bar right smoothly, with no celebration. A test never counts.
- **Alerts overlay 1.20.0: hype train and live counter.** The train shows its level, its progress and its time left, and hides when no train is on. The counter shows subs, bits or follows since the live started.
- **The look follows the overlay page's skin.** Every skin works; skins with an animation recipe (stained glass, neon) will look richer once published.

### Corrections

- **Train de la hype : la progression dans un niveau et le compte à rebours de Twitch sont gardés.** Avant, seul un nouveau niveau était retenu et l'heure de fin était perdue. Le journal garde toujours une ligne par nouveau niveau : sa taille ne change pas.
- **Fin d'abonnement.** Overlay alertes écoute la fin d'un abonnement (même autorisation que les subs). Aucune alerte n'est montrée ; un objectif d'abonnements payants peut baisser. Twitch n'envoie rien quand quelqu'un ne suit plus la chaîne.
- **Hype train: the progress inside a level and Twitch's countdown are kept.** Before, only a new level was kept and the end time was lost. The journal still gets one line per new level: its size does not change.
- **End of a subscription.** Alerts overlay listens to the end of a subscription (same permission as subs). No alert is shown; a paid subs goal can go down. Twitch sends nothing when someone unfollows.

### Pour les développeurs

- **`stream-goals`** : `minCore` 0.30.0, besoins facultatifs `alerts.queue` et `twitch.live` (bloc `suggestInstall`), sujets `twitch.event` et `social.stat` consommés. Règle anti double comptage (README) : référence `social.stat` + lignes du registre après son `asOf`, uniques par id de message puis par personne. Subathon replié depuis le registre (paliers ×1/×2/×5, plafond, pause, corrections). Outils `goal_get`, `subathon_get` (lecture) ; `goal_set`, `goal_test`, `subathon_add_time`, `subathon_pause` éteints par défaut. Emplacements `live.goals.goal` et `live.goals.subathon` (`places[].fromTab`), onglets du vocabulaire ajoutés.
- **Overlay alertes 1.20.0** : `expiresAt` dans l'événement normalisé, la ligne du journal et le sujet ; état vivant `hype` dans l'état d'écoute ; `channel.subscription.end` v1 avec l'interrupteur « sub », type `sub_end` (aucune alerte, Test de « sub » inchangé) ; éléments `hype-train` (`levels`) et `session-counter` (`counter`), routes `gauge/:slug` et `gauge-state/:slug`.
- **Tests** : `tests/stream-goals.test.mjs`, `tests/alerts-gauges.test.mjs` (images par le moteur du cœur, rafales, recalage, reprise sans rejeu, deux pages, ancien format du train). `docs/TOPICS.md` à jour. Entrée de vitrine `showcase/modules/stream-goals/`.

## 1.96.0 — 2026-11-18

*En bref : sur un site en Curiosa 0.31.0, les extensions Twitch rangent leurs réglages par tâche : « En direct › Alertes », « Récompenses », « Chat », « Raid », et « Réseaux › Twitch ». Leurs entrées « Réseaux › Twitch » disparaissent du menu. Sur un cœur plus ancien, rien ne change.*

*In short: on a site with Curiosa 0.31.0, the Twitch extensions put their settings by task: "Live › Alerts", "Rewards", "Chat", "Raid", and "Networks › Twitch". Their "Networks › Twitch" entries leave the menu. On an older core, nothing changes.*

### Nouveautés

- **Une page par tâche.** Overlay alertes 1.19.0 va dans « En direct › Alertes » (Événements, Règles, Voix). Sa médiathèque va dans « En direct › Chat › Médias », à côté des commandes qui l'utilisent.
- **Une seule page « Récompenses ».** Les réactions à l'écran d'Overlay alertes et les réponses du Bot Twitch 1.23.0 sont sur la même page. Home Assistant 1.3.0 en devient l'onglet « Maison connectée ».
- **Chat et Raid.** Les commandes et les timers du Bot Twitch sont dans « En direct › Chat ». Raid Twitch 2.6.0 a sa page « En direct › Raid » (Ma liste, Sélection du moment).
- **Réseaux › Twitch.** Connecteur Twitch 1.7.0 et Chaîne Twitch 2.5.0 partagent la page « Twitch ». Les chiffres suivis de la chaîne vont dans « Réseaux › Chiffres ».
- **Rien ne bouge ailleurs.** Vos réglages, vos listes, les outils des assistants et les éléments d'overlay restent les mêmes. La page de chaque extension reste dans Extensions.
- **One page per task.** Alerts overlay 1.19.0 goes to "Live › Alerts" (Events, Rules, Voice). Its media library goes to "Live › Chat › Media", next to the commands that use it.
- **One "Rewards" page.** The on-screen reactions of Alerts overlay and the answers of Twitch bot 1.23.0 are on the same page. Home Assistant 1.3.0 becomes its "Smart home" tab.
- **Chat and Raid.** The commands and timers of Twitch bot are in "Live › Chat". Twitch raid 2.6.0 has its page "Live › Raid" (My list, Featured).
- **Networks › Twitch.** Twitch connector 1.7.0 and Twitch channel 2.5.0 share the "Twitch" page. The figures followed on the channel go to "Networks › Figures".
- **Nothing moves elsewhere.** Your settings, your lists, the assistants' tools and the overlay elements stay the same. Each extension's page stays in Extensions.

### Pour les développeurs

- **`catalogue/places.json`** : le vocabulaire des emplacements (6 groupes ouverts, 32 pages, onglets, titres EN+FR, phrase d'intro R1), lu par le cœur 0.31.0 avec le catalogue ; avec les pages du cœur : 9 groupes, 33 pages. `catalogue/index.json` donne à chaque module ses pages (`places`, via `placesOf` de `scripts/rules.mjs`).
- **Double mode** : les six modules utilisent seulement `places[].fromTab` (jamais `tabs[].place`), gardent `adminMenu` et leur `minCore` ; un cœur plus ancien voit exactement le manifeste de la 1.95.1 (test).
- **Limite du cœur** : 3 sections d'un module par page. Overlay alertes en a 3 sur « Alertes » ; ses réglages d'apparence sont dans la section « Événements Twitch » et la médiathèque dans « Chat ». L'onglet « Apparence » reste au vocabulaire pour plus tard.
- **Tests** : `tests/places.test.mjs` (vocabulaire, `places.known`, double mode depuis les manifestes réels de la 1.95.1, kit `places.valid` / `places.budget` / `compat.minCore`, menus des quatre sites réels). `docs/ERGONOMIE-ADMIN.md` reprend la ligne « page d'emplacement » du cœur.

## 1.95.1 — 2026-11-18

*En bref : Overlay alertes 1.18.1 reprend enfin l'ancien journal d'Activité Twitch. La 1.18.0 avait repris l'état et les réglages, mais aucune ligne du journal. Gardez Activité Twitch installée jusqu'à la mise à jour.*

*In short: Alerts overlay 1.18.1 finally takes over the old journal of Twitch activity. 1.18.0 took over the state and the settings, but no journal line. Keep Twitch activity installed until the update.*

### Corrections

- **Le journal repris.** La 1.18.0 refusait les vrais identifiants des messages Twitch : le journal de la reprise affichait « 0 lignes ». La 1.18.1 copie l'ancien journal une seule fois, sans rien refaire d'autre.
- **Rien en double, rien à l'écran.** Les lignes reçues depuis la reprise restent, en tête du journal. Les anciennes lignes ne s'affichent pas en alerte.
- **Avant de retirer Activité Twitch.** Attendez que le journal du site dise « Activité Twitch reprise : N lignes du journal » avec N plus grand que 0.
- **The journal taken over.** 1.18.0 refused the real ids of Twitch messages: the log of the takeover said "0 lines". 1.18.1 copies the old journal once, and redoes nothing else.
- **Nothing twice, nothing on screen.** The lines received since the takeover stay, at the top of the journal. The old lines do not show as alerts.
- **Before removing Twitch activity.** Wait until the site log says "Twitch activity taken over: N journal lines" with N greater than 0.

### Pour les développeurs

- **Alerts overlay 1.18.1** : `importLine` accepte les identifiants base64 de Twitch (`=`, `+`, `/`, `-`, `_`) et laisse de côté les lignes de test et de rejeu ; une reprise de la 1.18.0 (document `handover` sans `importVersion`) relance seulement `export`, une fois, tant qu'Activité Twitch est installée, puis écrit `importVersion: 2` ; les lignes reçues depuis sont réécrites après les lignes copiées (le journal reste du plus récent au plus ancien). Tests avec des identifiants au format réel et le cas « reprise faite à 0 ligne, puis nouvelle copie ».

## 1.95.0 — 2026-11-17

*En bref : Activité Twitch fait maintenant partie d'Overlay alertes : une seule extension pour vos événements Twitch et leurs alertes. Overlay alertes 1.18.0 reprend tout seul le journal, les interrupteurs, les options et l'adresse du dock d'Activité Twitch 1.13.0. Sans Twitch, Overlay alertes ne montre plus rien de Twitch.*

*In short: Twitch activity is now part of Alerts overlay: one extension for your Twitch events and their alerts. Alerts overlay 1.18.0 takes over the journal, the switches, the options and the dock address of Twitch activity 1.13.0 by itself. Without Twitch, Alerts overlay shows nothing about Twitch any more.*

### Nouveautés

- **Une seule extension.** Le journal, l'état de l'écoute et le dock OBS sont dans le premier onglet d'Overlay alertes. Les types d'événements et leurs réactions sont dans l'onglet « Événements Twitch ».
- **Un seul tableau des types.** Chaque type a deux interrupteurs : « Réception » (votre site écoute Twitch) et « Affiché » (l'alerte à l'écran). La fenêtre « Réaction » reste la même.
- **La reprise est automatique.** Mettez d'abord Activité Twitch en 1.13.0, puis Overlay alertes en 1.18.0. En une minute, tout est repris et l'écoute continue sans rien perdre.
- **Sans Twitch, rien de Twitch.** Sur un site sans Twitch, Overlay alertes n'a plus d'onglet Twitch, Récompenses ou Voix. Rien de Twitch n'est installé avec lui.
- **One extension.** The journal, the state of the listening and the OBS dock are in the first tab of Alerts overlay. The event types and their reactions are in the "Twitch events" tab.
- **One table of types.** Each type has two switches: "Received" (your site listens to Twitch) and "Shown" (the alert on screen). The "Reaction" window stays the same.
- **The takeover is automatic.** First update Twitch activity to 1.13.0, then Alerts overlay to 1.18.0. Within a minute everything is taken over and the listening goes on without losing anything.
- **Without Twitch, nothing about Twitch.** On a site without Twitch, Alerts overlay no longer has a Twitch, Rewards or Voice tab. Nothing Twitch is installed with it.

### Ce que vous refaites

- **Le dock OBS change d'adresse.** Copiez la nouvelle adresse depuis le premier onglet d'Overlay alertes et collez-la dans OBS. La clé ne change pas ; l'ancienne adresse mène à la nouvelle tant qu'Activité Twitch est installée.
- **Les outils de l'assistant IA.** Les quatre outils du journal Twitch s'appellent maintenant `alerts-overlay__twitch_events_…`. Cochez-les à nouveau pour l'accès qui les avait.
- **Retirer Activité Twitch.** Une fois la reprise faite, sa page le dit. Retirez-la depuis son onglet Général.
- **The OBS dock changes address.** Copy the new address from the first tab of Alerts overlay and paste it in OBS. The key does not change; the old address leads to the new one while Twitch activity is installed.
- **The AI assistant tools.** The four tools of the Twitch journal are now named `alerts-overlay__twitch_events_…`. Tick them again for the access that had them.
- **Remove Twitch activity.** Once the takeover is done, its page says so. Remove it from its General tab.

### Pour les développeurs

- **Alerts overlay 1.18.0** (core 0.15.0) : le code de Twitch activity vit dans `modules/alerts-overlay/twitch/` (une seule copie écoute, la première ; modes `on`, `waiting`, `guest`, `off` dans `twitch/home.mjs`). Le protocole entre les deux modules disparaît : plus de service `alerts.reaction` ni `alerts.reaction.editor`, plus d'`editorOf` ; les mêmes méthodes sont appelées directement (`twitch/reaction.mjs`). Toujours offerts : `alerts.show` v3, `alerts.queue` v2, `twitch.journal` v1, le sujet `twitch.event` ; tous les besoins Twitch sont facultatifs. Données version 2 : les quatre options Twitch (`twitchSounds`, `twitchText`, `ignoreNames`, `groupSeconds`) passent des réglages au stockage (`legacySettings`, `options.mjs`).
- **Twitch activity 1.13.0** (pont) : service `twitch.events.handover` (`release`, `export`, `flag`) ; une fois repris, plus de tâche, webhook 410, sujet vide, page « déplacé », dock redirigé vers celui de l'overlay. Ses outils MCP et ses services `twitch.journal` et `alerts.reaction.editor` passent à l'overlay.
- **Tests** : `alerts-twitch-merge` rejoue la mise à jour depuis le vrai code de v1.94.0 (les deux modules, remplis), vérifie la reprise, les réactions et alertes identiques, le site sans Twitch, une seconde copie, les contrats publics (outils, services). Les tests de Twitch activity visent maintenant `alerts-overlay/twitch/`.

## 1.94.0 — 2026-11-17

*En bref : Mastodon 1.2.2 vérifie mieux l'adresse du serveur avant de lui demander vos chiffres. Rien à régler.*

*In short: Mastodon 1.2.2 checks the server address better before asking it for your numbers. Nothing to set.*

### Corrections

- **Mastodon : adresse du serveur mieux vérifiée.** Avant chaque demande, le site vérifie où mène le nom du serveur, à chaque étape. S'il mène à un réseau privé, le site ne le contacte pas et le dit dans l'onglet Statistiques.
- **Mastodon: server address checked better.** Before each request, the site checks where the server name leads, at every step. If it leads to a private network, the site does not contact it and says so in the Statistics tab.

### Pour les développeurs

- **Mastodon 1.2.2** : chaque étape (première demande et chaque redirection) résout le nom du serveur et refuse toute adresse non publique (privée, boucle locale, lien local, CGNAT, multicast, IPv6 locale, IPv4 encapsulée). Tests avec un faux résolveur (`tests/helpers/fakeResolver.mjs`).
- **CI** : le jeton du workflow de tests est en lecture seule (`permissions: contents: read`), et le cœur testé reconstruit son pilote SQLite (`npm rebuild better-sqlite3`, nécessaire dès le cœur 0.29.0, sans effet avant).

## 1.93.0 — 2026-11-16

*En bref : une réaction différente pour chaque récompense de points de chaîne, dans le nouvel onglet « Récompenses » d'Activité Twitch. Une nouvelle récompense peut se créer d'ici avec le Bot Twitch. Activité Twitch 1.12.0, Overlay alertes 1.17.0, Bot Twitch 1.22.0, Connecteur Twitch 1.6.0. Les réactions déjà réglées ne changent pas.*

*In short: a different reaction for each channel point reward, in the new "Rewards" tab of Twitch activity. A new reward can be created from there with the Twitch bot. Twitch activity 1.12.0, Alerts overlay 1.17.0, Twitch bot 1.22.0, Twitch connector 1.6.0. The reactions already set do not change.*

### Nouveautés

- **Une réaction par récompense.** L'onglet « Récompenses » liste vos récompenses de points de chaîne. Chacune peut avoir ses images, GIF, vidéos, sa phrase et son texte placé.
- **Toutes les autres récompenses.** La première ligne garde la réaction actuelle. Elle sert pour chaque récompense qui n'a pas la sienne.
- **Un interrupteur par récompense.** Il allume ou éteint l'alerte de cette récompense seulement.
- **Ajouter une récompense.** Un nom et un coût suffisent : le Bot Twitch la crée sur Twitch, puis la fenêtre de sa réaction s'ouvre.
- **Supprimée sur Twitch.** Une récompense supprimée sur Twitch garde sa ligne tant qu'elle a une réaction. Vous pouvez retirer cette réaction.
- **L'aperçu.** Avec le cœur 0.27.0, la fenêtre d'une réaction montre l'aperçu de l'alerte. Il suit la phrase pendant que vous l'écrivez.
- **One reaction per reward.** The "Rewards" tab lists your channel point rewards. Each one can have its pictures, GIFs, videos, sentence and placed text.
- **All other rewards.** The first line keeps the current reaction. It is used by every reward that has none of its own.
- **One switch per reward.** It turns the alert of that reward only on or off.
- **Add a reward.** A name and a cost are enough: the Twitch bot creates it on Twitch, then the window of its reaction opens.
- **Deleted on Twitch.** A reward deleted on Twitch keeps its line while it has a reaction. You can remove that reaction.
- **The preview.** With core 0.27.0, the window of a reaction shows the alert preview. It follows the sentence as you write it.

### Ce qui ne change pas

- **Vos réactions actuelles.** La réaction des points de chaîne devient « Toutes les autres récompenses », à l'identique.
- **Sans le Bot Twitch.** L'onglet marche ; seule la création d'une récompense demande le bot, et la page le dit en une ligne.
- **Your current reactions.** The channel points reaction becomes "All other rewards", unchanged.
- **Without the Twitch bot.** The tab works; only creating a reward needs the bot, and the page says so in one line.

### Pour votre assistant IA

- **Une récompense précise.** `reaction_get`, `reaction_set` et `reaction_test` prennent `reward` (son identifiant ou son titre exact) avec le type `redeem`. Les outils `composition_*` aussi, et `composition_places` liste les récompenses.
- **La liste des récompenses.** Le nouvel outil de lecture `twitch_events_rewards` d'Activité Twitch donne chaque récompense et sa réaction. Les outils d'écriture restent désactivés tant que vous ne les cochez pas.
- **One precise reward.** `reaction_get`, `reaction_set` and `reaction_test` take `reward` (its id or exact title) with the type `redeem`. So do the `composition_*` tools, and `composition_places` lists the rewards.
- **The list of rewards.** Twitch activity's new read tool `twitch_events_rewards` gives each reward and its reaction. The writing tools stay off until you tick them.

### Pour les développeurs

- Overlay alertes 1.17.0 : service `alerts.reaction` version 3 (`rewards`, `forget`, `reward` dans `get`/`set`/`test`, `patch.on`), collection `rewardReactions`, lieux `event:redeem:<id>`, champ `rewardId` du sujet `twitch.event`.
- Activité Twitch 1.12.0 : onglet `rewards`, `rewardId` dans le journal et le sujet, besoin facultatif `twitch.rewards`, option `phraseField` de la galerie. Bot Twitch 1.22.0 : service `twitch.rewards` (`status`, `create` en `callerRights`), action `alerte:seule` (file d'attente sautée), événement de journal `reward.created`. Connecteur Twitch 1.6.0 : lecture des récompenses avec « read » ou « manage ». Tests : `reward-reactions`.

## 1.92.0 — 2026-11-16

*En bref : « Placer le texte » arrive dans les commandes et les mots du Bot Twitch qui montrent une image ou une vidéo. Le texte peut reprendre le pseudo de la personne qui tape la commande. Bot Twitch 1.21.0, Overlay alertes 1.16.0. Rien ne change sans l'Overlay alertes.*

*In short: "Place the text" comes to the Twitch bot's commands and words that show a picture or a video. The text can use the name of the person who typed the command. Twitch bot 1.21.0, Alerts overlay 1.16.0. Nothing changes without the Alerts overlay.*

### Nouveautés

- **Le texte sur ce qu'une commande montre.** Dans la fenêtre d'une commande ou d'un mot, chaque image ou vidéo a « Placer le texte », comme dans les réactions.
- **Les valeurs du bot.** Le texte peut reprendre le pseudo, la cible (le premier mot après la commande) ou tous les mots après la commande.
- **L'assistant aussi.** Votre assistant IA voit ces commandes et peut y placer le texte, avec les mêmes droits que pour les réactions.
- **Text on what a command shows.** In the window of a command or a word, each picture or video has "Place the text", as in reactions.
- **The bot's values.** The text can use the name, the target (the first word after the command) or every word after the command.
- **The assistant too.** Your AI assistant sees these commands and can place text on them, with the same rights as for reactions.

### Ce qui ne change pas

- **Sans l'Overlay alertes, rien ne change.** La commande répond dans le chat comme avant ; une commande sans texte placé montre son image seule.
- **Without the Alerts overlay, nothing changes.** The command answers in the chat as before; a command without placed text shows its picture alone.

### Pour les développeurs

- Overlay alertes 1.16.0 : service `alerts.show` version 3 (`compositions`, `place`, `forget` ; `show` reçoit `place`, `vars`, `text`), lieux `show:<instance>:<type>:<id>` dans la collection `composePlaces`, outils `composition_*` sur ces lieux.
- Bot Twitch 1.21.0 : option `compose` de la galerie (valeurs `user`, `target`, `args`), vérification avant l'enregistrement, `forget` à la suppression, `screenPlace` dans `bot_commands_list`. Tests : `bot-compose`.

## 1.91.0 — 2026-11-16

*En bref : votre assistant IA peut placer le texte sur les images et les vidéos de vos alertes, en regardant une image du résultat. Vous affinez ensuite dans l'éditeur. Overlay alertes 1.15.0. Demande le cœur 0.25.0 ; les droits d'écriture restent désactivés tant que vous ne les cochez pas.*

*In short: your AI assistant can place the text on the pictures and videos of your alerts, while looking at a picture of the result. You then fine-tune in the editor. Alerts overlay 1.15.0. Needs core 0.25.0; the writing rights stay off until you tick them.*

### Nouveautés

- **L'assistant place le texte.** Il lit les fichiers de chaque réaction, propose un placement, et le vérifie avant d'enregistrer.
- **Il regarde le résultat.** Le site lui dessine une image approchée de l'alerte. Il peut aussi ouvrir une page exacte dans son propre navigateur.
- **Vous gardez la main.** Enregistrer, copier un placement ou le retirer sont des droits à cocher dans Assistants IA. Retirer n'est jamais accordé par défaut.
- **The assistant places the text.** It reads the files of each reaction, proposes a placement and checks it before saving.
- **It looks at the result.** The site draws it an approximate picture of the alert. It can also open an exact page in its own browser.
- **You stay in control.** Saving, copying a placement or removing it are rights to tick in AI assistants. Removing is never granted by default.

### Pour les développeurs

- Overlay alertes 1.15.0 : outils MCP `composition_places`, `composition_get`, `composition_set` (désactivé par défaut, `dryRun`, JSON en texte, toutes les erreurs en clair), `composition_preview` (image, 20 par minute), `composition_render_kit`, `composition_copy` (désactivé par défaut), `composition_remove` (destructif). Descriptions EN et FR. Tests : `alerts-overlay-compose-mcp` (vrais fichiers, image décodée).

## 1.90.0 — 2026-11-16

*En bref : « Placer le texte » marche aussi sur les vidéos d'une réaction. L'alerte dure le temps de la vidéo, ou la durée choisie. Overlay alertes 1.14.0, Activité Twitch 1.11.0. Demande le cœur 0.21.0 pour les vidéos ; sans lui, rien ne change.*

*In short: "Place the text" now works on the videos of a reaction too. The alert lasts as long as the video, or the length you choose. Alerts overlay 1.14.0, Twitch activity 1.11.0. Videos need core 0.21.0; without it, nothing changes.*

### Nouveautés

- **Le texte sur une vidéo.** Dans la fenêtre d'une réaction, chaque vidéo a maintenant « Placer le texte », comme les images. « Lire » joue l'alerte dans l'éditeur.
- **La durée de l'alerte.** Une alerte avec une vidéo placée dure le temps de la vidéo. Vous pouvez aussi choisir une durée, de 2 à 60 secondes.
- **Le son.** L'interrupteur « Son des vidéos » de la réaction fait toujours entendre la vidéo. L'éditeur a aussi son propre réglage.
- **Plus fluide dans OBS.** La vidéo de l'alerte suivante se charge pendant l'alerte en cours. Une seule vidéo joue à la fois.
- **Text on a video.** In the window of a reaction, each video now has "Place the text", like the pictures. "Play" plays the alert in the editor.
- **The length of the alert.** An alert with a placed video lasts as long as the video. You can also choose a length, from 2 to 60 seconds.
- **Sound.** The "Sound of the videos" switch of the reaction still makes the video heard. The editor also has its own setting.
- **Smoother in OBS.** The video of the next alert loads during the current alert. Only one video plays at a time.

### Ce qui ne change pas

- **Vos vidéos restent telles quelles.** Une vidéo sans texte placé s'affiche seule, comme avant.
- **Your videos stay as they are.** A video without a placed text shows alone, as before.

### Pour les développeurs

- Overlay alertes 1.14.0 : `alerts.reaction.get` ajoute `composeVideo: true` quand le cœur a la fonction `video` (`ctx.overlay.features`) ; une alerte composée prend la durée de sa composition (plus longue seulement pour la voix) ; « Son des vidéos » allume le son de la composition ; la page charge d'avance l'arrière-plan de l'alerte suivante (`CuriosaCompose.preload`), seulement quand elle porte des compositions.
- Activité Twitch 1.11.0 : option `video: true` du champ `gallery` quand l'overlay dit `composeVideo`. Tests : `alerts-overlay-compose-video`.

## 1.89.0 — 2026-11-16

*En bref : la réaction d'un événement Twitch se règle à un seul endroit, la fenêtre « Réaction » d'Activité Twitch. L'onglet « Événements Twitch » d'Overlay alertes devient un résumé avec « Régler dans Activité Twitch → ». Statut du live passe dans Réseaux, au-dessus de Twitch et YouTube. Overlay alertes 1.13.0, Activité Twitch 1.10.0, Statut du live 1.4.7. Rien à régler.*

*In short: the reaction of a Twitch event is set in one place, the "Reaction" window of Twitch activity. The "Twitch events" tab of the Alerts overlay becomes a summary with "Set in Twitch activity →". Live status moves to Networks, above Twitch and YouTube. Alerts overlay 1.13.0, Twitch activity 1.10.0, Live status 1.4.7. Nothing to set up.*

### Nouveautés

- **Un seul endroit par événement.** La fenêtre « Réaction » d'Activité Twitch règle aussi le minimum, l'arrivée à l'écran, la lecture à voix haute et le texte du public, sous « Plus d'options ».
- **Un résumé dans Overlay alertes.** Avec Activité Twitch, l'onglet « Événements Twitch » montre pour chaque type ce qui s'affiche, et son interrupteur. Le bouton « Régler dans Activité Twitch → » ouvre la bonne fenêtre.
- **Statut du live dans Réseaux.** Il montre vos directs Twitch et YouTube : il est maintenant juste sous Réseaux, et le groupe Twitch ne contient que des modules Twitch.
- **One place per event.** The "Reaction" window of Twitch activity also sets the minimum, how the alert enters, what is read aloud and the viewer text, under "More options".
- **A summary in the Alerts overlay.** With Twitch activity, the "Twitch events" tab shows what each type displays, and its switch. The "Set in Twitch activity →" button opens the right window.
- **Live status in Networks.** It shows your Twitch and YouTube lives: it now sits right under Networks, and the Twitch group holds only Twitch modules.

### Ce qui ne change pas

- **Vos réglages restent où ils sont.** Overlay alertes garde les réactions, ses fichiers et sa file. Sans Activité Twitch, par exemple avec des alertes envoyées par un autre outil, l'onglet « Événements Twitch » garde sa fenêtre complète.
- **Your settings stay where they are.** The Alerts overlay keeps the reactions, its files and its queue. Without Twitch activity, for example with alerts sent by another tool, the "Twitch events" tab keeps its full window.

### Pour les développeurs

- Overlay alertes 1.13.0 : `alerts.reaction` version 2 (additive : `get` donne `min`, `anim`, `tts`, `viewer`, `viewerMax` et leurs choix ; `set` et `test` les acceptent ; un appelant version 1 n'en change aucun). Besoin facultatif `alerts.reaction.editor` : le résumé n'apparaît que si `providers` liste un éditeur actif ET que sa méthode `editor({ instance })` dit écrire dans cette copie ; sinon l'éditeur complet reste.
- Activité Twitch 1.10.0 : offre `alerts.reaction.editor` (méthode `editor`, lecture seule) ; la fenêtre n'envoie les réglages de la version 2 que si elle les a montrés (champ caché `more`).
- Statut du live 1.4.7 : `adminMenu: "Réseaux"` (sans ordre). Un cœur plus ancien que 0.13.0 l'ignore et garde la rubrique Outils (`menuGroup`). Test : un module qui lit deux réseaux ne se range pas dans le groupe d'un seul.
- Tests : `one-editor` (avec et sans Activité Twitch, ancienne Activité Twitch, deuxième copie d'Overlay alertes, éditeur qui ne répond pas, overlay version 1). Captures : `tests/visual/render-one-editor.mjs`.

## 1.88.0 — 2026-11-16

*En bref : placez la phrase d'une alerte sur son image ou son GIF, à l'endroit choisi, avec « Placer le texte ». Nouvel élément d'overlay « Alertes en grand ». Overlay alertes 1.12.0, Activité Twitch 1.9.0. Demande le cœur 0.19.0 pour placer le texte ; sans lui, rien ne change.*

*In short: place the sentence of an alert on its picture or GIF, where you choose, with "Place the text". New overlay element "Large alerts". Alerts overlay 1.12.0, Twitch activity 1.9.0. Placing text needs core 0.19.0; without it, nothing changes.*

### Nouveautés

- **Placer le texte.** Dans la fenêtre d'une réaction (Activité Twitch, onglet Types), chaque image ou GIF a un bouton « Placer le texte ». Faites glisser la phrase, choisissez sa taille, puis « Utiliser ce placement » et enregistrez la réaction.
- **Un placement par fichier.** Chaque image d'une réaction a son propre placement. « Appliquer aux autres fichiers » copie le placement sur les autres images.
- **Vos propres mots.** « Un texte à vous » accepte des valeurs comme le pseudo, le montant ou les mois, selon le type d'événement.
- **Le tableau le dit.** La colonne « Réaction » indique par exemple « 3 GIF, 2 avec texte ».
- **Alertes en grand.** Un nouvel élément pour vos pages d'overlay : les mêmes alertes dans un cadre libre, tout l'écran si vous voulez, pour voir une image et son texte à leur vraie taille. Il est vide entre deux alertes.
- **Place the text.** In the window of a reaction (Twitch activity, Types tab), each picture or GIF has a "Place the text" button. Drag the sentence, choose its size, then "Use this placement" and save the reaction.
- **One placement per file.** Each picture of a reaction has its own placement. "Apply to the other files" copies it onto the other pictures.
- **Your own words.** "Your own text" accepts values such as the name, the amount or the months, depending on the event type.
- **The table says it.** The "Reaction" column says for example "3 GIF, 2 with text".
- **Large alerts.** A new element for your overlay pages: the same alerts in a free frame, the whole screen if you want, to see a picture and its text at their real size. It is empty between two alerts.

### Ce qui ne change pas

- **Vos réactions restent telles quelles.** Une image ou un GIF sans texte placé s'affiche seul, comme avant. L'élément « Alertes » garde sa taille.
- **Your reactions stay as they are.** A picture or a GIF without a placed text shows alone, as before. The "Alerts" element keeps its size.

### Pour les développeurs

- Overlay alertes 1.12.0 : collection `compositions` (`event:<type>|<src>`), jamais dans la configuration ; service `alerts.reaction` étendu sans rupture (`compose`, `compositions`, `placed`, `patch.compositions`, `patch.composeFor`) ; alertes avec `compose` rempli par le serveur ; moteur du cœur (`ctx.overlay`) dans la page seulement s'il y a une composition (sinon page identique à 1.10.1, empreintes) ; élément `alerts-stage` (`fluid`).
- Activité Twitch 1.9.0 : option `compose` du champ `gallery` (valeurs par type, `TYPE_WORDS`), compositions envoyées seulement si le cœur marque le champ (`variants__compose`). Tests : `alerts-overlay-compose` (dont Chromium réel sur image claire et sombre).

## 1.87.0 — 2026-11-16

*En bref : votre assistant IA peut ajouter à l'Overlay alertes une vidéo, un GIF, une image ou un son qu'il a créé, le mettre sur un événement Twitch et le tester. Overlay alertes 1.11.0, Bot Twitch 1.20.1. Il faut le cœur 0.18.0, et les droits d'écriture restent désactivés tant que vous ne les cochez pas.*

*In short: your AI assistant can add to the Alerts overlay a video, GIF, picture or sound it made, put it on a Twitch event and test it. Alerts overlay 1.11.0, Twitch bot 1.20.1. Needs core 0.18.0, and the writing rights stay off until you tick them.*

### Nouveautés

- **Des vidéos faites par votre assistant.** Il envoie le fichier, le site vérifie son contenu (webm ou mp4 de 30 s et 1920 × 1080 au plus), puis le range dans la bibliothèque Médias.
- **Sur un follow, un raid ou un abonnement.** L'assistant choisit les fichiers d'un événement, leur ordre, le texte, la durée et le son, puis envoie une alerte de test aux pages d'overlay ouvertes.
- **Vous gardez la main.** Dans Assistants IA, cochez outil par outil ce que l'assistant peut faire. Dans l'onglet Médias, ses fichiers portent la pastille « Ajouté par l'assistant » et se suppriment comme les autres.
- **Videos made by your assistant.** It sends the file, the site checks its content (webm or mp4, 30 s and 1920 × 1080 at most), then files it in the Media library.
- **On a follow, a raid or a sub.** The assistant picks the files of an event, their order, the text, the duration and the sound, then sends a test alert to the open overlay pages.
- **You stay in control.** In AI assistants, tick tool by tool what the assistant may do. In the Media tab, its files carry the "Added by the assistant" pill and are deleted like the others.

## 1.86.0 — 2026-11-15

*En bref : le dock OBS d'Activité Twitch devient lisible dans un dock étroit (220 à 360 px) : la liste des événements passe en premier, les commandes se replient. Activité Twitch 1.8.0. Rien à régler, aucune nouvelle permission.*

*In short: the OBS dock of Twitch activity is now readable in a narrow dock (220 to 360 px): the event list comes first and the controls fold away. Twitch activity 1.8.0. Nothing to set up, no new permission.*

### Nouveautés

- **Des lignes lisibles.** Chaque ligne montre le nom, le détail, le type (jamais coupé) et l'heure, avec un seul bouton « Rejouer » de 44 px. Un nom trop long est coupé avec « … » et complet dans l'info-bulle.
- **Les commandes se replient.** Alertes, Voix, Couper la voix, Arrêter la lecture, Passer l'alerte, Vider la file et Tester sont des boutons à icône (avec nom et info-bulle) sous un bouton « Contrôles », replié au départ et mémorisé. Une pastille « En pause » reste visible dans le titre.
- **Plus de défilement sur le côté.** La période et le type sont deux listes ; aucun onglet ni pastille ne dépasse.
- **Un dock très court** démarre sur la liste.
- **Un avis plus juste et plus court.** « Twitch n'est pas écouté. Ouvrez le module » est un lien, et n'apparaît plus juste après une mise à jour ni pendant une mise en place.
- **Readable rows.** Each row shows the name, the detail, the type (never cut) and the time, with a single 44 px "Replay" button. A long name is cut with "…" and complete in the tooltip.
- **Controls fold away.** Alerts, Voice, Mute voice, Stop speech, Skip alert, Empty the queue and Test are icon buttons (with a name and tooltip) under a "Controls" button, folded at first and remembered. A "Paused" pill stays visible in the title.
- **No more sideways scrolling.** The period and the type are two lists; no tab or chip overflows.
- **A very short dock** starts on the list.
- **A fairer, shorter notice.** "Not listening to Twitch. Open the module" is a link, and no longer shows just after an update or during a set-up.

### Pour les développeurs

- Activité Twitch 1.8.0 : `dock.mjs` (mise en page, icônes SVG, contrôles repliables), `relTime(…, compact)`, `listenProblem` dans `dockapi.mjs`. Test navigateur : `twitch-events-dock-layout` (220 à 900 px, 200 à 900 px de haut, clair et sombre, EN et FR).

## 1.85.0 — 2026-11-15

*En bref : les alertes prennent enfin le fond d'un skin d'overlay ou du fond « Opaque » de la page. Overlay alertes 1.10.1. Rien à régler, aucune nouvelle permission.*

*In short: alerts finally take the background of an overlay skin or of the page's "Opaque" background. Alerts overlay 1.10.1. Nothing to set up, no new permission.*

### Corrections

- **Les alertes suivent le skin et le fond « Opaque ».** Dans une page d'overlay avec un skin, la carte d'une alerte restait transparente ; avec le fond « Opaque », elle restait à moitié transparente. Elle prend maintenant le fond du skin ou le fond plein de la page.
- **Alerts follow the skin and the "Opaque" background.** In an overlay page with a skin, an alert card stayed transparent; with the "Opaque" background, it stayed half transparent. It now takes the skin's background or the page's solid background.

### Pour les développeurs

- Alerts overlay 1.10.1 : `#al-stage` porte `data-ov-region="element"` en mode élément (les jetons du skin et de « Opaque » visent ce nœud). L'overlay propre du module ne change pas. Test réel dans Chromium : `alerts-overlay-region`.
- `overlay-idle` : avec un cœur 0.17.0 (kit d'apparence) et Chromium, chaque élément au repos est aussi rendu avec le kit et ne doit rien peindre.

## 1.84.0 — 2026-11-15

*En bref : dans le bandeau sponsor, le QR code est plus grand et plus net : moins de blanc autour, des carrés plus gros, il ne bouge plus. Overlay sponsors 1.4.1. Rien à régler, aucune nouvelle permission.*

*In short: in the sponsor banner, the QR code is bigger and sharper: less white around it, bigger squares, and it no longer moves. Sponsor ticker 1.4.1. Nothing to set up, no new permission.*

### Nouveautés

- **Moins de blanc autour du QR code.** La marge blanche ne fait plus que deux carrés du code, et le QR code touche le haut et le bas du bandeau.
- **Des carrés plus gros et nets.** Chaque carré fait un nombre entier de pixels et le bandeau grandit de quelques pixels si besoin (jamais au-delà de son cadre) : 4 px au lieu de 3 pour une adresse courte, 3 px au lieu de 2 pour une adresse longue, sans flou.
- **Le QR code ne bouge plus.** Le bandeau cesse de flotter tant qu'un QR code est affiché, et l'éclat lumineux ne passe plus dessus : il se scanne plus facilement.
- **Less white around the QR code.** The white margin is now only two squares of the code, and the QR code touches the top and bottom of the banner.
- **Bigger, sharper squares.** Each square is a whole number of pixels and the banner grows by a few pixels if needed (never beyond its frame): 4 px instead of 3 for a short address, 3 px instead of 2 for a long one, without blur.
- **The QR code no longer moves.** The banner stops floating while a QR code is shown, and the light sweep no longer crosses it, so it scans more easily.

### Pour les développeurs

- Sponsor ticker 1.4.1 : `qrPlan` (géométrie du cadre blanc en pixels entiers), `QR_QUIET` = 2. Test : `sponsor-ticker-qr-decode` décode le QR code généré par le cœur (décodeur jsQR, Apache-2.0, dans `tests/helpers/`).

## 1.83.0 — 2026-11-15

*En bref : dans Activité Twitch, les raids et les récompenses en points ne restent plus bloqués sur « En attente de Twitch », et chaque type qui n'écoute pas dit pourquoi.*

*In short: in Twitch activity, raids and channel point rewards are no longer stuck on "Waiting for Twitch", and every type that does not listen says why.*

### Correctifs

- **Raids et récompenses en points enfin écoutés.** Le module ne reconnaissait pas ses propres écoutes de ces deux types, les supprimait et les recréait chaque minute : elles restaient « en attente » et leurs événements se perdaient. C'est corrigé.
- **La vraie raison, écrite sur la page.** Pour chaque type qui n'écoute pas : pas encore confirmé par Twitch, arrêté par Twitch (autorisation retirée ou adresse du site injoignable), déjà reçu par un autre module, ou refusé par Twitch avec sa réponse.
- **Un bouton « Réessayer » par type**, dans le menu de la ligne : il relance seulement l'écoute de ce type.
- **Un type facultatif ne bloque plus le verdict** quand un autre module le reçoit déjà.
- **Raids and channel point rewards are finally listened to.** The module did not recognise its own listeners for these two types, deleted them and created them again every minute: they stayed "waiting" and their events were lost. Fixed.
- **The real reason, written on the page.** For each type that does not listen: not confirmed by Twitch yet, stopped by Twitch (permission withdrawn or site address unreachable), already received by another module, or refused by Twitch with its answer.
- **A "Try again" button per type**, in the row menu: it restarts the listening of that type only.
- **An optional type no longer holds the verdict** when another module already receives it.

### Pour les développeurs

- Activité Twitch 1.7.0 : `sameCondition` ignore les champs vides que Twitch ajoute aux conditions (`from_broadcaster_user_id: ""`, `reward_id: ""`) ; état `taken` (409) ; `retryType` ; ligne de journal `type.create_failed`. Le faux Twitch des tests répond maintenant comme le vrai (conditions complètes, `created_at`, 409 sur doublon).

## 1.82.0 — 2026-11-14

*En bref : quand Overlay alertes est installé mais pas encore mis en place, Activité Twitch et le Bot Twitch proposent un bouton qui le met en place d'un clic.*

*In short: when Alerts overlay is installed but not set up yet, Twitch activity and the Twitch bot offer a button that sets it up in one click.*

### Nouveautés

- **Un bouton « Mettre en place Overlay alertes ».** Dans Activité Twitch, sous la liste des étapes (et dans l'onglet Types) ; dans le Bot Twitch, à côté du bouton principal de la fenêtre d'une commande ou d'un mot. Il fait ce que fait « Mettre en place » sur la page des extensions, réservé à l'administration, et l'action est notée au journal du site.
- **Le tableau se met à jour tout seul.** Après le clic, la page confirme « Overlay alertes est mis en place » et l'étape passe à « Fait ».
- **Overlay alertes pas installé :** le site propose de l'installer d'un clic, avec sa première mise en place (proposition du cœur). Trop ancien : le lien vers sa page reste.
- **Une étape « Alertes placées dans une page d'overlay ».** Un lien vers les pages d'overlay, sans état : le site ne peut pas savoir si l'élément est placé, donc aucune coche n'est affichée.
- **A button "Set up Alerts overlay".** In Twitch activity, under the steps (and in the Types tab); in the Twitch bot, next to the main button of a command or word window. It does what "Set up" does on the extensions page, for the administration only, and the action is written to the site log.
- **The table updates itself.** After the click the page says "Alerts overlay is set up" and the step turns to "Done".
- **Alerts overlay not installed:** the site offers to install it in one click, with its first set-up (a core suggestion). Too old: the link to its page stays.
- **A step "Alerts placed in an overlay page".** A link to the overlay pages, with no state: the site cannot tell whether the element is placed, so no checkmark is shown.

### Pour les développeurs

- Activité Twitch 1.6.0 et Bot Twitch 1.20.0 : `minCore` 0.15.0 et permission `instances.setup` (`ctx.api.instances.pending` / `setUp`, cœur 0.15.0). Aucune installation ni mise à jour de code par un module ; absent : bloc `suggestInstall`.
- Test : `one-click-overlay`. Captures : `docs/captures/ergonomie-overlay-setup/`.

## 1.81.0 — 2026-11-13

*En bref : une commande ou un mot déclencheur du Bot Twitch peut montrer plusieurs images, GIF ou vidéos à l'écran : une est choisie à chaque fois, au hasard ou à tour de rôle.*

*In short: a Twitch bot command or word trigger can show several pictures, GIFs or videos on screen: one is picked each time, at random or in turn.*

### Nouveautés

- **Plusieurs fichiers par commande.** Dans la fenêtre d'une commande ou d'un mot, sous « Plus d'options », la même grille que pour les réactions d'Activité Twitch : envoyez plusieurs images, GIF ou vidéos d'un coup (jusqu'à 12), ou prenez-les dans la bibliothèque d'Overlay alertes.
- **Au hasard sans jamais deux fois de suite, ou à tour de rôle.** Un seul choix, « Ordre d'affichage ». Avec un seul fichier, rien ne change.
- **Les fichiers envoyés vont dans la bibliothèque d'Overlay alertes**, qui les garde et leur donne un nom (« Image 3 », « Clip 4 »). La bibliothèque accepte aussi des vidéos.
- **Votre assistant IA** peut donner plusieurs noms à une commande (`onStreamPictures`) ; les outils d'écriture restent éteints par défaut.
- **Several files per command.** In the window of a command or a word, under "More options", the same grid as for the Twitch activity reactions: send several pictures, GIFs or videos at once (up to 12) or take them from the Alerts overlay library.
- **At random without ever repeating twice in a row, or in turn.** One choice, "Order". With a single file nothing changes.
- **Files you send go into the Alerts overlay library**, which keeps and names them ("Picture 3", "Clip 4"). The library also accepts videos.
- **Your AI assistant** can give several names to a command (`onStreamPictures`); the write tools stay off by default.

### Pour les développeurs

- Bot Twitch 1.19.0 (`minCore` 0.14.0) et Overlay alertes 1.10.0. Service `alerts.show` version 2 : `add` (dans `callerRights` : l'overlay garde et nomme les fichiers envoyés dans la fenêtre du bot), `files` (adresse des fichiers de la bibliothèque, en lecture seule ; `list` ne donne toujours aucune adresse), `show` accepte `visuals` + `pick` + `key`. L'overlay choisit et garde le tour par commande dans son état.
- Une liste d'un fichier est le choix unique d'avant, enregistré et envoyé à l'identique. Avec un overlay plus ancien que 1.10.0, la fenêtre garde l'ancien choix simple.
- Pas fait : plusieurs sons par commande ; retirer une commande ne libère pas les fichiers de la bibliothèque (partagée).
- Test : `bot-media-lists`.

## 1.80.0 — 2026-11-13

*En bref : mettre un GIF sur un follow se fait maintenant depuis Activité Twitch, onglet Types : « Modifier », glisser des fichiers, « Enregistrer la réaction ». Plusieurs images, GIF ou vidéos par type : une est choisie au hasard à chaque fois.*

*In short: putting a GIF on a follow is now done from Twitch activity, tab Types: "Edit", drop files, "Save the reaction". Several pictures, GIFs or videos per type: one is picked at random each time.*

### Nouveautés

- **Une colonne « Réaction » dans l'onglet Types.** Elle dit ce qui s'affiche à l'écran pour chaque type : Texte, GIF, 3 GIF · Au hasard, Vidéo + son. « Modifier » ouvre une fenêtre au-dessus de la page.
- **Une seule grille de fichiers.** Envoyez plusieurs images, GIF ou vidéos d'un coup (jusqu'à 12), ou choisissez-les dans la bibliothèque d'Overlay alertes. Le chemin court : Modifier, ajouter les fichiers, Enregistrer la réaction.
- **Au hasard, sans jamais deux fois de suite, ou à tour de rôle.** Un seul choix, « Ordre d'affichage », sans pourcentages. Avec un seul fichier, rien ne change par rapport à avant.
- **Tester la réaction** montre l'alerte avec ce qui est écrit dans la fenêtre, enregistré ou non. Sous « Plus d'options » : la phrase, un son (de l'overlay ou votre fichier), la durée, le son des vidéos.
- **Sans Overlay alertes**, une seule ligne le dit (« Overlay alertes : à ajouter ») avec le lien du Catalogue, sans bouton qui ne marche pas.
- **Les étapes avant la première alerte** : un petit tableau « Twitch autorisé · À l'écoute · Overlay alertes ajouté », avec le lien de chaque étape à faire.
- **L'onglet Types se met à jour tout seul** pendant qu'un type attend Twitch ; « Vérifier maintenant » devient un bouton discret.
- **A GIF on a follow, in three clicks.** The Types tab has a "Reaction" column (Text, GIF, 3 GIFs · At random, Video + sound); "Edit" opens a window with one gallery: send several pictures, GIFs or videos at once (up to 12) or pick them from the Alerts overlay library, then "Save the reaction".
- **At random without ever repeating, or in turn.** One choice, "Order", no percentages. With a single file nothing changes.
- **Test the reaction** plays the alert with what is typed, saved or not. Under "More options": the sentence, a sound (built-in or your own file), the time on screen, the sound of videos.
- **Without Alerts overlay**, one line says so ("Alerts overlay: to add") with the Catalogue link, and no dead button.
- **The steps before the first alert**: a small table "Twitch authorized · Listening · Alerts overlay added" with the link of each missing step.
- **The Types tab refreshes by itself** while a type waits for Twitch; "Check now" becomes a quiet button.

### Pour les développeurs

- Activité Twitch 1.5.0 et Overlay alertes 1.9.0, tous deux `minCore` 0.14.0 (champ `gallery`, `extraActions`, `refreshWhile`, `submitStyle`).
- Nouveau service `alerts.reaction` (v1, `each`) d'Overlay alertes : `list`, `get`, `media` en lecture ; `set` est dans `callerRights` (les fichiers envoyés dans la fenêtre d'Activité Twitch sont gardés par Overlay alertes : `files.claim` reçoit la personne) ; `test` construit l'alerte avec les valeurs saisies sans rien enregistrer. Les erreurs sont des codes par champ.
- Source unique : les réglages par type d'Overlay alertes. Une image seule enregistrée est une liste d'une variante (aucune migration, alerte identique octet pour octet). `variants` et `pick` ne sont écrits que s'il y a quelque chose à dire. Choix mémorisé dans l'état, remis à zéro à chaque modification de la liste.
- Un fichier tenu par la bibliothèque et par des types n'est libéré que par son dernier détenteur (`releaseFile`) : corrige aussi l'ancienne fenêtre et la suppression d'un média de la bibliothèque, qui pouvaient effacer un fichier encore utilisé.
- L'outil MCP `alert_templates_get` donne le nombre d'images/vidéos et la règle quand un type en a plusieurs.
- Pas de case « élément placé dans une page d'overlay » dans la liste d'étapes : aucun service du cœur ne le dit.
- Test : `reaction-ux`. Kit d'ergonomie et ERGONOMIE-ADMIN.md recopiés du cœur 0.14.0.

## 1.79.0 — 2026-11-13

*En bref : quand Twitch réclame un accord de plus, le bouton « Autoriser de nouveau avec Twitch » est toujours là (Activité Twitch et Bot Twitch), et un abonnement bloqué sur « en attente de Twitch » se répare tout seul. En français, le train de la hype s'écrit maintenant « train de la hype ».*

*In short: when Twitch asks for one more permission, the "Authorize again with Twitch" button is always there (Twitch activity and Twitch bot), and a subscription stuck on "waiting for Twitch" repairs itself. In French, the hype train is now written « train de la hype ».*

### Nouveautés

- **Le bouton d'autorisation ne manque plus.** Un cadre rouge disait de cliquer sur le bouton alors qu'il n'y avait que « Vérifier maintenant ». Le bouton « Autoriser de nouveau avec Twitch » est de retour dans Activité Twitch et dans Bot Twitch (chat, compte du bot, récompenses), avec les accords manquants déjà dans le lien.
- **Au retour de Twitch, l'alerte disparaît toute seule.** La page revérifie à l'ouverture.
- **« Récompense en points » ne rend plus la page rouge.** Le Bot Twitch gère déjà les récompenses : ce type, éteint par défaut, n'affiche son état que dans l'onglet Types.
- **Un type en attente de Twitch depuis 3 minutes est recréé, une fois.** L'onglet Types dit « En attente de Twitch depuis N min », la raison est dans l'info-bulle, et chaque changement d'un type est écrit dans le journal du site.
- **Textes plus courts**, étapes dans les info-bulles ; le tableau des types perd la colonne « Ce que ça couvre » (son texte est l'info-bulle du type).
- **Train de la hype.** Le français dit « train de la hype » partout (Activité Twitch, Overlay alertes) ; l'anglais ne change pas.
- **The authorization button is no longer missing.** A red box told you to click the button while only "Check now" was there. "Authorize again with Twitch" is back in Twitch activity and in the Twitch bot (chat, bot account, rewards), with the missing permissions already in the link.
- **Back from Twitch, the warning goes by itself.** The page checks again when it opens.
- **"Channel point reward" no longer turns the page red.** The Twitch bot already handles rewards: this type, off by default, only shows its state in the Types tab.
- **A type waiting for Twitch for 3 minutes is created again, once.** The Types tab says "Waiting for Twitch for N min", the reason is in the tooltip, and each change of a type is written to the site log.
- **Shorter texts**, steps in tooltips; the types table loses its "What it covers" column (its text is the tooltip of the type).
- **Hype train.** French now says « train de la hype » everywhere (Twitch activity, Alerts overlay); English is unchanged.

### Pour les développeurs

- Activité Twitch 1.4.0, Bot Twitch 1.18.0, Overlay alertes 1.8.2. Les pages appelaient `connectLink` sans `force` ni accords manquants : le Connecteur répond « connecté » (pas de lien) quand sa propre liste d'accords voulus, remplie seulement quand une page les déclare, est satisfaite. Maintenant : `force: true`, `scopes`, `returnTo`, et un lien vers la page du Connecteur à défaut.
- Activité Twitch : types `optional` (récompenses en points) hors verdict ; âge d'un abonnement en attente pris sur `created_at` de Twitch ; recréation une fois par 15 minutes ; événements de journal `type.state` et `type.recreated` ; accords déclarés à la création de l'instance.
- Pas fait : rafraîchissement automatique de l'onglet Types pendant l'attente (demande une fonction du cœur : les pages n'exécutent aucun script). Le bouton « Vérifier maintenant » reste le bouton principal du cœur (pas de variante secondaire).
- Test : `twitch-authorize-button`.

## 1.78.0 — 2026-11-13

*En bref : les modules disent où se ranger. Dans le menu d'administration, Twitch, Discord et YouTube ont maintenant leur place sous Réseaux › Twitch, Réseaux › Discord et Réseaux › YouTube, et y sont épinglés d'office. Prend effet avec Curiosa 0.13.0 ; sur un Curiosa plus ancien, rien ne change. Aucune nouvelle permission, rien à régler.*

*In short: the modules say where they belong. In the administration menu, Twitch, Discord and YouTube now sit under Networks › Twitch, Networks › Discord and Networks › YouTube, pinned by default. Needs Curiosa 0.13.0; on an older Curiosa nothing changes. No new permission, nothing to set up.*

### Nouveautés

- **Réseaux › Twitch.** Connecteur Twitch, Ma Chaîne Twitch, Statut du live, Activité Twitch, Overlay alertes (OBS), Bot Twitch, Raid Twitch, dans cet ordre.
- **Réseaux › Discord.** Discord, Annonces Discord. **Réseaux › YouTube.** Connecteur YouTube, Chaîne YouTube, Actions du live YouTube.
- Vous pouvez toujours désépingler une entrée : votre choix l'emporte. Les modules de lien vers un profil (Instagram, Bluesky, Kick…) et les autres outils gardent leur place.
- **Networks › Twitch.** Twitch connector, My Twitch channel, Live status, Twitch activity, Alerts overlay (OBS), Twitch bot, Twitch raid, in that order.
- **Networks › Discord.** Discord, Discord announcements. **Networks › YouTube.** YouTube connector, YouTube channel, YouTube live actions.
- You can still unpin an entry: your choice wins. Profile-link modules (Instagram, Bluesky, Kick…) and the other tools keep their place.

### Pour les développeurs

- Douze modules déclarent `adminMenu` et `adminMenuOrder` dans `module.json` (cœur 0.13.0, pas de changement de `minCore` : un cœur plus ancien ignore les clés ; `menuGroup` reste le repli). Montée de version corrective de chacun : Connecteur Twitch 1.5.1, Ma Chaîne Twitch 2.4.1, Statut du live 1.4.6, Activité Twitch 1.3.1, Overlay alertes 1.8.1, Bot Twitch 1.17.1, Raid Twitch 2.5.1, Discord 1.3.1, Annonces Discord 1.2.3, Connecteur YouTube 1.3.3, Chaîne YouTube 1.4.3, Actions du live YouTube 1.1.3. Voir `docs/changelog-parts/admin-menu-networks.md`. Test : `admin-menu`.

## 1.77.0 — 2026-11-13

*En bref : votre bot Twitch peut répondre quand un message contient un mot (« quoi » donne « Feur »), et une commande ou un mot peut aussi montrer une image, un GIF ou une vidéo, ou jouer un son, sur votre stream. Les fichiers viennent d'une seule bibliothèque, dans l'onglet Médias de l'overlay alertes. Bot Twitch (1.17.0) et Overlay alertes (1.8.0). Aucune nouvelle permission, rien à régler.*

*In short: your Twitch bot can answer when a message contains a word ("quoi" gets "Feur"), and a command or a word can also show a picture, a GIF or a video, or play a sound, on your stream. The files come from one library, in the Media tab of the alerts overlay. Twitch bot (1.17.0) and Alerts overlay (1.8.0). No new permission, nothing to set up.*

### Nouveautés

- **Des mots qui déclenchent une réponse.** Dans le tableau des commandes, « Nouveau mot » : le ou les mots, une réponse, qui peut le déclencher. Mots entiers seulement, majuscules et accents ignorés. Attentes de 30 s et 60 s, six réponses automatiques par minute au plus, « une fois sur N », silencieux en mode collaboration. « Ajouter un exemple » ouvre la fenêtre avec « quoi » et « Feur » déjà écrits.
- **À l'écran.** Sous « Plus d'options » d'une commande ou d'un mot : une image, un GIF ou une vidéo et/ou un son, de 2 à 60 secondes. Les médias attendent dans la file des alertes (pause, passer, vider).
- **Une bibliothèque de médias** dans l'overlay alertes (nom, recherche, suppression). Sans l'overlay alertes, le choix le dit et la commande répond seulement dans le chat.
- **Votre assistant IA** lit et écrit les mots et « À l'écran » par leur nom (outils d'écriture éteints par défaut).
- **Words that trigger an answer.** In the commands table, "New word": the word(s), a reply, who may trigger it. Whole words only, capitals and accents ignored. Waits of 30 s and 60 s, six automatic answers a minute at most, "one time out of N", quiet in collaboration mode. "Add an example" opens the window with "quoi" and "Feur" already written.
- **On stream.** Under "More options" of a command or a word: a picture, GIF or video and/or a sound, for 2 to 60 seconds. Media wait in the alert queue (pause, skip, empty).
- **One media library** in the alerts overlay (name, search, delete). Without the alerts overlay, the choice says so and the command only answers in the chat.
- **Your AI assistant** reads and writes words and "On stream" by name (write tools stay off by default).

### Pour les développeurs

- Overlay alertes 1.8.0 : service `alerts.show` v1 (`list` en lecture seule, `show`), bibliothèque `mediaLib`, onglet Médias ; le code de la page pour la file, les sons et les médias n'existe que si la bibliothèque n'est pas vide. Bot Twitch 1.17.0 : `words.mjs`, `media.mjs` (service facultatif), réglage avancé `wordsPerMinute`, arguments MCP additifs. Aucune migration. Voir `docs/changelog-parts/bot-words-media.md`. Tests : `twitch-bot-words`, `twitch-bot-words-admin`, `alerts-overlay-media` ; captures `docs/captures/ergonomie-bot-words/`.

## 1.76.0 — 2026-11-13

*En bref : dans le bandeau sponsor, le QR code occupe toute la hauteur du bandeau et mène à la page de votre site qui présente le sponsor, jamais directement au lien de parrainage. Overlay sponsors (1.4.0) et Sponsors (1.1.0). Rien à régler, aucune nouvelle permission.*

*In short: in the sponsor banner, the QR code fills the full height of the banner and leads to the page of your site that presents the sponsor, never straight to the referral link. Sponsor ticker (1.4.0) and Sponsors (1.1.0). Nothing to set up, no new permission.*

### Nouveautés

- **Un QR code bien plus grand.** Il prend toute la hauteur du bandeau, avec des carrés nets, donc il se scanne depuis le canapé. Le nom, le code et le résumé se raccourcissent avec « … » (le texte complet est dans l'info-bulle) ; sur un cadre étroit, le résumé disparaît avant le QR code.
- **Le QR code mène à votre site.** Il ouvre la page du sponsor sur votre site, où se trouvent la présentation, le code promo et le bouton vers le lien de parrainage. Si l'adresse publique de votre site n'est pas réglée, aucun QR code n'est affiché plutôt qu'un mauvais.
- **Sans QR code, rien ne change.**
- **A much larger QR code.** It fills the full height of the banner, with crisp squares, so it scans from the couch. The name, code and summary are cut with "…" (the full text is in the tooltip); in a narrow frame, the summary goes before the QR code does.
- **The QR code leads to your site.** It opens the sponsor page on your site, where the presentation, the promo code and the button to the referral link are. If the public address of your site is not set, no QR code is shown rather than a wrong one.
- **Without a QR code, nothing changes.**

## 1.75.0 — 2026-11-13

*En bref : sur la télécommande, le choix des timers est dans la carte du mode collaboration, sous l'interrupteur, avec le titre « Timers quand le mode est activé ». Désactivé, le bouton choisi est seulement préparé ; activé, il est plein et la ligne d'état dit ce qui est actif. Bot Twitch (1.16.0) et Participation (1.11.0). Rien à régler, aucune nouvelle permission.*

*In short: on the remote control, the timers choice is inside the collaboration card, under the switch, titled "Timers when the mode is on". While off, the chosen button is only prepared; while on, it is filled and the state line says what is active. Twitch bot (1.16.0) and Audience (1.11.0). Nothing to set up, no new permission.*

### Nouveautés

- **Une seule carte.** L'interrupteur, sa ligne d'état, les boutons des timers et « Plus d'options » sont dans la même carte. Le titre dit quand le choix s'applique : « Timers quand le mode est activé ».
- **Désactivé, le choix est préparé.** Contour en pointillés et petite coche ; l'info-bulle dit qu'il sera utilisé à l'activation. Activé, le bouton est plein et la ligne dit « Activé — timers 1 sur 3 — s'arrête dans 5 h 20 ».
- **Mêmes mots sur la page du bot et pour votre assistant IA.**
- **One card.** The switch, its state line, the timers buttons and "More options" are in the same card. The title says when the choice applies: "Timers when the mode is on".
- **While off, the choice is prepared.** Dashed outline and a small check; the tooltip says it is used at switch-on. While on, the button is filled and the line says "On — timers 1 in 3 — stops in 5 h 20".
- **Same words on the bot page and for your AI assistant.**

### Pour les développeurs

- Twitch bot 1.16.0: `card: true` and option `title` in the remote panel, labels `rc_collab_timers` / `rc_collab_hours` / `co_f_timers`, MCP texts and `timersApplyNow`. Audience 1.11.0: additive toggle field `card` and option field `title` (output unchanged without them). No data migration. See `docs/changelog-parts/bot-collab-scope.md`. Tests: `twitch-bot-remote-browser`, `twitch-bot-collab`, `audience-remote-panel`; captures `docs/captures/ergonomie-collab-scope/`.

## 1.74.0 — 2026-11-12

*En bref : les éléments des pages d'overlay suivent l'échelle de texte TV de Curiosa (0.11.0) : aucun texte sous 24 px à l'écran, quel que soit le cadre, et la taille de texte que vous choisissez s'applique exactement. Les fenêtres de modification des partenaires ont leur bouton « Supprimer le partenaire » (Curiosa 0.12.0). Compteurs, remerciements, jeux proposés, sponsors, raids, compte à rebours, prochain événement, sondage, chiffres de la chaîne, avis, tirage au sort, mascotte et planning ; Partenariats 2.4.0.*

*In short: overlay page elements follow Curiosa's TV text scale (0.11.0): no text under 24 px on screen, whatever the frame, and the text size you choose applies exactly. The partner edit window has its "Delete the partner" button (Curiosa 0.12.0). Counters, thanks, suggested games, sponsors, raids, countdown, next event, poll, channel figures, reviews, draw, mascot and planning; Partnerships 2.4.0.*

### Nouveautés

- **Lisible sur une télé.** Treize extensions règlent leur texte sur l'échelle TV : le plus petit texte fait 24 px du canevas, les titres et les chiffres sont plus grands, et la taille de texte choisie pour la page ou l'élément s'applique à la lettre. Il faut Curiosa 0.11.0.
- **Le texte garde sa taille, la mise en page s'adapte.** Dans un cadre petit, un élément laisse de côté ses lignes les moins utiles ou ses dernières rangées, ou coupe un long texte par « … », au lieu de rapetisser le texte. Les cadres déjà placés ne bougent pas.
- **Supprimer un partenaire depuis sa fenêtre de modification.** Le bouton est au début du pied de la fenêtre, demande confirmation et dit ce qui est perdu. Le menu de la ligne le garde aussi.
- **Readable on a TV.** Thirteen extensions size their text with the TV scale: the smallest text is 24 px of the canvas, titles and figures are bigger, and the text size chosen for the page or the element applies exactly. Needs Curiosa 0.11.0.
- **The text keeps its size, the layout gives way.** In a small frame an element leaves out its least useful lines or its last rows, or cuts a long text with "…", instead of shrinking the text. Frames already placed do not move.
- **Delete a partner from its edit window.** The button sits at the start of the window footer, asks first and says what is lost. The row menu keeps it too.

### Pour les développeurs

- Community stats 1.3.0, Thanks wall 1.3.0, Game suggestions 1.10.0, Sponsors overlay 1.3.0, Twitch raid 2.5.0, Countdown 1.3.0, Events 1.4.0, Polls 1.8.0, Twitch channel 2.4.0, Testimonials 1.4.0, Participation 1.10.0, Mascot 1.5.0, Planning 2.8.0: `"tvScale": true`, `minCore` 0.11.0, tokens `--ov-text-xs` to `--ov-text-2xl` from `ov-tv`. Partnerships 2.4.0: `adminForm.secondaryAction` and the action `removePartner` (`minCore` unchanged, older cores ignore the key). Alerts overlay, Ticker overlay and the maze are unchanged. No data migration. See `docs/changelog-parts/tv-scale.md`. Tests: `tests/helpers/tvLegibility.mjs` and `tests/tv-*.test.mjs`, `partnerships-dialogs`; captures `docs/captures/ergonomie-partners-delete-action/`.

## 1.73.0 — 2026-11-12

*En bref : dans l'onglet Bot de la télécommande, la carte du mode collaboration dit son état en mots, et vous choisissez là ce que font les timers : en pause, ou 1 fois sur 2, 3 ou 5. Bot Twitch (1.15.0) et Participation (1.9.0). Rien à régler, aucune nouvelle permission.*

*In short: on the Bot tab of the remote control, the collaboration card says its state in words, and you pick what the timers do right there: paused, or 1 in 2, 3 or 5. Twitch bot (1.15.0) and Audience (1.9.0). Nothing to set up, no new permission.*

### Nouveautés

- **La carte dit seulement son état.** « Désactivé — le bot parle comme d'habitude », « Activé — timers 1 sur 3 — s'arrête dans 5 h 20 ». Désactivé est neutre (un rond), activé prend la couleur d'accent avec une coche. Ce que fait le mode est dans la bulle « ? ».
- **Choisissez les timers sur la carte.** Pause, 1 sur 2, 1 sur 3 (comme avant) ou 1 sur 5. Quand le mode est activé, le choix s'applique tout de suite. Sous « Plus d'options » : arrêt automatique après 2 h, 4 h, 6 h ou jamais.
- **Moins de texte sous l'arrêt d'urgence.** Son explication passe elle aussi dans une bulle « ? ».
- **Un seul choix dans la page du bot** (quatre boutons) au lieu de deux champs. Votre assistant IA (outil toujours désactivé tant que vous ne l'autorisez pas) accepte les mêmes choix.
- **The card says only its state.** "Off — the bot talks as usual", "On — timers 1 in 3 — stops in 5 h 20". Off is neutral (a circle), on uses the accent colour with a check mark. What the mode does is in the "?" bubble.
- **Choose the timers on the card.** Pause, 1 in 2, 1 in 3 (as before) or 1 in 5. While the mode is on, the choice applies at once. Under "More options": stop by itself after 2 h, 4 h, 6 h or never.
- **Less text under the emergency stop.** Its explanation also moves into a "?" bubble.
- **One single choice on the bot page** (four buttons) instead of two fields. Your AI assistant (tool still off until you allow it) takes the same choices.

### Pour les développeurs

- Twitch bot 1.15.0: `collab.mjs`, `collabUi.mjs` (one segmented field), remote press `collabset`, MCP `collaboration_mode_set` with `timers` / `n` / `autoStopHours` (older names still work). Audience 1.9.0: panel toggle fields `calm`, `more`, `foldLabel`, `choices`. No data migration. See `docs/changelog-parts/bot-collab-ux.md`. Tests: `twitch-bot-collab`, `twitch-bot-remote`, `twitch-bot-remote-browser`, `audience-remote-panel`; captures `docs/captures/ergonomie-collab-ux/`.

## 1.72.0 — 2026-11-12

*En bref : l'élément « Prochain stream » des pages d'overlay (Planning 2.7.6) n'a plus qu'un seul cadre, remplit la zone que vous lui donnez et s'écrit à la taille d'une télé.*

*In short: the "Next stream" element of overlay pages (Planning 2.7.6) now has a single frame, fills the area you give it and is written at TV size.*

### Nouveautés

- **Un cadre au lieu de deux.** Seul le panneau du style de la page est dessiné ; le contenu le remplit et reste centré, quelle que soit la taille du cadre.
- **Lisible sur une télé.** Le plus petit texte fait au moins 24 px, le titre et l'heure sont plus grands, et tout grandit avec le cadre. Un cadre très petit montre moins de lignes au lieu d'un texte minuscule.
- **One frame instead of two.** Only the panel of the page style is drawn; the content fills it and stays centred, whatever the frame size.
- **Readable on a TV.** The smallest text is at least 24 px, the title and the time are bigger, and everything grows with the frame. A very small frame shows fewer lines instead of tiny text.

### Pour les développeurs

- Planning 2.7.6: `modules/planning/overlay.mjs` only, no manifest or data change. See `docs/changelog-parts/next-stream-fill.md`. Tests: `tests/planning-overlay.test.mjs`; captures `docs/captures/next-stream-fill/`.

## 1.71.0 — 2026-11-12

*En bref : Partenariats (2.3.0) ouvre l'ajout et la modification d'un partenaire dans une fenêtre au-dessus de la page, et permet enfin de supprimer un partenaire. Les onglets du module (Réglages, Général, Historique) ne ressemblent plus à ceux du partenaire. Pour Curiosa 0.6.7 ou plus.*

*In short: Partnerships (2.3.0) opens adding and editing a partner in a window above the page, and finally lets you delete a partner. The module tabs (Settings, General, History) no longer look like the partner's. For Curiosa 0.6.7 or later.*

### Nouveautés

- **Modifier dans une fenêtre.** « Modifier » ouvre « Modifier — <marque> » avec ses propres boutons « Enregistrer le partenaire » et « Annuler ». Marque, statut, chances de succès et site web se voient ; le reste est sous « Plus d'options ». Ajouter un partenaire et ajouter une entrée au journal s'ouvrent aussi dans une fenêtre.
- **Supprimer un partenaire.** « Supprimer le partenaire » est dans le menu « ⋯ » de la ligne et en bas de la fiche. La fenêtre dit ce qui part (« Supprimer ce partenaire et ses 12 entrées de journal »), précise que les contacts liés restent dans votre carnet d'adresses, et demande de cocher une case. Pas d'annulation possible ensuite.
- **Une liste plus pratique.** Recherche en direct, filtre par statut, relance dans sa propre colonne.
- **Edit in a window.** "Edit" opens "Edit — <brand>" with its own "Save the partner" and "Cancel" buttons. Brand, status, chance of success and website are in sight; the rest is under "More options". Adding a partner and adding a journal entry open in a window too.
- **Delete a partner.** "Delete the partner" is in the row's "⋯" menu and at the bottom of the partner page. The window says what goes ("Delete this partner and its 12 journal entries"), that linked contacts stay in your address book, and asks for a tick. There is no undo afterwards.
- **A handier list.** Live search, status filter, follow-up in its own column.

### Pour les développeurs

- Partnerships 2.3.0: `minCore` 0.6.7, no data change. See `docs/changelog-parts/partners-dialogs.md`. Tests: `tests/partnerships-dialogs.test.mjs`; captures `docs/captures/ergonomie-partners-dialogs/`.

## 1.70.0 — 2026-11-12

*En bref : le Connecteur Twitch (1.5.0) sait maintenant si Twitch accepte encore votre autorisation. Quand elle est refusée ou qu'il manque une permission, la page le dit en mots simples avec un seul bouton « Autoriser de nouveau avec Twitch », le menu a une pastille rouge, le journal du site garde une ligne et vous recevez un e-mail (que vous pouvez couper). « Ma Chaîne Twitch » (2.3.2) ne laisse plus d'impasse quand les followers sont figés. Après la mise à jour, cliquez une fois sur le bouton si la page vous le demande.*

*In short: the Twitch connector (1.5.0) now knows whether Twitch still accepts your authorization. When it is refused or a permission is missing, the page says so in plain words with one button "Authorize again with Twitch", the menu shows a red dot, the site log keeps a line and you get an e-mail (you can turn it off). "My Twitch channel" (2.3.2) no longer leaves a dead end when followers are frozen. After the update, click the button once if the page asks you to.*

### Nouveautés

- **La page du connecteur dit la vérité.** « Connecté » seulement quand Twitch accepte vraiment l'autorisation. Sinon « À renouveler » ou « Autorisations manquantes » (en mots simples : « voir vos followers »), avec un seul bouton en haut. Le « Twitch répond normalement » vert dit seulement que Twitch lui-même fonctionne.
- **Il s'en aperçoit en quelques minutes.** Tout de suite quand un module est refusé, sinon une vérification toutes les 10 minutes. Pastille rouge dans le menu, une ligne dans le journal du site (une fois par changement, jamais à chaque vérification).
- **Un e-mail par problème** au bout de 10 minutes, un quand tout est revenu, aucun si vous coupez « Me prévenir par e-mail si Twitch refuse l'accès ». Le connecteur demande pour cela le droit d'envoyer un e-mail.
- **Plus d'impasse.** « Ma Chaîne Twitch » montre « Autoriser de nouveau avec Twitch » quand les followers ou les abonnements payants sont figés, même si le connecteur croyait que tout allait bien. « Statistiques de la communauté » dit quoi faire, et les outils de l'assistant disent pourquoi un chiffre est figé.
- **Non vérifié sur le vrai Twitch** : les tests utilisent un faux Twitch (jeton révoqué, renouvellement refusé, autorisation perdue).
- **The connector page tells the truth.** "Connected" only when Twitch really accepts the authorization. Otherwise "To renew" or "Missing permissions" (in plain words: "see your followers"), with one button at the top. The green "Twitch answers normally" only says that Twitch itself is up.
- **It notices within minutes.** At once when a module is refused, otherwise a check every 10 minutes. Red dot in the menu, one line in the site log (once per change, never per check).
- **One e-mail per problem** after 10 minutes, one when all is back, none if you turn off "E-mail me when Twitch needs a new authorization". The connector asks for the right to send an e-mail for this.
- **No more dead end.** "My Twitch channel" shows "Authorize again with Twitch" when followers or paying subscribers are frozen, even if the connector believed all was fine. "Community statistics" says what to do, and the assistant tools say why a figure is frozen.
- **Not verified on the real Twitch**: the tests use a fake Twitch (revoked token, refused refresh, lost permission).

### Pour les développeurs

- Twitch connector 1.5.0: `health.mjs` (`verify`, `record`, `noteScope`, `mailStep`, `sweep`), `health` on each connection document, service `twitch.api` v3 gains `health` (read only) and `report`, `connectLink({ force })`, refresh classification (400 renew, 401/403 application, 429 rate, other temporary with backoff), task `check`, `adminBadge`, `logEvents`, permission `mail`, setting `healthMail`, MCP `connector_twitch_status`. My Twitch channel 2.3.2 and Community statistics 1.2.3: see `docs/changelog-parts/twitch-auth-health.md`.
- Tests: `tests/twitch-connector-health.test.mjs`, `tests/twitch-channel-auth.test.mjs`; captures `docs/captures/ergonomie-twitch-auth/`.

## 1.69.0 — 2026-11-12

*En bref : la Mascotte (1.4.0) anime aussi la mascotte du coin de votre site, avec les mêmes animations que sur l'overlay (rien de plus à régler, aucun son, rien de téléchargé avant qu'elle se montre), et votre propre son devient un vrai fichier son (MP3, OGG, WAV, M4A ou AAC) envoyé dans l'onglet « Voix ». Elle demande maintenant Curiosa 0.10.0. Ce que vous aviez déjà réglé continue de marcher, et sans animation la mascotte du coin est exactement ce qu'elle était.*

*In short: the Mascot (1.4.0) also animates the mascot in the corner of your site, with the same animations as on the overlay (nothing more to set, no sound, nothing downloaded before it shows), and your own sound becomes a real sound file (MP3, OGG, WAV, M4A or AAC) sent in the "Voice" tab. It now needs Curiosa 0.10.0. What you already set keeps working, and without an animation the corner mascot is exactly what it was.*

### Nouveautés

- **La mascotte du coin de votre site bouge aussi.** L'animation d'attente joue sur son avatar, et quand une bulle s'ouvre l'animation de parole joue le temps de lire la phrase, puis celle d'attente revient. Les mêmes images que sur l'overlay : vous les envoyez une fois, dans l'onglet « Animation ». Rien ne bouge dans la page : l'image se pose sur l'avatar, qui garde sa taille.
- **Silencieuse et légère.** Aucun son sur les pages de votre site. Rien n'est téléchargé avant que la mascotte se montre. Un onglet caché arrête les images ; avec « mouvement réduit », seule la première image est montrée.
- **Limites, en toute honnêteté.** Une page ne peut pas figer un GIF animé : avec « mouvement réduit », le dessin reste. Un onglet caché ne peut pas arrêter un GIF (le navigateur le ralentit). Vérifié dans un vrai navigateur (Chrome) ; pas sur tous les appareils.
- **Votre propre son est un vrai fichier son** (MP3, OGG, WAV, M4A ou AAC), envoyé dans l'onglet « Voix », là où il sert, avec un lecteur pour l'écouter. Le champ n'apparaît qu'avec « Votre propre son » et avec les petits sons réglés sur « Votre propre son ». OGG ou WAV sont les meilleurs pour les petits sons (MP3 et AAC commencent par un petit silence). 4 Mo au plus ; le fichier que vous remplacez ou retirez est supprimé de votre site.
- **Rien à convertir.** Un court son MP4 ou WebM choisi avec la version précédente continue de marcher (l'ancien réglage est maintenant sous « Fichier son d'avant », avancé) ; un son envoyé dans le formulaire passe avant.
- **L'administration le montre.** L'aperçu de l'onglet « Ma mascotte » montre la première image de l'animation d'attente, et l'onglet « Animation » a un lien pour la voir sur votre site.
- **The mascot in the corner of your site moves too.** The idle animation plays over its avatar, and when a bubble opens the talking animation plays for the time the sentence takes to read, then the idle one comes back. Same pictures as on the overlay: you send them once, in the "Animation" tab. Nothing moves on the page: the picture lies over the avatar, which keeps its size.
- **Silent and light.** No sound on the pages of your site. Nothing is downloaded before the mascot shows. A hidden tab stops the pictures; with reduced motion only the first picture shows.
- **Honest limits.** A page cannot freeze an animated GIF: with reduced motion the plain drawing stays. A hidden tab cannot stop a GIF (the browser slows it down). Checked in a real browser (Chrome); not on every device.
- **Your own sound is a real sound file** (MP3, OGG, WAV, M4A or AAC), sent in the "Voice" tab, right where it is used, with a player to listen to it. The field shows with "Your own sound" and with the blips set to "Your own sound". OGG or WAV are best for the blips (MP3 and AAC begin with a tiny silence). 4 MB at most; the file you replace or remove is deleted from your site.
- **Nothing to convert.** A short MP4 or WebM sound chosen with the previous version keeps working (the old setting is now under "Older sound file", advanced); a sound sent in the form wins over it.
- **The admin shows it.** The preview of the tab "My mascot" shows the first picture of the idle animation, and the "Animation" tab has a link to see it on your site.

### Pour les développeurs

- Mascot 1.4.0 (1.3.0 and 1.4.0 ship together): `mascotSiteAnim` (`play.mjs`) is appended to the visitor script only when an animation is set (`MutationObserver` on the mascot, its bubble and its avatar; `client.mjs` untouched: with nothing set, `code`, `cfg` and the style sheet address are byte for byte those of 1.2.0); `ANIM_CSS` served by `mascot.css?a=1`. Audio: `AUDIO_EXTS`, `SOUND_EXTS` (audio + `mp4|webm`), `uploadAudio`, `soundOf`; `kind: "audio"` field in the Voice form; `voiceFile` is `type: "audio"` (advanced); `minCore` 0.10.0. Détail : `docs/changelog-parts/mascot-site-animation.md`, `docs/changelog-parts/mascot-audio.md`.
- Tests: `tests/mascot-site-anim.test.mjs` (the visitor script in the fake browser with a `MutationObserver`), three audio tests in `tests/mascot-motion.test.mjs` (core 0.10.0); real Chrome checks in `tests/visual/render-site-mascot.mjs` and `shoot-site-mascot.cjs`.

## 1.68.0 — 2026-11-12

*En bref : l'Overlay alertes (1.7.0) peut jouer votre propre fichier son pour chaque type d'alerte (MP3, Ogg, WAV, M4A ou AAC). Demande Curiosa 0.10.0. Rien à régler : aucun fichier son tant que vous n'en ajoutez pas.*

*In short: the Alerts overlay (1.7.0) can play your own sound file for each type of alert (MP3, Ogg, WAV, M4A or AAC). Needs Curiosa 0.10.0. Nothing to set up: no sound file until you add one.*

### Nouveautés

- **Un fichier son pour chaque type d'alerte**, envoyé dans la fenêtre du type sous « Plus d'options ». Il joue à la place du son intégré, une fois par alerte, et s'arrête quand l'alerte part. Il reste sur votre site. Cochez « Jouer un son avec chaque alerte » pour qu'il joue. Non vérifié sur un OBS en direct.
- **A sound file for each type of alert**, sent in the window of the type under "More options". It plays instead of the built-in sound, once per alert, and stops when the alert goes. It stays on your site. Tick "Play a sound with each alert" for it to play. Not verified on a live OBS.

### Pour les développeurs

- Alerts overlay 1.7.0: `AUDIO_RE` and per-type `audio`, `kind: "audio"` field in the edit window (validated again, kept with `files.claim` / `remove`), `AUDIO_SCRIPT` in the page only when sounds are on and a type has a file; `minCore` 0.10.0; MCP `hasSoundFile`. Détail : `docs/changelog-parts/alerts-sound-file.md`.
- Test: `tests/alerts-twitch-sound-file.test.mjs`.

## 1.67.0 — 2026-11-12

*En bref : la Mascotte (1.2.0) peut bouger et parler sur votre overlay. Une animation d'attente et une animation de parole (une image animée ou plusieurs images), qui durent le temps de lire la phrase ; une voix au choix (petits sons, voix de l'ordinateur ou votre propre son) ; et un réglage pour ne la montrer que quand elle parle. Un aperçu en direct avec un bouton pour tester. Nouvelle permission : fichiers (elle garde les images que vous envoyez). Elle demande maintenant Curiosa 0.6.5. Rien à régler : sans animation, sans voix et avec « Toujours », l'overlay est exactement ce qu'il était.*

*In short: the Mascot (1.2.0) can move and speak on your overlay. An animation while it waits and one while it speaks (one animated picture or several pictures), lasting as long as the sentence takes to read; a voice of your choice (short sounds, the voice of your computer or your own sound); and a setting to show it only while it speaks. A live preview with a test button. New permission: files (it keeps the pictures you send). It now needs Curiosa 0.6.5. Nothing to set up: with no animation, no voice and "Always", the overlay is exactly what it was.*

### Nouveautés

- **Choisissez quand la mascotte se montre sur votre overlay** : toujours (comme avant), ou seulement quand elle parle : elle arrive avec chaque phrase, repart quand elle a été lue et reste cachée jusqu'à la suivante. C'est une option de l'élément dans l'éditeur d'overlay.
- **Une animation d'attente et une animation de parole**, faites d'une image animée (GIF) ou de plusieurs images qui se suivent. Le nouvel onglet « Animation » a un aperçu en direct avec un bouton « Jouer l'animation de parole ». Les images s'ajoutent une par une et se déplacent avec des boutons ; 24 au plus, 3 Mo par animation, seulement des images envoyées sur votre site.
- **La mascotte parle le temps de lire la phrase** : sa longueur sur une vitesse de lecture (lente, normale, rapide), entre 2 et 12 secondes par défaut. L'onglet montre ce que cela donne pour 20, 60 et 140 caractères.
- **Une voix, dans le nouvel onglet « Voix »** : aucune (par défaut), petits sons (un par lettre, avec des modèles ou votre propre son, plus aigu ou plus grave selon les lettres), la voix de votre ordinateur (s'il n'en a pas, des petits sons la remplacent et l'aperçu le dit en mots simples) ou votre propre son. Seuls les réglages de la voix choisie sont montrés, et un bouton « Tester la voix » la joue dans l'aperçu.
- **Limites, en toute honnêteté.** L'animation, la voix et la visibilité concernent l'élément d'overlay ; la mascotte du coin du site garde son dessin et reste silencieuse. Une page ne peut pas mettre un GIF en pause ni le rembobiner (un GIF de parole est relancé en le rechargeant ; prenez plusieurs images pour un départ exact ; avec « mouvement réduit », le dessin est montré à la place). Le site n'accepte pas encore de fichier audio : « votre propre son » est le son d'une courte vidéo MP4 ou WebM. Pas vérifié sur toutes les versions d'OBS.
- **Votre assistant IA peut lire comment la mascotte bouge et parle, et changer la durée de parole, la vitesse des animations et la voix** (non accordé d'office). Il ne peut pas envoyer d'images ni de sons.
- **Choose when the mascot shows on your overlay**: always (as before), or only while it speaks: it comes in with each sentence, leaves when it has been read and stays hidden until the next one. It is an option of the element in the overlay editor.
- **An animation while it waits and one while it speaks**, made of one animated picture (GIF) or of several pictures shown one after the other. The new "Animation" tab has a live preview with a "Play talking animation" button. Pictures are added one at a time and moved up or down with buttons; 24 at most, 3 MB per animation, only pictures sent to your site.
- **The mascot speaks for as long as the sentence takes to read**: its length over a reading speed (slow, normal, fast), between 2 and 12 seconds by default. The tab shows what that gives for 20, 60 and 140 characters.
- **A voice, in the new "Voice" tab**: none (default), short sounds (one per letter, with presets or your own sound, higher or lower according to the letters), the voice of your computer (when it has none, short sounds replace it and the preview says so in plain words) or your own sound. Only the settings of the chosen voice are shown, and a "Test the voice" button plays it in the preview.
- **Honest limits.** Animation, voice and visibility are for the overlay element; the corner mascot of the site keeps its drawing and stays silent. A page cannot pause or rewind a GIF (a talking GIF is restarted by loading it again; use several pictures for an exact start; with reduced motion the drawing is shown instead). The site takes no audio file yet: "your own sound" is the sound of a short MP4 or WebM file. Not checked on every OBS version.
- **Your AI assistant can read how the mascot moves and speaks, and change the talking time, the animation speed and the voice** (not granted by default). It cannot upload pictures or sounds.

### Pour les développeurs

- Mascot 1.2.0: `talkSeconds` (pure, the page runs the same source), `blipPlan` (one blip per letter, deterministic, semitones), `normalizeAnim`, `normalizeVoice`, `voiceForPage`, `SOUND_EXTS` (the one place to extend when the core accepts audio). `play.mjs`: `mascotPlayer` and `mascotVoice` (Web Audio blips, decoded-once sample blips with `playbackRate = 2^(semitones/12)` clamped to 0.5 to 2.5, `speechSynthesis`, `Audio`). The moving page exists only when something is set (`needsMotion`); otherwise the page is byte for byte the 1.1.1 page. Element option `visibility`; shared transition settings (`scripts/gen-transition.mjs` lists `mascot`). Permission `files`; `minCore` 0.6.5; MCP `mascot_animation_get` / `mascot_animation_update`, French texts of the four tools in `i18n`. Détail : `docs/changelog-parts/mascot-animation.md`.
- Tests: `tests/mascot-motion.test.mjs` (the real page in a fake browser with a fake `AudioContext`, `decodeAudioData`, `speechSynthesis` and `Audio`); `tests/helpers/mascotStageDom.mjs`; captures scripts `tests/visual/render-mascot.mjs` and `shoot-mascot.cjs`.

## 1.66.0 — 2026-11-12

*En bref : l'Overlay alertes (1.6.0) peut montrer le message de votre public, lire les alertes à voix haute (éteint par défaut), montrer un GIF ou une vidéo seuls, et filtrer ce qui s'affiche avec une modération simple. Activité Twitch (1.3.0) ajoute au dock d'OBS des interrupteurs pour les alertes, la voix et la coupure, et les textes en attente. Rien à régler : la voix est éteinte, la liste de mots bloqués est vide. Mettez les deux modules à jour ensemble.*

*In short: the Alerts overlay (1.6.0) can show your viewers' messages, read alerts aloud (off by default), show a GIF or a video alone, and filter what is shown with a basic moderation. Twitch activity (1.3.0) adds to the OBS dock switches for alerts, voice and mute, and the texts waiting. Nothing to set up: the voice is off, the blocked-word list is empty. Update both modules together.*

### Nouveautés

- **Choisissez ce que montre chaque type** : le texte, une image (GIF) seule, ou une vidéo seule, avec son propre son si vous le voulez. Jusqu'à six vidéos dans le nouvel onglet « Vidéos ».
- **Montrez le message de votre public** (réabonnements, bits, récompenses), coupé à la longueur choisie.
- **Lisez les alertes à voix haute** avec la voix de votre ordinateur (éteint par défaut). Vous choisissez ce qui est lu par type ; la page dit si elle ne voit aucune voix.
- **Une modération simple avant tout affichage ou lecture** : liens, majuscules, répétitions et votre liste de mots bloqués (vide au départ). Un texte refusé montre l'alerte sans lui, ou retient toute l'alerte pour vous. C'est un filtre simple, pas un remplaçant d'AutoMod de Twitch.
- **Dans le dock d'OBS** : interrupteurs pour les alertes, la voix et la coupure, boutons pour arrêter la lecture et passer l'alerte, textes en attente avec « Accepter quand même » ou « Écarter ». Le journal marque les lignes dont le texte a été masqué.
- **Non vérifié sur un OBS en direct** : les voix dépendent de votre ordinateur et d'OBS. Les fichiers de son personnels restent impossibles pour l'instant (images et vidéos seulement).
- **Choose what each type shows**: the text, a picture (GIF) alone, or a video alone, with its own sound if you want. Up to six videos in the new "Videos" tab.
- **Show your viewers' messages** (resubs, bits, rewards), cut at the length you choose.
- **Read alerts aloud** with the voice of your computer (off by default). You choose what is read per type; the page says if it sees no voice.
- **A basic moderation before anything is shown or read**: links, capital letters, repeats and your list of blocked words (empty at first). A refused text shows the alert without it, or holds the whole alert for you. It is a simple filter, not a replacement for Twitch AutoMod.
- **In the OBS dock**: switches for alerts, voice and mute, buttons to stop the speech and skip the alert, texts waiting with "Accept anyway" or "Dismiss". The journal marks the lines whose text was hidden.
- **Not verified on a live OBS**: voices depend on your computer and on OBS. Custom sound files are not possible yet (images and videos only).

### Pour les développeurs

- Alerts overlay 1.6.0: `moderation.mjs` (pure), per-type `present/video/videoSound/viewer/viewerMax/tts`, `config.tts`, `config.moderation`, controls and voice report in `twitch.mjs`, tabs `viewers` and `media` (six settings of type video), service `alerts.queue` version 2, optional service `twitch.journal`, MCP `voice_moderation_get`, `voice_moderation_update`, `held_text_decide`. Détail : `docs/changelog-parts/alerts-voice.md`.
- Twitch activity 1.3.0: service `twitch.journal.flag`, dock switches and texts waiting.
- Tests: `tests/alerts-twitch-voice.test.mjs`, `tests/twitch-events-voice-dock.test.mjs`, one more end-to-end case.

## 1.65.0 — 2026-11-12

*En bref : l'Overlay alertes (1.5.0) peut donner à chaque type d'alerte Twitch une image, un son et sa façon d'arriver, et montre un aperçu et une soirée type à l'écran avant le direct. Les sons sont fabriqués par la page elle-même (rien à envoyer) et éteints par défaut. Nouvelle permission : fichiers (il garde les images que vous envoyez). Activité Twitch (1.2.1) allège sa vérification de chaque minute. Rien à régler.*

*In short: the Alerts overlay (1.5.0) can give each type of Twitch alert a picture, a sound and its own way of entering, and shows a preview and a sample evening on screen before you go live. Sounds are made by the page itself (nothing to upload) and are off by default. New permission: files (it keeps the pictures you send). Twitch activity (1.2.1) lightens its check every minute. Nothing to set up.*

### Nouveautés

- **Une image pour chaque type d'alerte**, montrée au-dessus du texte. Envoyez-la dans la fenêtre du type, sous « Plus d'options ». L'image reste sur votre site ; rien n'est chargé d'ailleurs.
- **Un son pour chaque type** (carillon, cloche, pop, fanfare), fabriqué par la page elle-même, donc rien à envoyer. Éteint tant que vous ne cochez pas « Jouer un son avec chaque alerte » ; le volume est un réglage avancé.
- **Choisissez comment chaque type arrive et repart** (glissement depuis un côté, fondu, rebond, zoom, instantané), ou gardez le réglage du module.
- **Voyez le résultat avant de passer en direct** : des cartes d'exemple, une vignette et la phrase de chaque type, et un bouton « Montrer une soirée type à l'écran » qui envoie cinq alertes d'exemple l'une après l'autre.
- **Les fichiers de son personnels ne sont pas encore possibles** : le site n'accepte que des images et des vidéos à l'envoi. Votre assistant IA peut régler le son et la façon d'arriver, pas l'image.
- **A picture for each type of alert**, shown above the text. Send it in the window of the type, under "More options". The picture stays on your site; nothing is loaded from elsewhere.
- **A sound for each type** (chime, bell, pop, fanfare), made by the page itself, so nothing to upload. Off until you tick "Play a sound with each alert"; the volume is an advanced setting.
- **Choose how each type enters and leaves** (slide from a side, fade, jiggle, pop, instant), or keep the module setting.
- **See it before going live**: sample cards, a thumbnail and the sentence of each type, and a button "Show a sample evening on screen" that sends five sample alerts one after the other.
- **Custom sound files are not possible yet**: the site only accepts images and videos as uploads. Your AI assistant can set the sound and the way of entering, not the picture.

### Pour les développeurs

- Alerts overlay 1.5.0: per-type `sound` (closed list), `anim` (the modes of `transition.mjs`) and `image` (`IMAGE_RE`, `/uploads/<uuid>.(png|jpg|webp|gif)`), carried by each alert (groups keep them); `files.claim` / `files.remove` on save; thumbnails, an escaped `html` preview and the action `simulate`. The page code for pictures, sounds and per-type transitions exists only when Twitch activity is installed (sounds: only when switched on). Permission `files`; settings `twitchSounds` and `soundVolume` (advanced). Détail : `docs/changelog-parts/alerts-look.md`.
- Twitch activity 1.2.1: the one-minute check no longer asks the connector twice and no longer rewrites the permission request every minute.
- Tests: `tests/alerts-twitch-look.test.mjs` (the real page with a fake `AudioContext`); `tests/helpers/overlayPageDom.mjs` accepts `globals`.

## 1.64.0 — 2026-11-12

*En bref : Activité Twitch (1.2.0) et Overlay alertes (1.4.1) deviennent plus robustes. Après une coupure (redémarrage, mise à jour, panne, connexion expirée), les follows et abonnements manqués sont recherchés et marqués « peut-être manqué ». L'écoute est vérifiée chaque minute, et vous êtes prévenu par e-mail quand elle s'arrête. Nouvelle permission pour Activité Twitch : e-mail. Rien à régler.*

*In short: Twitch activity (1.2.0) and the Alerts overlay (1.4.1) become more robust. After a gap (restart, update, outage, expired connection) the follows and subs you missed are looked up and marked "possibly missed". The listening is checked every minute and you are warned by e-mail when it stops. New permission for Twitch activity: e-mail. Nothing to set up.*

### Nouveautés

- **Après une coupure, les follows et abonnements manqués sont recherchés** et ajoutés au journal, marqués « peut-être manqué » ; l'overlay alertes les montre encore dans l'heure. Les cadeaux, bits, raids et trains d'enthousiasme ne peuvent pas être relus après coup : ils sont perdus s'ils sont manqués.
- **L'écoute est vérifiée chaque minute**, et non toutes les cinq.
- **Vous êtes prévenu par e-mail quand l'écoute s'arrête** (connexion à renouveler, abonnement retiré, site injoignable, Twitch en panne depuis 30 minutes) : un e-mail par problème, et un au retour. Jamais pour une installation neuve. Vous pouvez le couper.
- **Un avertissement quand vous êtes en direct depuis des heures sans aucun événement** (3 heures par défaut, réglage avancé). Un direct calme est normal : on vous demande seulement de vérifier.
- **Pendant une mise à jour du site**, Twitch est invité à réessayer un peu plus tard : rien n'est perdu et rien n'est compté deux fois.
- **After a gap, the follows and subs you missed are looked up** and added to the journal, marked "possibly missed"; the alerts overlay still shows them within the hour. Gifts, bits, raids and hype trains cannot be read afterwards: they are lost if missed.
- **The listening is checked every minute**, not every five.
- **You are warned by e-mail when listening stops** (connection to renew, subscription revoked, site not reachable, Twitch down for 30 minutes): one e-mail per problem, and one when all is back. Never for a fresh install. You can switch it off.
- **A warning when you are live for hours without any event** (3 hours by default, advanced setting). A quiet stream is normal: it only asks you to check.
- **During a site update**, Twitch is asked to try again a little later: nothing is lost and nothing is counted twice.

### Pour les développeurs

- Twitch activity 1.2.0: `cycle.mjs` (one pass: subscriptions, gap detection from `okAt` / `checkedAt` / `gapSince`, catch-up, health), `catchup.mjs` (followers by date, subscribers against the baseline `subLogins`, stable keys, 50 lines a gap), `health.mjs` (assessment, grace delays, one mail per problem, again after 24 h, one when back), webhook `503` + `Retry-After` on a storage failure, task `listen` every minute, permission `mail`, settings `healthMail` and `silentHours`. The topic cache is invalidated by every new line. Détail : `docs/changelog-parts/events-robust.md`.
- Alerts overlay 1.4.1: a `missed` line is kept up to an hour; the topic is read with the largest limit (200).
- Tests: `tests/twitch-events-robust.test.mjs` and the end-to-end `tests/twitch-alerts-e2e.test.mjs` (both modules, a fake Twitch that signs like the real one).

## 1.63.0 — 2026-11-12

*En bref : Activité Twitch (1.1.0) a maintenant un dock pour OBS : votre journal d'événements en direct, avec un bouton « Rejouer » sur chaque ligne, une pause des alertes, « Vider la file » et un test. Il suffit de copier l'adresse de l'onglet « Dock OBS » dans OBS (Docks > Docks de navigateur personnalisés). Rien d'autre à régler, aucune nouvelle permission. Rejouer et mettre en pause demandent l'Overlay alertes 1.4.0.*

*In short: Twitch activity (1.1.0) now has an OBS dock: your live event journal, with a "Replay" button on each line, a pause for the alerts, "Empty the queue" and a test. Copy the address of the "OBS dock" tab into OBS (Docks > Custom browser docks). Nothing else to set up, no new permission. Replaying and pausing need the Alerts overlay 1.4.0.*

### Nouveautés

- **Un dock pour OBS montre vos événements en direct**, du plus récent au plus ancien : une pastille colorée et écrite, le pseudo, le montant, l'heure (« il y a 2 min ») et un bouton **Rejouer** sur chaque ligne. Il tient dans un panneau étroit (environ 280 px) comme dans un large, sombre par défaut.
- **« Ce direct », « 24 h » ou « Tout »**, un filtre par type et une recherche. « Ce direct » est le choix par défaut pendant votre direct.
- **Rejouer montre de nouveau l'alerte avec les mêmes données**, même si ce type est éteint. Un double clic n'envoie qu'une alerte ; le bouton dit « Rejoué ✓ ».
- **Trois boutons de plus pour un direct** : Pause des alertes / Reprendre (les alertes sont retenues, rien n'est perdu), Vider la file et Tester (un menu de types).
- **Si le site redémarre, le dock dit « Reconnexion… » et revient tout seul.** L'adresse est secrète ; « Créer une nouvelle adresse » arrête tout de suite l'ancien dock (rechargez le dock dans OBS).
- **An OBS dock shows your events live**, newest first: a coloured and written badge, the name, the amount, the time ("2 min ago") and a **Replay** button on each line. It fits a narrow panel (about 280 px) as well as a wide one, dark by default.
- **"This stream", "24 h" or "All kept"**, a filter by type and a search field. "This stream" is the default while you are live.
- **Replay shows the alert again with the same data**, even if that type is switched off. A double click sends one alert; the button says "Replayed ✓".
- **Three more buttons for a live**: Pause alerts / Resume (the alerts are held, nothing is lost), Empty the queue and Test (a menu of types).
- **If the site restarts, the dock says "Reconnecting…" and comes back by itself.** The address is secret; "Make a new address" stops the old dock at once (reload the dock in OBS).

### Pour les développeurs

- Twitch activity 1.1.0: `dock.mjs` (page: one script, nonce policy, no colour or font written, `--cur-*` tokens), `dockapi.mjs` (secret `dockSecret`, constant-time compare, 30 wrong keys a minute then 429, routes `dock`, `dock-data` (90 a minute), `dock-act` (40 a minute)), `dockpure.mjs` (the same source runs in the page and in the tests), `dockkit.mjs` (copy of the look helpers of `twitch-raid/dock.mjs`, a test fails on drift), `describe.mjs` (shared with the admin page). Optional need `alerts.queue`. Détail : `docs/changelog-parts/events-dock.md`.
- Tests: `tests/twitch-events-dock.test.mjs` (including the whole page script run in a fake browser).

## 1.62.0 — 2026-11-12

*En bref : l'Overlay alertes (1.4.0) affiche maintenant vos alertes Twitch, l'une après l'autre : follows, abonnements, cadeaux, bits, raids, début et fin de direct, trains d'enthousiasme. Un onglet « Événements Twitch » règle chaque type (texte, durée, minimum), les rafales sont groupées et une pause retient les alertes sans en perdre. Il faut pour cela le module Activité Twitch (1.61.0) ; sans lui, rien ne change. Nouvelle permission : stockage.*

*In short: the Alerts overlay (1.4.0) now shows your Twitch alerts, one after the other: follows, subscriptions, gifts, bits, raids, stream start and end, hype trains. A "Twitch events" tab sets each type (text, duration, minimum), bursts are grouped and a pause holds the alerts without losing any. It needs the module Twitch activity (1.61.0); without it nothing changes. New permission: storage.*

### Nouveautés

- **Les événements Twitch s'affichent en alertes**, l'une après l'autre : une alerte ne remplace jamais celle qui est à l'écran, et une courte pause (1 seconde par défaut) sépare deux alertes.
- **Un onglet « Événements Twitch »** : pour chaque type, un interrupteur, le texte, la durée à l'écran et un minimum (bits, abonnements offerts, personnes). Trois styles de texte prêts à l'emploi, un test par type, une liste de pseudos à ignorer. Les messages écrits par le public restent cachés sauf si vous cochez « Afficher les messages joints aux alertes ».
- **Les rafales deviennent une seule alerte** : les cadeaux d'une même personne (« Camille offre 5 abonnements »), les nombreux follows d'affilée (« 12 nouveaux follows »). Un raid, un abonnement ou des bits ne sont jamais retardés.
- **Une pause qui ne perd rien** : les alertes sont retenues dans l'ordre et sortent à la reprise ; « Vider la file » retire ce qui attend et vide l'écran. Rien ne s'affiche deux fois après un redémarrage, et rien de ce qui attendait n'est perdu.
- **Les deux boutons « Envoyer » de la page disent ce qu'ils font** (« Envoyer l'alerte de test », « Envoyer le faux Super Chat »). Votre assistant IA peut lire et changer les textes des alertes.
- **Twitch events now show as alerts**, one after the other: an alert never replaces the one on screen, and a short pause (1 second by default) separates two alerts.
- **A "Twitch events" tab**: for each type a switch, the text, the time on screen and a minimum (bits, gifted subs, viewers). Three ready-made text styles, a test per type, a list of names to ignore. Messages written by viewers stay hidden unless you tick "Show the messages that come with an alert".
- **Bursts become one alert**: gifts by the same person ("Camille gifts 5 subs"), many follows in a row ("12 new followers"). A raid, a sub or bits are never delayed.
- **A pause that loses nothing**: alerts are held in order and come out when you resume; "Empty the queue" drops what waits and clears the screen. Nothing is shown twice after a restart, and nothing that was waiting is lost.
- **The two "Send" buttons of the page now say what they do** ("Send the test alert", "Send the fake Super Chat"). Your AI assistant can read and change the texts of the alerts.

### Pour les développeurs

- Alerts overlay 1.4.0: `twitch.mjs` (pure engine and per-overlay state: templates, `alertFor`, `groupBurst`, staging window, pause/held, ids already shown; collection `twitchAlerts`), `twitch-admin.mjs` (tab, edit window, actions, MCP `alert_templates_get` / `alert_template_update`). Topic `twitch.event` consumed (optional), service `alerts.queue` offered (`each`: `state`, `pause`, `resume`, `clear`). Permissions `storage` and `mcp` added; four settings on the new tab `twitch`.
- The page changes ONLY when Twitch activity is installed (title, per-alert duration, pause, clear, queue for everything); otherwise it is byte for byte the page of before (non-regression goldens unchanged). A pushed alert can ask to replace the current one with `{ "queue": false }`. Détail : `docs/changelog-parts/alerts-twitch.md`.
- Tests: `tests/alerts-twitch.test.mjs`; version and settings assertions of `tests/alerts-overlay-youtube.test.mjs` and `tests/overlay-elements-alerts.test.mjs` updated; `docs/TOPICS.md` lists the service `alerts.queue`.

## 1.61.0 — 2026-11-12

*En bref : un nouveau module, Activité Twitch (1.0.0), reçoit ce qui se passe sur votre chaîne (follows, abonnements, cadeaux, bits, raids, début et fin de direct, trains d'enthousiasme) et le garde dans un journal que vous pouvez chercher, tester et rejouer. Le Connecteur Twitch (1.4.0) peut demander trois accords de plus : après la mise à jour, autorisez de nouveau chez Twitch, une seule fois. Les alertes à l'écran arrivent dans la version suivante.*

*In short: a new module, Twitch activity (1.0.0), receives what happens on your channel (follows, subscriptions, gifts, bits, raids, stream start and end, hype trains) and keeps it in a journal you can search, test and replay. The Twitch connector (1.4.0) can ask for three more permissions: after the update, allow again at Twitch, once. The alerts on screen come in the next version.*

### Nouveautés

- **Votre site reçoit ce qui se passe sur votre chaîne Twitch.** Follows, abonnements, réabonnements, abonnements offerts, bits, raids reçus, début et fin de direct, trains d'enthousiasme (et, si vous le voulez, récompenses en points de chaîne). Chaque événement est gardé une seule fois dans un journal, même si Twitch l'envoie deux fois ou si votre site redémarre.
- **Une page pour lire, chercher, tester et rejouer.** Recherche en direct, filtre par type, un interrupteur et un bouton « Envoyer un test » par type (exemples réalistes). Une ligne d'état dit tout de suite si le site a cessé d'écouter et ce qu'il faut faire.
- **Autorisez de nouveau chez Twitch, une fois.** Les bits et les trains d'enthousiasme demandent deux accords de plus ; la page dit lesquels et montre le bouton. Les autres types fonctionnent en attendant. Votre site doit avoir une adresse publique sécurisée (https).
- **Seulement des données publiques, gardées 30 jours par défaut** (pseudos, montants, message public d'un réabonnement ou de bits). Vous choisissez la durée, de 1 à 365 jours.
- **Les événements sont partagés avec vos autres modules** (sujet `twitch.event`). Votre assistant IA peut lire le journal, vérifier l'écoute et rejouer une alerte.
- **Your site receives what happens on your Twitch channel.** Follows, subscriptions, resubs, gifted subs, bits, incoming raids, stream start and end, hype trains (and, if you want, channel point rewards). Each event is kept once in a journal, even if Twitch sends it twice or your site restarts.
- **A page to read, search, test and replay.** Live search, a filter by type, a switch and a "Send a test" button for each type (realistic samples). A status line tells you at once if the site stopped listening and what to do.
- **Allow again at Twitch, once.** Bits and hype trains need two more permissions; the page says which ones and shows the button. The other types work meanwhile. Your site needs a public secure address (https).
- **Only public data, kept 30 days by default** (display names, amounts, the public message of a resub or of bits). You choose the duration, from 1 to 365 days.
- **The events are shared with your other modules** (topic `twitch.event`). Your AI assistant can read the journal, check the listening and replay an alert.

### Pour les développeurs

- New module `twitch-events` 1.0.0 (`minCore` 0.6.0; requires `twitch.api` v3 and `twitch.live`). Signed EventSub webhook `/m/<key>/webhook` (own secret, constant-time HMAC, 10 minute window, 100 KB, rate limits), chosen over the WebSocket (README). Journal keyed by the Twitch message id, hourly purge, topic `twitch.event` (`docs/TOPICS.md`), MCP `twitch_events_list`, `twitch_events_status`, `twitch_event_replay`. Détail : `docs/changelog-parts/twitch-events.md`.
- Twitch connector 1.4.0: `EXTRA_SCOPES` gains `bits:read`, `channel:read:hype_train`, `channel:read:redemptions`; no call added.
- Tests: `tests/twitch-events.test.mjs` (fake Twitch that signs like the real one); `tests/srp-guard.test.mjs` lets `twitch_event(s)_*` tools through.
- Not verified against a live Twitch: application token behaviour for these subscriptions, failures before revocation, reward redemption type (README of the module).

## 1.60.0 — 2026-11-12

*En bref : un nouveau « mode collaboration » pour le Bot Twitch (1.14.0) : quand vous streamez avec d'autres personnes dans un chat partagé, un interrupteur fait parler le bot moins tout seul. Désactivé par défaut. Participation (1.8.3) ajoute le même interrupteur à la télécommande. Rien à régler, aucune nouvelle permission.*

*In short: a new "collaboration mode" for the Twitch bot (1.14.0): when you stream with other people in a shared chat, one switch makes the bot talk less on its own. Off by default. Audience (1.8.3) puts the same switch on the remote control. Nothing to set up, no new permission.*

### Nouveautés

- **Un interrupteur « Mode collaboration » sur la page du bot**, juste sous la ligne d'état : son état, depuis quand, ce qu'il fait, quand il s'arrête, et un bouton (« Activer le mode collaboration » / « Arrêter le mode collaboration »). Il reste comme vous l'avez laissé après un redémarrage ou une mise à jour. Dans l'onglet **Bot** de la télécommande (téléphone, dock OBS), un second interrupteur fait la même chose, et votre assistant IA peut l'utiliser (outil `collaboration_mode_set`, désactivé tant que vous ne l'autorisez pas).
- **Les timers sont espacés ou mis en pause.** Deux choix : « Espacer » (par défaut) ou « Mettre en pause » ; en mode espacé, « 1 sur 3 » (par défaut) ou « 1 sur 2 ». Le compte est fait timer par timer et conservé : chaque timer garde son rythme, aucun n'est oublié. En pause, rien ne part, et à la fin les timers repartent de zéro, sans rafale.
- **Les commandes répondent toujours.** La réponse à une commande tapée par une personne du chat n'est jamais coupée.
- **Sous « Plus d'options »** : des attentes plus longues entre deux réponses (1 à 5 fois), couper les autres messages automatiques (l'avis de remboursement ; une récompense qui fait répondre le bot est remboursée au lieu d'être jouée), et une fin automatique après 6 heures par défaut (0 = jamais), pour ne pas laisser le mode activé par oubli. La page dit quand il s'arrêtera.
- **Historique.** Chaque changement est noté dans l'historique du site, avec son origine (page du bot, télécommande, assistant, fin automatique).
- **A "Collaboration mode" switch on the bot page**, right under the status line: its state, since when, what it does, when it ends, and one button ("Start collaboration mode" / "Stop collaboration mode"). It stays as you left it after a restart or an update. On the **Bot** tab of the remote control (phone, OBS dock) a second switch does the same, and your AI assistant can use it (tool `collaboration_mode_set`, off until you allow it).
- **Timers are thinned out or paused.** Two choices: "Thin out" (default) or "Pause"; when thinning, "1 in 3" (default) or "1 in 2". The count is kept timer by timer, so each timer keeps its rhythm and none is forgotten. When paused nothing goes out, and at the end the timers start from zero, with no burst.
- **Commands still answer.** The reply to a command typed by a viewer is never muted.
- **Under "More options"**: longer waits between answers (1 to 5 times), mute the other automatic messages (the refund notice; a reward that makes the bot answer is refunded instead of played), and an automatic end after 6 hours by default (0 = never), so the mode is not left on by mistake. The page says when it will end.
- **History.** Each change is written in the site history with its origin (bot page, remote control, assistant, automatic end).

### Pour les développeurs

- Twitch bot 1.14.0: `collab.mjs` (state `collab` and `collabCfg` in the state document, pure `effective`, `setOn`, `check`), `collabUi.mjs` (bar and form with folded options), thinning in `timers.mjs` (`thin` and `thinSince` per timer in `botTimers`), delays stretched in `engine.mjs`, quiet mode in `redeem.mjs` (refund reason `collab`), remote switch (`collabon` / `collaboff`), MCP `collaboration_mode_set` (write, default off) and `collaborationMode` in `bot_commands_list`, history events `collab.on` / `collab.off`, automatic end settled by the one-minute task. No migration, `minCore` unchanged.
- Audience 1.8.3: journal words for the two gestures; an error of a switch of a module panel is shown under its own switch (field `tg`, `tg1`, ...).
- Tests: `tests/twitch-bot-collab.test.mjs`; the remote layout test accepts one short scroll for the quick-add button in the smallest dock (300 x 420), now that the panel has two switches.

## 1.59.0 — 2026-11-12

*En bref : vous choisissez maintenant comment le bandeau sponsors (1.2.0), le bandeau défilant (1.2.0) et les alertes (1.3.0) arrivent et repartent : depuis la gauche, la droite, le haut ou le bas, en fondu, en rebond, en zoom. Ces trois modules demandent maintenant Curiosa 0.6.0. Rien à régler : sans changement de votre part, tout reste comme avant. Aucune nouvelle permission.*

*In short: you now choose how the sponsor banner (1.2.0), the scrolling banner (1.2.0) and alerts (1.3.0) enter and leave: from the left, right, top or bottom, with a fade, a jiggle or a pop. These three modules now need Curiosa 0.6.0. Nothing to set up: unless you change something, everything stays as before. No new permission.*

### Nouveautés

- **Comment il arrive, comment il part.** Le bandeau sponsors glissait toujours depuis la droite de son cadre. Pour l'arrivée comme pour le départ, vous pouvez choisir : glisser depuis la **gauche**, la **droite**, le **haut** ou le **bas**, depuis le bord le plus proche, **fondu**, **rebond** (une arrivée qui rebondit ; au départ, il se secoue puis s'efface), **zoom** ou **instantané**. « Par défaut » garde le style d'avant ; « Comme l'arrivée » (le choix par défaut pour le départ) joue l'arrivée à l'envers.
- **Où le régler.** Dans les réglages du module, sous « Plus d'options » (pour l'overlay seul), et dans deux options de l'élément d'overlay (« Comme dans les réglages du module » par défaut) : deux éléments dans une même page peuvent donc bouger différemment. Mêmes choix pour le **bandeau défilant** et pour les **alertes**.
- **Durée du mouvement**, de 0,2 à 2 secondes.
- **Moins de mouvement.** Pour les personnes dont l'appareil demande moins d'animations, tout mouvement devient un court fondu.
- **You choose how it enters and how it leaves.** The sponsor banner always slid in from the right of its frame. For the entrance and the exit you can now pick: slide from the **left**, **right**, **top** or **bottom**, from the nearest edge, **fade**, **jiggle** (a bouncy entrance; on the way out, a wobble then a fade), **pop** (zoom) or **instant**. "Default" keeps the previous look; "Same as how it enters" (the default for leaving) plays the entrance backwards.
- **Where.** In the module settings under "More options" (for the standalone overlay) and as two options of the overlay element ("Like the module settings" by default), so two elements in one page can move differently. The same choices exist for the **scrolling banner** and for **alerts**.
- **Length of the movement**, from 0.2 to 2 seconds.
- **Less motion.** For people whose device asks for less motion, any movement becomes a short fade.

### Pour les développeurs

- The code is written once in `scripts/overlay-transition.mjs` (server: `transitionConfig`; client: `ovTransition`, Web Animations API) and copied to `modules/<id>/transition.mjs` by `node scripts/gen-transition.mjs` (checked in `tests/overlay-transition.test.mjs`). The setting texts are written once in `scripts/overlay-transition-labels.mjs`. Keys: `transitionIn`, `transitionOut`, `transitionSeconds`; element options `transitionIn`, `transitionOut`.
- With every choice on "Default" the alerts page is byte for byte the previous one; the sponsor and scrolling banner pages only gained CSS variable fallbacks and the shared function. Skins (`data-ov-part`, tokens, `--ov-anim`) are untouched.

## 1.58.1 — 2026-11-12

*En bref : un élément d'overlay qui n'a rien à dire n'affiche plus rien. Le « Tirage au sort » (Participation 1.8.2) n'apparaît plus une fois les inscriptions fermées. Rien à régler, aucune nouvelle permission.*

*In short: an overlay element with nothing to say now shows nothing. The "Prize draw" (Audience 1.8.2) no longer appears once sign-ups are closed. Nothing to set up, no new permission.*

### Corrections

- **Tirage au sort (Participation 1.8.2) : plus rien à l'écran une fois les inscriptions fermées.** L'élément montre le tirage pendant les inscriptions, puis les personnes tirées (20 secondes, ou jusqu'au prochain tirage avec l'option « Garder les personnes tirées au sort à l'écran »). Aucun tirage, inscriptions fermées sans personne tirée, personnes déjà affichées : le cadre est vide et transparent, sans titre ni libellé. Il se vide aussi tout seul quand l'heure de fin passe.
- **Les autres éléments suivent la même règle.** Planning 2.7.5 (plus de carte « aucun stream »), Statistiques de la communauté 1.2.2, Suggestions de jeux 1.9.2, Mur de remerciements 1.2.4 et Ma Chaîne Twitch 2.3.1 : sans rien à montrer, le cadre est vide, sans fond ni bordure. Le mode test montre toujours un exemple pour placer l'élément.
- **The prize draw element shows nothing once sign-ups are closed.** It shows the draw while sign-ups are open, then the people drawn (20 seconds, or until the next draw with "Keep the people drawn on screen"). No draw, sign-ups closed with nobody drawn, or people already shown: the frame is empty and transparent, with no title or label. It also empties by itself when the end time passes.
- **Other elements follow the same rule.** Planning 2.7.5 (no more "no stream" card), Community statistics 1.2.2, Game suggestions 1.9.2, Thanks wall 1.2.4 and My Twitch channel 2.3.1: with nothing to show, the frame is empty, with no background or border. Test mode still shows a sample so you can place the element.

### Pour les développeurs

- New `tests/overlay-idle.test.mjs`: walks over every overlay element declared in `modules/*/module.json` (19 today), renders it idle and checks that nothing visible is produced and that the test-mode sample still shows. A new element goes to `IDLE` or to `EXEMPT` with a written reason, or the coverage test fails. Exempt: alerts (event-driven), countdown (hides itself after its end message), polls (final results are content), maze (always-moving scene).
- Audience: texts `drawOvClosed` and `drawOvDone` removed (unused).

## 1.58.0 — 2026-11-12

*En bref : Raid Twitch (2.4.0) ajoute deux éléments pour vos pages d'overlay (partenaires à la une, partenaires en direct) et Événements (1.3.0) en ajoute un (prochain événement). Raid Twitch demande maintenant Curiosa 0.5.0. Rien à régler, aucune nouvelle permission.*

*In short: Twitch raid (2.4.0) adds two elements for your overlay pages (featured partners, partners live now) and Events (1.3.0) adds one (next event). Twitch raid now needs Curiosa 0.5.0. Nothing to set up, no new permission.*

### Nouveautés

- **Raid Twitch 2.4.0 : « Partenaires à la une » et « Partenaires en direct ».** Le premier montre les chaînes de votre sélection du moment, avec leur jeu et leur audience. Le second montre tous les partenaires en direct, les moins regardés d'abord (de 1 à 10 chaînes, « et 3 autres en direct » au-delà). Jamais une personne rangée dans « Ne pas montrer », jamais un titre de direct ni une commande de raid. Quand personne n'est en direct, rien ne s'affiche.
- **Événements 1.3.0 : « Prochain événement ».** Il montre le prochain événement publié de votre agenda : titre, jour et heure dans la langue de la page, « Dans 3 jours » et, si vous le souhaitez, le lieu. Rien ne s'affiche quand rien n'est à venir.
- **Raid Twitch : « Nouvelle adresse » change aussi l'adresse de ses éléments d'overlay.** Rechargez ensuite vos pages d'overlay dans OBS.
- **Raid Twitch 2.4.0: "Featured partners" and "Partners live now".** The first shows the channels of your featured picks, with their game and viewers. The second shows every partner who is live, the least watched first (1 to 10 channels, "and 3 more live" beyond). Never a person filed under "Do not show", never a stream title or a raid command. When nobody is live, nothing is drawn.
- **Events 1.3.0: "Next event".** It shows the next published event of your agenda: title, day and time in the language of the page, "In 3 days" and, if you want, the place. Nothing is drawn when nothing is coming up.
- **Twitch raid: "New address" also changes the address of its overlay elements.** Reload your overlay pages in OBS afterwards.

### Pour les développeurs

- `twitch-raid/element.mjs`: `featured` (reads `moment.momentNow`, which never rerolls) and `live` (`source.targets` + `live.liveNow` + `consent.allowedContacts` + the "Never draw" list; up to 500 channels, above that an empty state). Only name, game and viewers leave the module. The address carries the dock secret, added server side; routes `element/:slug` and `element-data/:slug` answer 404 without it. `minCore` is now 0.5.0.
- `events/element.mjs`: `next` (first published, not cancelled, not postponed event whose end is in the future). Public data, no secret; routes `element` and `element-data` (120 requests per minute per visitor).
- Both pages render nothing (the panel stays `hidden`) when there is nothing to show, follow the `--ov-*` tokens and the shared `data-ov-part` names, and show invented names in test mode.

## 1.57.0 — 2026-11-11

*En bref : Ma Chaîne Twitch (2.3.0) dit à votre site quel jeu est en cours, pour qu'une page d'overlay change de skin selon le jeu. Demande Curiosa 0.8.0. Rien à régler, aucune nouvelle permission.*

*In short: My Twitch channel (2.3.0) tells your site which game is on, so that an overlay page can change skin with the game. Needs Curiosa 0.8.0. Nothing to set up, no new permission.*

### Nouveautés

- **Ma Chaîne Twitch 2.3.0 : un skin par jeu.** Dans une page d'overlay, l'onglet « Skin » propose l'interrupteur « Un skin par jeu ». Activé, un tableau avec recherche vous laisse choisir un skin pour chaque jeu déjà diffusé, et le skin change tout seul quand vous changez de jeu. Hors direct ou si Twitch ne répond pas, la page garde son skin par défaut.
- **My Twitch channel 2.3.0: a skin per game.** In an overlay page, the "Skin" tab offers a "Skin per game" switch. Turned on, a searchable table lets you pick a skin for each game already streamed, and the skin changes by itself when you change game. Offline or if Twitch does not answer, the page keeps its default skin.

### Pour les développeurs

- First provider of the overlay context contract of core 0.8.0: `overlayContexts` in `module.json` and `overlayContexts.game.current` / `.values` in `index.mjs` (the game on air, and the games seen in the measured lives). `minCore` of the module is now 0.8.0. No migration. Detail: `docs/changelog-parts/twitch-channel-game-context.md`.

## 1.56.0 — 2026-11-11

*En bref : Story d'annonce (2.14.0) gagne un 14e style, « Hantise » : une enquête de nuit dans une maison sombre. Rien à régler, aucune nouvelle permission.*

*In short: Announcement story (2.14.0) gets a 14th style, "Haunted": a night investigation in a dark house. Nothing to set up, no new permission.*

### Nouveautés

- **Story d'annonce 2.14.0 : le style « Hantise ».** Brume froide bleu-gris, faisceau de lampe de poche jaune pâle qui balaie puis se fixe pendant que la lumière vacille, orbes pâles qui dérivent puis s'effacent, étiquette de preuve pour le jour et l'heure, titre façon écriture à la main, quelques voyants pour le compte à rebours, photos à bord blanc pour le jeu et page de carnet pour votre phrase. Lisible en 9:16 et en 4:5, image fixe sur les 22 % finaux, mention « Made with Curiosa » toujours en bas. Fonctionne avec « Afficher le jour avec l'heure » et avec « Mes styles ». Création originale : rien n'est repris d'un jeu.
- **Announcement story 2.14.0: the "Haunted" style.** Cold blue-grey fog, a flashlight cone in pale lamp yellow that sweeps and settles while the light flickers, faint orbs that drift and fade out, an evidence tag for the day and time, a handwritten-style title, a few LEDs for the countdown, snapshots with a white border for the game and a notebook page for your sentence. Readable in 9:16 and 4:5, a still image for the last 22 %, the "Made with Curiosa" mention always at the bottom. Works with "Show the day with the time" and with "My styles". An original design: nothing is taken from any game.

### Pour les développeurs

- `STYLES` has fourteen ids (`haunt`); `styleHaunt` in `scenes-extra.mjs`; the MCP `style` enums and the variants white list follow `STYLES`. No `minCore` change (stays 0.6.7), no migration. Detail: `docs/changelog-parts/story-haunt.md`.

## 1.55.0 — 2026-11-10

*En bref : Story d'annonce (2.13.0) gagne un 13e style, « Abysse » (terminal d'un vaisseau à la dérive), une date plus grande dans « Épique » et une case « Afficher le jour avec l'heure » pour chaque vidéo. Rien à régler, aucune nouvelle permission.*

*In short: Announcement story (2.13.0) gets a 13th style, "Deep space dread" (the terminal of a derelict ship), a bigger date in "Epic fantasy" and a "Show the day with the time" tick box for each video. Nothing to set up, no new permission.*

### Nouveautés

- **Story d'annonce 2.13.0 : le style « Abysse ».** Fond vert quasi noir avec lignes de balayage, radar discret dont le balayage ralentit puis s'arrête pendant que des points s'allument, lumière de secours qui vacille puis se calme, bandes de danger ambre et noir, capitales à chasse fixe et titre façon pochoir. Lisible en 9:16 et en 4:5, image fixe sur les 22 % finaux, mention « Made with Curiosa » toujours en bas. Il peut servir de base à « Mes styles ». Création originale : rien n'est repris d'un film ou d'un jeu.
- **Announcement story 2.13.0: the "Deep space dread" style.** Near-black green field with scanlines, a faint radar whose sweep slows down and stops while blips light up, an emergency light that flickers then settles, amber and black hazard stripes, monospaced capitals and a stencil-like title. Readable in 9:16 and 4:5, a still image for the last 22 %, the "Made with Curiosa" mention always at the bottom. It can be the base of "My styles". An original design: nothing is taken from any film or game.
- **Story d'annonce 2.13.0 : « Épique », le jour est nettement plus grand.** Le jour et la date sur la bannière (« JEUDI 12 NOVEMBRE ») sont environ 50 % plus grands ; la bannière s'agrandit et tout reste dans les zones sûres.
- **Announcement story 2.13.0: "Epic fantasy", the day is much bigger.** The day and date on the banner ("THURSDAY 12 NOVEMBER") are about 50 % larger; the banner grows and everything stays inside the safe zones.
- **Story d'annonce 2.13.0 : « Afficher le jour avec l'heure », pour chaque vidéo.** Une case à l'étape 2, sous le jour et l'heure (cochée : rien ne change). Décochez-la, par exemple pour une story du jour même, et chaque style montre seulement l'heure, recentrée et agrandie sans trou. L'aperçu, la vidéo, les modèles enregistrés et votre IA (`showDay` de `story_prepare`) la suivent. Un réglage du module du même nom donne la valeur de départ. Un événement sur toute la journée garde son jour.
- **Announcement story 2.13.0: "Show the day with the time", for each video.** A tick box on step 2, under the day and the time (ticked: nothing changes). Untick it, for example for a story the same day, and every style shows only the time, re-centred and enlarged with no empty gap. The preview, the video, saved models and your AI (`showDay` of `story_prepare`) all follow it. A module setting of the same name gives the starting value. An all-day event keeps its day.

### Pour les développeurs

- `STYLES` has thirteen ids (`abyss`); `styleAbyss` in `scenes-extra.mjs`; Epic day line 30 to 46 px; setting `showDay` (simple, default true) and config key `showDay` (explicit true/false only), `buildContent(…, { showDayDefault })`, `showDay` in `story_prepare`. No `minCore` change (stays 0.6.7), no migration. Detail: `docs/changelog-parts/story-abyss.md`.

## 1.54.0 — 2026-11-10

*En bref : Story d'annonce (2.12.0) gagne « Mes styles » : des variantes enregistrées d'un style (la même animation avec d'autres couleurs), créées en mode avancé dans l'administration ou par votre assistant IA. **Demande Curiosa 0.6.7 ou plus.** Aucune nouvelle permission.*

*In short: Announcement story (2.12.0) gets "My styles": saved variants of a style (the same animation with other colours), made in advanced mode in the administration or by your AI assistant. **Needs Curiosa 0.6.7 or later.** No new permission.*

### Nouveautés

- **Story d'annonce 2.12.0 : un onglet « Mes styles » (mode avancé).** Activez-le dans les options avancées. Une liste avec recherche en direct et une petite image des couleurs de chaque style ; « Modifier » ouvre une fenêtre ; « Supprimer le style » dit ce qui sera perdu ; « Ajouter l'exemple » crée un style sur trois fonds en un clic. Un style = un nom, un style de départ parmi les douze, et au choix couleur principale, couleur secondaire, fond, texte et lettres. Une couleur difficile à lire est ajustée toute seule et la page le dit.
- **Announcement story 2.12.0: a "My styles" tab (advanced mode).** Turn it on in the advanced options. A list with live search and a small picture of each style's colours; "Edit" opens a window; "Delete the style" says what is lost; "Add the example" creates one style on three backgrounds in one click. A style = a name, a base style among the twelve, and optionally a main colour, a second colour, a background, a text colour and letters. A colour that is hard to read is adjusted automatically and the page says so.
- **Story d'annonce 2.12.0 : vos styles sont des cartes de plus à l'étape du style.** Après les douze, avec leur aperçu. Ils peuvent être le style par défaut et le style de l'aperçu des deux premières étapes, et les modèles enregistrés s'en souviennent. Si vous en supprimez un, les modèles et le style par défaut reprennent le style de départ, sans erreur.
- **Announcement story 2.12.0: your styles are more cards in the style step.** After the twelve, with their preview. They can be the default style and the style of the preview of the first two steps, and saved models remember them. If you delete one, models and the default use the base style, with no error.
- **Story d'annonce 2.12.0 : votre assistant IA peut les lister, les créer et les modifier** (`style_variants_list`, `style_variant_create`, `style_variant_update`) et préparer une vidéo avec l'un d'eux. **Les deux outils qui écrivent ne sont pas accordés d'office : vous les accordez dans les réglages des assistants.** Ils ne suppriment jamais rien. 30 styles au plus.
- **Announcement story 2.12.0: your AI assistant can list, create and change them** (`style_variants_list`, `style_variant_create`, `style_variant_update`) and prepare a video with one. **The two writing tools are not granted by default: you grant them in the assistants' settings.** They never delete anything. At most 30 styles.

### Pour les développeurs

- **`minCore` of stream-story: 0.2.10 -> 0.6.7** (kit rule `compat.minCore`: rich administration blocks; French texts of the tools). A site on an older core stays on the previous version. New: `variants.mjs`, collection `story_variants`, setting `showVariants`, tab `styles`, route `variant-thumb`, config key `variant`; one validation for the administration and the tools (`checkVariant`). `scenes.mjs` and `scenes-extra.mjs` are loaded by the server too (versioned imports). Detail: `docs/changelog-parts/story-my-styles.md`.

## 1.53.0 — 2026-11-10

*En bref : Story d'annonce (2.11.0) passe à douze styles avec deux nouveaux, « Épique » (cadre doré, bannière, runes, braises) et « Héros » (panneaux inclinés, hexagones, barre qui se remplit). Rien à régler, aucune nouvelle permission.*

*In short: Announcement story (2.11.0) now has twelve styles, with two new ones, "Epic fantasy" (gilded frame, banner, runes, embers) and "Hero arena" (slanted panels, hexagons, a bar that fills up). Nothing to set up, no new permission.*

### Nouveautés

- **Story d'annonce 2.11.0 : le style « Épique ».** Cuir sombre, cadre doré avec des gemmes aux coins, bannière pour la date, traits façon runes, capitales dorées gravées qui s'illuminent une fois en apparaissant, et des braises qui montent puis s'éteignent avant l'image finale.
- **Announcement story 2.11.0: the "Epic fantasy" style.** Dark leather, a gilded frame with gems in the corners, a banner for the date, rune-like strokes, engraved golden capitals that glow once as they appear, and embers that rise then fade out before the final hold.
- **Story d'annonce 2.11.0 : le style « Héros ».** De grands panneaux inclinés dans votre couleur principale et une couleur contrastée, des images en hexagone, des capitales italiques condensées, des chevrons qui ralentissent jusqu'à l'arrêt, et une barre qui se remplit pour le compte à rebours.
- **Announcement story 2.11.0: the "Hero arena" style.** Big slanted panels in your main colour and a contrasting one, hexagon pictures, condensed italic capitals, chevrons that slow down to a stop, and a bar that fills up for the countdown.
- **Story d'annonce 2.11.0 : le même soin que les autres styles.** Lisibles en 9:16 et en 4:5, tout dans la zone sûre, la mention « Made with Curiosa » reste en bas, une image fixe sur les 22 % finaux. Ce sont deux créations originales : rien n'est repris d'un jeu.
- **Announcement story 2.11.0: the same care as the other styles.** Readable in 9:16 and 4:5, everything inside the safe area, the "Made with Curiosa" mention stays at the bottom, a still image for the last 22 %. Both are original designs: nothing is taken from any game.

### Pour les développeurs

- `STYLES` has twelve ids (`epic`, `arena` added), `styleEpic` / `styleArena` in `scenes-extra.mjs`; the MCP `style` enum lists them; `tests/helpers/fakeCanvas.mjs` notes the horizontal scale of a text. No `minCore` change, no migration. Détail : `docs/changelog-parts/story-two-styles.md`.

## 1.52.0 — 2026-11-09

*En bref : Story d'annonce (2.10.0) retient votre style par défaut. Un bouton à la dernière étape, et ce style sert aux nouvelles vidéos et à l'aperçu des deux premières étapes. Rien à régler, aucune nouvelle permission.*

*In short: Announcement story (2.10.0) remembers your default style. One button on the last step, and that style is used by new videos and by the preview of the first two steps. Nothing to set up, no new permission.*

### Nouveautés

- **Story d'annonce 2.10.0 : « Utiliser comme style par défaut » à la dernière étape.** Choisissez une carte de style, cliquez sur le bouton, c'est tout. Les nouvelles vidéos démarrent avec ce style, et l'aperçu des deux premières étapes (l'événement, les informations) le montre au lieu du style simple. La dernière étape permet toujours de changer le style de la vidéo en cours.
- **Announcement story 2.10.0: "Use as my default style" on the last step.** Pick a style card, click the button, done. New videos start in that style, and the preview of the first two steps (event, information) shows it instead of the plain one. The last step still lets you change the style for the video you are making.
- **Story d'annonce 2.10.0 : rien ne change tant que vous n'utilisez pas le bouton.** Les modèles enregistrés gardent leur style. L'assistant prépare les vidéos dans votre style par défaut, sauf s'il en demande un autre ou s'il utilise un modèle.
- **Announcement story 2.10.0: nothing changes until you use the button.** Saved models keep the style they stored. The assistant prepares videos in your default style unless it asks for another one or uses a model.

### Pour les développeurs

- `prefs.style` action (same `story_prefs` document as the mention box, key `defaultStyle`, validated against `STYLES`), `defaultStyle` in the `/data` defaults, `pure.defaultStyleOf` / `previewStyleFor`, `strictPrepare(…, { styleDefault })`. `store.update` replaces the document: both preference writers now keep the other keys. No setting added, no `minCore` change, no migration. Détail : `docs/changelog-parts/story-default-style.md`.

## 1.51.1 — 2026-11-07

*En bref : dans Story d'annonce (2.9.2), la mention « Made with Curiosa » passe tout en bas de la vidéo. Rien à régler, aucune nouvelle permission.*

*In short: in Announcement story (2.9.2), the "Made with Curiosa" mention moves to the very bottom of the video. Nothing to set up, no new permission.*

### Nouveautés

- **Story d'annonce 2.9.2 : la mention « Made with Curiosa » est tout en bas de l'image,** à 60 px du bord et centrée, au lieu d'être juste au-dessus de la zone que Instagram recouvre. Cela concerne les vidéos faites avec la mention cochée. Le format 4:5 y était déjà et reste identique.
- **Announcement story 2.9.2: the "Made with Curiosa" mention sits at the very bottom of the picture,** 60 px from the edge, centred, instead of just above the zone that Instagram covers. This applies to videos made with the mention ticked. The 4:5 format was already there and looks the same.

### Pour les développeurs

- `scenes.mjs`: position of the mention; `tests/stream-story-watermark.test.mjs` follows. Patch bump of the module, no `minCore` change, no migration. Détail : `docs/changelog-parts/story-mention-bottom.md`.

## 1.51.0 — 2026-11-07

*En bref : vingt-huit modules disent eux-mêmes dans quelle rubrique du menu ils se rangent (Contenu, Communauté, Outils ou Connexions) ; trois modules n'embarquent plus le code des conversions de données de leurs premières versions et Statut du live arrête une tâche horaire inutile. Rien à régler, aucune nouvelle permission. Les rubriques demandent Curiosa 0.7.0.*

*In short: twenty-eight modules now say themselves which section of the menu they belong in (Content, Community, Tools or Connections); three modules no longer carry the code that converted data from their first versions, and Live status stops running a useless hourly task. Nothing to set up, no new permission. The sections need Curiosa 0.7.0.*

### Nouveautés

- **Rubriques du menu : 28 modules se rangent d'eux-mêmes.** Contenu : Compte à rebours, Annuaire, Événements, Pages légales, Mascotte, Liens de plateformes, Dossier de presse, Bandeau d'accueil. Outils : Calendrier manuel, Planificateur de contenu, Statut du live, Planning, Story d'annonce, Raid Twitch. Communauté : Soutiens, Participation, Commandes, Statistiques de la communauté, Formulaire de contact, Contacts, Jeu du jour, Suggestions de jeux, Boîte à idées, Partenariats, Sondages, Témoignages, Mur de remerciements. Connexions : Annonces Discord. Avec un Curiosa plus ancien que 0.7.0, les modules se rangent comme avant.
- **Menu sections: 28 modules place themselves.** Content: Countdown, Directory, Events, Legal pages, Mascot, Platform links, Press kit, Home banner. Tools: Manual calendar, Content planner, Live status, Planning, Announcement story, Twitch raid. Community: Supporters, Audience, Commissions, Community stats, Contact form, Contacts, Daily game, Game suggestions, Idea box, Partnerships, Polls, Testimonials, Thanks wall. Connections: Discord announcer. On a Curiosa older than 0.7.0, the modules are listed as before.
- **Anciennes conversions retirées de trois modules.** Contacts, Partenariats et Story d'annonce n'embarquent plus le code qui convertissait les données de leurs premières versions. Rien ne change sur un site à jour ; un site plus ancien passe tout seul par la dernière version qui les convertissait encore (étiquette `v1.50.0`), une version après l'autre. Les anciennes copies sont montrées sur la page Entretien, jamais perdues.
- **Old conversions removed from three modules.** Contacts, Partnerships and Announcement story no longer carry the code that converted data from their first versions. Nothing changes on a site that is up to date; an older site is carried through the last version that still converted them (tag `v1.50.0`), one version after the other. Old copies are shown on the Upkeep page, never lost.
- **Statut du live ne lance plus de tâche toutes les heures.** Les anciens réglages Twitch sont repris par Ma Chaîne Twitch à la mise à jour du module, et de nouveau chaque fois que vous ouvrez la page de Statut du live.
- **Live status no longer runs a task every hour.** The old Twitch settings are handed over to My Twitch channel when the module updates, and again whenever you open the Live status page.

### Pour les développeurs

- **`menuGroup`** (`content`, `community`, `tools` or `connections`) added to the `module.json` of 28 modules: new optional key of core 0.7.0, no `minCore` change (an older core ignores it). Patch bump of each module, no code change; `VERSION` of Events and Mascot follow their manifest. Détail : `docs/changelog-parts/menu-group.md`.
- **Data floors**: Contacts 2.5.1, Partnerships 2.2.1 and Announcement story 2.9.1 declare `dataFloor` 2 with the bridge tag `v1.50.0`; Live status 1.4.5. The rule is in `docs/MIGRATIONS.md`. Détail : `docs/changelog-parts/remove-stale-migrations.md`.
- No migration, no new permission.

## 1.50.0 — 2026-11-06

*En bref : la télécommande de votre direct (téléphone et dock OBS) gagne un onglet Bot. Le module Bot Twitch passe en 1.13.0 et Participation en 1.8.0. Rien à régler, aucune nouvelle permission.*

*In short: the remote control of your live (phone and OBS dock) gets a Bot tab. The Twitch bot module moves to 1.13.0 and Audience to 1.8.0. Nothing to set up, no new permission.*

### Nouveautés

- **Twitch bot 1.13.0: one switch to pause the bot.** "Bot answers" shows the state ("On, answering your chat" / "Paused, silent in your chat") in a big target. While the bot is paused the tab says "Paused". It is the emergency stop you already have: the bot page shows it too ("Since …, from the remote control").
- **Bot Twitch 1.13.0 : un interrupteur pour mettre le bot en pause.** « Réponses du bot » montre l'état (« Actif, répond dans votre chat » / « En pause, muet dans votre chat »), sur une grande cible. Pendant la pause, l'onglet affiche « En pause ». C'est l'arrêt d'urgence que vous avez déjà : la page du bot l'affiche aussi (« Depuis …, depuis la télécommande »).
- **Twitch bot 1.13.0: pause now covers channel point rewards too.** No chat answer, no action at home, the points are given back, and the refund notice stays silent. Commands, repeating commands, `!addcom`, the giveaway and the replies to `!stop` / `!start` were already covered.
- **Bot Twitch 1.13.0 : la pause couvre maintenant aussi les récompenses en points de chaîne.** Aucune réponse dans le chat, aucune action chez vous, les points sont rendus et le message de remboursement reste silencieux. Les commandes, les commandes répétées, `!addcom`, le tirage au sort et les réponses à `!stop` / `!start` l'étaient déjà.
- **Twitch bot 1.13.0: quick add of a command from the remote.** Two fields (name, reply) and one button, "Add the command". The command is for everyone, enabled, with the usual delays; same checks as the administration, a refusal is said under the field with an example and what you typed stays. Text only: no website call, role, delay or action from here.
- **Bot Twitch 1.13.0 : ajout rapide d'une commande depuis la télécommande.** Deux champs (nom, réponse) et un bouton, « Ajouter la commande ». La commande est pour tout le monde, activée, avec les attentes habituelles ; mêmes vérifications que l'administration, un refus est dit sous le champ avec un exemple et votre saisie reste. Du texte seulement : ni appel à un site, ni rôle, ni attente, ni action depuis ici.
- **Twitch bot 1.13.0: undo.** The last three commands added this way are listed with a "Delete !name" button, until someone changes them in the administration.
- **Bot Twitch 1.13.0 : annuler.** Les trois dernières commandes ajoutées ainsi sont listées avec un bouton « Supprimer !nom », tant que personne ne les modifie dans l'administration.
- **Audience 1.8.0: same protection as the rest of the remote.** Secret address, 60 presses a minute, journal ("Remote control: Twitch bot paused"). No new route, right or permission.
- **Participation 1.8.0 : même protection que le reste de la télécommande.** Adresse secrète, 60 appuis par minute, journal (« Télécommande : bot Twitch en pause »). Aucune nouvelle route, aucun nouveau droit, aucune nouvelle permission.

### Pour les développeurs

- **Twitch bot 1.13.0**: `remote.mjs` (service `audience.remote`, `describe` / `press`: `pause`, `resume`, `addcom`, `undo`), `offers` in `module.json` (`each: true`), four history events (`bot.paused`, `bot.resumed`, `command.quickadded`, `command.quickremoved`), `state.setMuted(ctx, muted, by)` keeps who pressed (`mutedBy`), `redeem.mjs` honours the pause (`muted` refund reason, no notice, no home simulation), `rc_*` texts in both languages. `minCore` unchanged, no data migration, no new route.
- **Audience 1.8.0**: `sanitizePanel` accepts `toggles`, `values` and `group` on buttons, `badge`, `alert` and `note`; `client.mjs` draws them (switch, form submitted with Enter, undo list); journal words for the four gestures. The contract `audience.remote` stays version 1 and every field is optional. Détail : `docs/changelog-parts/remote-bot-control.md`.
- No migration, no new permission.

## 1.49.0 — 2026-11-06

*En bref : le module Story d'annonce passe en 2.8.0. Six nouveaux styles d'animation (dix au total), une création en trois étapes (l'événement, puis les informations, puis le style) et une ligne de compte à rebours décochée au départ. Rien à régler, aucune nouvelle permission.*

*In short: the Announcement story module moves to 2.8.0. Six new animation styles (ten in all), a creation in three steps (the event, then the information, then the style) and a countdown line that is unticked by default. Nothing to set up, no new permission.*

### Nouveautés

- **Announcement story 2.7.0: six new styles of very different character.** TV channel, Kinetic type, Film title card, Arcade 8-bit, Paper collage and Geometric poster. Each one takes its colours from your site, keeps its text readable, fits any title and up to 6 guests, both formats and the "Made with Curiosa" mention, and stays perfectly still at the end of the video. The style picker shows a small live thumbnail of each.
- **Story d'annonce 2.7.0 : six nouveaux styles aux caractères très différents.** Chaîne de télé, Texte cinétique, Générique de film, Arcade 8 bits, Collage papier et Affiche géométrique. Chacun reprend les couleurs de votre site, garde son texte lisible, s'adapte à tout titre et jusqu'à 6 invités, aux deux formats et à la mention « Made with Curiosa », et reste parfaitement immobile à la fin de la vidéo. Le sélecteur de style montre une petite miniature vivante de chacun.
- **Announcement story 2.7.0: the countdown line is unticked in a new video.** Tick it in the options to show "Tonight at 7:30 PM". Models you saved keep what they stored. The "Animated countdown" style ticks it for you.
- **Story d'annonce 2.7.0 : la ligne de compte à rebours est décochée dans une nouvelle vidéo.** Cochez-la dans les options pour afficher « Ce soir à 19 h 30 ». Les modèles enregistrés gardent ce qu'ils ont gardé. Le style « Compte à rebours animé » la coche pour vous.
- **Announcement story 2.8.0: three steps in a new order.** 1 Event (or "No event, I write it myself"), 2 Information (correct any item, remove one with its "In the video" switch), 3 Style (ten cards, format, mention, then the "Generate the video" button). Steps 1 and 2 show a plain preview; "Generate now" keeps the style you see.
- **Story d'annonce 2.8.0 : trois étapes, dans un nouvel ordre.** 1 Événement (ou « Aucun événement, j'écris moi-même »), 2 Informations (corrigez chacune, retirez-en une avec son interrupteur « Dans la vidéo »), 3 Style (dix cartes, format, mention, puis le bouton « Générer la vidéo »). Les étapes 1 et 2 montrent un aperçu simple ; « Générer maintenant » garde le style que vous voyez.

### Pour les développeurs

- **Announcement story 2.7.0 and 2.8.0**: ten style ids (`broadcast`, `kinetic`, `cinema`, `arcade`, `collage`, `geometric` added) in the new `scenes-extra.mjs`, countdown element off by default (`DEFAULT_ELEMENTS`, `STYLE_NEEDS`, `elementsForStyle`), three-step editor (`S.info`, `S.noEvent`, `S.styleChosen`, `EDIT_STYLE`). `minCore` unchanged, no data migration. Showcase entry, README and tests updated. Détail : `docs/changelog-parts/stream-story-styles.md`, `docs/changelog-parts/stream-story-steps.md`.
- No migration, no new permission.

## 1.48.0 — 2026-11-06

*En bref : le module Blog passe en 1.2.0 et demande Curiosa 0.6.18 ou plus. L'affichage « liste » d'un blog devient une suite de cartes pleine largeur, et un champ « Rechercher » peut filtrer la liste pendant que le public tape. Rien à régler, aucune nouvelle permission.*

*In short: the Blog module moves to 1.2.0 and needs Curiosa 0.6.18 or later. The "list" display of a blog becomes a series of full-width cards, and a "Search" field can filter the list while visitors type. Nothing to set up, no new permission.*

### Nouveautés

- **Blog 1.2.0: a list that looks like your cards.** Each article has a frame with its title and its summary, cut with "…" when long, the same height everywhere, and the whole row opens the article. It follows your skin, light or dark, on a phone or a computer.
- **Blog 1.2.0 : une liste qui ressemble à vos cartes.** Chaque article a un cadre avec son titre et son résumé, coupés par « … » s'ils sont longs, la même hauteur partout, et toute la ligne ouvre l'article. Elle suit votre skin, en clair comme en sombre, sur téléphone comme sur ordinateur.
- **Blog 1.2.0: a search field above the list.** It filters while typing, with no button or reload, ignoring capitals and accents, and also searches the other pages of a long blog. "Show a search field" is in the General tab of each blog; it is on by default in list display.
- **Blog 1.2.0 : un champ de recherche au-dessus de la liste.** Il filtre pendant la frappe, sans bouton ni rechargement, sans tenir compte des majuscules ni des accents, et cherche aussi dans les autres pages d'un long blog. « Afficher un champ de recherche » est dans l'onglet Général de chaque blog ; il est activé d'office en affichage liste.

### Pour les développeurs

- **Blog 1.2.0**: `minCore` set to 0.6.18 (none before) (no code, no setting, no migration: the rows, the search and the per-blog setting `instance.<id>.__search` belong to the core, optional manifest key `content.search`). An older core does not offer this version and keeps Blog 1.1.1. Showcase entry and README updated. Détail : `docs/changelog-parts/blog-list-search.md`.
- No migration, no new permission.

## 1.47.0 — 2026-11-06

*En bref : une vitrine de tous les modules (une page par module, avec des captures d'écran) est désormais tenue à jour avec les modules, et chaque nouveau module devra arriver avec sa page de vitrine. Aucun module ne change : rien à régler, aucune nouvelle permission.*

*In short: a showcase of every module (one page per module, with screenshots) is now maintained alongside the modules, and every new module must come with its showcase page. No module changes: nothing to set up, no new permission.*

### Nouveautés

- **Showcase: one page per module, with screenshots.** The 71 modules each have a short English and French page and their pictures (106 in all), kept in the `showcase/` folder. It feeds the modules presentation on the Curiosa site. No module is changed.
- **Vitrine : une page par module, avec des captures d'écran.** Les 71 modules ont chacun une courte page en français et en anglais et leurs images (106 au total), rangées dans le dossier `showcase/`. Elle alimente la présentation des modules sur le site Curiosa. Aucun module n'est modifié.
- **Showcase: required for every new module.** A new module is not accepted without its showcase page; a check in the tests catches a missing page, a missing picture, a text that differs between the two languages or a picture that is too heavy.
- **Vitrine : obligatoire pour chaque nouveau module.** Un nouveau module n'est pas accepté sans sa page de vitrine ; une vérification dans les tests repère une page absente, une image manquante, un texte différent entre les deux langues ou une image trop lourde.

### Pour les développeurs

- **Showcase (repository tooling, no module version bumped)**: `showcase/` (`entry.json`, `entry.en.md`, `entry.fr.md`, `shots/*.webp` per module, categories, index, README), `scripts/showcase-check.mjs` (`tests/showcase-check.test.mjs`, plus a step in the CI), `scripts/showcase-bundle.mjs <version>` writing `showcase-bundle-<version>.json`, attached to each release by a new last step of `release.yml` (Showcase bundle, `continue-on-error`: a failure there does not fail the release). Screenshot generator `scripts/showcase-shots.mjs` and demo data under `scripts/showcase/`. Détail : `docs/changelog-parts/showcase.md`.
- No migration, no new permission.

## 1.46.0 — 2026-11-05

*En bref : dans le Bot Twitch, les commandes, les timers, les récompenses et vos actions se modifient dans une fenêtre au-dessus de la liste, avec une recherche et des interrupteurs marche/arrêt (l'aperçu en direct de la réponse et les boutons « Insérer » de l'ancien éditeur ne sont pas encore dans la fenêtre). Le dock des sondages gagne une durée libre et un champ pour la question. Les docks du Raid Twitch prennent l'apparence de l'administration. Rien à régler, et aucune nouvelle permission.*

*In short: in the Twitch bot, commands, timers, rewards and your actions are edited in a window above the list, with a search and on/off switches (the live preview of the answer and the "Insert" chips of the old editor are not in the window yet). The poll dock gets a custom length and a question field. The Twitch raid docks follow the administration look. Nothing to set up, and no new permission.*

### Nouveautés

- **Twitch bot 1.12.0: editing opens in a window.** "Edit" and "New command" (and the same for timers, rewards and the rename of one of your actions) open a window above the page. The list keeps its search, its filter and its place; Esc, "Close" and "Back" close the window, which asks before it throws away what you changed.
- **Bot Twitch 1.12.0 : la modification s'ouvre dans une fenêtre.** « Modifier » et « Nouvelle commande » (et pareil pour les timers, les récompenses et le renommage d'une de vos actions) ouvrent une fenêtre au-dessus de la page. La liste garde sa recherche, son filtre et sa place ; Échap, « Fermer » et « Retour » ferment la fenêtre, qui demande avant de jeter ce que vous avez modifié.
- **Twitch bot 1.12.0: one table for the commands, one for the timers.** Live search, filter chips, an on/off switch in the row that shows the state, and a "⋯" menu. "Delete" is in that menu and its confirmation says what you lose. Less to read in a window: name, answer and who can use it are visible, the rest is under "More options".
- **Bot Twitch 1.12.0 : un tableau pour les commandes, un pour les timers.** Recherche en direct, filtres en pastilles, interrupteur dans la ligne qui montre l'état, et menu « ⋯ ». « Supprimer » est dans ce menu et sa confirmation dit ce que vous perdez. Moins à lire dans une fenêtre : le nom, la réponse et qui peut l'utiliser se voient, le reste est sous « Plus d'options ».
- **Polls 1.7.0 / Audience 1.7.0: a custom poll length in the dock.** The last chip of the length row is "Other": type `45`, `90`, `1:30`, `2m` or `90s` (a whole number alone is seconds), Enter starts the poll. The length must be between 15 s and 15 min, otherwise a message under the field gives the limits. The last custom length comes back as a chip ("↺ 2:30").
- **Sondages 1.7.0 / Participation 1.7.0 : une durée libre dans le dock.** Le dernier choix de la ligne des durées est « Autre » : tapez `45`, `90`, `1:30`, `2m` ou `90s` (un nombre seul veut dire des secondes), Entrée lance le sondage. La durée doit être entre 15 s et 15 min, sinon un message sous le champ donne les limites. La dernière durée libre revient en un clic (« ↺ 2:30 »).
- **Polls 1.7.0 / Audience 1.7.0: a title for the poll, from the dock.** An optional "Question" field (for example "Do we raid now?") gives its title to a Yes / No poll, to "Repeat" and to the A / B form. Left empty, nothing changes. The last question comes back as a "Last: ..." chip.
- **Sondages 1.7.0 / Participation 1.7.0 : un titre pour le sondage, depuis le dock.** Un champ « Question » facultatif (par exemple « On raid maintenant ? ») donne son titre à un sondage Oui / Non, à « Refaire » et au formulaire A / B. Laissé vide, rien ne change. La dernière question revient en « Dernier : … ».
- **Twitch raid 2.3.0: the two docks wear the look of the administration.** Partners live now and featured picks use the same colours, font, corners and focus ring, dark by default as OBS is (add `&scheme=light` to the dock address for a light dock). "Draw again" asks "Confirm / Undo" for 3 seconds before it replaces the picks.
- **Raid Twitch 2.3.0 : les deux docks ont l'apparence de l'administration.** Partenaires en direct et sélection du moment ont les mêmes couleurs, police, coins et anneau de focus, sombres par défaut comme OBS (ajoutez `&scheme=light` à l'adresse du dock pour un dock clair). « Tirer de nouveau » demande « Confirmer / Annuler » pendant 3 secondes avant de remplacer la sélection.

### Améliorations

- **Twitch raid 2.3.0: the docks never scroll and stay quiet.** The main action and the sort stay in view, buttons are at least 44 px, a line at the bottom says when the list was updated or "Offline. Trying again shortly.", and a hidden dock asks for nothing. The addresses and the secret do not change.
- **Raid Twitch 2.3.0 : les docks ne défilent jamais et restent discrets.** L'action principale et le tri restent visibles, les boutons font 44 px au moins, une ligne en bas dit quand la liste a été mise à jour ou « Hors ligne. Nouvel essai dans un instant. », et un dock caché ne demande rien. Les adresses et le secret ne changent pas.
- **Twitch bot 1.12.0: what stays and what is gone.** A partner's command is still set in the partner page and the reward test stays in the page. The live preview of the answer and the "Insert" chips under the answer text are not in the window yet: the usable pieces are listed in the help bubble of the field.
- **Bot Twitch 1.12.0 : ce qui reste et ce qui manque.** La commande d'un partenaire se règle toujours dans sa fiche et le test d'une récompense reste dans la page. L'aperçu de la réponse et les boutons « Insérer » sous le texte ne sont pas encore dans la fenêtre : les morceaux utilisables sont listés dans la bulle d'aide du champ.

### Pour les développeurs

- **Twitch bot 1.12.0**: `minCore` 0.6.4 → 0.6.7 (`dataVersion` 6 unchanged, same settings, routes and stored documents: no migration; hot chat path untouched). Edit windows are `adminForm` with `presentation: "dialog"`, returned only when the address asks for it; lists are core `table` blocks (`searchable`, `filters`, `{ text, badge }`, `{ text, switch }`, `rowActions` with a `danger` + `confirm` Delete). `toggle` and `timerToggle` read `values.enabled`; `timerDelete` replaces `timerRemove` and `timerKeep`; `commandsList`, `K.switchHtml`, `K.formConfig`, the form arranger of `adminkit.client.js` and 65 locale keys removed. Core gaps found and not worked around: intro area in a window, result panel, pick-from-list control, conditional fields, per-row `rowActions`. Tests: `tests/twitch-bot-dialogs.test.mjs` (new). Détail : `docs/changelog-parts/twitch-bot-edit-dialogs.md`.
- **Polls 1.7.0 / Audience 1.7.0**: `parseDuration(text)` and `showDuration(seconds)` in `lib.mjs`, `QUICK = { minSeconds: 15, maxSeconds: 900 }`; `validateQuick` reads `seconds` through `parseDuration`, so the website form, the dock and `poll_quick` share one check. The dock remembers `{ seconds, question }` in the `meta` row `dock`; `poll-yesno` and `poll-again` read `values.question` (cut at 140 characters). Audience: `sanitizeForm` keeps `low`, `recall`, `recallLabel` (fields) and `custom`, `last` (options); `sanitizeView` keeps `with` on buttons. Détail : `docs/changelog-parts/dock-custom-poll.md`.
- **Twitch raid 2.3.0**: `dock.mjs` `FALLBACK_TOKENS`, `wantsScheme`, `themeCss(ctx, scheme)` (tokens from `ctx.api.adminTheme`, with a fallback of the same names on an older core, the full look needs 0.6.6); the stylesheet writes no colour and no font; the denied page uses a nonce policy instead of `unsafe-inline`. `featured-dock.mjs`: `arm()` / `disarm()` before `again()`. Routes, secret, data and responses unchanged. Tests: `tests/twitch-raid-dock-look.test.mjs`, `tests/twitch-raid-dock-layout.test.mjs` (real Chromium through Playwright, skipped where Chromium is missing). Détail : `docs/changelog-parts/raid-dock-look.md`.
- No migration, no new permission.

## 1.45.0 — 2026-11-05

*En bref : le Bot Twitch réagit plus vite. La télécommande (téléphone) et le dock OBS deviennent un vrai dock de contrôle, sans défilement : onglets, fermer, annuler ou rouvrir un sondage, retirer quelqu'un du tirage au sort, tout arrêter, raccourcis clavier. Les adresses ne changent pas. Rien à régler, et aucune nouvelle permission.*

### Nouveautés

- **Twitch bot 1.11.0: chat commands answer faster.** The bot now reads only what a command needs, relies on the last reading (less than a minute old) for the "only when live" check while it refreshes in the background, and writes its journal after the reply. A command in a quiet chat no longer waits for a slow calendar or a slow Twitch.
- **Bot Twitch 1.11.0 : les commandes du chat répondent plus vite.** Le bot ne lit plus que ce dont la commande a besoin, s'appuie sur la dernière lecture (de moins d'une minute) pour le contrôle « seulement en direct » pendant qu'il la renouvelle en arrière-plan, et écrit son journal après la réponse. Une commande dans un chat calme n'attend plus un calendrier lent ni un Twitch lent.
- **Twitch bot 1.11.0: home rewards are validated by themselves, and a repeating message goes out at its time.** Once your home has played the action, the reward is marked as done within seconds. A message that asks for a few chat lines is sent within a minute of its time if the lines are already there; a silent chat still gets nothing.
- **Bot Twitch 1.11.0 : les récompenses de la maison se valident toutes seules, et un message répété part à son heure.** Dès que la maison a joué l'action, la récompense est marquée comme faite en quelques secondes. Un message qui exige quelques lignes de chat part dans la minute qui suit son heure si les lignes sont déjà là ; un chat resté muet n'envoie toujours rien.
- **Audience 1.6.0 and Polls 1.6.0: the remote control and the OBS dock are now a real control dock, and nothing scrolls.** Tabs at the top (Poll, Giveaway, Chat) stay visible and show what is live: a running poll shows its time left and its vote count on its tab. The page fits any size, from a narrow 300 px dock to a phone and a wide screen. The addresses do not change: the ones you already use keep working, with the same secret.
- **Participation 1.6.0 et Sondages 1.6.0 : la télécommande et le dock OBS deviennent un vrai dock de contrôle, et rien ne défile.** Des onglets en haut (Sondage, Tirage, Chat), toujours visibles, disent ce qui est en cours : un sondage qui tourne montre son temps restant et son nombre de votes sur son onglet. La page tient à toutes les tailles, du dock étroit de 300 px au téléphone et à l'écran large. Les adresses ne changent pas : celles que vous utilisez déjà continuent de marcher, avec le même secret.
- **Audience 1.6.0 and Polls 1.6.0: the main action of the moment is the biggest button.** Nothing running: two one-tap starts (Yes / No, repeat the last poll) and a two-word form. Running: live result bars, the time left and "Close the poll now", with "+30 s", "Show" and "Cancel" next to it. Finished: the result and "Announce the result".
- **Participation 1.6.0 et Sondages 1.6.0 : l'action du moment est le plus gros bouton.** Rien en cours : deux départs en un clic (Oui / Non, refaire le dernier sondage) et un formulaire à deux mots. En cours : les barres de résultat en direct, le temps restant et « Fermer le sondage maintenant », avec « +30 s », « Afficher » et « Annuler » à côté. Terminé : le résultat et « Annoncer le résultat ».
- **Audience 1.6.0 and Polls 1.6.0: close, cancel, reopen and tidy up a poll from the remote.** "Close the poll now" keeps the result, "Cancel the poll" deletes it with its votes, "Add 30 seconds" extends a running poll (or reopens a finished one), "Reopen for a minute" puts a closed poll back, "Announce the result" and "Show on screen" put it on the stream screen, "Tidy up, keep totals" archives it, "Delete the poll" removes it.
- **Participation 1.6.0 et Sondages 1.6.0 : fermer, annuler, rouvrir et ranger un sondage depuis la télécommande.** « Fermer le sondage maintenant » garde le résultat, « Annuler le sondage » le supprime avec ses votes, « Ajouter 30 secondes » prolonge un sondage en cours (ou rouvre un sondage fini), « Rouvrir pour une minute » remet un sondage fermé, « Annoncer le résultat » et « Afficher à l'écran » le mettent sur l'écran du stream, « Ranger, garder les totaux » l'archive, « Supprimer le sondage » l'efface.
- **Audience 1.6.0: prize draw in the dock.** The sign-up word in large letters, the number of sign-ups, "Draw a winner", and a tap on a winner's name to say "not here" and draw someone else. "Reopen sign-ups" puts back a draw closed by mistake, "Cancel the draw" closes it and empties the list.
- **Participation 1.6.0 : le tirage au sort dans le dock.** Le mot d'inscription en grand, le nombre d'inscrits, « Tirer », et un clic sur le nom d'une personne tirée pour dire « pas là » et en tirer une autre. « Rouvrir les inscriptions » remet un tirage fermé par erreur, « Annuler le tirage » le ferme et vide la liste.
- **Audience 1.6.0: a Chat tab, "Stop everything", and confirmations without windows.** The Chat tab shows rooms, people paged to fit the screen, mute / unmute in one tap and "Clear the room". "Stop everything" is on every tab: it closes the open polls, stops the repeating vote and closes the open draw (nothing is deleted, nobody is drawn). Cancel, delete, clear and "Stop everything" take one tap, then a 3-second Confirm / Undo on the same row that says what is lost.
- **Participation 1.6.0 : un onglet Chat, « Tout arrêter » et des confirmations sans fenêtre.** L'onglet Chat montre les salles, les personnes par pages adaptées à l'écran, la sourdine en un clic et « Vider la salle ». « Tout arrêter » est sur chaque onglet : il ferme les sondages ouverts, arrête le vote en boucle et ferme le tirage ouvert (rien n'est supprimé, personne n'est tiré). Annuler, supprimer, vider et « Tout arrêter » se font en un clic puis un « Confirmer / Annuler » de 3 secondes sur la même ligne, qui dit ce qui sera perdu.
- **Audience 1.6.0: keyboard shortcuts in the OBS dock** (shown on the buttons): C close, X cancel, E more time, A announce, R reopen, N new, Space the main action, 1 2 3 the tabs, S stop everything, Esc undo.
- **Participation 1.6.0 : raccourcis clavier dans le dock OBS** (affichés sur les boutons) : C fermer, X annuler, E plus de temps, A annoncer, R rouvrir, N nouveau, Espace l'action principale, 1 2 3 les onglets, S tout arrêter, Échap annuler.

### Améliorations

- **Audience 1.6.0: the dock wears the look of the administration and stays readable.** Light, dark, or the device's choice on a phone. Colour is never the only signal, targets are at least 48 px, focus is visible, screen readers hear the changes, reduced motion is respected. When the connection is lost, a visible "Offline, retrying in N s" line appears and an action is refused clearly ("Not sent") instead of being replayed later.
- **Participation 1.6.0 : le dock prend l'apparence de l'administration et reste lisible.** Clair, sombre, ou le choix de l'appareil sur téléphone. La couleur n'est jamais le seul signal, les cibles font 48 px au moins, le focus se voit, les lecteurs d'écran entendent les changements, le mouvement réduit est respecté. Connexion perdue : une ligne « Hors ligne, nouvel essai dans N s » bien visible, et une action est refusée clairement (« Non envoyé ») au lieu d'être rejouée plus tard.
- **Audience 1.6.0: every gesture is written to the journal** (author "Remote control") and to the history of the extension, like the same gesture on the website. A remote left open on an old poll cannot act on a newer one: it answers "Another poll is on now" and nothing changes.
- **Participation 1.6.0 : chaque geste est écrit au journal** (auteur « Télécommande ») et dans l'historique de l'extension, comme le même geste sur le site. Une télécommande restée ouverte sur un ancien sondage ne peut pas agir sur un plus récent : elle répond « Un autre sondage est en cours » et rien ne change.

### Pour les développeurs

- **Twitch bot 1.11.0** (`dataVersion` 6 and `minCore` 0.6.4 unchanged). Reply after receipt over a fake Twitch with a modelled cost per call: quiet chat 184 → 81 ms, quiet chat with a calendar module answering in 1.2 s 1365 → 76 ms, quiet chat with Twitch answering in 400 ms 855 → 412 ms. `sources.mjs`: stale-while-revalidate (`timing.staleMs`), `liveGate`, `gather(ctx, channel, need)`, `warm`; `engine.mjs`: `needsOf`, `deferLog`; replies leave through a FIFO queue (3 at a time) in `listen.mjs`; `redeem.mjs`: `followUp`; `timers.mjs`: `processTimers(ctx, null, { tick: true })` and a new `tick` task (every minute). Bench `tests/twitch-bot-latency.bench.mjs`, tests `tests/twitch-bot-latency.test.mjs`. Détail : `docs/changelog-parts/twitch-bot-latency.md`.
- **Audience 1.6.0 / Polls 1.6.0**: `audience.remote` `press` (Polls) accepts `poll-close`, `poll-cancel`, `poll-reopen`, `poll-extend`, `poll-show`, `poll-hide`, `poll-archive`, `poll-again`, `poll-yesno` and `panic` (`values.id` guards against a stale remote); Audience adds `draw-reopen`, `draw-redraw`, `draw-cancel` and `panic`. New `logEvents`: `poll.closed`, `poll.cancelled`, `poll.deleted`, `poll.reopened`, `poll.extended`, `poll.shown`, `poll.hidden`, `poll.archived`, `panic.stopped`. Authorization unchanged (the secret address of the remote). Détail : `docs/changelog-parts/remote-full-powers.md`.
- `panel.view` (`sanitizeView`, `lib.mjs`): one stage model (`idle`/`live`/`done`) drawn by one page; panels without it still work (`docs/ideas/audience.md`); `sanitizeValues` refuses non-text values. `remote.mjs`: page rebuilt (100dvh grid, container queries, `--cur-*` tokens from `ctx.api.adminTheme`, with a fallback for an older core; `&scheme=` forces light or dark). `client.mjs`: `REMOTE_JS` rewritten (no `innerHTML`, polling paused when hidden). Tests: `tests/dock-page.test.mjs`, `tests/dock-flows.test.mjs`, `tests/dock-layout.test.mjs` (real Chromium through Playwright, skipped where Chromium is missing), `tests/remote-powers.test.mjs`. Détail : `docs/changelog-parts/control-dock.md`.
- No migration, no new permission.

## 1.44.1 — 2026-11-04

*En bref : dans la story d'annonce, la jaquette gardée sur votre site s'affiche de nouveau, et les personnes indiquées avec un stream sont bien ajoutées par défaut. Rien à régler, et aucune nouvelle permission.*

### Corrections

- **Announcement story 2.6.1: the game cover kept on your site is drawn in the story again.** Story 2.6.0 rejected the version mark of covers copied before the last update of Game covers.
- **Story d'annonce 2.6.1 : la jaquette gardée sur votre site s'affiche de nouveau.** La 2.6.0 refusait la marque de version des jaquettes copiées avant la dernière mise à jour de Jaquettes de jeux.
- **Announcement story 2.6.1: the people listed with a stream are now added by default.** The core only passes on the fields a module declares, and Story did not declare the list of people of a stream.
- **Story d'annonce 2.6.1 : les personnes indiquées avec un stream sont maintenant ajoutées par défaut.** Le cœur ne transmet que les champs qu'un module déclare, et Story ne déclarait pas la liste des personnes d'un stream.

### Pour les développeurs

- `images.COVER_VERSION` accepts `[0-9a-f]{12}` or `t[0-9a-z]{1,12}` (what `versionOf` of Game covers produces); `module.json` declares `partners` (`string[]`) in the `planning.slot` schema. Tests: `tests/stream-story-cover-partners.test.mjs`. Détail : `docs/changelog-parts/story-2-6-1.md`.

## 1.44.0 — 2026-11-04

*En bref : les photos des partenaires du Planning apparaissent sans attendre des heures, et l'administration dit où en est chaque photo. Une jaquette corrigée est reprise partout aussitôt, et la story d'annonce affiche enfin la jaquette du jeu et les personnes du stream. Rien à régler, et aucune nouvelle permission.*

### Corrections

- **Game covers 1.3.2: a corrected cover reaches every page at once.** After you corrected a cover, some pages kept showing the old image (browsers and caches had remembered its address). The address of a kept cover now changes with the image, so a corrected cover is fetched again everywhere, and addresses remembered earlier keep working and show the current image. A download of an older image can no longer replace the one you just chose, and a failed download of one image no longer blocks the next image you pick.
- **Jaquettes de jeux 1.3.2 : une jaquette corrigée arrive partout aussitôt.** Après une correction, certaines pages gardaient l'ancienne image (navigateurs et caches avaient retenu son adresse). L'adresse d'une jaquette gardée change maintenant avec l'image : une jaquette corrigée est rechargée partout, et les adresses retenues avant continuent de marcher et montrent l'image actuelle. Le téléchargement d'une ancienne image ne remplace plus celle que vous venez de choisir, et un échec sur une image ne bloque plus la suivante.
- **Planning 2.7.3: partner photos no longer stay on initials for hours.** Only two photos were copied per visit and a single failure (a slow first connection, a busy storage) paused that person for 6 hours, so with five partners some kept their initials long after the others had a photo. Now all the partners of the page are copied together, a failed copy is retried after 1 minute, then 5, then 30 minutes, and a photo that worked is kept. The photo of the very Twitch account is used when the card's own photo cannot be copied.
- **Planning 2.7.3 : les photos des partenaires ne restent plus des heures sur les initiales.** Deux photos seulement étaient copiées par visite, et un seul échec (première connexion lente, stockage occupé) mettait la personne en pause 6 heures : avec cinq partenaires, certains gardaient leurs initiales longtemps après les autres. Désormais tous les partenaires de la page sont copiés ensemble, une copie qui échoue est retentée après 1 minute, puis 5, puis 30 minutes, et une photo réussie est conservée. La photo du compte Twitch lui-même sert quand celle de la fiche ne peut pas être copiée.
- **Story d'annonce 2.6.0 : la jaquette du jeu apparaît enfin dans la vidéo.** Quand la jaquette est gardée sur votre site (module « Jaquettes de jeux »), la story l'écartait et n'affichait que le nom du jeu, alors que le Planning la montrait. Elles viennent maintenant de la même source. Si elle n'est vraiment pas prête, la vidéo reste propre et une phrase le dit.

### Nouveautés

- **Game covers 1.3.2: the correction screen says where the image stands.** "The image is kept on your site", "not on your site yet" or "could not be copied: the reason" (in plain words), with a "Copy the image now" button.
- **Jaquettes de jeux 1.3.2 : l'écran de correction dit où en est l'image.** « L'image est gardée sur votre site », « pas encore sur votre site » ou « n'a pas pu être copiée : la raison » (en clair), avec un bouton « Copier l'image maintenant ».
- **Planning 2.7.3: the admin page says where each photo stands.** In "Who you stream with": "Photo copied", "Photo pending (next try in 3 min)" or "Photo failed: the reason", with a single "Retry photos" button that tries again right now.
- **Planning 2.7.3 : l'administration dit où en est chaque photo.** Dans « Avec qui vous streamez » : « Photo copiée », « Photo en attente (prochain essai dans 3 min) » ou « Photo non copiée : la raison », avec un seul bouton « Réessayer les photos » qui réessaie tout de suite.
- **Story d'annonce 2.6.0 : les personnes du planning sont dans la vidéo.** Les personnes indiquées sur le stream (« Avec … ») sont ajoutées avec leur nom et leur photo, dans les quatre styles (« +N » au-delà de 6). Seules les fiches affichables de Contacts sont montrées. Une case repliée sous « Co-streamers » les retire.
- **Story 2.6.0: the schedule's guests and the game cover are in the video.** The cover kept on your site is now drawn in the story, and the people listed with a stream are added (name and photo, "+N" beyond 6). One folded checkbox turns the guests off.

### Pour les développeurs

- `game-covers`: `urlOf(ctx, meta)` / `versionOf(meta)` (`?v=<12 hex of the image hash>`, `t<date>` for older copies); the route ignores `v` except for the cache policy (current version kept up to 1 hour, any other address `no-cache` with an `ETag`); failures and pending downloads are keyed by the chosen image, `latest` protects a newer choice; `copyState`, `retryCopy`, failure reasons `status`/`redirect`/`type`/`size`/`format`/`network`; `adminActions.retryCopy`. Tests: `tests/game-covers-correction.test.mjs`.
- `stream-story`: draws site-kept covers (`/m/<key>/cover/<id>?v=<hex>`) and reads the guests of a stream from Contacts with the Planning's privacy rule; tests `tests/stream-story-cover-partners.test.mjs`.
- `photos.mjs`: `ensure(ctx, jobs)` replaces the fire-and-forget `kick` (batch of 5, bounded wait `timing.waitMs`, failure marks per instance and token with `timing.backoffMs`, reasons `unreachable`/`refused`/`notImage`/`tooBig`/`save`); `statusOf`, `clearFailures(ctx)`; a damaged record is replaced instead of shadowing the copy; `idOf` ignores case; the 30-copy cap evicts copies the current page does not show first; `ownPath` accepts sub-folders and the focus fragment of `/uploads/`.
- `partners.mjs`: `photoOrigin(card, login)` (card photo, then the Twitch avatar of the pseudo); `attachPartners` also returns `photos` (state per pseudo) for the admin page; the missing photos of remembered answers are retried on the next render without asking Contacts again. `index.mjs`: `adminActions.retryPhotos`.
- Tests: `tests/planning-photos.test.mjs` (14 new tests, realistic data shapes, invented names). No new permission, no migration.

## 1.43.0 — 2026-11-04

*En bref : le catalogue des extensions donne maintenant chaque description en anglais et en français. Le Press kit se remplit à la main ou avec un assistant IA. Le Bot Twitch dit clairement qui peut déclencher une commande répétée par un timer. La télécommande et le dock OBS passent par onglets, et « manche » devient « vote en boucle ». Rien à régler, et aucune nouvelle permission.*

### Nouveautés

- **Press kit 1.1.0: fill the kit from its settings, by hand or with an assistant.** The page still works with no setting (it shows the site's presentation, tagline, logos, colors and font). You can now add a presentation and a one-line description per language, a list of main facts and a press contact name, and choose "From the site (recommended)" or "My own values". Under "More options", "My own values" take up to 8 colors (a name and a code such as `#1B1A2E`), a font for titles and for text, and four logos chosen among the files already uploaded to the site. An assistant can read and fill all of it (`maintenance_module_settings`, `maintenance_module_configure`). Nothing is loaded from a third party by visitors. Needs Curiosa 0.6.0 or later.
- **Participation 1.4.0 : la télécommande et le dock ont des onglets.** Une barre en haut du panneau (toujours visible) : « Sondages », « Tirage au sort », « Salles et pseudos »… un onglet par type de participation installé. Chaque onglet ne montre que ce qui le concerne. S'ouvre d'abord l'onglet où quelque chose est en cours, sinon le premier ; il ne saute pas quand le panneau se met à jour. Au clavier : flèches, Tab, Entrée.
- **Le mot du tirage se choisit depuis la télécommande.** Dans l'onglet « Tirage au sort » : « Mot à dire dans le chat » (avec ou sans « ! ») et « Titre », préremplis avec ceux du dernier tirage, puis « Ouvrir le tirage ». Qui peut s'inscrire, le site, le nombre de personnes et la durée sont sous « Plus d'options ». L'état montre le mot à taper, les inscriptions et le compte à rebours. Le Bot Twitch écoute ce mot, sans rien changer de son côté.
- **Une seule page pour tous les écrans** : dock de 300 px, téléphone (portrait et paysage), tablette, bureau.

### Améliorations

- **Twitch bot 1.10.1: "Started by" says what it does.** On a command page and on the new-timer form, the switch "Only for the timer, not in the chat" is now a two-button choice, "The timer and the chat" or "The timer only". The line under it used to say "Nobody can type it in the chat" even when the switch was off. It now follows the choice, the command name and the repeat interval ("!movember is sent every 15 min. Typing it does nothing."), and asks you to turn on "Repeat automatically" first when there is no repeat. Nothing changes in your data: the same commands stay "timer only".
- **Sondages 1.4.3 : « manche » disparaît des textes.** Le mode s'appelle « vote en boucle » (le chat vote, le choix gagnant s'affiche, puis un nouveau vote démarre) et une unité « Tour 3 ». Seuls les textes changent : vos réglages, vos données et vos liens sont ceux d'avant.
- **Le catalogue donne chaque texte dans la langue de la personne.** Avant, il ne gardait qu'une seule description par extension, en français : une personne qui installait son site en anglais pouvait lire du français dans l'assistant d'installation. Désormais le nom et la description sont publiés en anglais et en français, et une langue ajoutée par la communauté s'y ajoute d'elle-même.
- **Pages légales 1.0.2 : la langue des textes ne retombe plus sur le français par hasard.** L'aperçu et l'outil pour l'IA choisissent la langue de l'administration, puis celle du site, puis l'anglais, seulement parmi les deux langues relues (anglais et français). Un modèle n'est jamais produit dans une autre langue.

### Pour les développeurs

- **Languages.** `catalogue/index.json` entries carry `i18n: { "<lang>": { "name", "description" } }`; the plain `name` and `description` are English (an older core shows them). `scripts/build-index.mjs` builds them with `entryTexts` (`scripts/rules.mjs`), also from the community languages (`locales/<code>.json`, keys `manifest.name`, `manifest.description`).
- **Baseline.** `tests/i18n-baseline.json` and `node scripts/i18n-baseline.mjs --write | --report | --check`: manifest and locale-file gaps (0 today, blocking), MCP tool descriptions without a French translation (148, advisory) and code that picks French for every language but English (12). Every counter can only go down; `--report` prints the phase-2 batches.
- `scripts/i18n-audit.mjs` is a verbatim copy of `src/core/i18n/audit.mjs` of the core (a test compares them); `scripts/i18n-add-language.mjs <code>` calls the core's script for this repository; `.github/PULL_REQUEST_TEMPLATE/new-language.md` and `CONTRIBUTING.md` describe the contribution.
- Le panneau décrit par un module peut ajouter `tab` (libellé court), et ses formulaires `confirm`, `more` et `example` par champ (forme réutilisable : `actionForm`). Aucune route ajoutée (les routes `remote-state` et `remote-press` servent aussi les onglets). Tests : `tests/audience-tabs.test.mjs`, `tests/audience-draw.test.mjs`, `tests/audience-dock.test.mjs`.

## 1.42.1 — 2026-11-03

*En bref : les jaquettes de jeux gardées sur votre site s'affichent correctement. Rien à régler, et aucune nouvelle permission.*

### Corrections

- **Jaquettes de jeux 1.3.1 : les jaquettes servies par votre site s'affichent.** Dans la 1.3.0, l'adresse d'une jaquette copiée sur votre site répondait « Not found » : l'image ne s'affichait donc pas sur la page publique du Planning. Le module annonçait une route que le cœur ne sait pas trouver (il ne connaît qu'un seul morceau libre dans l'adresse, toujours nommé `slug`). La route s'appelle maintenant `cover/:slug`. Les adresses déjà mémorisées par les autres modules sont inchangées et fonctionnent aussitôt, sans rien refaire.
- **Un contrôle de plus pour tous les modules.** Un test lit les routes de chaque module du dépôt et refuse toute route dont le morceau libre n'est pas `slug`, pour que ce défaut ne revienne pas.

## 1.42.0 — 2026-11-03

*En bref : si RAWG est en panne ou si vous n'avez pas de code RAWG, les jaquettes de vos jeux viennent d'autres sources et sont gardées sur votre site. Vos visiteurs ne contactent plus aucune de ces sources. Il y a une seule permission à accepter pour Jaquettes de jeux, et rien d'autre à régler.*

### Nouveautés

- **Jaquettes de jeux 1.3.0 : des sources de secours, dans l'ordre.** RAWG d'abord, puis le magasin Steam (sans clé ni compte), puis en dernier secours les jaquettes de boîte de Twitch (par le Connecteur Twitch déjà réglé, aucune clé de plus). Twitch passe en dernier parce que ses conditions ne permettent de garder une image que 24 heures, contre 30 jours pour les autres. La première réponse sûre gagne ; une source en panne ne bloque pas les autres. **Rien n'est obligatoire** : sans code RAWG, le module fonctionne, et l'absence de code n'est plus une erreur.
- **Vos visiteurs ne contactent plus personne.** Votre site télécharge lui-même l'image choisie, une fois, la garde et la sert depuis sa propre adresse (300 images et 20 Mo au plus). Elle est renouvelée quand elle est demandée et plus vieille que 30 jours (réglable en avancé) ; une source en panne ne fait jamais perdre une jaquette déjà bonne. Vos choix à la main ne sont jamais écrasés.
- **L'administration dit quelles sources sont actives** : « RAWG : pas de code (facultatif) — Steam : actif ✓ — Twitch : connecté ✓ », et la dernière source qui a répondu.
- **« Jaquettes gardées »** (ancien « Jaquettes enregistrées ») : la source de chaque jaquette, une vignette de la copie, des filtres, et « Chercher une jaquette » propose les jeux de toutes les sources.
- **Une limite de Twitch à connaître** : Twitch n'autorise à garder ses données que 24 heures. Une jaquette venue de Twitch est donc refaite chaque jour (à la demande, l'adresse reste valable) ; les autres sources gardent 30 jours.
- **Connecteur Twitch 1.3.0** : un nouvel appel permis, la recherche d'une catégorie (pour les jaquettes de boîte). Rien ne change pour les autres modules.
- **Aucune donnée perdue** : les choix déjà gardés restent valables, leur copie est faite au fil de l'eau.

### Pour les développeurs

- `game-covers` 1.3.0 : permission `routes` (route `cover/:id`), besoin facultatif `twitch.api` (min 3), nouveaux fichiers `hosts.mjs`, `breaker.mjs`, `sources.mjs`, `chain.mjs`, `copies.mjs` ; collections `coverMeta` et `coverBytes` ; champs `src` et `srcId` (absents = RAWG). Réglages avancés `useTwitch`, `useSteam`, `refreshDays`, `remoteFallback`. Service `game.cover` : `url` est désormais la copie du site (https absolue) ; `source`, `status().sources` et `keyHeld` ajoutés ; une copie pas encore prête rend `unreachable`. Voir `docs/TOPICS.md`.
- `twitch-connector` 1.3.0 : `GET search/categories` (`query`, `first`) ajouté à la liste fermée, gardé 10 minutes.
- Tests : `tests/game-covers-sources.test.mjs` (nouveau, avec une vraie réponse de Steam dans `tests/fixtures`), `tests/helpers/cover-fakes.mjs` ; tests existants mis à jour.

## 1.41.1 — 2026-11-03

*En bref : la photo de profil des personnes avec qui vous streamez s'affiche enfin dans le Planning. Rien à régler, et aucune nouvelle permission à accepter.*

### Corrections

- **Planning 2.7.2 : la photo des partenaires s'affiche vraiment.** Le site téléchargeait bien la photo et la gardait, mais l'adresse qui la sert n'était pas reconnue par Curiosa : l'image ne se chargeait pas et seul le rond avec l'initiale restait. C'est corrigé ; la photo apparaît dès la mise à jour, sans réglage à changer ni permission à accepter en plus.

### Pour les développeurs

- `planning` 2.7.2 : la route de la photo est déclarée `photo/:slug` et lit `ctx.params.slug` (le cœur ne connaît qu'un segment libre, nommé `slug`) ; elle s'appelait `photo/:id`, donc toujours « introuvable ». `tests/planning-photos.test.mjs` retrouve désormais la route comme le fait le cœur (`matchModuleRoute`). Version du dépôt non changée.

## 1.41.0 — 2026-11-03

*En bref : le Planning peut montrer la photo des personnes avec qui vous streamez, sans que vos visiteurs contactent Twitch. Il peut aussi ajouter tout seul à votre liste « Déjà joué » les jeux que vous avez commencés à jouer (coupé par défaut). Dans la liste en alternance, le contenu de chaque case remplit mieux la largeur.*

*Ce qui demande une mise à jour de Curiosa : Suggestions de jeux 1.9.0 demande Curiosa 0.6.0 ou plus. Le Planning (2.7.1) garde Curiosa 0.5.0. Le Planning demande une nouvelle permission à accepter : garder des fichiers dans son propre stockage (les photos).*

### Nouveautés

- **Planning 2.7.1 : la liste en alternance remplit mieux ses cases.** Les cases gardent la même taille et l'alternance gauche/droite ne change pas. Dedans, l'image est plus grande, l'heure et l'état (« Demain », « Dans 2 jours », « En cours ») sont aux deux bouts de la première ligne, le titre est plus grand et prend toute la largeur, le jeu et la personne avec qui vous streamez tiennent sur une ligne, avec une photo plus visible. Un jour sans stream affiche « Pas de stream prévu » au centre, en discret. Les images de jeux ne sont plus étirées. Aucun réglage à changer ; les autres apparences, les morceaux d'accueil des autres apparences et les éléments d'overlay ne changent pas.
- **Planning 2.7.0 : la photo des partenaires.** Devant le nom d'une personne (« Avec Camille »), un petit rond avec sa photo, ou ses initiales si elle n'en a pas. Sur la page et dans les morceaux d'accueil ; pas dans les éléments d'overlay ni sur l'image de la semaine (le nom seul).
- **Vos visiteurs ne contactent jamais Twitch.** Votre site télécharge lui-même la photo publique du compte, une fois, la garde et la sert depuis sa propre adresse. Elle est effacée dès que la fiche est effacée, masquée (« Ne pas montrer »), « à vérifier », ou que Contacts disparaît. Une photo qui ne peut pas être copiée se remplace par les initiales, sans message d'erreur. Rafraîchie au plus une fois par semaine, 30 photos au plus.
- **Réglage avancé « Afficher la photo des partenaires »** (oui par défaut) : coupé, plus aucun rond ni aucune copie.
- **Planning 2.7.0 + Suggestions de jeux 1.9.0 : « Ajouter les jeux joués à la liste « Déjà joué » ».** Réglage **coupé par défaut**. Quand il est activé, le jeu d'un stream commencé (jamais un stream à venir, annulé ou en journée entière) est ajouté une seule fois à la liste « Déjà joué » de Suggestions de jeux. Un jeu déjà dans la liste n'est jamais modifié. Le Planning dit dans son administration si Suggestions de jeux est installé.
- **Aucune donnée ne change.** Sans partenaire ni réglage, tout s'affiche comme avant.

### Pour les développeurs

- `planning` 2.7.1 : `appearances/layouts/alternating.mjs` seulement (nouvelle ligne d'en-tête `pa-alt-head`, bloc `pa-alt-meta`, classe `is-empty`, `--pa-cw` propre à l'apparence) ; `kit.mjs` : paramètre facultatif de taille de photo (`gamesHtml`, `withHtml`, `peopleInline`), sans effet pour les autres apparences. La référence `tests/golden/planning-1.25.0.json` n'est changée que pour la scène « alternating ». Version du dépôt non changée.
- `planning` 2.7.0 : permission `storage` (collection `partnerPhotos`, une ligne par pseudo, clé = empreinte du pseudo), `photos.mjs` (règles de Story : mêmes hôtes d'avatars, https, sans redirection, 256 Ko, type lu dans les octets ; copie paresseuse, 2 à la fois ; rafraîchissement 7 jours ; oubli 30 jours ; 30 copies), `avatar.mjs`, route publique `photo/:id` (404 identique si la copie n'existe pas ou si la fiche n'est plus affichable), `played.mjs`, besoin facultatif `game.played`. `minCore` inchangé (0.5.0). Aucune migration.
- `game-suggestions` 1.9.0 : offre le service `game.played` (version 1) : `add({ title, via? })`, idempotent (clé de titre sans accents, majuscules ni ponctuation, tous statuts), 100 caractères, plafond 2000, aucune jaquette cherchée. Voir `docs/TOPICS.md` (section « Services entre modules »). `catalogue/index.json` régénéré (`node scripts/build-index.mjs`) ; la version du dépôt n'est pas changée.
- Tests : `tests/planning-photos.test.mjs`, `tests/planning-played.test.mjs` (nouveaux) ; versions et permission resynchronisées dans les tests qui les épinglent.

## 1.40.0 — 2026-11-03

*En bref : vous pouvez maintenant dire avec qui vous streamez. Dans la description d'un événement Google Agenda, ajoutez une ligne « Avec : pseudo1, pseudo2 » (les pseudos Twitch), et le Planning affiche le nom de ces personnes, avec un lien vers leur chaîne. Seuls les partenaires présents dans votre module Contacts s'affichent ; les autres restent invisibles. Pour un stream saisi à la main, le champ « Avec ces pseudos Twitch » est sous « Plus d'options ». Rien n'est modifié dans vos données.*

*Ce qui demande une mise à jour de Curiosa : Streams saisis à la main 1.2.0 demande Curiosa 0.6.0 ou plus (champ replié sous « Plus d'options »). Planning 2.6.0 (Curiosa 0.5.0 ou plus) et Agenda en ligne 1.1.0 (Curiosa 0.2.5 ou plus) gardent leurs exigences. Le Planning n'a besoin de Contacts que pour afficher les partenaires.*

### Nouveautés

- **Planning 2.6.0 : « Avec Camille », le nom de la personne avec qui vous streamez.** Écrivez les pseudos Twitch dans un stream, comme vous précisez le jeu : le planning montre le **nom de la fiche** de votre module Contacts, avec un lien vers sa chaîne, sur la page, dans les morceaux d'accueil, dans les éléments d'overlay (le nom seul) et sur l'image de la semaine. Un pseudo qui n'est pas dans vos contacts n'est pas affiché ; une fiche « à vérifier » ou rangée dans « Ne pas montrer » ne l'est jamais. Jamais d'e-mail, de téléphone, de note ni de photo, et aucune demande à Twitch. Sans Contacts, rien ne change et l'administration le dit.
- **« Avec qui vous streamez » dans l'administration du Planning.** Chaque pseudo dit ce qui sera fait : affiché sous tel nom, dans vos contacts mais non affiché, ou « pas dans vos contacts » avec un lien **Ajouter** vers Contacts. Rien n'apparaît tant qu'aucun pseudo n'est écrit.
- **Le réglage « Catégorie « Ne pas montrer » »** (avancé) existe aussi au Planning, comme au Mur des remerciements et à l'Annuaire. Laissé vide, la catégorie qui porte ce nom est utilisée.
- **Streams saisis à la main 1.2.0 : « Avec ces pseudos Twitch ».** Un champ facultatif sous « Plus d'options », avec un exemple. Cinq pseudos au plus ; `@pseudo` et `twitch.tv/pseudo` collés sont nettoyés. Un pseudo illisible est refusé avec un message sous le champ, et le tableau montre une colonne « Avec ».
- **Agenda en ligne 1.1.0 : une ligne « Avec : » dans l'événement Google.** Même principe que « Jeu : » : `Avec : etoile_nord, lune_douce` dans la description (« With : » en anglais ; virgule, « et », point-virgule ou retour à la ligne ; `@pseudo` et `twitch.tv/pseudo` acceptés). Rien d'autre de la description n'est lu. Le guide « Comment remplir mon agenda Google ? » et le fichier pour votre assistant IA l'expliquent.
- **Le même stream saisi à la main et dans Google Agenda** n'est montré qu'une fois, avec les partenaires des deux réunis (cinq au plus, sans doublon).
- **Pour l'assistant.** `planning_upcoming` (lecture seule, même nom, mêmes droits) ajoute `partners` (nom et lien des personnes montrées) et `partnersNotShown` aux seuls streams qui ont des pseudos.
- **Aucune donnée ne change.** Vos streams, vos agendas et vos réglages sont conservés tels quels ; sans pseudo, tout s'affiche exactement comme avant.
- **Visuels du Planning** refaits avec des données inventées (une personne « Camille » avec son stream).

### Pour les développeurs

- `planning.slot` : champ facultatif `partners` (`string[]`, pseudos Twitch en minuscules, 5 au plus), déclaré dans le schéma du Planning et dans `docs/TOPICS.md` ; absent quand il n'y en a pas (créneaux identiques à ceux d'avant). Le Planning renormalise tout ce qu'il reçoit.
- `planning` 2.6.0 : `partners.mjs` (pseudos, `contact.book` v2 **facultatif** : `search` par pseudo puis `resolve`, jamais d'autre méthode ; réponses 2 minutes en mémoire), `minCore` inchangé (0.5.0 : aucune brique 0.6.0). `calendar-manual` 1.2.0 : `minCore` 0.6.0 (`more`, `example`). `calendar-ical` 1.1.0 : `partners.mjs`, `minCore` inchangé. Aucune migration, aucun nouvel événement au journal.
- Tests : `tests/planning-partners.test.mjs` (nouveau) ; `tests/helpers/ergonomics.mjs` resynchronisé avec le kit du cœur 0.6.5 (la copie était en retard et faisait échouer `tests/ergonomics.test.mjs`).

## 1.39.0 — 2026-11-03

*En bref : le Bot Twitch 1.10.0 change la façon de gérer vos timers : un timer est maintenant une commande que le bot répète tout seul. Vos anciens timers sont repris automatiquement : ils deviennent des commandes « Timer seulement », envoient le même message au même rythme, et rien n'est effacé. La période d'une commande utilise le champ « période » de Curiosa (« Tout le mois de », périodes toutes prêtes), et les remboursements à regarder vont à l'Historique. La Bannière d'annonce 1.2.0 accepte une seule date (« jusqu'au… » ou « à partir du… »). Jaquettes de jeux 1.2.1 garde vos jaquettes affichées quand RAWG est en panne et répare le bouton « Corriger ». Le tableau de bord de l'administration dit ce qui vous attend dans neuf extensions (Blog, Pages, Témoignages, Suggestions de jeux, Événements, Contacts, Partenariats, Streams saisis à la main, Boîte à idées). Home Assistant 1.2.0 vous rappelle de refaire l'association quand l'adresse du site change, et Home Assistant, Participation 1.3.1 et Sondages 1.4.2 écrivent dans l'Historique. Enfin, la version simplifiée est plus légère : onglets de réglages plus courts, mots de tous les jours, fuseau horaire rangé en mode avancé.*

*Ce qui demande une mise à jour de Curiosa : Bot Twitch 1.10.0 et Bannière d'annonce 1.2.0 demandent Curiosa 0.6.4 ou plus (périodes). Annuaire, Galeries, Soutiens, Vidéothèque, Connecteur Home Assistant, Événements, Témoignages, Compte à rebours, Jaquettes de jeux et les autres extensions de « mode simple » demandent Curiosa 0.6.0 ou plus. Les autres extensions gardent leurs exigences. Le rappel d'adresse de Home Assistant s'affiche avec Curiosa 0.6.2 ou plus, et les nouvelles lignes du tableau de bord avec Curiosa 0.6.1 ou plus : sur un Curiosa plus ancien, elles sont simplement ignorées. Curiosa 0.6.5 n'est pas nécessaire : il ajoute en plus une petite image devant le texte des lignes de tableau et une fiche d'extension dont la longue présentation est repliée, ce qu'aucune extension de ce dépôt n'utilise encore.*

### Nouveautés

- **Bot Twitch 1.8.0 : une période comme partout ailleurs.** Sous « Plus d'options », « Limiter dans le temps » est le champ de période de Curiosa : choisissez « Tout le mois de » novembre, ou une « période toute prête » (les quatre saisons, Noël, Halloween, Pâques, l'Aïd, Hanoukka…), ou deux dates, et la phrase en dessous dit ce qui a été compris. Plus de puces « Tout novembre », « Tout septembre », « Cet été » écrites en dur, plus de quatre listes jour et mois.
- **Une période nouvelle part de « une seule fois ».** Une annonce ponctuelle ne revient donc pas toute seule l'année suivante ; cochez « Chaque année » quand c'est voulu.
- **Rien ne change pour ce qui est déjà réglé.** Vos commandes et vos timers avec une période (chaque année, à cheval sur le changement d'année, avec le 29 février, ou une seule fois avec ses années) s'ouvrent et se ferment aux mêmes dates, et l'écran les montre comme vous les aviez réglées. Aucune donnée n'est modifiée.
- **Le fuseau ne change pas.** Les jours sont toujours comptés dans le fuseau réglé dans le bot (UTC s'il est vide) ; l'aide sous le champ le rappelle.
- **Bot Twitch 1.9.0 : un timer répète une commande.** Sur la page d'une commande, sous « Plus d'options », « Répéter automatiquement » : un interrupteur et « Toutes les … » (une durée, de 1 minute à 24 heures), puis un minimum de messages dans le chat et « en direct seulement » ou « toujours ». À chaque échéance, le bot écrit la réponse de la commande ; une commande désactivée ou hors de sa période n'est pas répétée.
- **L'onglet Timers est un seul tableau** des commandes qui se répètent : recherche en direct, filtres « Actifs · En pause · Hors période » avec leur nombre, un interrupteur par ligne, « Modifier » (ouvre la commande sur son bloc) et « Envoyer maintenant ».
- **« Ajouter un timer » propose deux voies.** Choisir une commande qui existe (liste avec recherche), ou en créer une nouvelle avec deux champs, un nom et ce que le bot écrit. Sous « Plus d'options » : « Seulement pour le timer, pas dans le chat », pour une commande que personne ne peut taper.
- **Vos anciens timers sont repris automatiquement, sans perte.** Vos anciens timers deviennent des commandes « Timer seulement », envoient le même message au même rythme ; rien n'est effacé. Chacun devient une commande « Timer seulement » (pastille écrite dans la liste des commandes) avec son titre, son message mot pour mot, son rythme, ses conditions, sa période et son état (un timer désactivé reste en pause). Si un timer disait déjà exactement la réponse d'une de vos commandes, il se rattache à cette commande. L'ancien enregistrement n'est jamais effacé.
- **Pour l'assistant.** `bot_commands_list`, `bot_command_create` et `bot_command_update` lisent et écrivent la répétition (`repeatEveryMinutes`, `repeatMinChatLines`, `repeatWhen`, `repeatEnabled`, `clearRepeat`, `timerOnly`). `timers_list`, `timer_create` et `timer_update` gardent leurs noms et leurs droits.
- **Bot Twitch 1.10.0 : les remboursements à regarder vont à l'Historique.** Quand des points sont rendus pour une raison qui mérite votre attention (la maison ne répond pas, pas de script relié, Home Assistant non installé, message non envoyé…), ou quand Twitch ne confirme pas un échange après plusieurs essais, une ligne apparaît dans l'onglet Historique avec le nom de la récompense et la raison en clair, jamais le pseudo. Les réussites et les remboursements normaux (maison coupée, hors direct, trop de demandes, message refusé) restent seulement dans « Journal des échanges ». Un lien « Voir l'Historique de l'extension » est ajouté sous ce journal.
- **Bot Twitch 1.7.2 : un visuel de plus sur sa fiche.** L'onglet Réglages (trois réglages seulement). Ce sont de vrais écrans, avec des exemples inventés. Le bot, lui, ne change pas.
- **Bannière d'annonce 1.2.0 : « jusqu'au 24 décembre » ou « à partir du 1er décembre » en une seule date.** Sous « Plus d'options », « Limiter dans le temps » n'oblige plus à choisir un début et une fin : la phrase sous le champ dit ce qui est compris (« À partir du 1er décembre 2026 », « Jusqu'au 24 décembre 2026 »). Le dernier jour compte jusqu'à minuit, et « à partir du » commence dès 00:00. Avec deux dates, ou « chaque année », rien ne change : vos réglages sont conservés tels quels.
- **L'exemple sous le champ dit vrai.** Il montrait « Du 1er décembre au 24 décembre, chaque année », alors que le champ part maintenant de « une seule fois ». Il montre désormais « Jusqu'au 24 décembre 2026 », exactement la phrase que le champ écrit.
- **Le jour change à minuit dans le fuseau de votre site.** Curiosa 0.6.4 donne ce fuseau aux modules ; la documentation du module ne dit plus le contraire.
- **Témoignages 1.2.0 : « Avis à valider (n) ».** Quand des avis attendent votre décision, une ligne apparaît sous « À faire » sur le tableau de bord, avec un lien direct vers la liste des avis en attente. Elle disparaît quand il n'y en a plus. Seules les personnes qui ont le droit de valider les avis la voient.
- **Suggestions de jeux 1.8.0 : « Suggestions de jeux à traiter (n) ».** Elle compte les jeux proposés par vos visiteurs que vous n'avez pas encore classés (retenu, refusé, déjà joué…). Les jeux que vous ajoutez vous-même n'y comptent pas.
- **Événements 1.1.0 : « Événements à relire (n) ».** Elle compte les brouillons préparés par l'assistant IA qui attendent votre relecture, et mène à l'onglet des brouillons. Vos propres brouillons n'y sont pas.
- **Blog 1.1.0 : « Écrire un article ».** Un bouton sous « Créer » sur le tableau de bord, qui ouvre directement un article vide.
- **Pages 1.2.0 : « Ajouter une page ».** Même chose pour une nouvelle page.
- **Plus de ligne en double.** Témoignages et Événements affichaient déjà un petit chiffre dans le menu de gauche ; le tableau de bord le répétait sous la forme « n à traiter dans … ». Ce chiffre du menu est retiré au profit de la nouvelle ligne, plus claire. Avec un Curiosa plus ancien que 0.6.1, ces deux extensions n'affichent donc plus de chiffre dans le menu.
- **Contacts 2.4.0 : « Contacts à vérifier (n) ».** Les messages reçus par le formulaire de contact arrivent dans votre carnet avec le statut « à vérifier ». Une ligne apparaît sous « À faire » sur le tableau de bord, avec un lien qui ouvre directement la liste de ces contacts. Elle disparaît quand il n'y en a plus. Le petit chiffre du menu de gauche, qui disait la même chose, est retiré pour ne pas l'afficher deux fois.
- **Partenariats 2.1.0 : « Partenaires à relancer (n) ».** Elle compte les partenaires à qui vous avez envoyé un message et qui n'ont pas donné de nouvelles depuis le délai de votre réglage « relance après n jours » (14 par défaut). C'est le même compte que le petit réveil du tableau des partenaires : une nouvelle note dans le journal d'un partenaire le retire de la liste.
- **Streams saisis à la main 1.1.0 : « Programmer un stream ».** Un bouton sous « Créer » sur le tableau de bord, qui ouvre la page où l'on ajoute un stream.
- **Boîte à idées 1.0.1 : plus de ligne en double, et un libellé correct pour une seule idée.** Les idées à relire s'affichaient deux fois sur le tableau de bord : une ligne « n idées à relire » et une ligne « n à traiter dans Boîte à idées ». Le petit chiffre du menu de gauche est retiré au profit de la première, qui devient « Idées à relire (n) » (« 1 idées à relire » n'était pas correct). Avec un Curiosa plus ancien que 0.6.1, il n'y a donc plus de chiffre dans le menu pour cette extension.
- **Sobre, et jamais lent.** Une ligne n'apparaît que s'il y a quelque chose à faire. Elle lit seulement ce que l'extension garde déjà sur votre site : aucune demande à un autre site, aucun nom ni texte de vos visiteurs.
- **Home Assistant 1.2.0 : changement de domaine.** Si vous changez l'adresse de votre site, la page « Adresse du site » de Curiosa vous rappelle maintenant de refaire l'association dans Home Assistant (Appareils et services, Curiosa : retirer l'intégration puis la rajouter avec la nouvelle adresse et un nouveau code). Rien n'est modifié tout seul.
- **Historique.** L'onglet Historique du connecteur note désormais ce que le site ne voit pas tout seul : Home Assistant associé, code d'association annulé après des essais ratés, « Tout couper » demandé depuis le Bot Twitch, une action échouée, non reliée à un script ou non exécutée à temps, et Home Assistant qui ne répond plus quand un viewer dépense ses points. Jamais de pseudo ni de message, et rien pour les actions réussies (elles restent dans « Dernières actions »). Un lien mène de cette liste à l'Historique.
- **Participation 1.3.0 et Sondages 1.4.0 : l'Historique en dit plus.** Participation y note ce que le site ne voit pas tout seul : un tirage ouvert, fermé (même tout seul à l'échéance), rouvert, tiré ou vidé depuis la télécommande, une sourdine, une salle vidée, un bouton de la télécommande qui échoue. Sondages y note les manches lancées ou arrêtées et les sondages rapides depuis la télécommande, et la décision de chaque manche (numéro, vainqueur, nombre de votes). Jamais de pseudo ni de vote ; les gestes de la page d'administration et de l'assistant n'apparaissent pas deux fois. L'ancien journal de Participation, et son lien « Voir l'Historique de l'extension », restent là.
- **Jaquettes de jeux 1.2.0 : vos jaquettes restent affichées quand RAWG est en panne.** Chaque jaquette que le site trouve toute seule est maintenant gardée (1 000 au plus, les plus anciennes sortent d'elles-mêmes). Après un redémarrage du site, ou quand RAWG ne répond plus, elles s'affichent comme avant, même si elles datent de plus de 24 heures. Dès que RAWG revient, elles se rafraîchissent toutes seules quand une page les demande.
- **Une panne n'est jamais retenue comme « pas de jaquette ».** Si RAWG ne répond pas, le site n'en conclut rien : la jaquette apparaîtra dès que RAWG reviendra. Après trois échecs d'affilée, le site arrête d'insister (pause de 1, 2, 5 puis 15 minutes au plus) : vos pages ne ralentissent plus.
- **L'état de RAWG se lit d'un coup d'œil.** En haut de « Jaquettes à vérifier » : « Tout fonctionne » avec la date de la dernière réponse, ou « La base de jaquettes ne répond pas pour le moment. Les jaquettes déjà trouvées restent affichées. » Le bouton « Tester la clé » réessaie tout de suite. Le Journal du site note une fois le moment où RAWG s'arrête et celui où il revient.
- **« Jaquettes enregistrées » montre aussi les jaquettes trouvées toutes seules** (pastille « Automatique »), avec « Voir », « Changer » et « Oublier cette jaquette ». La recherche en direct couvre tout le tableau. Vos corrections passent toujours avant.
- **Un écran de correction qui plantait est réparé.** « Corriger » sur un titre à vérifier affichait une erreur depuis la 1.1.0 ; il montre de nouveau « Ce choix est bon » et « Chercher un autre nom ».
- **Pour l'assistant.** `rawg_covers_list` liste aussi les jaquettes trouvées toutes seules (origine « auto »). Rien d'autre ne change : aucun droit de plus.
- **Plus de question sur le fuseau horaire en version simplifiée.** Sondages, Événements, Jeu du jour et Compte à rebours demandaient « Votre fuseau horaire » alors que la personne ne voit cette question nulle part ailleurs. Le réglage passe en mode avancé (« Options avancées »). Rien ne change pour votre site : la valeur déjà choisie est gardée, et tant que rien n'est choisi le fuseau reste « Europe/Paris », comme avant. Si le réglage est un jour vide ou illisible, le module prend le fuseau du site (Curiosa 0.6.4) au lieu de Paris.
- **Des mots simples dans les réglages.** Les mots « clé », « identifiant », « slug », « Markdown », « jeton », « service » et « module » (pour une extension) laissent la place à des mots de tous les jours dans les extensions concernées : « Code d'accès gratuit Rawg » (Jaquettes de jeux), « Code d'accès de la plateforme » (Soutiens), « Code d'accès YouTube » (Connecteur YouTube), « Code de la chaîne YouTube », « Page qui affiche le formulaire » (Formulaire de contact), « Texte d'introduction de la page » (Sondages, sans « Markdown »), « Code d'envoi » (Overlay alertes). Les messages d'aide et d'erreur de ces extensions suivent, en français et en anglais. Rien ne change dans ce que vous aviez réglé : seuls les textes changent. Quand un tiers impose le mot (« Client ID » chez Twitch), il reste, expliqué.
- **Des descriptions plus courtes dans la liste des extensions.** Une phrase, sans sigle ni jargon (« webhook », « iCal », « dock », « Streamer.bot », « Markdown » ont disparu des descriptions). Le détail reste dans la présentation de chaque extension.
- **Galeries : « un autre site ».** Les albums qui mènent ailleurs parlent d'« un autre site » au lieu d'« un autre service ».
- **Réglages plus courts en version simplifiée.** Neuf extensions montraient trop de réglages d'un coup. Les réglages rares (mots personnalisés, textes de boutons, limites chiffrées, look pour OBS) sont maintenant rangés sous « Plus d'options », qui s'ouvre tout seul quand l'un d'eux a une valeur ; les réglages techniques passent en mode avancé. Aucune valeur n'est perdue ni modifiée : ce que vous aviez réglé continue de s'appliquer, seul l'endroit où on le trouve change.
  - Annuaire 1.1.0 (15 réglages visibles, 7 maintenant), Plan 1.1.0 (12 → 5), Galeries 1.2.0 (10 → 5), Soutiens 1.1.0 (10 → 5), Compte à rebours 1.2.0, Connecteur Home Assistant 1.2.0 (9 → 3), Vidéothèque 1.1.0 (8 → 3), Événements 1.2.0 (8 → 3), Témoignages 1.3.0 (8 → 5).
  - Connecteur Home Assistant : la liste des mots refusés se complète désormais en mode avancé, et le texte le dit.
  - Ces neuf extensions demandent Curiosa 0.6.0 ou plus.

### Pour les développeurs

- `timezone` : `advanced: true`, `default` « Europe/Paris » inchangé (un site qui n'avait rien réglé garde exactement son heure). Repli : valeur du module, sinon `ctx.timezone` s'il existe et est valide, sinon le repli d'avant (Paris ; Événements : UTC). Pas de `minCore` en plus : sur un cœur plus ancien `ctx.timezone` n'existe pas et rien ne change. Test : `tests/mode-simple-fuseau.test.mjs`. Versions patch : Sondages, Événements, Jeu du jour, Compte à rebours. Captures des réglages (mode simple et « Plus d'options » ouvert, 1280 et 390 px, clair et sombre) des neuf extensions de la PR « onglets de réglages » : `docs/captures/ergonomie-mode-simple/`.
- `twitch-bot` : le fuseau qu'il demande reste un réglage du bot, non touché par le mode simple.
- Le test « chaque clé de `settings` est lue par le code du module » accepte aussi `pageSetting` (lu par le cœur, comme `shortLink`) et ne cite plus la mauvaise version du cœur. Il reste écrit ici, sans dépendre d'une fonction du cœur publié.
- Textes seulement (module.json et locales/*.json), aucune clé de réglage ni valeur par défaut modifiée ; versions patch montées (Overlay alertes, Participation, Blog, Agenda en ligne, Formulaire de contact, Contacts, Jaquettes de jeux, Statut du live, Planning, Sondages, Stream story, Mur des remerciements, Ma Chaîne Twitch, Connecteur Twitch, Raid Twitch, Chaîne YouTube, Connecteur YouTube, Actions de live YouTube). Annuaire, Galeries, Home Assistant, Soutiens et Vidéothèque : le numéro est monté par la PR « onglets de réglages ».
- Non traités : `legal-pages` (textes juridiques, « service » y est le mot courant du droit : ils ne se réécrivent pas sans relecture juridique), `twitch-bot` (modifié par ailleurs dans cette version). La base d'ergonomie rétrécit (R9, R13).
- `rare: true` / `advanced: true` ajoutés à des réglages existants, aucune clé renommée, aucun `default` modifié, `minCore` 0.6.0 pour `rare`. Test : `tests/mode-simple-onglets.test.mjs`. La base d'ergonomie rétrécit (R5 ×8, R13 ×4).
- `modules/twitch-bot` 1.8.0 : `minCore` 0.6.4 (champ `period` d'`adminForm` avec « Tout le mois de », périodes toutes prêtes revues et départ « une seule fois » d'une période nouvelle). `openEnded` n'est pas demandé (le moteur ne connaît pas les périodes ouvertes) et `ctx.timezone` n'est pas lu : lui donner la priorité sur le réglage `timezone` du module changerait le jour d'ouverture des sites dont le fuseau du site diffère de ce réglage.
- Stockage inchangé (`{ yearly, from: { m, d, y? }, to: { m, d, y? } }`) ; `periodToValue` et `parsePeriodValue` (period.mjs) traduisent vers et depuis `MM-JJ/MM-JJ` et `AAAA-MM-JJ/AAAA-MM-JJ`, et lisent encore l'ancienne écriture « 01/11 - 30/11 » (page ouverte avant la mise à jour, import). Les outils de l'assistant (`activeFrom`, `activeUntil`, `yearly`) ne changent pas.
- Retiré : le contrôle de période maison (`periodControl`, `SHORTCUTS`, `describe`, leurs textes `per_sc_*`, `per_mode_*`…, leur code dans `adminkit.client.js` et leur style).
- Clé `dashboard` de `module.json` (cœur 0.6.1+, aucun `minCore`) :
  - Première série : `tasks` pour `testimonials` (`pending`, droit `reviews.moderate`), `game-suggestions` (`proposed`) et `events` (`review`, droit `events.edit`) ; `quickActions` pour `blog` et `pages` (`/admin/entries/new?c={key}`, aucun code, droit par défaut `open` : sans lui, la rédaction garde le bouton « Ajouter dans … » du cœur). Le code est `dashboard.tasks.<id>(ctx)` : un nombre, une lecture du stockage bornée (1 000 avis, 2 000 suggestions, la liste d'événements déjà gardée en mémoire), aucun appel réseau.
  - Deuxième série : `tasks` pour `contacts` (`review`, lien `?tab=use&review=1`) et `partnerships` (`follow-up`, même calcul que `followUpDue`) ; `quickActions` pour `calendar-manual` (`add`, aucun code). `planning` et `calendar-ical` ne déclarent rien : leurs créneaux viennent de `ctx.api.topics.collect("planning.slot")`, que l'agenda en ligne peut servir par une lecture réseau (jusqu'à 5 s), ce qu'une carte du tableau de bord ne doit pas faire.
- Libellés de tâche écrits « Sujet à faire ({n}) » : le cœur remplace `{n}` sans accorder le pluriel, ce tour se lit aussi bien pour 1 que pour 12 (« 1 événements » serait faux).
- `adminBadge` retiré de `testimonials` et `events` (même calcul que la tâche, le cœur affichait les deux). Les tests de ces modules lisent la tâche.
- Versions : Blog 1.1.0, Pages 1.2.0, Témoignages 1.2.0, Suggestions de jeux 1.8.0, Événements 1.1.0. Tests : `tests/dashboard-contenu.test.mjs` (validité `dashboardIssues`, mots, comptes, délais, absence de réseau) ; le kit de conformité exige `dashboard.valid`.
- Contacts : `adminBadge` remplacé par `dashboard.tasks.review`, qui lit l'index en mémoire avec une attente de 1 s au plus (l'ancienne pastille attendait 2 s, plus que le délai du cœur) et rend 0 si l'index n'est pas prêt. Boîte à idées : `adminBadge` retiré (la tâche `review` existait déjà). Les tests lisent la tâche.
- Partenariats : le journal n'est lu que s'il y a au moins un partenaire au statut « envoyé » ; 1 000 fiches et 1 000 lignes de journal au plus, comme l'administration.
- Versions : Contacts 2.4.0, Partenariats 2.1.0, Streams saisis à la main 1.1.0, Boîte à idées 1.0.1. Tests : `tests/dashboard-relations.test.mjs` (validité `dashboardIssues`, mots, comptes, délais, absence de réseau, carnet bloqué) ; le kit de conformité exige `dashboard.valid`.
- `examples/announcement-banner` 1.2.0 : `minCore` 0.6.4, réglage `period` avec `openEnded: true`. `isActive` lit en plus `"AAAA-MM-JJ/"` (début seul) et `"/AAAA-MM-JJ"` (fin seule) ; les valeurs d'avant (`AAAA-MM-JJ/AAAA-MM-JJ`, `MM-JJ/MM-JJ`) donnent les mêmes résultats (test de comparaison jour par jour avec la lecture de la 1.1.0), sans migration. Une valeur illisible ne cache toujours pas l'annonce. `zoneOf(ctx)` : `ctx.timezone` du cœur 0.6.4, repli sur le fuseau de la machine.
- `modules/game-covers` 1.2.0 : collection privée `autoCovers` (clé = titre normalisé ; titre, nom, numéro, chemin `/media/…`, `ambiguous`, `at`, `until`) ; lecture mémoire, puis stockage, puis RAWG ; `until` = 24 h, une réponse vide de RAWG sur un titre déjà gardé le repousse d'une heure. Disjoncteur en mémoire (3 échecs de réseau, délai ou 5xx d'affilée ; pauses 1, 2, 5, 15 min ; un seul essai de reprise) ; les réponses « trop de demandes », quota ou bizarres ne comptent pas. Délai de 3 s pour une page du site (5 s à l'écran d'administration). Le document `keyState` garde `okAt`. Journal : `cover.outage` et `cover.back`. Pas de `dashboard` : la personne n'a rien à faire pendant une panne. Aucune permission, aucun hôte, aucune image téléchargée, aucun minuteur.
- Le tableau d'administration n'a pas de recherche côté serveur (cœur 0.6.4) : les 2 100 lignes au plus (1 000 corrections, 100 titres à vérifier, 1 000 jaquettes trouvées) sont dans la page, 50 par page, d'où la borne de 1 000.
- `modules/twitch-bot` 1.7.2 : une `preview` ajoutée (`reglages.webp`), légendes en français et en anglais. Aucun code du module n'est touché.
- `tests/visual/previews/kit.mjs` : nouvelle fonction `settingsBlock(id, …)`, qui rend l'onglet Réglages d'un module avec le vrai composant du cœur (`ModuleSettings`), à partir de son `module.json`. Les scènes des autres modules peuvent la réutiliser.
- `modules/audience` 1.3.0 et `modules/polls` 1.4.0 : `logEvents` (Participation : `draw.opened`, `draw.closed`, `draw.reopened`, `draw.picked`, `draw.redrawn`, `draw.cleared`, `room.cleared`, `person.muted`, `person.unmuted`, `remote.failed` ; Sondages : `round.started`, `round.stopped`, `poll.quick`, `round.decided`, `frequent`). `minCore` inchangé (0.5.0) : écriture par `ctx.api.log?.write`, ignorée par un cœur plus ancien. Participation écrit sans attendre (le geste ne dépend pas du journal) via `K.journal`, qui reste l'unique point d'écriture de l'ancien journal ; les manches des autres extensions (`round.start`, `round.stop`, `round.decision` envoyés par le service `journal`) ne sont pas recopiés : chaque extension les note sous son nom. Rien n'est supprimé, aucune migration.
- `modules/home-assistant` 1.2.0 : `siteAddressUses` (aucun `returnAddresses` : Home Assistant vient chercher, aucun retour de connexion d'un service tiers) et `logEvents` (`device.paired`, `pairing.locked`, `circuit.cut`, `circuit.resumed`, `action.failed`, `action.unlinked`, `action.expired`, `link.offline`). `minCore` : celui de la version (0.6.0, déjà monté par le mode simple) ; le module écrit avec `ctx.api.log?.write`, qui reste sans effet sur un cœur plus ancien. Les lignes sont écrites après l'enregistrement de la transaction (5 au plus par opération), sans minuteur. Les gestes de la page et de l'assistant ne sont pas doublés : le cœur les note déjà (`module…`, `mcp…`). L'ancien journal local (100 lignes, 7 jours) ne change pas.
- `modules/twitch-bot` 1.9.0 : `dataVersion` 6 (migration `timersMigrate.mjs`, additive et rejouable, 20 timers au plus par passage ; l'ancienne liste `timers` reste dans `botConfig`, inerte et marquée `migrated`), `logEvents` (`timers.migrated`, des nombres seulement). `minCore` reste 0.6.0 (champs `switch` et `duration`, journal du cœur). La répétition est le champ `repeat` de la commande ; l'état d'attente (`botTimers`) est rangé par commande.
- Le moteur ne lit plus que les commandes. `timerOnly` : la commande ne répond jamais dans le chat (ni gestion `!editcom`). Un filet de sécurité lance la migration au premier message du chat si elle n'a pas tourné. Les répétitions ne portent pas de délais d'attente (ceux-ci sont pour les personnes) et ignorent « répondre seulement en direct » (elles ont leur propre condition, comme avant).
- Pas de répétition pour la commande d'un partenaire (elle se règle dans la fiche du partenaire, qui n'a pas ce bloc).
- `modules/twitch-bot` 1.10.0 : `logEvents` (`reward.refunded` en avertissement, `reward.failed` en erreur, tous deux `frequent`), écrits par `redeem.mjs` au moment où le verdict est confirmé par Twitch (une seule fois par échange) avec `ctx.api.log?.write` ; `minCore` inchangé (0.6.4). Les commandes de chat ne sont pas notées (une ligne par message). `!stop` et `!start` sont notés par le Connecteur Home Assistant (`circuit.cut`, `circuit.resumed`). Le journal des échanges, ses 50 lignes et son bouton « Vider » ne changent pas.
- Versions : dépôt 1.39.0 ; Bot Twitch 1.10.0 (`minCore` 0.6.4), Bannière d'annonce 1.2.0 (`minCore` 0.6.4), Jaquettes de jeux 1.2.1, Home Assistant 1.2.0, Participation 1.3.1, Sondages 1.4.2. Les autres numéros sont ceux des PR ci-dessus (voir `modules/*/module.json`). Le Catalogue pointe l'étiquette `v1.39.0`.

## 1.38.0 — 2026-11-03

*En bref : Jaquettes de jeux 1.1.0 ajoute un onglet « Jaquettes enregistrées » : toutes les jaquettes que le site retient pour vos jeux, au même endroit. Vous pouvez en voir une, la changer ou l'oublier, et un champ « Chercher un jeu » vous aide à en trouver une. Ce module demande Curiosa 0.6.0 ou plus ; les autres modules ne changent pas.*

### Nouveautés

- **Jaquettes de jeux 1.1.0 : l'onglet « Jaquettes enregistrées ».** Un seul tableau avec une ligne par jeu : celles que vous avez corrigées, celles que le site a trouvées tout seul et les jeux laissés sans jaquette, chacune avec sa pastille de couleur écrite en toutes lettres. Une recherche en direct, des filtres avec leur nombre et 50 lignes par page. Chaque ligne a « Voir » (la jaquette en grand), « Changer » (les jaquettes proposées pour ce jeu, ou « Aucune jaquette ») et, dans le menu « ⋯ », « Oublier cette jaquette » : une phrase vous dit ce qui sera oublié, et le site cherche de nouveau tout seul.
- **« Chercher un jeu ».** Au-dessus du tableau : tapez un titre, par exemple « Hollow Knight », cliquez sur « Chercher les jaquettes » et choisissez « Utiliser cette jaquette ». Rien n'est demandé tant que vous n'avez pas cliqué, jamais en arrière-plan. Si la clé manque, le message vous dit où la saisir.
- **L'ancien onglet se range.** « Jaquettes à vérifier » ne montre plus que les titres douteux ; la liste de vos corrections est passée dans le nouvel onglet.
- **Journal du site.** Chaque choix, chaque oubli et chaque « tout oublier » apparaît dans l'onglet Historique (le titre du jeu et le geste, jamais la clé).
- **Pour l'assistant.** Un nouvel outil en lecture seule, `rawg_covers_list`, liste ce que le module retient (même niveau de droit que `rawg_covers_to_check`). `rawg_cover_set` ne change pas et reste à accorder à la main.

### Pour les développeurs

- `modules/game-covers` 1.1.0 : `minCore` 0.6.0 (tableau enrichi), `tabs` (`use` renommé, `saved` ajouté), `logEvents` (`cover.game`, `cover.image`, `cover.none`, `cover.confirmed`, `cover.forgotten`, `cover.cleared`). Aucun hôte ni droit de plus. Les jaquettes ne sont toujours pas téléchargées : le module garde le chemin `/media/…` de `media.rawg.io`, dans la collection `fixes` (choix de la personne) ou `todo` (choix automatiques douteux). Les autres jaquettes automatiques ne sont gardées qu'en mémoire (24 h).
- Un tableau d'administration ne sait pas encore montrer d'image dans une cellule : la vignette est donc sur l'écran « Voir » (et sur celui de « Changer »), pas dans la ligne.
- Versions : dépôt 1.38.0 ; Jaquettes de jeux 1.1.0. Le Catalogue pointe l'étiquette `v1.38.0`.

## 1.37.0 — 2026-11-03

*En bref : votre bandeau d'annonce peut maintenant commencer et finir à des dates choisies, et la page Pages propose des modèles prêts à modifier. L'assistant d'installation posera aussi la question « Vous êtes… ? ». Bannière d'annonce 1.1.0, pour Curiosa 0.6.0 ou plus ; Pages 1.1.0, pour tout cœur. Les modèles de pages et les profils de départ n'apparaissent qu'avec le cœur 0.6.3 (à publier ensuite) : sur le cœur 0.6.2 ou plus ancien, ils sont simplement ignorés, rien ne casse et rien ne change. C'est voulu.*

### Nouveautés

- **Bannière d'annonce 1.1.0 : une annonce qui commence et finit toute seule.** Sous « Plus d'options », « Limiter dans le temps » vous laisse choisir un début et une fin en un seul champ, avec la phrase « Du 1er décembre au 24 décembre » pour vérifier ; « Chaque année » est possible. Hors de ces dates, le bandeau, la note d'accueil et l'annonce proposée aux overlays disparaissent d'eux-mêmes, sans rien à défaire. Sans dates, rien ne change : vos réglages sont conservés. Pour Curiosa 0.6.0 ou plus.
- **Exemples sous les champs de la Bannière d'annonce** (texte, adresse, note d'accueil).
- **Pages 1.1.0 : « Partir d'un modèle ».** Cinq modèles de pages à modifier : « Qui sommes-nous », « Infos pratiques », « Chronologie », « À propos de moi » et « Ce que je propose ». Chacun crée un brouillon prérempli, jamais une page publiée.
- **Une question pour démarrer : « Vous êtes… ? »** Streamer, association, activité indépendante ou artiste : l'assistant d'installation coche d'avance les extensions qui vont avec et propose les pages d'exemple correspondantes. Vous pouvez passer la question et tout changer ensuite.
- **Aucun texte juridique.** Les modèles ne contiennent ni mentions légales ni politique de confidentialité : ces textes restent à écrire par vous.

### Pour les développeurs

- `examples/announcement-banner` : réglage `period` (`rare`, facultatif, sans valeur par défaut), `minCore` 0.6.0. La décision est prise à l'affichage, d'après l'heure courante dans le fuseau (`ctx.timezone` s'il existe, sinon celui de la machine), sans minuteur. Tests dans `tests/announcement-banner.test.mjs` (fuseaux, changements d'heure, début dans le futur, valeurs illisibles).
- `catalogue/profiles.json` (nouveau, facultatif) : profils de départ lus par le cœur après 0.6.2. `catalogue/suggested.json` ne change pas. Pages : clé `content.templates` dans `module.json`, ignorée par un cœur plus ancien (aucun `minCore`).
- Versions : dépôt 1.37.0 ; Bannière d'annonce 1.1.0 ; Pages 1.1.0. Le Catalogue pointe l'étiquette `v1.37.0`.

## 1.36.0 — 2026-11-02

*Nouveau module : la Boîte à idées. Votre public vous propose des idées sur une page, vous relisez avant que quoi que ce soit apparaisse. Boîte à idées 1.0.0, pour Curiosa 0.6.0 ou plus ; les autres modules ne changent pas.*

### Nouveautés

- **Boîte à idées (nouveau module, 1.0.0).** Votre public propose des idées sur une page, voit celles que vous retenez avec leur statut et soutient celles qu'il aime. Chaque idée est relue avant d'apparaître : vous la publiez, la refusez ou la fusionnez avec un doublon, dans un seul tableau avec recherche en direct. Aucune adresse e-mail ni nom réel demandés. Pour Curiosa 0.6.0 ou plus. Détail : `docs/changelog-parts/boite-a-idees.md`.
- **Rien d'autre ne change pour vous.** Les autres modules gardent leur version ; seul le Catalogue pointe maintenant la version 1.36.0 du dépôt.

### Pour les développeurs

- Versions : dépôt 1.36.0 ; Boîte à idées 1.0.0. `scripts/notes.mjs`, `scripts/release-check.mjs` et `tests/repo-rules.test.mjs` acceptent le titre daté « ## X.Y.Z — AAAA-MM-JJ ».

## 1.35.0

*Le module Discord peut maintenant demander au cœur de créer l'adresse courte « votresite.be/discord », qui mène à votre invitation et reste la même si elle change. Éteint par défaut. Discord 1.3.0, pour Curiosa 0.6.0 ou plus ; l'adresse courte apparaît avec la prochaine version du cœur (sur un cœur plus ancien, rien ne change).*

### Nouveautés

- **Une adresse courte pour votre Discord.** Allumez « Créer une adresse courte pour votre Discord » dans les réglages : l'adresse `/discord` mène à votre invitation. Elle apparaît dans « Raccourcis de liens » avec la pastille « Extension Discord », et ses clics sont comptés comme ceux de vos autres liens courts.
- **Vos liens ne sont jamais touchés.** Si le nom est déjà pris par l'un de vos liens, rien n'est créé : le message sous le champ vous propose un autre nom. Le nom se change sous « Plus d'options ».
- **Elle suit votre invitation.** Si vous changez d'invitation, l'adresse courte suit sans perdre ses chiffres. Si vous coupez l'option ou retirez le compte, elle disparaît.
- **Le bouton de l'en-tête ne change pas tout seul.** Il passe par l'adresse courte, et ses clics sont comptés, seulement si « Compter les clics sur mes liens » est activé.

### Pour les développeurs

- **Clé `shortLink` de `module.json`** (cœur après 0.6.3) : `{ "enabled": "createShortLink", "name": "shortLinkName", "default": "discord", "target": "social.link" }`. Aucun code dans `index.mjs` : le cœur crée, met à jour et retire le lien (colonne `Redirect.managedBy`). Pas de nouvelle permission ni de `minCore` plus haut : un cœur plus ancien ignore la clé.
- **`tests/discord-shortlink.test.mjs`** : le manifeste (éteint par défaut, nom replié, textes) tourne avec tout cœur ; les scénarios (création, nom pris, changement d'adresse, option coupée, bouton de l'en-tête) tournent quand le cœur testé contient `src/core/managedRedirects.ts`.
- Versions : dépôt 1.35.0 ; Discord 1.3.0.

## 1.34.0

*Chaque module de réseau social décrit maintenant comment reconnaître l'adresse de son profil, et le Catalogue le recopie : Curiosa 0.6.2 reconnaît l'adresse collée avant d'installer le réseau. Pour Curiosa 0.6.0 ou plus (rien ne change pour un cœur plus ancien). Modules touchés : les 20 réseaux et Annonces Discord (version corrective).*

### Nouveautés

- **Le Catalogue sait reconnaître votre adresse avant l'installation.** Les 20 réseaux déclarent leurs sites, la forme de leurs adresses et un exemple. Avec Curiosa 0.6.2, le nom seul, l'adresse sans https ou le lien de partage mènent au bon réseau sans que vous ayez rien installé.
- **Rien ne change pour vous aujourd'hui** sur un cœur 0.6.x : les modules se comportent comme dans la 1.31.0.

### Pour les développeurs

- **Bloc `social` de `module.json`**, écrit par `node scripts/gen-social.mjs` depuis la même table que le bloc `profile()` : `name`, `icon`, `hosts`, `template`, `example`, et au besoin `handle`, `tag`, `aliases`, `forms`, `shapes`, `fediverse`. `scripts/build-index.mjs` le recopie dans `catalogue/index.json` (60 Ko au total). Un cœur plus ancien ignore la clé.
- **`tests/social-block.test.mjs`** : le bloc est identique à la table et au catalogue ; quand le cœur testé contient `src/core/socialRecognize.ts` (0.6.2), il vérifie que `recognizeOne` du cœur donne **le même résultat que le `profile()` du module** sur 37 saisies, pour les 20 réseaux, et lit un texte à plusieurs adresses ; sinon ces deux tests sont passés.
- Versions : dépôt 1.34.0 (le lot 1 est la 1.31.0) ; les 20 réseaux et Annonces Discord +0.0.1.

## 1.33.0

*Les fiches des extensions montrent maintenant à quoi ressemble ce qu'elles ajoutent à votre site. Pour Curiosa 0.6.0 ou plus ; les visuels apparaissent dans la fiche avec la prochaine version du cœur, les versions plus anciennes continuent d'afficher la fiche comme avant.*

### Nouveautés

- **Des visuels dans la fiche des extensions les plus parlantes.** Avant d'installer, vous voyez par exemple le tableau des commandes et les récompenses du Bot Twitch, la page de commandes d'un créateur sur commande, la semaine du planning, un sondage et ses résultats, un agenda d'événements, un album photo, la page « Merci », la FAQ, les avis, le quiz du jour, l'annuaire, ou votre page de liens avec le bouton « Mes réseaux ». Chaque image a une légende et un texte alternatif, en français et en anglais. Extensions touchées, chacune en version corrective (« ajoute des visuels dans sa fiche ») : Bot Twitch 1.7.1, Planning des streams 2.5.1, Sondages 1.3.1, Événements 1.0.2, Galeries photos 1.1.2, Questions fréquentes 1.0.3, Mur des remerciements 1.2.1, Liste de liens 1.0.2, Autres plateformes 1.1.2, Commandes 1.0.2, Témoignages 1.1.1, Jeu du jour 1.1.1, Annuaire 1.0.2.
- **Aucune donnée réelle dans ces images.** Chaque capture est fabriquée avec un faux site (« Atelier Démo »), des pseudos génériques, des adresses en `example.org` et des illustrations dessinées : ni pseudo, ni nom, ni adresse, ni photo d'une vraie personne.

### Pour les développeurs

- **Clé `previews` du `module.json`** (6 visuels au plus : `file`, `type` public / admin / overlay, `caption`, `alt`, français et anglais obligatoires ; image WebP ou PNG de 150 Ko au plus, 240 à 2400 px). Aucun `minCore` : un cœur plus ancien ignore la clé.
- **`scripts/build-index.mjs`** recopie `previews` (la déclaration, jamais les images) dans l'entrée du catalogue et **refuse** un visuel invalide (nombre, nom, type réel lu dans les octets, poids, dimensions, textes manquants). `--check` échoue si une image référencée manque. Les règles sont dans `scripts/rules.mjs` (`previewProblems`, `sniffImage`, `previewIndex`), les mêmes bornes que le cœur.
- **`scripts/shoot-previews.mjs`** régénère toutes les captures de façon reproductible (horloge figée, Chromium, WebP) depuis des scènes `tests/visual/previews/<module>.mjs` : vrai code du module, vrais composants du cœur pour l'administration, données inventées, et un garde-fou qui refuse toute adresse hors `example.*` ou tout nom interdit. `--check` vérifie les images déclarées sans rien générer. Mode d'emploi et règles de confidentialité : README, section « Les visuels des fiches ».
- Tests : `tests/previews.test.mjs` (validation, index, `--check`, légendes au vouvoiement, scène pour chaque module illustré, données inventées).

## 1.32.0

*Les administrations de Suggestions de jeux et du Jeu du jour sont refaites : un tableau avec recherche en direct et pastilles de statut pour les suggestions, une question écrite en trois champs pour le Jeu du jour. Suggestions de jeux 1.7.0 et Jeu du jour 1.1.0 : pour Curiosa 0.6.0 ou plus.*
*Les pages d'administration de Suggestions de jeux et du Jeu du jour suivent les règles d'ergonomie du dépôt (`docs/ERGONOMIE-ADMIN.md`). Pour Curiosa 0.6.0 ou plus. Modules touchés : Suggestions de jeux 1.7.0, Jeu du jour 1.1.0.*

### Suggestions de jeux

- **Un seul tableau, qui tient sur un téléphone.** Plus de huit boutons par ligne (« → Proposé », « → Planifié »…), plus de tableau qui sort de l'écran. Chaque ligne montre le jeu, son statut et son origine en pastille colorée **et** écrite, la date, les votes et, seulement quand elle manque, la jaquette. Sous 640 px, chaque ligne devient une carte.
- **Une recherche qui filtre pendant que vous tapez** : le nom du jeu, le pseudo, la note, le statut. Au-dessus, des pastilles de statut avec leur nombre (« Proposé 12 », « Planifié 3 »…). Le tableau garde toutes vos suggestions et se lit 50 par 50.
- **Le statut se change par le menu « ⋯ »** de la ligne. Un seul bouton reste visible : « Changer la jaquette ». « Supprimer » est dans le menu, en rouge, et demande confirmation.
- **Ajouter un jeu tient en deux champs** : le nom et le statut. La note et l'image sont sous « Plus d'options ».
- **Des mots de tous les jours** : plus de « clé » dans les messages sur les jaquettes (« Les jaquettes ne sont pas encore reliées : ouvrez le module « Jaquettes de jeux » »), plus de point d'exclamation.

### Jeu du jour

- **Écrire une question tient en trois champs** : la question, les réponses (une par ligne, de 2 à 4) et le numéro de la bonne. Avant, le formulaire montrait 19 champs, avec le français et l'anglais côte à côte. L'explication, l'image, les autres langues, la catégorie, la difficulté, la date précise et l'état sont repliés sous « Plus d'options », qui s'ouvre tout seul quand l'un d'eux est rempli.
- **Une liste qui se cherche en direct**, avec des pastilles d'état (Publiée, Brouillon, Planifiée) et leur nombre, 50 par page. Le bouton « Chercher » disparaît.
- **Les packs et les gabarits** sont des tableaux de trois colonnes (nom, description, avancement). L'étiquette « Pas activé » n'est plus répétée sur chaque ligne.
- **Moins de réglages à l'écran** : sept réglages simples au lieu de treize. Les trois réglages rares (état dans le bloc d'accueil, mascotte et son message) sont sous « Plus d'options ». L'ordre et le chronomètre se choisissent par des boutons côte à côte.
- **Des aides courtes, avec un exemple** sous chaque champ libre. Plus de « CSV » dans les libellés : « Importer depuis un tableur ». Plus de tutoiement ni de point d'exclamation dans les textes du jeu.

### Pour les développeurs

- Les deux modules demandent maintenant Curiosa 0.6.0 (`minCore`) : tableau enrichi, champs `segmented` et `more`, réglages `rare`, `display: "segmented"` et `example`.
- `tests/helpers/ergonomics.mjs` est recopié depuis `testsupport/ergonomics.mjs` du cœur 0.6.0 (il connaît les réglages `rare` et `example`). La base d'écarts d'ergonomie passe de 1185 à 1114 écarts.
- `answers_<langue>` remplace `a1_<langue>` à `a4_<langue>` dans le formulaire du Jeu du jour ; les anciens noms sont encore lus par l'action `saveQuestion`.

## 1.31.0

*Les 20 modules de réseau social demandent « L'adresse de votre profil » et reconnaissent ce que l'on colle vraiment : le nom seul, l'adresse sans https ou sans www, `@nom@serveur`, les adresses courtes. Le module Annonces Discord est allégé. Pour Curiosa 0.6.0 ou plus. Modules touchés : les 20 réseaux, Annonces Discord 1.2.0.*

### Nouveautés

- **Une seule question, la même partout : « Adresse de votre profil ».** Sous le champ : « Collez le lien de votre page. » et un exemple concret (« Par exemple : https://www.instagram.com/monpseudo »). Le mot « identifiant » et le « (sans @) » disparaissent des 20 modules.
- **Ce que l'on colle vraiment est reconnu.** Le nom seul (avec ou sans @), `instagram.com/monpseudo` sans https, avec ou sans `www.`, les adresses courtes (`fb.me`, `t.me`, `discord.gg`), `@nom@mastodon.social`, `u/pseudo` et `r/communaute` pour Reddit, `monnom.bandcamp.com`, un numéro de profil Steam. Les paramètres de suivi (`igsh`, `utm_…`, `fbclid`, `s`, `t`…) sont retirés. L'ancienne adresse `twitter.com` devient `x.com`.
- **Un seul bouton par compte, quelle que soit la saisie.** Que vous tapiez `monpseudo` ou que vous colliez l'adresse, le bouton s'appelle « Instagram · monpseudo » et mène à la même adresse : le doublon est écarté. Le bouton de X s'appelle « X » (plus « X (Twitter) »).
- **Mastodon** vérifie que l'adresse est celle d'un profil (`/@nom`) : un lien quelconque n'est plus accepté. **Bandcamp** accepte le simple nom. **Facebook** reconnaît `fb.me`.
- **Discord** : le lien d'invitation séparé est replié sous « Plus d'options » ; le profil accepte déjà une invitation.
- **Annonces Discord est allégé.** Deux champs visibles (l'adresse d'envoi et « Annoncer aussi mes directs YouTube ») ; la mention, l'icône et le choix « en même temps » sont repliés sous « Plus d'options », le texte de l'annonce passe en mode avancé. Le mot « webhook » disparaît des textes (« adresse d'envoi du salon »), les délais disent leur unité et leurs bornes, les erreurs disent quoi faire.
- Avec le cœur 0.6.0, les messages d'erreur du compte (Bluesky, GitHub…) renvoient à « l'adresse de votre profil ».

### Pour les développeurs

- **Une seule table pour les 20 réseaux** : `scripts/social-networks.mjs` (hôtes, modèle d'adresse, formes reconnues, exemple, icône). `node scripts/gen-social.mjs` écrit le bloc `profile()` de chaque `index.mjs` (le fichier entier pour les 15 réseaux sans statistiques), le réglage `profile`, la description et la ligne « Réglage » du README ; `--check` vérifie qu'aucun fichier n'a été modifié à la main.
- **`tests/social-generated.test.mjs`** : anti-copie (une seule `profile()` par module, identique à celle de la table), textes communs, 40 collages réels. `profile()` renvoie maintenant `{ url, handle, tag }` ; `handle` garde son sens pour les statistiques.
- `minCore` passe à 0.6.0 pour ces modules (`example` et `rare` sont des clés du cœur 0.6.0). Aucune donnée ne change : les adresses déjà saisies marchent toujours.
- Le kit d'ergonomie est recopié depuis le cœur 0.6.0 (`tests/helpers/ergonomics.mjs`) ; la base des écarts passe de 1185 à 1115 (les 21 modules à 0 écart, -70).
- Versions : 20 réseaux +0.1.0 (1.1.0 ; 1.2.0 pour Bluesky, Discord, GitHub, Mastodon, Reddit), Annonces Discord 1.2.0.

## 1.30.0

*L'onglet « Récompenses » du Bot Twitch est refait, et le haut de la page « Commandes » tient en une ligne. Bot Twitch 1.7.0 : pour Curiosa 0.6.0 ou plus.*

### Nouveautés

- **Un seul tableau de récompenses**, avec recherche en direct, filtres en pastilles, ce qui se passe (pastille colorée **et** écrite), le coût et un interrupteur « en vente / en pause » dans la ligne. Un seul bouton « Modifier » par ligne ; « Tester » et « Supprimer la récompense » sont dans le menu « ⋯ ».
- **Un formulaire de trois champs** : Titre, Coût, Ce qui se passe. Tout le reste (réponse du bot, couleur, délai de recharge, texte d'aide, message du viewer) est sous « Plus d'options ». Une réponse sensée est prévue si vous n'écrivez rien.
- **Une phrase et trois étapes** à la place de l'introduction de cinq lignes : activer, autoriser Twitch, relier la maison (facultatif), avec l'état de chaque étape. Une fois tout en place, une ligne dit l'état du Connecteur Home Assistant, avec le lien pour l'ouvrir et pour créer une récompense.
- **« Vos actions »** : recherche, un bouton « Renommer » et « Retirer » dans le menu ; la colonne « Maison » ne parle que de ce qui sort de l'ordinaire.
- **Le journal des échanges** a sa recherche et un filtre par résultat.
- **Le haut de la page « Commandes » tient en une ligne** : « Le bot écoute votre chat », le dernier message, « répond pendant vos directs », un petit bouton « Vérifier » (ou « Réparer l'écoute » s'il y a un problème) et le bouton « Arrêt d'urgence », toujours visible. Plus de carte à un seul bouton.
- **L'onglet « Sources »** s'appelle « Informations utilisées » dans cette page.

### Pour les développeurs

- Bot Twitch 1.7.0, `minCore` 0.6.0 : tableau enrichi, champs `duration`, `switch`, `more`, `example` du cœur. L'action `rewardToggle` devient `rewardEnable` (l'interrupteur dit l'état voulu : `enabled` vaut `1` ou `0`). Le champ `cooldownMin` reste accepté ; le formulaire envoie `cooldown` en secondes. Le choix de la couleur est replié (vide : rouge).
- `adminkit.client.js` reste pour les parties que le cœur ne couvre pas encore : période des commandes et des timers (la migration vers le contrôle natif est un lot suivant), aperçu et morceaux à insérer, et les boutons d'action en ligne (sans carte) en attendant une brique du cœur.
### Pour les développeurs

- **Le cliquet d'ergonomie.** `tests/ergonomics.test.mjs` mesure, pour chaque module, les règles automatiques de `docs/ERGONOMIE-ADMIN.md` (réglages par onglet, mots interdits, libellés, aides et exemples, ton, parité FR/EN). Les écarts déjà présents sont listés dans `tests/ergonomics-baseline.json` : un nouvel écart fait échouer le test, un écart corrigé doit être retiré de la base, qui ne peut que rétrécir.
- **Deux commandes.** `node scripts/ergonomics-baseline.mjs --write` écrit ou fait rétrécir la base (il refuse d'ajouter un écart) ; `--report` imprime le tableau « module, nombre d'écarts par règle ».
- **`tests/helpers/ergonomics.mjs`** : copie de l'aide du kit du cœur (comme `tmp.mjs`), avec `assertAdminPageErgonomics(blocks)` pour les pages produites par du code. Aucune version du cœur n'est exigée ; un test vérifie que la copie reste identique à celle du cœur.

## 1.29.0

*Le Bot Twitch a une administration refaite : un seul tableau de commandes avec recherche en direct et interrupteurs, un formulaire de trois champs, une période d'activité en un seul contrôle, des timers sur le même modèle. L'import Nightbot est retiré. Bot Twitch 1.6.0 : pour Curiosa 0.2.5 ou plus.*
*La page du Bot Twitch est refaite selon les règles d'ergonomie du dépôt (`docs/ERGONOMIE-ADMIN.md`), et l'import Nightbot est retiré. Pour Curiosa 0.2.5 ou plus. Module touché : Bot Twitch 1.6.0.*

### Nouveautés

- **Un seul tableau pour toutes les commandes.** Les vôtres, les toutes prêtes, celles des partenaires et celles de vos réseaux sont dans le même tableau : nom et autres noms, réponse sur une ligne (complète en info-bulle), origine (une pastille colorée **et** écrite : « La vôtre », « Prête », « Partenaire », « Réseau »), état, bouton. Plus d'étiquette répétée sur chaque ligne, des lignes de même hauteur.
- **Une recherche qui filtre pendant que vous tapez** (« disc » ne laisse que `!discord`), sans accents ni majuscules, dans les noms, les autres noms, les réponses et l'état. Des filtres en pastilles avec leur nombre : Toutes, Les vôtres, Prêtes, Partenaires, Réseaux ; Actives, Désactivées, Masquées. « Aucun résultat » propose d'effacer la recherche. Sans JavaScript, la liste reste complète.
- **Un interrupteur dans la ligne** pour activer ou désactiver, à la place du bouton « Activer / désactiver ». Une commande masquée dit pourquoi, sous l'interrupteur (« Masquée : pas d'agenda »).
- **Les commandes produites par une autre page** (partenaires) restent des lignes comme les autres, mais leur bouton mène à la page qui les règle : « Ouvrir la fiche du partenaire → ». Les partenaires et les réseaux qui n'ont pas encore de commande ne sont plus des lignes « Pas encore activée » : un bouton « Ajouter une commande pour un partenaire ou un réseau » ouvre un choix avec recherche.
- **Un formulaire de commande de trois champs** : Nom, Ce que le bot répond (avec un aperçu en direct et des morceaux à insérer d'un clic), Qui peut l'utiliser (quatre boutons). Le reste est replié sous « Plus d'options » : autres noms, attentes (« Attendre [ ] s entre deux réponses, et [ ] s pour une même personne », le champ vide dit sa valeur) et période d'activité.
- **La période d'activité en un seul contrôle**, pour les commandes comme pour les timers : « Toujours active » ou « Seulement pendant une période », puis « Du [jour][mois] au [jour][mois] », une case « Chaque année » cochée au départ, la phrase « Active du 1er novembre au 30 novembre, chaque année » et des raccourcis d'un clic (Tout novembre, Tout septembre, Cet été, Noël). Les années n'apparaissent que si « Chaque année » est décochée. Une erreur dit quoi faire avec un exemple (« Le 31 février n'existe pas. Exemple : 28 février »).
- **Des timers sur le même modèle** : tableau avec recherche et interrupteur ; formulaire de cinq champs au plus (Nom, Message, « Toutes les [ ] minutes, après au moins [ ] lignes de chat », En direct seulement ou Toujours), période repliée.
- **Le journal** a sa recherche et un filtre Répondu / Pas répondu ; « Vider le journal » devient un petit bouton discret dans l'en-tête, qui demande confirmation en disant ce qui sera effacé.

### Retiré

- **L'import depuis Nightbot** : le copier-coller de Nightbot est trop aléatoire pour qu'un site le lise sans se tromper. Demandez plutôt à votre assistant IA de recréer vos commandes : collez-lui votre liste, il utilise les outils `bot_command_create`, `timer_create` et leurs périodes. Le tableau de correspondance des morceaux reste dans le guide du module. Le droit « import Nightbot » et les outils `nightbot_import_preview` et `nightbot_import` disparaissent ; un brouillon d'import resté en mémoire est effacé à la mise à jour, sans toucher à aucune commande.

### Pour les développeurs

- Un petit script de page réutilisable (`adminkit.client.js`, avec `adminkit.mjs` qui écrit le HTML et sert le script par une route du module) : recherche en direct, pastilles, interrupteur, boutons segmentés, zone « Plus d'options », phrase à champs, contrôle de période. Amélioration progressive : sans lui, tous les champs sont là. Le cœur 0.5.x n'a aucun de ces composants ; proposés au cœur dans la PR.
- Données 5 : efface l'ancien brouillon d'import (`botImport`). Additif pour tout le reste, rejouable.
- Les périodes du formulaire passent par un seul champ texte (`01/11 - 30/11` ou `01/11/2026 - 30/11/2026`) ; les outils des assistants (`activeFrom`, `activeUntil`, `yearly`, `clearPeriod`) ne changent pas.
- Nouveau test `tests/twitch-bot-admin.test.mjs`, jeu de la propriétaire (35 commandes) dans `tests/helpers/ownerSet.mjs`, captures reproductibles dans `tests/visual/`.

## 1.28.0

*Deux modules évoluent. Le Bot Twitch rejoint Nightbot sur les commandes, les timers et l'import, ajoute des dates de validité qui reviennent toutes seules, et peut inscrire les personnes du chat à un tirage au sort. Participation ajoute ce tirage au sort, depuis le chat du stream ou depuis une page de votre site. Bot Twitch 1.5.0 : pour Curiosa 0.2.5 ou plus ; Participation 1.2.0 : pour Curiosa 0.5.0 ou plus. Modules touchés : Bot Twitch 1.5.0 et Participation 1.2.0.*

### Nouveautés

- **Des timers.** Un nouvel onglet « Timers » : un message que le bot écrit dans votre chat à intervalle régulier (un rappel du Discord, une astuce…), avec un nombre de minutes, un minimum de lignes de chat, « en direct seulement » ou « toujours », un aperçu et un bouton « Envoyer maintenant ». 20 timers au plus. **Comme chez Nightbot, un timer a besoin que le chat soit actif** : le bot n'a aucun minuteur, il regarde ses timers quand un message arrive. Un seul timer écrit par message, jamais pendant l'arrêt d'urgence, jamais au-delà de la limite de réponses.
- **Des dates de validité sur les commandes et les timers** (Nightbot n'a pas cette fonction). `!movember` du 1er au 30 novembre, `!subtember` en septembre : la période revient **chaque année toute seule**, même à cheval sur le changement d'année. Deux sélecteurs jour / mois, une case « Chaque année », des erreurs claires sous le champ. Hors période la commande ne répond pas mais reste visible et modifiable (« Hors période : se réactive le 1er novembre ») ; la case « Activée » décochée l'emporte toujours.
- **Les morceaux de Nightbot.** Dans vos commandes : `{cible}`, `{requete}`, `{1}` `{2}` `{1:}`, `{compteur}` (avec bouton de remise à zéro), `{chaine}`, `{viewers}`, `{heure}` et `{date}` (avec fuseau), `{aleatoire …}` (une liste ou une plage de nombres) et `{calcul …}` (de l'arithmétique sûre, jamais de JavaScript). Un morceau inconnu ou mal écrit est refusé à la saisie, avec un exemple. Ce que les gens tapent est nettoyé et jamais gardé.
- **`{urlfetch}`, version sûre.** Éteint tant que vous n'avez pas listé, en mode avancé, les sites autorisés. https seulement, jamais d'adresse privée ou locale, aucune redirection suivie, 3 secondes, 400 caractères, 30 secondes de mémoire, 10 demandes par minute.
- **Gérer les commandes depuis le chat.** `!addcom`, `!editcom`, `!delcom` et `!commands` pour vous et votre équipe de modération, avec des réponses claires et exactement les mêmes vérifications que l'administration. Désactivé tant que vous ne cochez pas le réglage. Jamais d'écrasement.
- **Importer depuis Nightbot.** Collez votre liste de commandes et de timers : le site montre, ligne par ligne, ce qui est repris tel quel, adapté (anciennes écritures traduites, niveau « habitué » remplacé par « personnes abonnées ») ou impossible (avec la raison). Vous cochez, vous choisissez quoi faire des noms déjà pris, vous pouvez ajouter une période à chaque ligne, et rien n'est écrit avant votre validation.
- **Pour votre assistant IA** : voir, créer et modifier les timers ; lire (sans rien écrire) puis importer une liste Nightbot ; des périodes sur les commandes et les timers. Aucune écriture n'est accordée d'office. Nouveaux droits « timers » et « import Nightbot » pour vos rôles.
- **Alimenter un tirage au sort de Participation.** Si Participation est installé, le bot lui transmet le pseudo de la personne qui tape le mot du tirage (une fois par personne), sans répondre dans le chat et sans rien garder.
- **Un tirage au sort dans Participation.** Nouvel onglet **Tirage au sort** : un titre, un mot pour le chat (facultatif : « !cadeau » ou « cadeau », c'est pareil), qui peut s'inscrire depuis le chat (tout le monde, personnes abonnées, équipe de modération), l'inscription depuis le site (oui ou non) et une durée de 1 à 120 minutes (ou « jusqu'à ce que je ferme »). Le tirage passe d'**ouvert** à **fermé** puis **tiré au sort**, et se ferme tout seul à l'heure prévue sans qu'aucun minuteur ne tourne.
- **Un vrai tirage au sort.** Chaque personne inscrite a exactement la même chance, une personne déjà tirée ne l'est jamais deux fois, on peut tirer plusieurs personnes d'un coup (1 à 10) et tirer encore. « Tirer une autre personne » met de côté une personne absente et en tire une autre.
- **Une page d'inscription sur votre site**, `/participation/tirage` : un champ pseudo et un bouton « Je participe ». Les erreurs s'affichent sous le champ, avec un exemple. Mêmes protections que le reste de Participation : mêmes règles de pseudo, une seule inscription par navigateur, sourdine, limites par connexion. Aucun cookie de plus.
- **Dans le chat**, le Bot Twitch (ou tout module qui lit un chat) inscrit les personnes grâce au nouveau service `audience.draw`.
- **Sur la télécommande et dans le dock OBS** : trois boutons, « Ouvrir le tirage », « Fermer » et « Tirer une personne au sort ». Fermer et Tirer demandent de cliquer encore pour confirmer.
- **À l'écran du stream**, les personnes tirées s'affichent 20 secondes. Une adresse secrète pour une source navigateur OBS, et un **élément « Tirage au sort »** pour les pages d'overlay : le tirage en cours (titre, mot à taper, nombre d'inscriptions, compte à rebours) puis les personnes tirées. Option « Garder les personnes tirées au sort à l'écran ». Il s'adapte à la taille du cadre, suit le style commun de la page d'overlay et a un contenu d'exemple en mode test.
- **Une liste réservée à l'administration** : la liste des personnes inscrites n'est visible que de l'équipe d'administration (50 par page), avec « Retirer cette personne » (avec ou sans sourdine) et « Vider le tirage ». L'historique garde les 20 derniers tirages (titre, date, pseudos des personnes tirées, nombre d'inscriptions).
- **Pour l'assistant IA** : `draw_status` (lecture), `draw_open`, `draw_close` et `draw_pick` (écritures, jamais accordées d'office). Nouveau droit « gérer le tirage au sort », réservé à l'administration par défaut.

### Améliorations

- Rien ne change pour vos commandes d'avant : elles restent toujours actives, avec les mêmes textes. La migration des données (version 4) ajoute seulement une liste de timers vide.
- Le journal indique « Hors période » avec la date de réouverture, et les timers apparaissent avec le signe ⏱.
- Ce qui n'est pas repris de Nightbot, et pourquoi, est écrit dans le README du module (section « Si vous venez de Nightbot ») : l'habitué, la date de suivi d'une personne, le JavaScript de `$(eval)`, `$(querystring)`.
- **Vie privée** : une inscription garde le pseudo, l'origine et la date, rien d'autre ; l'identifiant du chat n'est jamais gardé en clair. **La liste est effacée 24 heures après la fermeture** (à la lecture, par petites tranches).
- Le journal de Participation dit qui a décidé quoi (ouverture, fermeture, tirage, personne retirée, tirage vidé), depuis l'administration, la télécommande, le dock ou l'assistant.
- Rien ne change pour ce que vous aviez : pseudos, salles, sourdine, télécommande, dock, adresses secrètes et données sont identiques. Aucune migration ; les nouvelles données sont créées au premier tirage. La télécommande montre un panneau de plus, « Tirage au sort », après ceux de vos autres modules.

### Pour les développeurs

- **Bot Twitch 1.5.0** (`dataVersion` 4, `minCore` inchangé 0.2.5) : nouveaux fichiers `calc.mjs` (évaluateur sans JavaScript), `urlfetch.mjs`, `period.mjs`, `timers.mjs` et `timersAdmin.mjs` (onglet), `manage.mjs` (`!addcom`…), `nightbot.mjs` et `importAdmin.mjs` (import), `draw.mjs` (besoin facultatif `audience.draw` v1 (`min` 1) : `status()` → `{ open, keyword: "!mot" ou "", level: all|sub|mod }` gardé 10 s, appel borné à 1,5 s, `enter({ pseudo, platform: "twitch", login, role })` ; le message est comparé tel quel au mot-clé, sans le préfixe du bot), `errors.mjs`. `variables.mjs` : morceaux emboîtés (3 niveaux, 30 au plus), `checkTemplate` renvoie `arg` / `deep`. Stockage : `botConfig.timers`, nouveaux documents `botTimers` (état), `botCounters` (300 au plus), `botImport` (brouillon, 24 h).
- Réglages `chatManage` et `fetchHosts` (avancé) ; droits `timers.manage` et `nightbot.import` ; outils MCP `timers_list`, `timer_create`, `timer_update`, `nightbot_import_preview`, `nightbot_import`. Le schéma d'entrée des outils n'accepte pas d'objet : la période se donne par `activeFrom` / `activeUntil` / `yearly` (textes `MM-JJ` ou `AAAA-MM-JJ`).
- Aucune tâche planifiée ni minuteur de fond n'a été ajouté : les timers, les périodes et le tirage sont évalués à l'arrivée d'un message du chat.
- Tests : `twitch-bot-variables`, `twitch-bot-nightbot`, `twitch-bot-timers`, `twitch-bot-manage`, `twitch-bot-draw`, `twitch-bot-period` ; aide `helpers/botWorld.mjs`.
- `minCore` passe à 0.5.0 (clé `overlayElements`), `apiVersion` 2 inchangé, aucune migration (`dataVersion` inchangé). Nouveau service `audience.draw` version 1 (`status` en lecture seule, `enter` ; `status` donne aussi un `id` opaque qui change à chaque nouveau tirage et quand la liste est vidée), contrat dans `tests/contract-ext/audience.md` et double `tests/helpers/fakeAudienceDraw.mjs`. Nouveaux fichiers `draw.mjs`, `drawlib.mjs` et `drawview.mjs`, tous chargés avec `?v=` (mise à jour à chaud). Le script du navigateur de Participation passe en révision 2 (page d'inscription).
- Données : collection `draws` (le tirage en cours sous la clé `cur`, l'historique sous `h-<id>`), `de-<id>-<n>` pour les inscriptions, entrée `draw-cfg` dans `meta` (secret de l'écran, file d'effacement). Les personnes (pseudo, sourdine) sont celles de la salle `draw`.
- Tests : `tests/audience-draw.test.mjs` (28 tests : service, cycle, tirage uniforme, exclusion, effacement à 24 h, historique, télécommande et dock, page publique avec son script, administration, outils de l'assistant, textes) et `tests/audience-draw-overlay.test.mjs` (12 tests : élément, adresse, page, direct, navigateur factice, `assertMultiReaders`). Versions et nombres de panneaux ajustés dans `audience*.test.mjs`.
- **Assemblage** : `package.json` 1.28.0 (une seule version de dépôt pour les deux modules), `catalogue/index.json` régénéré (refs `v1.28.0`), parties de CHANGELOG fusionnées dans cette section. Le Bot Twitch branche l'inscription au tirage sur Participation (service `audience.draw` v1, besoin facultatif) : `tests/twitch-bot-participation-draw.test.mjs` charge les deux vrais modules ensemble.
- **Écarts de contrat corrigés par ce test d'intégration** : (1) `audience.draw.status` donne un `id` opaque (nouveau tirage ou liste vidée) que le Bot Twitch ajoute à sa mémoire des personnes déjà inscrites : sans lui, un tirage ouvert juste après un autre avec le même mot-clé et sans échéance ignorait à tort les personnes du tirage précédent ; (2) le Bot Twitch sans Participation n'appelle plus du tout le service absent (il demande seulement, en local, qui l'offre).


## 1.27.0

*Cinq modules proposent des éléments aux pages d'overlay de Curiosa 0.5.0 (section « Overlays » : une seule adresse à coller dans OBS pour toute une page). Pour Curiosa 0.5.0 ou plus. Modules touchés : Suggestions de jeux 1.6.0, Mur des remerciements 1.2.0, Overlay défilant 1.1.0, Témoignages 1.1.0 et Mascotte 1.1.0.*

### Nouveautés

- **Suggestions de jeux : l'élément « Top des jeux proposés ».** Pendant un segment « on joue à quoi après ? », les jeux les plus proposés ou les plus votés, avec leur rang. Options : nombre de jeux (1 à 10, 3 par défaut) et quels jeux (proposés, planifiés, acceptés, déjà joués, finis). Les propositions de même nom sont regroupées ; « déjà joués » classe par votes « rejoue-le ».
- **Mur des remerciements : l'élément « Remerciements ».** Les dernières personnes à remercier, qui défilent (vers le haut dans un cadre haut, vers la gauche dans un bandeau). Options : groupe, nombre de personnes (1 à 30, 10 par défaut), faire défiler, montrer le petit mot.
- **Rien de plus que ce que montre déjà votre site.** Le Top ne montre que le nom du jeu, ses propositions et ses votes : jamais un pseudo, une note, une jaquette ni un jeu rejeté. Les Remerciements viennent de la même lecture que votre mur : une personne de la catégorie « Ne pas montrer » n'apparaît jamais, les fiches à relire non plus, et il n'y a aucune photo.
- **Bandeau défilant.** « Ajouter un élément » propose un bandeau d'annonces et de codes promo à placer en bas du stream : une carte à la fois (celles de vos autres modules), qui change toutes les quelques secondes. Il garde ses proportions quand vous le redimensionnez. Option « Quoi montrer » (tout, codes promo seulement, annonces et articles seulement : pratique pour avoir deux bandeaux) et option « Montrer les images ». La durée par carte reste celle réglée dans le module.
- **Avis de la communauté.** Un avis déjà publié sur votre site s'affiche à tour de rôle, avec le prénom ou pseudo et les étoiles. Le cadre s'adapte à la taille que vous lui donnez. **Seuls les avis publics sont montrés** (validés par vous, avec l'accord de la personne qui les a écrits) : jamais une adresse e-mail, un lien privé, un avis en attente ou refusé. Options « Secondes par avis » et « Nombre d'avis » ; l'ordre est celui choisi dans le module.
- **Mascotte (version réduite).** Un petit personnage qui dit bonjour, donne une astuce ou annonce une nouveauté, avec le nom et le dessin (ou l'image) choisis dans le module. Un cadre d'overlay n'est pas une page de site : le coin de la page, les pages concernées, le délai, la limite par jour, les boutons fermer / réduire / couper et la mémoire du navigateur n'existent pas ici. **À l'écran de stream, les phrases viennent uniquement de ce que vous avez écrit pour la mascotte** (vos phrases publiées, avec le nom du site et le nom de la mascotte) : jamais le prochain événement, le direct en cours, les nouveautés ni les suggestions d'autres modules. Mascotte en brouillon : cadre vide. Option « Secondes par phrase ».
- Les trois éléments Bandeau, Avis et Mascotte suivent le style commun de la page d'overlay (texte clair ou sombre, fond, angles), ne prennent jamais le style de votre site et ont un contenu d'exemple en mode test, qui n'apparaît que s'il n'y a rien de vrai à montrer.
- Les éléments de Suggestions de jeux et du Mur des remerciements s'adaptent à la taille que vous leur donnez, suivent le style commun de la page d'overlay (texte clair ou sombre, fond, angles), ne prennent jamais le style de votre site et ont un contenu d'exemple en mode test.

### Améliorations

- **Rien ne change pour ce que vous aviez** (Overlay défilant, Témoignages, Mascotte) : l'overlay défilant, les pages de Témoignages, l'accueil, les adresses, les réglages, les outils pour l'assistant IA et la mascotte de votre site sont identiques, octet pour octet (la place, la taille et les couleurs réglées dans un module sont ignorées dans une page d'overlay).
- **Rien ne change non plus pour Suggestions de jeux et le Mur des remerciements** : page des suggestions, vote, formulaire, mur public, administration, assistant IA, réglages et adresses sont identiques (vérifié octet pour octet).
- Plusieurs pages d'overlay peuvent montrer le même élément en même temps sans alourdir votre site : une seule lecture (de vos cartes, de vos avis, de vos phrases) sert tout le monde pendant quelques dizaines de secondes, l'élément montré au même instant est le même partout (déduit de l'heure), rien n'est consommé à la lecture et rien ne tourne en arrière-plan. Les pages se mettent à jour doucement, de plus en plus lentement quand rien ne change.
- Le module **Soutiens** n'a rien à ajouter : il range déjà, si vous le voulez, les personnes qui ont donné leur accord dans la catégorie de Contacts de votre choix, et le mur (donc l'élément « Remerciements ») lit cette catégorie.
- Aucune migration, aucun nouveau réglage.

### Pour les développeurs

- Suggestions de jeux 1.6.0 et Mur des remerciements 1.2.0 passent à `minCore` 0.5.0 (clé `overlayElements`, `apiVersion` 2 inchangé) ; le mur demande en plus le droit `routes`. Détail dans `docs/changelog-parts/overlay-elements-wave2-games-thanks.md` et `overlay-elements-wave2-ticker-testimonials-mascot.md`.
- Tests : `overlay-elements-games`, `overlay-elements-thanks` (avec `assertMultiReaders`), `overlay-elements-wave2-regression`, `tests/golden/` (1.5.1 et 1.0.2, produits avec le dépôt 1.26.0).
- `minCore` 0.5.0, version mineure en plus ; clé `overlayElements` dans les trois `module.json` et fonctions `overlayElements.<id>` : `banner` (`ticker-overlay`, `scale` 640 × 140, options `show` et `image`, réutilise l'overlay existant, qui passe en « mode élément » quand l'adresse porte `ov-w`), `reviews` (`testimonials`, `fluid`, ratios 0,8 à 6, minimum 320 × 140, options `seconds` et `count`, route `element/:slug`, fichier `overlay.mjs`), `mascot` (`mascot`, `scale` 440 × 320, option `seconds`, route `element/:slug`, fichier `overlay.mjs`). Aucun secret : aucun de ces éléments n'en a besoin.
- Multi-lecteurs : le repère est l'heure (créneau = heure / durée, élément = liste[créneau % taille]), pas de file ; lecture partagée à vol unique, gardée 30 s (`ELEMENT_CACHE`, `CACHE`). Mascotte : `ownLines` est la seule source des phrases de l'élément (aucun service, aucun sujet d'un autre module n'est interrogé ; test de confidentialité).
- Overlay défilant : `locales/fr.json` et `en.json` (exemple du mode test) ; route `items` avec `el=1` (genre de carte, filtre) et `demo=1` ; la route sans `el` est inchangée. Mascotte : `VERSION` d'`assets.mjs` 1.1.0.
- Tests : `tests/overlay-elements-wave2.test.mjs` (déclaration, parité FR/EN, pages des éléments, options, mode test, visibilité et confidentialité, lecture partagée, rotation synchronisée, `assertMultiReaders`) avec `tests/helpers/elementPageDom.mjs` (navigateur factice) ; `tests/overlay-elements-wave2-regression.test.mjs` (empreintes prises sur 363a6e5, avant les éléments) ; versions ajustées dans `testimonials.test.mjs`, `ticker-overlay.test.mjs`, `tabs-modules.test.mjs`.
- **Attention à la publication** : cette version demande Curiosa 0.5.0 (publié).
- **Assemblage** : `package.json` 1.27.0, `catalogue/index.json` régénéré (refs `v1.27.0`) ; tests de non-régression séparés : `overlay-elements-wave2-regression` (jeux, remerciements) et `overlay-elements-wave2-ticker-regression` (bandeau, témoignages, mascotte) ; liste `OVERLAY_ELEMENTS` de `tabs-modules.test.mjs` = les 13 modules qui déclarent `overlayElements`.
- **Assemblage** : `package.json` 1.27.0, `catalogue/index.json` régénéré (refs `v1.27.0`).

## 1.26.0

*Vos modules proposent des éléments aux nouvelles pages d'overlay de Curiosa 0.5.0 (section « Overlays » : une seule adresse à coller dans OBS pour toute une page). Pour Curiosa 0.5.0 ou plus. Modules touchés : Compte à rebours 1.1.0, Overlay sponsors 1.1.0, Planning 2.5.0, Statistiques de la communauté 1.2.0, Labyrinthe 3D 1.2.0, Overlay alertes 1.2.0, Sondages 1.3.0 et Ma Chaîne Twitch 2.2.0.*

### Nouveautés

- **Compte à rebours est proposé dans la section « Overlays »** : « Ajouter un élément » liste « Compte à rebours » avec le nom de chaque instance. Vous pouvez en placer plusieurs sur la même page d'overlay, chacun sur son propre événement. Option « Événement » : vide, c'est l'événement à la une ; sinon, le nom court d'un événement précis (visible dans « Modifier »). Un nom qui n'existe plus montre l'événement à la une, sans erreur. Option « Afficher les secondes » en plus.
- **Overlay sponsors est proposé sous le nom « Bandeau sponsors »**, avec le code promo et le QR code. Option « Afficher le QR code ».
- **Planning : deux éléments pour vos pages d'overlay.** « Planning de la semaine » montre vos prochains streams jour par jour : une grille sur sept jours quand le cadre est large, une liste quand il est étroit (il demande de la place : 480 × 280 au minimum). « Prochain stream » montre le suivant en grand, avec ses jeux et sa jaquette, et si vous voulez les 5 streams d'après. Vous choisissez l'apparence parmi celles que le Planning sait déjà faire, le nombre de jours et les jaquettes. Le Planning n'avait pas d'overlay : ces éléments n'existent que dans les pages d'overlay.
- **Statistiques de la communauté : un élément « Compteurs ».** Vos followers, abonnements payants, publications et vues, en grand, avec ce qu'ils ont gagné sur la semaine ou le mois. Vous choisissez quels types de chiffres afficher.
- **Le Labyrinthe 3D s'adapte au ratio de son cadre.** L'élément « Labyrinthe 3D » accepte tous les cadres de 4:3 à 32:9. En plein écran 3440×1440 (21:9), il remplit le cadre : le champ de vision s'élargit sur les côtés, sans étirer les murs. En 16:9, l'image est celle d'avant.
- **L'Overlay alertes propose l'élément « Alertes ».** Il garde ses proportions, suit le style commun de la page d'overlay et garde la couleur d'accent, le style néon ou sobre et la durée réglés dans le module. Une option, « Alertes affichées », permet de séparer les alertes de la chaîne et les dons du direct en deux éléments. Chaque page garde son propre repère : aucune ne vide la file des autres, et une page ouverte plus tard ne rejoue pas les anciennes alertes.
- **Sondages : l'élément « Sondage en direct ».** Vous pouvez poser les résultats d'un sondage où vous voulez dans une page d'overlay. Le contenu s'adapte à la taille du cadre (empilé dans un cadre haut, question à gauche et choix à droite dans un cadre large). Option « Quel sondage » : vide, il montre ce que montre l'écran en direct ; sinon un sondage précis, et s'il n'existe plus c'est le choix automatique qui s'affiche.
- **Ma Chaîne Twitch : deux éléments.** « Followers et abonnements » montre vos chiffres en grand, « Pastille En direct » montre une pastille quand vous diffusez (le jeu et « Hors ligne » en option). Un chiffre que Twitch ne donne pas manque, sans message dans le direct et sans valeur inventée.
- **Rien n'est montré sans votre accord.** Les compteurs de Statistiques de la communauté ne montrent que les chiffres pour lesquels vous avez choisi « Montrer sur mon site », et ceux de Ma Chaîne Twitch suivent vos réglages (« Suivre mes statistiques », « Compter mes followers », « Compter mes abonnements payants »), même en mode test. Un chiffre gardé pour vous n'apparaît nulle part.
- Les éléments s'adaptent à la taille que vous leur donnez, suivent le style commun de la page d'overlay (texte clair ou sombre, fond, angles), ne prennent jamais le style de votre site et ont un contenu d'exemple en mode test.

### Améliorations

- **Rien ne change pour vos overlays actuels** : mêmes adresses, même rendu (identique au pixel près), mêmes réglages. Dans une page d'overlay, la place et la taille réglées dans le module sont ignorées : l'élément remplit le cadre que vous lui donnez. Ma Chaîne Twitch et le Planning n'ont toujours pas d'overlay à eux ; leurs éléments n'existent que dans les pages d'overlay.
- Plusieurs pages d'overlay peuvent montrer le même élément en même temps sans alourdir votre site ni Twitch : une seule lecture (de votre Google Agenda, de vos chiffres, du direct) sert tout le monde pendant quelques dizaines de secondes, et rien n'est consommé à la lecture. Rien ne tourne en arrière-plan ; la page se met à jour doucement, de plus en plus lentement quand rien ne change.
- Aucune migration, aucun nouveau réglage.

### Pour les développeurs

- **Les tests ne laissent plus de dossiers dans `/tmp`.** Une aide `makeTempDir()` (`tests/helpers/tmp.mjs`) enregistre et supprime chaque dossier temporaire, y compris à la sortie du processus ; `npm test` donne à chaque exécution son propre `TMPDIR`, supprimé à la fin, et signale ce qui y reste (`KEEP_TEST_TMP=1` pour déboguer). Aucun module n'est touché.
- Les huit modules passent à `minCore` 0.5.0 (clé `overlayElements` dans `module.json`, `apiVersion` 2 inchangé). Détail de chaque lot dans `docs/changelog-parts/overlay-elements-*.md` (`countdown-sponsors`, `planning-stats`, `maze-alerts`, `polls-twitch`).
- Compte à rebours 1.1.0 : `scale` 600 × 200, options `event` et `seconds`, `pickForElement`, route `state` avec `el=1` / `demo=1`. Overlay sponsors 1.1.0 : `scale` 720 × 180, option `qr`, route `items` avec `demo=1`. Les deux réutilisent l'overlay existant (mode élément quand l'adresse porte `ov-w`).
- Planning 2.5.0 : `overlay.mjs`, routes `element/week` et `element/next`. Statistiques de la communauté 1.2.0 : nouveau droit `routes`, `overlay.mjs`, route `element/counters`, `isShowable` (règle unique).
- Labyrinthe 3D 1.2.0 : `fit: ratio`, ratios 1,33 à 3,56, moteur `followAspect`. Overlay alertes 1.2.0 : `fit: scale` 640×260, option `kinds`, route `feed` (repère par lecteur, journal de 100 alertes), `pullLive` à vol unique par overlay.
- Sondages 1.3.0 : `overlayElements.poll`, option `opt-poll`. Ma Chaîne Twitch 2.2.0 : `overlay.mjs`, routes `element/:slug` et `element-data/:slug` protégées par un secret propre au module (collection `twitchElementKey`).
- Tests : `overlay-elements-countdown-sponsors`, `overlay-elements-regression`, `planning-overlay`, `community-stats-overlay`, `overlay-elements-alerts`, `overlay-elements-maze`, `polls-overlay-element`, `twitch-overlay-elements` (tous avec `assertMultiReaders` quand il y a lieu), `tests/golden/` et `tests/fixtures/overlay-elements-golden.json` (empreintes de l'overlay d'avant) ; `tests/tmp-hygiene.test.mjs` ; versions ajustées dans les tests existants.
- **Attention à la publication** : cette version demande Curiosa 0.5.0 (publié).
- **Assemblage** : `package.json` 1.26.0, `catalogue/index.json` régénéré (refs `v1.26.0`).

## 1.25.0

*La télécommande de Participation (Sondages, « A ou B ? », sourdine…) devient aussi un dock pour OBS, avec la même adresse secrète. Pour Curiosa 0.2.5 ou plus. Module touché : Participation 1.1.0.*

### Nouveautés

- **La télécommande de Participation existe maintenant en « dock » pour OBS.** C'est la même télécommande, avec toutes ses fonctions (lancer, arrêter, suivant, « A ou B ? » en un geste, mettre une personne en sourdine, vider une salle, et tout ce que Sondages ou les futurs modules y ajoutent), dans un petit panneau étroit à placer dans OBS. Elle se manie à la souris comme au clavier, sur fond sombre, avec des boutons assez grands pour être cliqués sans viser.
- **Une seule adresse secrète.** L'adresse du dock est celle du téléphone avec `&dock=1` à la fin : pas de deuxième secret à garder. Dans l'onglet « En direct » de Participation, elle s'affiche juste sous celle du téléphone, avec un bouton « Copier » et trois étapes pour OBS : **Docks**, **Docks de navigateur personnalisés**, un nom, l'adresse, **Appliquer**. Vous pouvez aussi l'ouvrir dans un onglet.
- **« Créer une nouvelle adresse » change tout d'un coup.** Le téléphone et le dock cessent de marcher ; il suffit de rouvrir la télécommande sur le téléphone et de coller la nouvelle adresse du dock dans OBS. Le texte de la case à cocher et le message de réussite le disent.
- **Sondages (et les modules à venir) apparaissent dans le dock sans rien changer de leur côté**, avec les mêmes boutons, le même formulaire « A ou B ? » et les mêmes messages d'erreur sous les champs.

### Améliorations

- **Au clavier, le bouton choisi garde le focus** quand la télécommande se met à jour toute seule (téléphone comme dock) : on peut enchaîner « Suivant », « Suivant » avec Tab puis Entrée sans reprendre la main.
- Dans le dock, un geste risqué (« Arrêter », « Vider la salle ») demande de **cliquer encore** pour confirmer (et non « toucher » : la souris n'est pas un doigt).
- La page de la télécommande (téléphone et dock) n'accepte plus que son propre script et ne peut parler qu'à votre site ; la police du thème est vérifiée avant d'être utilisée.
- Rien ne change pour ce que vous aviez : l'adresse du téléphone, les droits (« voir les adresses secrètes de la télécommande et les changer », « modérer »), les réglages et les données sont ceux d'avant. Aucune migration.

### Pour les développeurs

- **Participation 1.1.0** : voir `docs/changelog-parts/audience-dock.md`. `minCore` 0.2.5 et `apiVersion` 2 inchangés, aucun nouveau droit, aucune donnée ni migration (`dataVersion` inchangé). Route `remote` avec `&dock=1` (`wantsDock`, `remoteResponse`), même script `REMOTE_JS`, mêmes routes `remote-state` et `remote-press`.
- Tests : `tests/audience-dock.test.mjs` (nouveau, 11 tests, avec un navigateur factice qui fait tourner le vrai script : `tests/helpers/remoteDom.mjs`) ; `tests/audience.test.mjs` ajusté (version).

## 1.24.0

*Vous pouvez supprimer un sondage, terminé ou en cours, en sachant exactement ce qui sera perdu. Pour Curiosa 0.2.5 ou plus. Module touché : Sondages 1.2.0.*

### Nouveautés

- **Un bouton « Supprimer » pour chaque sondage**, dans la liste et dans ses détails, pour les sondages terminés, en cours et archivés (ceux-ci apparaissent maintenant dans l'administration, 50 par page). Il ouvre une page qui dit ce qui sera perdu : « Ce sondage et ses 12 votes seront supprimés définitivement. » Rien n'est supprimé tant que la case n'est pas cochée.
- **Pour un sondage en cours, une confirmation renforcée.** La page prévient que des personnes peuvent encore voter, que les votes en cours seront perdus et que la page disparaîtra tout de suite, y compris à l'écran du stream. Elle demande une seconde case et propose de **fermer le sondage plutôt** (le résultat reste visible).
- **Tout part avec lui** : le sondage, ses choix, ses votes et ses totaux. S'il était affiché à l'écran, l'écran est libéré ; avec Participation, l'écran du stream et la page « en cours » se mettent à jour tout de suite. Les décisions des manches déjà prises ne sont jamais touchées.
- **L'ancienne adresse reste propre** : elle affiche « Ce sondage n'existe plus » (le même message qu'une adresse qui n'a jamais existé, sans rien révéler). Une source OBS réglée sur ce sondage n'affiche plus rien, au lieu de montrer un autre sondage.
- **Votre assistant IA peut supprimer un sondage** avec le nouvel outil `poll_delete`, mais seulement si vous le lui accordez expressément (jamais d'office). Un sondage encore ouvert est refusé tant que l'assistant ne précise pas `allowOpen: true`.

### Améliorations

- La manche en cours ne se supprime pas ici : la page l'explique et renvoie vers « Suivant » ou « Arrêter ».
- Beaucoup de votes ne posent pas de problème : ils s'effacent par petites tranches. Si le travail est trop long, le sondage est fermé, le message le dit et un nouveau clic termine la suppression.
- Le message de réussite dit combien de votes sont partis.
- Rien à refaire : aucune donnée n'est modifiée, droits et réglages sont ceux d'avant (le droit « créer, modifier, fermer et supprimer des sondages » couvrait déjà la suppression).

### Pour les développeurs

- **Sondages 1.2.0** : voir `docs/changelog-parts/polls-delete.md`. `minCore` 0.2.5 et `apiVersion` 2 inchangés, aucune migration, aucun nouveau droit. `deletePoll` (relecture côté serveur, bulletins par tranches de 200, ligne retirée en dernier), outil `poll_delete` (destructeur, jamais accordé d'office), page `?delete=<id>`.
- Tests : `tests/polls-delete.test.mjs` (nouveau) ; `polls.test.mjs` et `polls-rounds.test.mjs` ajustés.

## 1.23.0

*Les textes ne supposent plus le genre de personne, ajouter un contact prend quelques secondes, et une récompense de points de chaîne peut lancer « quelque chose chez vous » en mots simples. Pour Curiosa 0.2.6 ou plus. Modules touchés : Contacts 2.3.0, Bot Twitch 1.4.0, Connecteur Home Assistant 1.1.0 (le module Home Assistant change de nom), Actions du live YouTube 1.1.1 et 54 autres modules en version corrective (textes seulement).*

### Nouveautés

- **Une seule question pour une récompense : « Que se passe-t-il quand une personne prend cette récompense ? »** Les choix sont lisibles : « Répondre dans le chat », « Changer la couleur des lumières » (puis une couleur : rouge, vert, bleu, jaune, orange, violet, rose, blanc), « Lire son message à voix haute » et « Autre chose chez moi ». Les récompenses restent réglées dans le Bot Twitch, leur place naturelle.
- **« Autre chose chez moi » : il suffit de donner un nom** (par exemple « Lancer l'aspirateur »). Curiosa fabrique toute seule ce qu'il faut pour relier l'action à Home Assistant. Si le nom existe déjà, c'est la même action qui est reprise ; le renommer plus tard ne casse rien. La liste **« Vos actions »** permet de les retrouver, de les renommer et de retirer celles dont aucune récompense ne se sert.
- **Le nom de l'action partout, jamais un mot technique** : dans la liste des récompenses, dans le journal et dans les messages. Les erreurs s'affichent sous le champ concerné, avec un exemple.
- **Home Assistant sait comment s'appellent vos actions.** Le Bot Twitch donne les noms de vos actions au Connecteur Home Assistant, qui les passe à l'intégration : elle peut proposer « Lancer l'aspirateur → choisir un script ». Rien de votre maison n'est jamais envoyé à Curiosa.
- **Quand Home Assistant n'a pas encore de script pour une action**, la récompense le dit en toutes lettres (« Home Assistant n'a pas encore de script pour cette action. Ouvrez Home Assistant > Curiosa > Configurer pour la relier. »), dans la liste et dans le journal. Les points sont rendus comme avant, mais plus en silence. La page du Connecteur Home Assistant ajoute la liste **« Actions en attente de liaison »**.
- **Deux liens pour s'y retrouver** : sur la page du Connecteur Home Assistant, un bloc « Étape suivante » avec le bouton « Créer ou modifier vos récompenses » ; dans l'onglet Récompenses du Bot Twitch, le lien « Relier à votre maison ». Si l'autre module n'est pas installé, une phrase simple le dit et propose de l'installer.
- **Une mise en route en 3 étapes** sur la page du Connecteur Home Assistant : installer l'intégration dans Home Assistant, l'associer avec le code, créer une première récompense.

### Améliorations

- **« Nouvelle personne » en deux onglets.** **Ajouter via** (par défaut) : on choisit la plateforme, on colle un lien ou on tape un pseudo, on enregistre. Le nom affiché est facultatif (le pseudo sert de nom, ou le nom trouvé sur Twitch ou YouTube quand leur connecteur est installé). **Ajout manuel** : fonction, organisation, e-mail, téléphone, relation, catégories, et deux emplacements pour des comptes.
- **Les plateformes proposées sont celles de votre site** : celles dont le connecteur est installé, celles qui ont déjà un compte dans votre carnet, ou les plus courantes quand il n'y en a aucune. La dernière plateforme utilisée est déjà choisie.
- **Chaque erreur est sous le champ, avec un exemple** (lien d'une autre plateforme, vidéo au lieu d'une chaîne, pseudo trop court…).
- **Pas de seconde fiche par erreur** : si le compte est déjà dans le carnet, le site propose d'ouvrir la fiche existante.
- **La fiche s'ouvre juste après**, avec un message pour la compléter.
- **« Statut » quitte le formulaire** (il ne servait qu'aux messages du formulaire de contact, qui gardent leur bouton « C'est vérifié » sur la fiche). Les catégories se lisent « Dans la catégorie « Cible de raid » », avec une phrase d'aide. Textes sans accord de genre.
- Rien d'autre ne change : données, outils pour assistants IA, droits et services (Partenariats, Raid, Story…) sont les mêmes.
- **« Home Assistant » devient « Connecteur Home Assistant »** (« Home Assistant connector » en anglais), comme « Connecteur Twitch ». Rien à refaire : même module, mêmes liens, mêmes réglages, mêmes récompenses. Les textes du Bot Twitch et d'Actions du live YouTube qui parlaient du « module Home Assistant » ont suivi.
- **Mode avancé** : un réglage « Montrer les identifiants techniques des actions » montre l'identifiant à côté du nom et permet d'en choisir un pour une nouvelle action, pour qui relie sa maison à la main. Par défaut, il n'est jamais montré.
- **Rien à refaire pour vos récompenses actuelles.** L'ancien réglage « Autres actions à choisir » (avancé) continue de marcher : ses mots sont repris automatiquement dans « Vos actions », le mot servant de nom. Aucune récompense ne change, rien n'est perdu.
- Votre assistant IA peut donner un nom à une action en créant ou en modifiant une récompense, et voit le nom des actions.
- **Des textes qui ne supposent le genre de personne.** 57 modules et un exemple reçoivent une version corrective : textes de l'administration, pages publiques, aides et README réécrits pour ne supposer ni le genre de la personne qui gère le site, ni celui de son public. Aucun réglage, aucune donnée, aucune adresse ne change.
- **Commandes** dit maintenant : « Une file de commandes claire pour toute personne qui crée sur commande ». Avant, le texte parlait des « créatrices » et de « chaque cliente ». Les messages, l'aide et la version anglaise (« they ») suivent.
- **Le public, pas « les visiteurs ».** Dans toute l'administration et les README : « votre public », « la personne qui visite », « par personne » à la place de « vos visiteurs », « le visiteur », « par visiteur ». Même chose pour les spectateurs (« audience », « personnes qui regardent ») et les abonnés (« followers », « abonnements payants »).
- **Plus d'accords sur la personne qui lit.** Disparus : « connecté·e », « discret(e) », « vous êtes prête », « vous seule », « le propriétaire », « la propriétaire » (on lit « la personne propriétaire »), « quelqu'un » (« une personne »), « Cela m'a aidé » (« Cela m'a été utile »), « Un·e indépendant·e ».
- **Des exemples qui ne sont pas tous de même genre** : prénoms d'exemple neutres (Camille, Alex, Sacha, Dominique), « Création en solo » au lieu de « Créateur seul », « Artistes » au lieu de « Créateurs » dans l'annuaire, « Personnes invitées » au lieu d'« Intervenants » dans Événements, « Pseudo » au lieu de « Joueur » dans le classement du Jeu du jour.
- **Les modèles de texte du Bot Twitch** : si le pseudo est introuvable, le bot dit « chat » à la place de « ami ». La variable `{utilisateur}` ne change pas : vos commandes continuent de marcher.
- Le dock du Raid Twitch reste exactement le même (ses empreintes de la 2.1 sont verrouillées) : seuls l'administration et le README changent.
- **« L'administration » plutôt que « les administrateurs ».** Suggestions de jeux (« Réservé à l'administration »), Story d'annonce, Bot Twitch, Connecteur Home Assistant et Actions du live YouTube parlent de l'administration ou de l'équipe d'administration, comme le cœur de Curiosa qui renomme le rôle.

### Pour les développeurs

- **Bot Twitch 1.4.0** (`dataVersion` 3) : `actions.mjs` (nouveau, fichier feuille) : actions de base, couleurs, actions nommées (collection `homeAction`, 50 au plus), clé fabriquée `perso:<nom>` (minuscules sans accents, `-2`, `-3` si prise, forme `^[a-z0-9][a-z0-9:_-]{0,39}$`, **stable** au renommage), état de liaison par action (`links` dans l'état du bot, 50 au plus : `unmapped` / `ok`), publication du sujet `home.actions`. Migration 3 : les mots de `extraActions` et les clés portées par des récompenses deviennent des actions nommées (idempotente) ; le réglage continue d'être lu. Nouveau réglage avancé `showKeys`. `rewards.mjs` : `check` reçoit `named`, `retarget`. `redeem.mjs` : la raison d'un refus de la maison suit le code de l'accusé (`unmapped`, `disabled`, `expired`), le journal garde le nom (`an`), `adminPathOf`. Aucun nouveau minuteur ni nouvelle tâche. Outils MCP : `customActionName`, `actionName`, `actions`.
- **Connecteur Home Assistant 1.1.0** : `catalog.mjs` (nouveau) lit le sujet facultatif `home.actions` (30 s de cache, 1,5 s au plus, 50 éléments, libellé de 60 caractères, nettoyé) ; `pull` ajoute le champ additif `catalog` (contrat HTTP v1 compatible ; `docs/ideas/home-assistant-contract.md`) ; `haCore.unmapped` (20 au plus) alimente « Actions en attente de liaison ». Identifiant, service `home-assistant.bridge`, routes et sujets fournis inchangés.
- **Actions du live YouTube 1.1.1** : textes seulement (« Connecteur Home Assistant »).
- Sujet `home.actions` ajouté à `docs/TOPICS.md`. Simulateur `tests/helpers/fakeHaClient.mjs` : lit `catalog`, `proposals()`. Test `home-actions.test.mjs` (parcours complet avec les deux vrais modules).
- **Contacts 2.3.0** : voir `docs/changelog-parts/contacts-quick-add.md` (`networks.checkAccountInput`, `quick.mjs`, `book.saveCard` accepte `accounts` à la création). Les aides `helpEmail` et `helpCategories` restent telles que retouchées dans la 2.3.0.
- Écriture neutre, modules (version corrective, textes seulement ; contacts, twitch-bot, home-assistant montent plus haut ci-dessus) : alerts-overlay 1.1.1, audience 1.0.1, bandcamp 1.0.2, bluesky 1.1.3, calendar-ical 1.0.2, calendar-manual 1.0.2, commissions 1.0.1, community-stats 1.1.3, content-planner 1.0.1, contacts 2.2.3, countdown 1.0.1, daily-game 1.0.1, directory 1.0.1, discord 1.1.5, events 1.0.1, facebook 1.0.2, faq 1.0.2, gallery 1.1.1, game-covers 1.0.1, game-suggestions 1.5.1, github 1.1.3, hero 1.0.2, home-assistant 1.0.2, instagram 1.0.2, kick 1.0.2, kofi 1.0.2, legal-pages 1.0.1, live-status 1.4.2, map 1.0.2, mascot 1.0.1, mastodon 1.1.3, patreon 1.0.2, pinterest 1.0.2, planning 2.4.1, platform-links 1.1.1, polls 1.1.1, reddit 1.1.3, snapchat 1.0.2, soundcloud 1.0.2, spotify 1.0.2, steam 1.0.2, stream-story 2.5.1, supporters 1.0.1, telegram 1.0.2, testimonials 1.0.1, thanks-wall 1.0.2, threads 1.0.2, tiktok 1.0.2, twitch-bot 1.3.1, twitch-channel 2.1.1, twitch-connector 1.2.1, twitch-raid 2.2.4, videos 1.0.1, x-twitter 1.0.2, youtube-channel 1.4.1, youtube-connector 1.3.1, youtube-live-actions 1.1.1, et l'exemple Livre d'or 1.0.6. `dataVersion`, `minCore` et `apiVersion` ne changent pas.
- Les constantes `VERSION` qui doivent suivre le manifeste sont montées avec lui (`events`, `faq`, `map`, `mascot`). Aucune clé de réglage, de texte ni d'outil MCP ne change : parité exacte FR/EN.
- Nouveau test `tests/neutral-wording.test.mjs` : lit les valeurs des `.json`, les `.md` et les chaînes du code (jamais les commentaires) et refuse les termes genrés connus (liste modifiable en tête de fichier). Sa liste blanche est commentée entrée par entrée et ne garde rien d'inutile.
- Textes volontairement conservés : le dock du Raid Twitch (empreintes de la 2.1), la variable `{utilisateur}`, la liste de pseudos réservés d'Audience, « droit d'auteur », le badge « Gagnant » des Sondages (un choix, pas une personne), les sigles « PNJ » et « joueur contre joueur » du quiz, les alias de colonnes à l'import d'Événements.
- Les titres de sections « Pour les développeurs » du CHANGELOG et des brouillons restent tels quels (des tests les vérifient) ; ceux des README deviennent « Pour qui développe ».
- **Assemblage** : `package.json` 1.23.0, `catalogue/index.json` régénéré (refs `v1.23.0`). Extraits : `docs/changelog-parts/ecriture-neutre.md`, `contacts-quick-add.md` et `home-actions.md`. Versions finales là où plusieurs branches touchaient le même module : Contacts 2.3.0 (et non 2.2.3), Bot Twitch 1.4.0 (et non 1.3.1), Connecteur Home Assistant 1.1.0 (et non 1.0.2), Actions du live YouTube 1.1.1. Partenariats passe à 2.0.3 (un texte d'outil pour assistants IA parle de « l'administration »).

## 1.22.1

*Un module de départ pour ceux qui veulent publier leur propre module, et des explications d'installation corrigées. Aucun module du Catalogue ne change. Pour Curiosa 0.2.10 ou plus.*

### Améliorations

- **Un module de départ à copier, le dossier « starter ».** Il contient tout ce qu'il faut pour publier son propre module dans son dépôt : le module, ses textes en français et en anglais, un test, des tests automatiques sur GitHub et un texte d'installation prêt à coller. Il n'est pas proposé dans le Catalogue.
- **Les explications d'installation des deux exemples sont justes.** Le module est installé tout de suite et actif, puis on clique sur « Mettre en place ». Avant, elles parlaient d'un module « désactivé » et d'un menu qui n'existe plus.
- **Le guide « Publier son propre module »** (dans la documentation de Curiosa) explique, de zéro, comment publier un module dans son dépôt GitHub, le tester et le faire installer.
- Rien d'autre ne change : les modules du Catalogue gardent leur version.

## 1.22.0

*Vous ajoutez vous-même un jeu à votre liste, et la vidéo d'annonce se prépare en trois étapes simples. Pour Curiosa 0.2.10 ou plus. Modules touchés : Suggestions de jeux 1.5.0 et Story d'annonce 2.5.0.*

### Améliorations

- **Un formulaire « Ajouter un jeu » en haut de l'administration.** Un seul champ à remplir : le nom du jeu. Le statut est « Déjà joué » au départ (vous pouvez en choisir un autre), la note est facultative. La jaquette est trouvée toute seule ; si ce n'est pas le bon jeu, le lien « Ce n'est pas le bon jeu ? » est là.
- **Plusieurs jeux d'un coup.** « Ajouter plusieurs jeux d'un coup » : collez votre liste, un jeu par ligne (50 au plus par envoi). Si une ligne pose problème, rien n'est ajouté et les lignes à corriger sont indiquées sous le champ.
- **Pas de doublon par erreur.** Si le jeu est déjà dans la liste (même écrit avec d'autres majuscules ou sans accent), le formulaire le dit sous le champ et explique comment changer son statut.
- **Une image de votre choix.** Si aucune jaquette n'est trouvée, « Choisir l'image moi-même » (replié par défaut) permet de donner l'adresse d'une image. Un bouton « Jaquette… » sur chaque ligne permet de le faire plus tard.
- **Un jeu ajouté par vous se comporte comme les autres** : il apparaît sur la page publique sans pseudo de visiteur, les visiteurs peuvent voter « rejoue-le » s'il est « déjà joué », et il est dans la sauvegarde lisible (`games.csv`, nouvelle colonne « origin »). Rien ne change pour les visiteurs. Le tableau de l'administration se lit maintenant par pages de 50.
- **Votre assistant IA peut aussi ajouter des jeux** (outil « game_suggestions_add »), avec les mêmes règles.
- **Le prochain événement est déjà choisi quand vous ouvrez l'écran**, parmi toutes vos sources (agenda, YouTube programmé, Twitch…), classé par date et heure. L'aperçu est déjà prêt : un clic sur **« Générer maintenant »** suffit. Plus besoin de chercher.
- **Trois étapes simples** : 1 Événement, 2 Look, 3 Vidéo. Un indicateur cliquable, « Précédent » et « Suivant », et des boutons toujours visibles en bas de l'écran du téléphone. L'aperçu reste affiché à chaque étape et bouge quand vous changez quelque chose. Avant, il fallait descendre de plus de quatre écrans pour trouver le bouton.
- **« Changer d'événement »** ouvre une liste courte (les 5 prochains, avec la source, le jour et l'heure) et « Voir plus d'événements » en ajoute. La recherche n'apparaît que s'il y en a beaucoup. Changer d'événement, ou revenir en arrière, ne fait rien perdre.
- **Le look** (style, votre phrase, la mention « Made with Curiosa », co-streamers, modèles) est à l'étape 2 ; **« Afficher les options avancées »** garde pour la fin ce que la vidéo montre, le format, la durée, la langue, le nom de la chaîne et les zones de sécurité. Rien n'a disparu.
- **L'étape 3 résume la vidéo** (événement, style, format et durée, phrase, mention, co-streamers) avec un bouton « Modifier » pour chaque ligne, puis fabrique la vidéo, avec l'avancement, la lecture et le téléchargement. Quand un modèle ou votre assistant a déjà tout rempli, l'écran s'ouvre directement sur cette étape.
- **Plus clair quand quelque chose manque** : s'il n'y a aucun événement, vous écrivez le titre et la date tout de suite. Si une source ne répond pas, un message simple apparaît sous l'événement, avec « Réessayer », et les autres sources continuent de marcher. Un événement déjà commencé est marqué « Déjà commencé » ; deux événements à la même heure sont signalés.
- **Plus agréable à utiliser** : les erreurs s'affichent sous le champ avec un exemple, les boutons disent ce qu'ils font (« Création en cours… 42 % », « Enregistrement… »), les zones à toucher font au moins 44 px, tout se fait au clavier, le mouvement réduit est respecté. Le lien « Ce n'est pas le bon jeu ? » est toujours là quand la jaquette est incertaine. Clair et sombre, français et anglais.
- Vos modèles, vos anciens liens, les préparations de votre assistant et ses outils fonctionnent comme avant.

### Pour les développeurs

- Aucune migration : les lignes ajoutées portent `origin: "admin"` (donnée facultative ; une ligne sans `origin` vaut « visiteur »). `dataVersion` reste 2, `minCore` reste 0.2.10, aucune nouvelle permission.
- `addGames(ctx, { lines, status, note, image, field })` (exportée) : tout ou rien, 50 lignes au plus, doublons par `titleKey` (sans accents, majuscules ni ponctuation, lignes rejetées comprises), plafond de 2000, jaquette par `coverFor` (service `game.cover`, repli `ctx.api.rawg`) : 1 recherche pour un jeu, 10 au plus en lot, le reste est laissé à la tâche de rattrapage existante (aucun nouveau minuteur). Image à la main : `imageUrlOf` (https, 500 caractères, sans espace), marquée `coverResult: "manual"`.
- Nouvelles actions d'admin `addGame`, `addGames`, `setImage` (fonctions : administrateurs, comme `status_*`) ; erreurs par champ (`errors`). `adminPanel(ctx, { query })` lit `ajout` (`plusieurs` | `image`), `jaquette` (id d'une ligne) et `page`.
- Outil MCP `game_suggestions_add` (écriture) ; `game_suggestions_list` renvoie `origin`. `rows(ctx, limit)` lit jusqu'à 2000 lignes pour l'admin, l'export et la détection de doublons (la page publique garde 1000).
- Tests : `tests/game-suggestions-add.test.mjs`.
- **Story d'annonce 2.5.0** : seuls `page.mjs` (page, CSS), `app.mjs` (éditeur, fichier du navigateur), `pure.mjs` (deux fonctions), les locales, le README et la version changent. **Routes, formats de données, réglages, outils MCP (`story_models`, `story_next_streams`, `story_events`, `story_prepare`) et `dataVersion` (2) sont inchangés** ; pas de migration ; `minCore` inchangé.
- `pure.mjs` : `isUpcoming(e, nowMs, tz)` (pas commencé ; une journée entière compte jusqu'à la fin du jour) et `nextEvent(items, nowMs, tz)` (premier à venir, sinon premier). L'éditeur les applique à la première page de la route `events` (déjà agrégée et triée par `events.mjs`) ; aucune agrégation n'est dupliquée. La première page passe de 20 à 5 événements (`FIRST_PAGE`), « voir plus » à 10 (`NEXT_PAGE`) ; recherche et filtres visibles au-delà de 8 événements (`SEARCH_FROM`).
- Éditeur : `S.pickerOpen`, `S.defaultId` (badge « Prochain événement »), `S.advanced` (case mémorisée dans `localStorage` sous `story-advanced`, avec `try/catch` ; ouverte d'office si `advancedUsed()`). `event-alert` (sources en panne, sous l'événement) et `event-sources` (notes de la liste). Assistant : `S.step` (1 à 3), `setStep`, `renderSteps`, `renderRecap` ; `.wiz` en grille (zones `steps`, `panels`, `side`), `.top` collé en haut et `.navbar` fixe sous 720 px, collée en bas du panneau au-dessus. `generate-now` (étapes 1 et 2) passe à l'étape 3 puis appelle `generate()` ; `generate` n'est visible qu'à l'étape 3. Une préparation (`?p=`) ou le chargement d'un modèle ouvre l'étape 3. Identifiants conservés (`event-list`, `event-q`, `event-more`, `el-*`, `style-*`, `generate`, `cover-warn`…).
- Locales : 39 clés ajoutées, 2 retirées (`ui_event_help`, `ui_event_manual_chosen`), 10 réécrites ; parité FR/EN et variables vérifiées par test.
- Tests : nouveau `stream-story-ux` (prochain événement, tout commencé, même heure, travail conservé, assistant en 3 étapes : navigation, « Générer maintenant », récapitulatif et « Modifier », ouverture sur l'étape 3 par une préparation ou un modèle, options avancées, erreurs sous le champ, parité, structure de la page) ; `stream-story-update` : cas 2.3.0 → 2.5.0 avec le dossier `tests/fixtures/stream-story-2.3.0` ; modifiés parce que le changement est voulu : `stream-story-events-editor` (liste repliée de 5, badge, messages de panne lus dans `event-alert`, « voir plus » par 10, titre, phrase du choix manuel), `stream-story-watermark` (version, place de la case dans l'étape « Look » et non dans les options avancées), `stream-story` (version).
- Conflits probables avec une branche qui touche aussi *Story d'annonce* : `modules/stream-story/page.mjs`, `app.mjs`, `locales/fr.json` et `en.json`, `module.json` (version), `README.md`, et les trois tests modifiés.
- **Assemblage** : `package.json` 1.22.0, `catalogue/index.json` régénéré (refs `v1.22.0`, 72 modules, aucun module nouveau). Extraits : `docs/changelog-parts/gs-add-game.md` et `story-ux.md`. Un conflit de fusion, dans `tests/game-covers-consumers.test.mjs` (versions attendues : Suggestions de jeux 1.5.0, Planning 2.4.0, Story d'annonce 2.5.0). Texte de la 1.21.0 corrigé : le réglage secret de Jaquettes de jeux s'appelle `rawgKey`, pas `apiKey`.

## 1.21.0

*Les jaquettes de jeux deviennent un module à part entière, et le dépôt des modules est mieux rangé pour ceux qui en écrivent. Pour Curiosa 0.2.14 ou plus : mettez d'abord Curiosa à jour, c'est lui qui installe le nouveau module et lui confie votre clé. Modules touchés : Jaquettes de jeux 1.0.0 (nouveau), Suggestions de jeux 1.4.0, Planning 2.4.0 et Story d'annonce 2.4.0.*

### Améliorations

- **Nouveau module « Jaquettes de jeux »** (Jaquettes de jeux 1.0.0). Votre clé RAWG s'y saisit une seule fois, elle n'est jamais réaffichée, et un bouton « Tester la clé » dit en mots simples si elle fonctionne. Les modules qui montrent des jaquettes passent par lui.
- **Rien à refaire si vous aviez déjà une clé.** À la mise à jour de Curiosa, le module s'installe tout seul sur les sites qui utilisaient RAWG, avec votre clé et vos corrections « Quel est le bon jeu ? ». Si vous le retirez, l'ancien réglage du site reprend.
- **Les liens « Ce n'est pas le bon jeu ? » déjà publiés continuent de marcher**, et l'assistant IA garde ses deux outils de jaquettes, avec les mêmes noms.
- **Suggestions de jeux, Planning et Story d'annonce demandent la jaquette au nouveau module** (Suggestions de jeux 1.4.0, Planning 2.4.0, Story d'annonce 2.4.0). Sans lui, ils continuent comme avant : aucune jaquette ne disparaît. Quand la clé manque, ils renvoient vers « Jaquettes de jeux » ou proposent de l'installer d'un clic.

### Pour les développeurs

- **Jaquettes de jeux 1.0.0** : `minCore` 0.2.13. Service `game.cover` v1 (`status`, `cover`, `candidates`, `fix` avec droit `fix` et `asCaller`, `adopt`). Clé en réglage `secret` (`rawgKey`) ou reprise (`adoptedKey`, jamais affichée) ; requêtes par `ctx.api.net` (5 s, 256 Ko) ; cache mémoire borné ; corrections dans `fixes` (1 000) ; journal `todo` (100, 60 jours). Outils MCP `rawg_covers_to_check` et `rawg_cover_set`.
- **Suggestions de jeux 1.4.0, Planning 2.4.0, Story d'annonce 2.4.0** : besoin facultatif `"requires": [{ "service": "game.cover", "optional": true }]`, repli sur `ctx.api.rawg` tant que la cale du cœur existe (retrait prévu en 0.3.0). `minCore` inchangé (0.2.10). Test : `tests/game-covers-consumers.test.mjs`.
- **Dépôt** : registre des sujets `docs/TOPICS.md` (lu par `tests/repo-rules.test.mjs`) ; la CI teste contre le dernier cœur publié (bloquant) et contre `dev` (information) ; `docs/ideas/CAPACITES.md` (revue de capacités avant de construire un module) ; test de neutralité : termes locaux par variable d'environnement.
- **Assemblage** : `package.json` 1.21.0, `catalogue/index.json` régénéré (refs `v1.21.0`, 72 modules). Extraits : `docs/changelog-parts/game-covers.md` et `topics-registry.md`. La CI échoue tant que le cœur 0.2.14 n'est pas publié si un module en exige une capacité ; ce n'est pas le cas ici (`minCore` 0.2.13 au plus).

## 1.20.0

*Les galeries photos effacent vraiment ce que vous supprimez, les liens vers les autres plateformes s'ouvrent plus prudemment, et un nouveau module permet de remercier ceux qui vous soutiennent. Pour Curiosa 0.2.13 ou plus. Modules touchés : Galeries photos 1.1.0, Autres plateformes 1.1.0 et Soutiens 1.0.0 (nouveau).*

### Améliorations

- **Galeries photos : supprimer une photo ou un album efface vraiment ses fichiers du serveur** (Galeries photos 1.1.0). La place est rendue et les fichiers ne partent plus dans les prochaines sauvegardes. Les photos envoyées avant cette mise à jour gardent leur fichier, et le module le dit. « Masquer » reste un simple masquage.
- **Autres plateformes : les liens s'ouvrent de la façon la plus prudente, automatiquement** (Autres plateformes 1.1.0). Les liens directs s'ouvrent dans un nouvel onglet, sans dire à la plateforme quelle page de votre site la visite quitte. Il n'y a rien à régler.
- **Nouveau module Soutiens : remercier les personnes qui vous soutiennent sur une plateforme de mécénat (Patreon, Ko-fi ou fichier), avec leur accord explicite et sans jamais montrer de montant** (Soutiens 1.0.0). Chaque personne reçoit un lien personnel, choisit son pseudo et peut se retirer quand elle veut. Les clés secrètes ne sont jamais réaffichées et aucune adresse e-mail n'est gardée.

### Pour les développeurs

- **Galeries photos 1.1.0** : `minCore` 0.2.13, permission `files`. `addUploadedPhoto` revendique l'original et la miniature (`ctx.api.files.claim`) après chaque envoi, avant d'écrire ; un refus renvoie `{ ok: false, error: "file", reason }` et rend ce qui était déjà revendiqué. `deletePhoto` et `deleteAlbum` retirent les données puis appellent `remove` (lots de 8, ni minuteur ni boucle de fond) ; une ancienne photo non revendiquée est comptée `legacy`, sans erreur. Tests : `gallery-files`, mise à jour à chaud dans `gallery-update`.
- **Autres plateformes 1.1.0** : l'export `social.link` déclare `rel`, `referrerPolicy` et `target` (contrat du cœur 0.2.13) : lien direct `noopener nofollow`, `strict-origin-when-cross-origin`, `_blank` ; lien vers la page `/go` du module `noopener`, `_self`. `minCore` 0.2.13 ; sur un cœur plus ancien ces champs sont ignorés.
- **Soutiens 1.0.0** : table de fournisseurs extensible (`providers.mjs`) : Patreon (API v2, liste blanche d'hôtes, `ctx.api.net`), Ko-fi (webhook vérifié, limité en débit, idempotent), import CSV ; aucun minuteur. Service `supporters.public` v1 (pseudos montrables), `contact.book` v2 et `contact.curate` facultatifs sous le droit `contacts.file`, offre `privacy.subject`. `minCore` 0.2.12. Neuf outils MCP. Tests : `tests/supporters*.test.mjs`.
- **Assemblage** : `package.json` 1.20.0, `catalogue/index.json` régénéré (refs `v1.20.0`, 71 modules). Extraits : `docs/changelog-parts/gallery-delete-files.md`, `platform-links-social.md` et `supporters.md`. Aucun conflit de fusion.

## 1.19.0

*Des mises à jour plus sûres pour six modules, un lien pour corriger une jaquette qui n'est pas la bonne, et une administration du Raid Twitch aux mots plus neutres. Pour Curiosa 0.2.10 ou plus. Modules touchés : Questions fréquentes 1.0.1, Contacts 2.2.2, Mur des remerciements 1.0.1, Assistant maison 1.0.1, Autres plateformes 1.0.1, Labyrinthe en overlay 1.1.1, Planning 2.3.0, Story d'annonce 2.3.0, Suggestions de jeux 1.3.0 et Raid Twitch 2.2.3.*

### Améliorations

- **Mises à jour plus sûres pour six modules** (Questions fréquentes, Contacts, Mur des remerciements, Assistant maison, Autres plateformes, Labyrinthe en overlay). Mettre un module à jour sans redémarrer le site est maintenant vérifié automatiquement pour chacun des modules du dépôt, ce qui évite qu'une mise à jour le laisse « impossible à charger ». Ces six-là avaient un défaut caché, corrigé avant qu'il ne se produise. Rien ne change pour vous : mêmes pages, mêmes réglages, mêmes données.
- **« Ce n'est pas le bon jeu ? » dans Planning, Story d'annonce et Suggestions de jeux** (Planning 2.3.0, Story d'annonce 2.3.0, Suggestions de jeux 1.3.0). Quand le site n'est pas sûr du jeu trouvé pour une jaquette, un lien discret ouvre l'écran de correction, déjà sur le bon titre : vous choisissez le bon jeu en deux clics. Dans la Story d'annonce, vous êtes prévenu avant de fabriquer la vidéo, qui n'est jamais bloquée. Les Suggestions de jeux prennent la bonne jaquette dès que vous rouvrez l'administration. Les visiteurs ne voient jamais ce lien.
- **Raid Twitch : une administration aux mots neutres** (Raid Twitch 2.2.3). L'administration ne parle plus de « membres » ni de « communauté » mais de « chaînes » et de « la liste », en français comme en anglais. Le dock déjà ajouté dans OBS et vos réglages ne changent pas ; vos propres textes restent tels quels.

### Pour les développeurs

- **Test générique de mise à jour à chaud** : `tests/hot-update-all.test.mjs` (aides dans `tests/helpers/hotUpdate.mjs`, règle expliquée dans `docs/HOT-UPDATE.md`). Pour chaque module, analyse du code des fichiers chargés par le serveur (aucun `import` relatif statique, tout `import()` relatif porte la version ; liste blanche `ALLOWED_STATIC` et `BROWSER_ONLY`), puis rejeu de la mise à jour N-1 vers N dans un seul processus pour les 34 modules à plusieurs fichiers serveur. Il exige l'historique git complet avec les étiquettes : `.github/workflows/ci.yml` passe en `fetch-depth: 0` et `HOT_UPDATE_REQUIRE_HISTORY=1` ; sans historique, le rejeu se fait sur la version courante et un test est sauté (avec sa raison). Correctifs : `faq` 1.0.1, `contacts` 2.2.2, `thanks-wall` 1.0.1, `home-assistant` 1.0.1, `platform-links` 1.0.1 (`await import(\`./x.mjs${v}\`)`), `maze-overlay` 1.1.1 (`web/generate.js` importé avec la version).
- **Jaquettes** : `ctx.api.rawg.cover(titre)` lit `ambiguous` et `name` (cœur 0.2.10, d'où `minCore` 0.2.10 pour Planning, Story d'annonce et Suggestions de jeux). Lien `/admin/settings/rawg-covers?titre=` + titre encodé, avec le même titre que celui passé à `cover`. Planning : `coverFor`/`coversForSlots` renvoient `ambiguous`, `wrongCoverHref` exporté. Story d'annonce : la route `cover` renvoie `title`, `ambiguous`, `found` et l'éditeur affiche `#cover-warn`. Suggestions de jeux : `coverAmbiguous` et `refreshAmbiguous` (10 titres au plus à l'ouverture de l'admin).
- **Raid Twitch 2.2.3** : textes seulement (`locales/fr.json`, `en.json`, `module.json`, README), clés de réglages et outils MCP inchangés, dock 2.1 identique (`twitch-raid-compat`). Test `twitch-raid-page-optin` : plus de « membre(s) », « communauté » ni « association » dans les textes par défaut ; parité FR/EN.
- **Test instable corrigé** : le test d'import de Contacts (`contacts-import`) supposait qu'un aperçu de 41 lignes n'était pas fini après 1 ms, ce qui échouait sur une machine rapide. Le réglage de test `importStepMs` accepte maintenant 0 (un seul lot par pas, sans dépendre de l'horloge) ; `modules/contacts/import.mjs` change donc, d'où Contacts 2.2.2 (aucun changement pour l'utilisateur).
- **Assemblage** : `package.json` 1.19.0, `catalogue/index.json` régénéré (refs `v1.19.0`), toujours 70 modules. Extraits : `docs/changelog-parts/hot-update-all.md`, `rawg-wrong-cover.md` et `raid-admin-wording.md`. Aucun conflit de fusion ; seul `tests/contacts-v2.test.mjs` épingle la nouvelle version de Contacts.

## 1.18.1

*Deux petits correctifs : la page « En direct » du Raid Twitch disparaît complètement quand vous l'éteignez, et le bouton « Près de moi » de la Carte peut enfin demander votre position. Pour Curiosa 0.2.12 ou plus. Modules touchés : Raid Twitch 2.2.2 et Carte 1.0.1.*

### Améliorations

- **Raid Twitch : les textes de la page publique sont neutres ; une page éteinte n'apparaît plus nulle part** (Raid Twitch 2.2.2). Les mots par défaut ne parlent plus de « membres » ni de « communauté » : « En direct en ce moment », « Voici qui est en direct sur Twitch maintenant. Passez leur dire bonjour ! » (vos propres mots ne changent pas). Quand la case « Afficher la page publique » est décochée, la page n'existe plus pour vos visiteurs et elle disparaît aussi du menu et du plan du site : il n'y a plus rien à retirer à la main. L'administration vous dit ce qui se passe.
- **Carte : la position n'est demandée qu'après un clic et seulement si le module est installé** (Carte 1.0.1). Sans cette autorisation côté site, le navigateur refusait la position même après le clic. Maintenant « Près de moi » la demande normalement, uniquement quand le visiteur clique ; la position reste sur son appareil.

### Pour les développeurs

- **Raid Twitch 2.2.2** : fusion de `fix/raid-page-optin` (2.2.1 : textes `pub_*` neutres FR/EN, page éteinte = 404, route `members` identique à une route inconnue, `mo_page_off_addr`), puis `minCore` 0.2.12 et `"pageSetting": "publicPage"` (booléen, défaut `false`, `page: true`) : le cœur retire la page éteinte du plan du site, de `llms.txt`, du menu et de la résolution des adresses. `mo_page_off_addr` et la documentation ne parlent plus d'une entrée restante du plan du site. Les empreintes du dock 2.1 restent verrouillées par `twitch-raid-compat`.
- **Carte 1.0.1** : permission `visitor.geolocation` et `minCore` 0.2.12 (le cœur n'ouvre `Permissions-Policy: geolocation=(self)` que si un module installé la déclare). `navigator.geolocation` n'est appelé que dans le gestionnaire de clic de « Près de moi ».
- **Assemblage** : `package.json` 1.18.1, `catalogue/index.json` régénéré (refs `v1.18.1`, Carte 1.0.1, Raid Twitch 2.2.2), toujours 70 modules. Extraits : `docs/changelog-parts/raid-page-optin.md` et `map-geolocation.md`. Tests mis à jour : `map-module`, `twitch-raid`, `twitch-raid-large`, `twitch-raid-page-optin`, `tabs-modules` (Raid demande le cœur 0.2.12).

## 1.18.0

*Sept nouveaux modules pour une association, un club ou une petite communauté : un agenda d'événements, des galeries photos, une vidéothèque, un annuaire des membres, une carte des lieux, un petit jeu quotidien et une mascotte. Et le Raid Twitch peut mettre en avant une sélection de membres en direct. Pour Curiosa 0.2.6 ou plus (0.2.5 pour la Mascotte seule). Modules nouveaux : Événements 1.0.0, Galeries photos 1.0.0, Vidéothèque 1.0.0, Annuaire 1.0.0, Carte 1.0.0, Jeu du jour 1.0.0 et Mascotte 1.0.0. Module touché : Raid Twitch 2.2.0.*

### Améliorations

- **Événements : un agenda de rendez-vous et de formations** (Événements 1.0.0). Prochains rendez-vous avec filtre par type et recherche, calendrier du mois, fiche complète, rétrospective des événements passés. L'heure s'affiche chez le visiteur, écrite en toutes lettres. Programme en créneaux, intervenants, inscription par lien, places restantes, complet / annulé / reporté, « Ajouter à mon agenda ». Vous ajoutez un événement en une seule étape (titre, date, heure, lieu, texte), vous pouvez le dupliquer ou le répéter chaque semaine ou chaque mois, et importer ou exporter un fichier tableur. Vos rendez-vous publiés apparaissent dans la liste de l'annonce en vidéo (Story d'annonce) ; ceux qui ont des coordonnées peuvent aller sur la carte.
- **Galeries photos : des albums à vous** (Galeries photos 1.0.0). Une visionneuse plein écran accessible, un lien par photo, une mention de consentement et une demande de retrait en un clic. Les photos sont envoyées avec l'envoi d'images du site, réduites et débarrassées de leurs informations cachées (position GPS comprise) directement dans votre navigateur ; vous réglez le poids visé et le nombre de photos, ou vous liez simplement un album d'un autre service. Retirer une photo n'efface pas encore son fichier (limite du site de base). Trois points de départ (Rétrospectives, Portfolio, Vide) et plusieurs galeries possibles. Un événement peut renvoyer vers son album.
- **Vidéothèque : vos vidéos YouTube sur une page à vous** (Vidéothèque 1.0.0). Grille, catégories, recherche, séries à regarder dans l'ordre, transcription, partage. Vous collez une adresse (ou plusieurs d'un coup) et le titre se remplit ; si YouTube ne répond pas, vous l'écrivez. Rien n'est hébergé, et le lecteur ne se charge qu'après un clic : aucune requête vers YouTube avant, aucun cookie.
- **Annuaire : retrouvez vos membres, créateurs ou partenaires** (Annuaire 1.0.0). Une page publique pour chercher (sans accents) et filtrer une grande liste de personnes venant de Contacts : catégories, tri, pages, fiche détaillée, section Équipe, version imprimable et fichier CSV, bouton « Proposer ma fiche ». Une personne se retire en un clic (catégorie « Ne pas montrer » de Contacts, ou « Masquer »). La carte n'apparaît qu'avec l'accord de la personne et au niveau de la ville. Tient 5 000 personnes et garde la dernière liste si Contacts ne répond pas.
- **Carte : une liste de lieux utiles et une carte** (Carte 1.0.0). Filtres par type, recherche, carte OpenStreetMap affichée seulement quand le visiteur le demande, et « Près de moi » (les lieux triés par distance, sans que la position quitte l'appareil). Vous ajoutez un lieu en collant un lien Google Maps, OpenStreetMap ou Plans, ou par import de fichier CSV. Les lieux des événements et de l'annuaire apparaissent d'eux-mêmes, avec leur source, et se masquent un par un.
- **Jeu du jour : une question par jour pour donner envie de revenir** (Jeu du jour 1.0.0). Un quiz quotidien (une question, 2 à 4 réponses, une explication, « revenez demain »), le même pour tout le monde, sans compte et sans cookie : la série de jours et le meilleur score restent dans le navigateur du visiteur, avec un bouton pour tout effacer. Chronomètre en bonus (jamais une limite), texte à partager sans dévoiler la réponse, bloc facultatif pour la page d'accueil, classement de la semaine avec pseudo (grâce à Participation). Une banque de questions facile à remplir (brouillon ou publiée, image, catégorie, date précise, aperçu, « il reste N jours de questions »), deux packs de 30 questions (français et anglais), import et export CSV. Si le module Mascotte est installé, elle peut inviter à jouer : une invitation par jour, jamais la réponse.
- **Mascotte : un petit personnage discret pour donner de la vie au site** (Mascotte 1.0.0). Elle dit bonjour, donne une astuce ou annonce le prochain événement, puis se range : une apparition par visite après quelques secondes, jamais deux fois la même phrase, 3 messages par jour au plus, pas de son, aucune animation si « mouvement réduit ». Dessin inclus aux couleurs de votre thème, ou votre propre image. Vous écrivez vos phrases (100 au plus, par langue, partout ou sur certaines pages) et chaque annonce (événement, direct Twitch ou YouTube, dernière nouveauté) est facultative. Le visiteur garde la main : croix, coupure pour toujours, aucun cookie. Elle s'installe en brouillon, avec un aperçu, et un bouton « Publier ».
- **Raid Twitch : une sélection du moment** (Raid Twitch 2.2.0). Le dock peut montrer 5 membres en direct tirés au hasard (de 1 à 10) au lieu de toute la liste. La sélection reste la même pendant 10 minutes pour tout le monde, puis se renouvelle ; un bouton « Tirer de nouveau » en tire une autre tout de suite. Le tirage est équitable (les mêmes personnes ne reviennent pas tant que d'autres sont en direct), avec une option « petites chaînes d'abord » et une liste de pseudos à ne jamais tirer. Une page publique facultative, éteinte au départ, « En direct chez nos membres » montre les mêmes membres (jeu, titre, spectateurs, durée, bouton « Regarder sur Twitch ») et se met à jour toute seule ; une adresse à part, secrète, sert pour OBS. Les personnes rangées dans « Ne pas montrer » dans Contacts ne sont jamais tirées ni montrées. Le dock d'avant ne change pas : rien à faire pour les sites qui l'utilisent déjà.

### Pour les développeurs

- **Services et sujets entre modules** : *Événements* offre `event.source` (v1, `each`, `upcoming`) : Story d'annonce affiche ses rendez-vous sans changement ; il publie aussi le sujet `map.place`, comme *Annuaire* (les deux sont consommés par *Carte*). *Mascotte* lit `event.source` pour annoncer le prochain événement. *Galeries photos* offre `gallery.albums` (v1, lecture seule) et *Vidéothèque* offre `videos.library` (v1, lecture seule) ; *Événements* consomme les deux, *Vidéothèque* consomme `gallery.albums`, en facultatif. *Jeu du jour* publie `mascot.hint`, consommé avec `feed.item` par *Mascotte*. Les deux sujets `map.place` et `mascot.hint` sont documentés dans `docs/MODULES.md` du cœur 0.2.11.
- **Raid Twitch 2.2.0** : `minCore` 0.2.6 (script de page). Nouveaux fichiers `draw.mjs` (tirage pur, graine, rotation, poids, exclusions), `moment.mjs`, `consent.mjs`, `public.mjs` (route publique `members`), `featured-dock.mjs`, `moment-admin.mjs` (onglet `moment`), `scripts/live-members.js` ; routes `featured`, `featured-data`, `featured-again` (clé secrète) et `members` ; outil MCP `raid_featured_now` ; 12 réglages ajoutés. Les empreintes du dock 2.1 sont verrouillées par `twitch-raid-compat`.
- Chaque module garde sa documentation dans son `README.md` et son extrait dans `docs/changelog-parts/assoc-*.md`. Tous les imports de fichiers voisins portent la version de `index.mjs`, et chaque module a son test de mise à jour à chaud.
- **Assemblage** : deux faux fournisseurs de test portaient le même nom dans deux branches ; ceux des Événements sont devenus `tests/helpers/fakeGalleryEvents.mjs` et `tests/helpers/fakeVideosEvents.mjs`. `tests/content.test.mjs` compte 70 modules ; `tests/event-source-contract.test.mjs` attend `events`, `twitch-channel` et `youtube-channel` comme fournisseurs de `event.source` ; `tests/tabs-modules.test.mjs` demande le cœur 0.2.6 pour `twitch-raid`.

## 1.17.0

*Une case à cocher pour signer vos vidéos. Pour Curiosa 0.2.2 ou plus. Module touché : Story d'annonce 2.2.0.*

### Améliorations

- **Une case à cocher : « Ajouter la mention “Made with Curiosa” en bas de la vidéo ».** Elle est **décochée au départ** : rien n'est ajouté à vos vidéos sans que vous le choisissiez. Cochée, un petit texte discret apparaît **au centre, en bas**, sur une pastille aux couleurs de votre fond, lisible sur fond clair comme sombre. Il est placé juste au-dessus de la zone que recouvre Instagram, donc visible en story, et il reste là du début à la fin de la vidéo, sans bouger.
- **Le mot « Curiosa » a la typographie du logo** (Fraunces italique, comme dans le pied de page de votre site), avec un grand « C » ; « Made with » reste dans la police de votre vidéo.
- **Vous le voyez avant de fabriquer la vidéo** : l'aperçu montre la mention dès que vous cochez la case.
- **Votre choix est retenu** pour vos prochaines stories : cochée une fois, elle le reste jusqu'à ce que vous la décochiez. Un modèle enregistré ne la garde pas.
- **Votre assistant** peut la demander (ou non) quand il prépare une vidéo ; sans consigne, il suit votre choix. Les anciens outils et liens continuent de marcher.
- La mention est écrite en anglais, quelle que soit la langue de la vidéo : c'est un nom de marque. Elle ne contient aucun lien et rien n'est envoyé nulle part. La génération de la vidéo ne dure pas plus longtemps.
- Un réglage facultatif (mode avancé) « Ajouter la mention par défaut » donne la valeur de départ de la case.

### Pour les développeurs

- **Story d'annonce 2.2.0** : `createScene({ watermark: true })` réserve 82 px au bas de la zone sûre et dessine la mention en dernier à chaque image (aucune dépendance au temps, donc aucune animation, « mouvement réduit » compris). Texte `WATERMARK_TEXT` dans `pure.mjs` (non traduit), police de la vidéo, 30 px, couleur du texte et de la pastille calculées à partir des couleurs de fond du style (contraste ≥ 4,5:1, pastille ajustée pour les gris moyens). `scene.watermark` décrit la mention (position, couleur, contraste) ou vaut `null`.
- **Police du nom** : `curiosa-wordmark.woff2` (copie exacte de `src/components/brand/` du cœur, ≈ 1,7 Ko, seules les lettres de « Curiosa ») et `curiosa-wordmark.OFL.txt` (SIL OFL 1.1) dans le dossier du module ; route `wordmark` (GET, sans jeton) ; chargée par `FontFace` avant de bâtir la scène (3 s au plus, repli Georgia italique 600, jamais bloquant). La mention est dessinée en deux segments (« Made with » police de la vidéo 30 px ; « Curiosa » italique 600 à 1,15×) sur la même ligne de base, l'ensemble centré avec `measureText`. Aucun CDN ni appel extérieur.
- `config.watermark` : booléen, **faux** par défaut (seul `true` l'active) ; gardé dans les préparations, jamais dans les modèles (`story_models` inchangé, `story_models` MCP sans nouveau champ).
- **Le cœur ne permet pas à un module d'écrire ses propres réglages** : le choix de la case est gardé dans `story_prefs` (un document `{ watermark }`, écrit par `act` `prefs.watermark`), et le réglage `watermark` (booléen, avancé, faux) n'est que la valeur de départ tant qu'aucun choix n'a été fait. Route `data` : `defaults.watermark`.
- **MCP `story_prepare`** : paramètre facultatif `watermark` (booléen ; autre type refusé) ; défaut = choix retenu ; la réponse ajoute `prepared.watermark`. Rien d'autre ne change.
- `minCore` inchangé (0.2.2), pas de migration (`dataVersion` 2), texte de vie privée mis à jour (≤ 500 caractères).
- Tests : `stream-story-watermark` (police, repli, deux segments, case décochée, choix retenu, MCP, dessin demandé ou non sur toutes les images, place, contraste, parité FR/EN, éditeur) ; trois tests de `stream-story` mis à jour (version, liste des réglages, champ `watermark`).
- Conflits probables avec une version qui touche aussi *Story d'annonce* : `modules/stream-story/module.json` (version, un réglage en fin de `settings`, un paramètre en fin de `story_prepare`, texte `privacy`), `locales/fr.json` et `en.json` (deux clés ajoutées en fin de fichier), `README.md`, `scenes.mjs` (début de `createScene`) et `tests/stream-story.test.mjs`.

## 1.16.1

*Correctif : Statut du live 1.4.1 se recharge correctement après la mise à jour. Pour Curiosa 0.2.6 ou plus.*

### Améliorations

- **Le statut du live se recharge correctement après la mise à jour.** Avec la 1.4.0, le module pouvait être signalé comme « non chargeable » juste après sa mise à jour, et la bannière et le lecteur disparaissaient. Il se charge maintenant normalement, sans rien réinstaller ni redémarrer. Les sites qui ne diffusent que sur Twitch ne voient aucune différence.

### Pour les développeurs

- **Statut du live 1.4.1 : cause.** `youtube.mjs` (nouveau en 1.4.0) faisait `import { askAll } from "./source.mjs"`. Le cœur importe `index.mjs?v=<commit>`, mais un import statique relatif n'a **pas** ce `?v=` : il vise `source.mjs` sans version. Or `adopt.mjs` de la 1.3.2 faisait déjà ce même import, si bien que, dans un site qui tournait avant la mise à jour, Node avait gardé en mémoire l'ANCIEN `source.mjs` (sans `askAll`, ajouté en 1.4.0). Après `modules_update_all` : `SyntaxError: The requested module './source.mjs' does not provide an export named 'askAll'` → `loadModule` renvoie `null` → `maintenance_modules` : `loadable: false`. Un processus neuf (CI, redémarrage) charge le bon fichier : c'est pourquoi les tests, le cœur jetable et « réinstaller » (identique à la source) n'ont rien vu.
- **Correctif** : `youtube.mjs` et `adopt.mjs` importent `./source.mjs` comme `index.mjs` le fait pour ses voisins (`await import(new URL("./source.mjs" + new URL(import.meta.url).search, import.meta.url).href)`). Aucun autre changement de comportement.
- **Test** `tests/live-status-update.test.mjs` (échoue avant, passe après) : charge l'ancienne 1.3.2 (`tests/fixtures/live-status-1.3.2/`) avec `?v=`, remplace les fichiers du dossier, charge la version courante dans le MÊME processus, puis vérifie qu'un direct YouTube est vu ; un second test interdit tout import relatif statique dans `modules/live-status`. Règle à retenir : dans un module, les fichiers voisins s'importent TOUJOURS avec la version de `index.mjs` ; un test de mise à jour doit charger l'ancienne version avant la nouvelle, dans un seul processus.

## 1.16.0

*La maison réagit à votre live : des récompenses en points de chaîne Twitch et des soutiens YouTube qui allument vos lumières ou font lire un message chez vous, avec un gros bouton « Tout couper ». Et votre direct YouTube compte autant que votre direct Twitch : connexion de votre compte pour lire et répondre au chat, bannière « en direct » sur le site, alertes Super Chat à l'écran, annonce Discord (désactivée tant que vous ne la cochez pas). Nouveautés : Bot Twitch 1.3.0, Home Assistant, Actions du live YouTube 1.1.0, Connecteur YouTube 1.3.0, Statut du live 1.4.0, Overlay alertes 1.1.0 et Annonces Discord 1.1.0. Pour Curiosa 0.2.6 ou plus (0.2.5 pour le Bot Twitch seul, 0.2.2 pour la connexion du compte YouTube).*

### Améliorations

- **Actions du live Twitch : récompenses en points de chaîne** (Bot Twitch 1.3.0). Un nouvel onglet « Récompenses » : vous créez, modifiez, mettez en pause et supprimez vos récompenses en points de chaîne **depuis votre site** (elles existent vraiment chez Twitch) : titre, coût, délai de recharge, texte d'aide, « le viewer écrit un message », et l'**action** à lancer, choisie dans une liste (« Lumières : rouge », « Lire le message à voix haute », « Répondre dans le chat »…). Les erreurs s'affichent sous le champ, avec un exemple. Modules touchés : Bot Twitch 1.3.0, Connecteur Twitch 1.2.0.
  - **Les points sont validés ou rendus tout seuls.** Si l'action a été faite, la récompense est validée ; si la maison refuse (coupée, pas en direct, message refusé…) ou ne répond pas à temps, **les points sont rendus** au viewer, avec un petit message dans le chat si vous le souhaitez. Un échange n'est jamais traité deux fois.
  - **Les lumières et la voix, avec le module Home Assistant** (facultatif : sans lui, les récompenses qui répondent dans le chat marchent quand même, et l'onglet propose de l'installer). Hors direct ou quand vous coupez la maison, ses récompenses se **mettent en pause chez Twitch** et reviennent toutes seules.
  - **`!stop` et `!start` dans le chat** : vous et les modérateurs que vous nommez coupez la maison avec `!stop` ; vous seule la rebranchez avec `!start`.
  - **« Simuler cette récompense »** : un faux échange (viewer « Test ») pour vérifier que tout marche, sans Twitch et sans dépenser de points. Marqué « [Test] » dans le journal des 50 derniers échanges.
  - **Pour votre assistant** : voir, créer, modifier et simuler les récompenses (jamais accordé d'office). Nouveau droit « créer, modifier et supprimer les récompenses » pour vos rôles.
  - Le Connecteur Twitch sait demander l'autorisation de gérer les récompenses, **seulement quand vous activez l'onglet** : le chat du bot ne s'arrête jamais pour ça.
  - Si votre compte n'est ni Affilié ni Partenaire, la page le dit simplement (« Twitch ne propose pas les points de chaîne à ce compte ») : rien n'est cassé.
  - Aucun jeton n'est jamais affiché ; les messages que Twitch envoie sont vérifiés et un même message renvoyé est ignoré.
- **Home Assistant** (nouveau module). Vos viewers peuvent changer la couleur de vos lumières ou faire lire un message à voix haute chez vous, grâce à Home Assistant, avec leurs points de chaîne Twitch ou leurs soutiens YouTube.
  - **Un gros bouton « Tout couper »** arrête tout en un clic ; « Reprendre » remet en marche. Il se voit sans défiler sur téléphone.
  - **Un assistant en 3 étapes** pour associer Home Assistant, avec un code à 8 caractères. Rien n'est ouvert chez vous : c'est Home Assistant qui vient chercher les ordres.
  - **Rien ne se joue hors direct** (avec 5 minutes de marge après la fin), et un ordre non exécuté à temps est abandonné : les points sont rendus. **Twitch ou YouTube** peut dire que vous êtes en direct : il suffit que l'un des deux le dise, donc une personne qui ne diffuse que sur YouTube peut s'en servir. Sans « Ma Chaîne Twitch » ni « Chaîne YouTube », rien n'est joué et la page vous dit d'en installer un.
  - **Les messages lus sont vérifiés** : liens, numéros, mots de la liste (français et anglais, que vous complétez), longueur, attentes entre deux messages.
  - **Un journal** des 50 dernières actions, avec la raison de chaque refus.
- **Actions du live YouTube** (nouveau module). Un Super Chat, un Super Sticker, une nouvelle adhésion ou des adhésions offertes peuvent allumer vos lumières ou faire lire un message chez vous, grâce à Home Assistant.
  - Une page « En direct » : état de la lecture, gros bouton « Tout couper », vos règles, une simulation sans rien demander à YouTube, le journal et la part de la limite YouTube utilisée.
  - `!stop` et `!start` dans le chat YouTube (propriétaire et modérateurs), pendant que la page est ouverte.
  - La Chaîne YouTube sait dire si vous êtes en direct et quel chat lire ; le Connecteur YouTube sait lire le chat d'un direct, en comptant ce que ça coûte. Modules touchés : Chaîne YouTube 1.4.0, Connecteur YouTube 1.2.0.
- **Tester le pont.** Un bloc « Tester le pont » dans Home Assistant simule un échange de points de chaîne pour vérifier que tout marche sans attendre un viewer, même hors direct, avec le suivi du trajet (envoyé, récupéré par Home Assistant, exécuté). Les simulations du Bot Twitch (« Simuler cette récompense ») et d'Actions du live YouTube (« Simuler un don ») passent par ce même test : elles sont marquées « Test », ne touchent ni Twitch ni YouTube, ne coûtent et ne rendent aucun point, ne partent jamais si tout est coupé ou si Home Assistant n'est pas associé, et sont limitées à 30 par heure.

- **Connexion de votre compte YouTube, une fois** (Connecteur YouTube 1.3.0, facultatif). Pour lire le chat de votre direct quand YouTube refuse de le laisser lire avec la seule clé du site, et pour que le site puisse y répondre. Une mise en route en 4 étapes, puis un bouton « Connecter mon compte YouTube » : l'écran affiche un **code court** ; vous l'entrez sur google.com/device depuis votre téléphone, vous autorisez, vous revenez cliquer « C'est fait, vérifier ». Aucune adresse à régler.
  - **« Déconnecter » en un clic** : l'accès est effacé du site et Google est prévenu. Le code secret Google est saisi une fois et jamais réaffiché.
  - **Le site ne répond dans le chat que si vous le décidez** : le réglage « Laisser le site répondre dans le chat » (options avancées) est **désactivé par défaut**. Aujourd'hui, Actions du live YouTube s'en sert pour répondre à « !stop » et « !start », et à rien d'autre.
  - **Autorisation minimale** : lire le chat d'abord ; l'autorisation d'écrire n'est demandée que si vous activez les réponses.
  - **Actions du live YouTube** écrit « Connectez votre compte YouTube dans le Connecteur YouTube », avec un lien, quand YouTube refuse de laisser lire le chat avec la clé seule, et reprend tout de suite après la connexion. Les erreurs de Google ont chacune une phrase simple qui dit quoi faire.
- **Votre direct YouTube sur le site** (Statut du live 1.4.0, ex-« Statut live Twitch »). La bannière « En direct sur YouTube » avec le lien, ou une ligne par plateforme si vous êtes en direct sur les deux. Le lecteur YouTube ne se charge **qu'après un clic** du visiteur (réglage possible : dès l'ouverture de la page) ; en direct sur les deux, **un seul lecteur** est montré, celui que vous choisissez (Twitch par défaut). Il suffit d'avoir Chaîne YouTube. **Rien ne change si vous n'êtes que sur Twitch.**
- **Alertes Super Chat sur l'overlay** (Overlay alertes (OBS) 1.1.0). Avec Actions du live YouTube, les **Super Chats, Super Stickers et adhésions** de votre direct s'affichent à l'écran, l'un après l'autre, avec le montant dans sa devise. Le **texte des messages est masqué** tant que vous ne cochez pas « Afficher le texte des messages YouTube ». Un bouton « Envoyer un faux Super Chat » montre le rendu. Actions du live YouTube a un nouveau réglage « Lire le chat même sans Home Assistant (alertes OBS seulement) », éteint par défaut.
- **Annonces Discord pour vos directs YouTube** (Annonces Discord 1.1.0). « En direct sur YouTube : titre » part **une seule fois par direct**, jamais deux ; en direct sur Twitch et YouTube en même temps, **un seul message** cite les deux (ou seulement la première plateforme, au choix). Le texte est modifiable avec `{platform}`, `{title}`, `{game}` et `{url}`. **C'est désactivé par défaut** : rien ne change sur votre Discord tant que vous ne cochez pas « Annoncer aussi mes directs YouTube » dans les réglages.
- **Mises à jour sans surprise.** Sur un site existant, rien n'est activé tout seul : l'annonce Discord des directs YouTube reste éteinte, la connexion du compte YouTube est facultative et le site n'écrit toujours rien dans votre chat. L'Overlay alertes déclare une capacité de plus (l'échange d'évènements avec Actions du live YouTube) ; la mise à jour se fait comme d'habitude, sans question de plus.
- **La limite du jour de YouTube est ménagée** : vérification du direct gardée 3 à 5 minutes par le site quel que soit le nombre de visiteurs, toutes les 10 minutes au plus pour Discord ; en cas de panne ou de limite atteinte, personne n'insiste. Statut du live dit en une phrase ce qui manque (« Installez Ma Chaîne Twitch ou Chaîne YouTube »).

### Pour les développeurs

- **Connecteur Twitch 1.2.0** : `rewards.mjs` (nouveau) ajoute à la liste fermée, avec le jeton de la chaîne et `channel:manage:redemptions` (autorisation demandable, `EXTRA_SCOPES`) : `GET/POST/PATCH/DELETE channel_points/custom_rewards` et `PATCH channel_points/custom_rewards/redemptions`, requêtes et corps fermés et bornés. Trois lignes ajoutées dans `helix.mjs` (après `ALLOWED`, et dans `check`). Service `twitch.api` v3 inchangé.
- **Bot Twitch 1.3.0** (`minCore` 0.2.5) : `eventsub.mjs` (abonnement `channel.channel_points_custom_reward_redemption.add` v1 sur la route existante, mêmes secret, signature et rejeu ; requêtes Helix ; **hypothèses non vérifiées notées en tête**), `rewards.mjs` (récompenses, pauses), `redeem.mjs` (échanges idempotents par identifiant, pont, `ha.result`, expiration à la lecture, simulation), `kill.mjs` (`!stop`/`!start`), `rewardsAdmin.mjs` (onglet). Besoin **facultatif** `home-assistant.bridge` (`enqueue({ key, text?, viewer, ref, test? })`, `status`, `stop({ by })`, `start({ by })`) ; sujets consommés `ha.result` et `ha.state`. Mots `stop` et `start` réservés aux commandes. Réglages `rewardsNotice`, `stopMods`, `rewardWaitSeconds` (avancé), `extraActions` (avancé). Outils MCP `rewards_list`, `reward_create`, `reward_update`, `reward_simulate`.
- **Home Assistant 1.0.0** (nouveau module, instance unique, `minCore` 0.2.6) : service `home-assistant.bridge` v1 (`enqueue`, `status`, `stop`, `start`), sujets `ha.result` et `ha.state`, routes publiques `pair`, `pull`, `ack`, droits `ha.manage`, `ha.stop`, `ha.test`, outils `ha_status`, `ha_journal`, `ha_stop`, `home_assistant_test`. Contrat HTTP exact : `docs/ideas/home-assistant-contract.md` ; simulateur : `tests/helpers/fakeHaClient.mjs`.
  - **`enqueue` accepte `test?: true`** (seul le booléen `true` compte) : l'action porte `test: true` dans la réponse de `pull`, journal « Test », jamais de points ; possible hors direct mais jamais avec le coupe-circuit actif (`off`) ni sans appairage (`not_paired`) ; 30 par heure et 5 par fenêtre de 3 s au plus (`busy` au-delà ; le bouton « Tester » de l'administration reste à un toutes les 3 s). Un `ref` valide fait publier l'issue dans `ha.result`.
  - **Le direct vient de deux services facultatifs** : `twitch.live` (`status`) ET `youtube.live` (`current`, Chaîne YouTube 1.4.0), tous deux `requires[].optional`. « En direct » = au moins une source répond « en direct » (+ 5 minutes de marge) ; sans source : fermé (`not_live`). Home Assistant ne copie aucun état : il lit. YouTube n'est interrogé que si Twitch ne dit pas « en direct », jamais par l'interrogation à vide de Home Assistant, et sa réponse est gardée 20 s (en direct) ou 60 s (pas en direct) : 2 unités de limite YouTube par vérification.
  - Les sujets `ha.result` et `ha.state` sont à ajouter au tableau « Sujets connus » de docs/MODULES.md du cœur (branche `core/docs-sujets-ha`, cœur 0.2.8) ; en attendant, `tests/repo-rules.test.mjs` les garde dans `NOT_YET_DOCUMENTED` (à retirer ensuite).
- **Chaîne YouTube 1.4.0** : service `youtube.live` (`current`, `each: true`, lecture seule).
- **Connecteur YouTube 1.2.0** : `liveChatMessages.list` (5 unités, sans cache), demande `fresh`, erreurs `chat_ended` / `chat_disabled` / `chat_denied`, `status().chat`.
- **Actions du live YouTube 1.1.0** (nouveau module, plateforme `youtube`, `minCore` 0.2.6) : consomme `ha.result`, appelle `home-assistant.bridge` ; outils MCP `youtube_live_status`, `youtube_live_journal`, `youtube_live_rules`, `youtube_action_simulate`. Description : `docs/ideas/youtube-live-actions.md`.
- Tests : `channel-rewards-connector`, `channel-rewards`, `home-assistant`, `home-assistant-moderation`, `home-assistant-wiring` (le vrai pont branché au vrai Bot Twitch), `youtube-live-actions*` ; aides `fakeHaBridge.mjs`, `fakeHaClient.mjs`, `fakeRewards.mjs`, `fakeYoutubeLive.mjs`. `tabs-modules.test.mjs`, `platform.test.mjs` (Actions du live YouTube partage la plateforme `youtube`) et `content.test.mjs` (63 modules) mis à jour.
- **Connecteur YouTube 1.3.0** : flux « appareil » de Google (`oauth.mjs`), trois adresses en liste fermée (`oauth2.googleapis.com/device/code|token|revoke`) par `ctx.api.net` ; portées `youtube.readonly` ou `youtube` (le flux appareil n'accepte pas `youtube.force-ssl`) ; pas de PKCE ni d'état (aucune redirection) ; l'adresse de vérification est contrôlée (https, google.com) ; jetons dans la collection `oauth-tokens` du stockage du connecteur ; rafraîchissement à la demande, une demande à la fois, pause d'une minute après une panne ; `invalid_grant` efface les jetons.
- `youtube.api` (toujours v1, ajouts) : `chatPost({ liveChatId, text })` (20 unités, 200 caractères, 3 s entre deux messages, 30 par heure ; `readOnly` pour ne jamais être recopié vers une réplique) ; `status().chat = { read, write }` selon les portées accordées ; `status().oauth` ; `chat_denied` sans compte et sans clé acceptée ; la lecture du chat passe avec le jeton (jamais la clé) quand le compte est connecté.
- Nouveaux réglages du Connecteur YouTube : `oauthClientId` (texte), `oauthClientSecret` (secret), `chatReply` (avancé, faux).
- Actions du live YouTube : état `connect` (lit `status().chat.read`), lien vers l'écran du connecteur, `reply()` inchangé (écrit seulement si `chat.write`). Le test `srp-guard` tolère `refresh_token` dans le Connecteur YouTube (nom du champ de Google).
- **Statut du live 1.4.0** : `youtube.mjs` (service facultatif `youtube.live`, `current`, via `callAll`, mémoire 180 s en direct / 300 s hors direct / 120 s en erreur, question partagée, 2,5 s d'attente au plus), `view.mjs` (bannière à plusieurs plateformes, lecteur « au clic » en `<details>` + cadre `loading="lazy"` sur `youtube-nocookie.com`). `requires` : `twitch.live` et `youtube.live`, tous deux `optional`. Identifiant, `platform: "twitch"` et réglages existants inchangés (la plateforme sert au regroupement visuel ; la retirer demanderait de modifier `tests/platform.test.mjs`). Nouveaux réglages `playerPlatform` (`twitch`/`youtube`) et `youtubeLoad` (`click`/`auto`).
- **Actions du live YouTube 1.1.0** : fournit le sujet `live.event` (`{ id, platform, kind, who, at, amount?, currency?, count?, text? }`, `amount` seulement avec `currency`) ; file **en mémoire** (`events.mjs`, 50 évènements, 15 minutes, purgée à la lecture, rien sur le disque). Réglages `shareAlerts` (oui) et `readWithoutHouse` (non). Sans Home Assistant et sans compte connecté, la lecture par la clé du site est tentée comme avant ; avec `readWithoutHouse`, les dons sont notés « alerte seulement » et ne partent qu'à l'overlay.
- **Overlay alertes 1.1.0** : consomme `live.event` (permission `topics`, schéma déclaré) ; route `GET /m/<clé>/pull` appelée par la page de l'overlay toutes les 5 s **seulement si une instance d'Actions du live YouTube existe** (au plus une lecture toutes les 2 s, 20 alertes par lecture, 400 identifiants retenus, alertes de plus de 2 minutes jamais affichées), file de 50 côté page. `overlay()` devient asynchrone. Réglage `youtubeText` (non). La permission `topics` est déclarative : le cœur ne bloque pas la mise à jour d'un site existant (seule la réinstallation refuse une permission nouvelle).
- **Annonces Discord 1.1.0** : besoin facultatif `youtube.live` ; clé `live:yt:<identifiant de vidéo>` ; document `yt` du stockage (dernière vérification) ; vérification toutes les `youtubeCheckMinutes` (10, avancé), revérifiée au plus une fois par minute juste avant d'annoncer ; réglages `youtubeLive` (**faux par défaut** ; une instance sans valeur vaut « non »), `liveBoth` (`both`/`first`), `liveText`.
- Tests : `youtube-oauth`, `youtube-live-actions-oauth`, `live-status-youtube`, `alerts-overlay-youtube`, `youtube-live-actions-alerts`, `discord-announcer-youtube` ; aide `fakeGoogleAuth.mjs`.
- À l'assemblage des deux lots : conflits résolus dans le README et les deux fichiers de langue d'Actions du live YouTube (on garde les deux côtés). Le sujet `live.event` est à ajouter au tableau « Sujets connus » de docs/MODULES.md du cœur, avec `ha.result` et `ha.state` ; en attendant, `tests/repo-rules.test.mjs` les garde dans `NOT_YET_DOCUMENTED`.

## 1.15.0

*Dix nouveaux modules (Mentions légales, Mur des remerciements, Commandes, Questions fréquentes, Témoignages, Sondages avec manches, Compte à rebours, Cahier de contenu, Participation, Autres plateformes) et une Story d'annonce qui propose tous vos événements. Pour Curiosa 0.2.5 ou plus (0.2.6 pour Questions fréquentes) ; Story d'annonce et ses sources restent compatibles avec Curiosa 0.2.2.*

### Améliorations

- **Story d'annonce 2.1 : « Pour quoi veux-tu une story ? »** Une seule liste de tout ce qui arrive bientôt : vos agendas, vos vidéos et directs YouTube programmés et votre planning Twitch. Modules touchés : Story d'annonce 2.1.0, Chaîne YouTube 1.3.0, Ma Chaîne Twitch 2.1.0, Connecteur YouTube 1.1.0, Connecteur Twitch 1.1.0.
  - **Story d'annonce : « Pour quoi veux-tu une story ? »** Une seule liste rassemble ce qui arrive bientôt, de toutes vos sources, **classé par date et heure** : vos streams (Agenda en ligne, Streams saisis à la main), vos **vidéos et directs YouTube programmés** et votre **planning Twitch**. Chaque ligne a une pastille de sa source, le jour et l'heure dans votre fuseau, et le titre. **Un clic choisit l'événement** : la vidéo se remplit toute seule. Rien à régler : une source installée apparaît toute seule.
  - **Chercher et filtrer.** Tapez un mot du titre ou du jeu ; un bouton par source ne garde que celle-là. La liste se lit 20 par 20 (« Voir plus d'événements ») et s'arrête aux 200 prochains.
  - **Pas de doublon.** Un stream annoncé à la fois par votre agenda et par votre planning Twitch n'apparaît qu'une fois, avec la mention « Aussi dans : Twitch ».
  - **Une source ne répond pas ? Ce n'est jamais bloquant.** Une phrase polie sous la liste (« YouTube ne répond pas pour l'instant »), un bouton « Réessayer », et les autres sources restent là. Vous pouvez toujours écrire l'événement vous-même.
  - **Chaîne YouTube : vos directs et premières programmés.** Dès que la clé YouTube du site est là, ils rejoignent la liste. La page dit honnêtement ce que YouTube ne permet pas : **une vidéo privée programmée n'est pas visible** avec la clé du site (pour celle-là, écrivez l'événement vous-même).
  - **Ma Chaîne Twitch : votre planning Twitch.** Les rendez-vous publiés sur votre chaîne rejoignent la liste ; ceux qui sont annulés ou pendant vos vacances sont ignorés. Rien de privé n'est demandé.
  - **Votre assistant** peut lister tous ces événements (nouvel outil `story_events`) et préparer la vidéo pour l'un d'eux. L'événement choisi est gardé dans la demande ; si un événement a disparu entre-temps, la page le dit et prend le prochain.
  - Sur téléphone, un clic sur un événement vous amène directement à l'aperçu, le bouton « Générer la vidéo » en vue ; les lignes de la liste sont de grandes zones à toucher.
  - Quand un événement a son propre fuseau horaire et que l'heure n'est pas la même que chez vous, l'heure sur place est écrite entre parenthèses.
  - Les anciens outils et les anciens liens de votre assistant continuent de marcher (`story_next_streams` et `story_prepare` avec une clé de stream sont inchangés).
  - Les connecteurs YouTube et Twitch laissent passer ce dont les sources ont besoin (début programmé des vidéos ; planning public d'une chaîne), et rien d'autre. Mettez-les à jour avec les modules qui s'en servent : sans cela, la source dit « le connecteur doit être mis à jour » au lieu de planter.
- **Mentions légales** (nouveau module).
  - Nouvelle extension « Mentions légales » : 6 à 8 questions simples, puis trois pages en français et en anglais (mentions légales, confidentialité, cookies) pour la Belgique, la France, la Suisse, le Canada et un autre pays.
  - Un aperçu avant publication, avec ce qui manque écrit en clair. Une page n'est jamais publiée avec un trou.
  - Un lien discret en bas de chaque page, et un rappel visible quand une extension qui récolte des informations est ajoutée.
  - Ce sont des modèles d'aide, pas un conseil juridique : c'est dit à chaque étape.
  - Le site préremplit ce qu'il sait déjà : son nom, son adresse de contact, les extensions reconnues. Pour une extension qu'il ne connaît pas, il pose la question.
  - Les erreurs s'affichent sous le champ, avec un exemple.
  - Utilisable sur téléphone, sans défilement de côté.
- **Mur des remerciements** (nouveau module).
  - Une page « Merci ! » qui montre, en cartes avec photos, les personnes de vos catégories de Contacts : modération, mécènes, bêta-testeurs… (jusqu'à six groupes).
  - Une personne à l'honneur chaque mois, préparée à l'avance si vous voulez, avec un petit mot.
  - Un petit message sous le nom de chaque personne, dans chaque langue de votre site.
  - Quelqu'un ne veut pas apparaître ? Rangez sa fiche dans la catégorie « Ne pas montrer » de Contacts : elle disparaît du mur en moins de deux minutes.
  - Rien à retaper : les noms et les photos viennent de Contacts et restent à jour.
  - Si Contacts ne répond plus, la page garde le dernier mur connu ; sinon elle affiche un message aimable.
  - Pensé pour le téléphone : deux cartes par ligne, grands boutons, erreurs sous le champ concerné.
  - Le nom peut s'afficher en entier, en prénom seulement ou en pseudo : le mur est public, vous choisissez.
- **Commandes (la file de commandes)** (nouveau module).
  - Une page « Commandes » qui dit si vos commandes sont ouvertes, complètes ou fermées, avec le nombre de places libres et la date de réouverture.
  - Vos formules (nom, prix indicatif, délai, ce qui est inclus) et un formulaire court pour les demandes.
  - Un lien de suivi privé pour chaque cliente : elle voit où en est sa commande et sa place dans la file, sans créer de compte.
  - Une liste de demandes simple : nouvelle, acceptée, en cours, livrée (ou refusée, annulée), avec des notes privées et un message pour la cliente.
  - Des e-mails de confirmation et de changement d'état, si votre site sait envoyer des e-mails.
  - Une fiche Contacts créée en un clic quand vous acceptez une commande (si le module Contacts est installé).
  - Un fichier à télécharger avec toutes les demandes.
  - Les commandes terminées s'effacent toutes seules après 12 mois (réglable).
  - Votre adresse e-mail et vos notes ne sont jamais montrées à la cliente ; seules les personnes autorisées voient les adresses.
  - Sur téléphone, tout se lit et se touche sans défilement de côté ; les erreurs s'affichent sous le champ avec un exemple.
- **Questions fréquentes** (nouveau module).
  - Une page « Questions fréquentes » prête à l'emploi : questions rangées par thèmes, qui s'ouvrent et se referment, même sans JavaScript.
  - Recherche en tapant (les accents et les majuscules ne gênent pas), lien direct vers chaque question.
  - Boutons « Cela m'a aidé / Pas vraiment » sous chaque réponse, sans compte et sans cookie de suivi.
  - Boîte « Vous ne trouvez pas votre réponse ? » : vous répondez et publiez d'un clic, la question quitte la boîte.
  - Chaque question peut exister en français, en anglais ou dans les deux.
  - Un assistant IA peut proposer des brouillons de réponse ; il ne publie jamais.
  - Pas de glisser-déposer : l'ordre se change avec « ↑ Haut / ↓ Bas ».
  - Deux exemples de réponses sont prêts en brouillon à l'installation.
  - Les questions reçues s'effacent d'elles-mêmes après 90 jours au plus et ne contiennent aucune donnée personnelle.
  - Google et les autres moteurs de recherche peuvent afficher vos questions publiées.
- **Témoignages** (nouveau module).
  - Un lien « Laisser un avis » à partager (et son QR code), pensé pour le téléphone.
  - Chaque avis arrive « à valider » : rien n'est publié sans que vous l'ayez lu, ni sans l'accord de la personne (case obligatoire, enregistrée avec sa date).
  - Étoiles facultatives, note moyenne, filtre par note, avis en grille ou en défilement lent avec un bouton pause (sans mouvement pour qui préfère moins d'animation).
  - Favoris, ordre au choix, trois avis à la une sur la page d'accueil, note moyenne et invitation à laisser un avis en encarts.
  - La personne peut retirer son avis elle-même avec un lien privé ; vous pouvez aussi le supprimer à sa demande.
  - Téléchargement des avis (tableur) avec la preuve d'accord de chacun.
  - Les erreurs du formulaire s'affichent sous chaque champ, avec un exemple, et la personne ne retape rien.
  - L'adresse e-mail est facultative, jamais publiée, et s'efface toute seule au bout de 90 jours.
  - Les avis refusés s'effacent tout seuls après 30 jours ; aucun cookie, aucune adresse IP gardée.
  - Vous pouvez ajouter un avis reçu ailleurs (message, e-mail) en indiquant que la personne est d'accord.
- **Sondages, avec des manches** (nouveau module).
  - **Des manches : « toutes les 10 minutes, le chat décide ».** Une question qui revient en boucle ; à la fin de chaque manche le choix qui a le plus de voix l'emporte, s'affiche en grand à l'écran, puis la manche suivante démarre. En cas d'égalité, le sort tranche, et l'écran le dit. L'historique des décisions est public (`/polls/decisions`) et téléchargeable.
  - **Un lien à partager qui montre toujours la manche du moment** (`/polls/now`), avec son compte à rebours.
  - **Un sondage rapide « A ou B ? »** en un geste (2 à 4 choix, 30 secondes à 5 minutes) : il passe tout de suite à l'écran.
  - **Une télécommande pour votre téléphone** avec de gros boutons (lancer, suivant, arrêter, A ou B ?), grâce au nouveau module Participation, qui s'installe d'un clic depuis l'onglet « En direct ».
  - L'écran de votre stream affiche le numéro de la manche, le compte à rebours, les résultats en direct et la décision prise.
  - L'assistant IA peut lancer, passer ou arrêter les manches, lire l'historique et lancer un sondage rapide (ces gestes ne sont jamais autorisés d'office).
  - L'onglet « À l'écran » devient « En direct » et rassemble les manches, le sondage rapide et l'écran OBS.
  - Les votes d'une manche sont effacés dès que la décision est prise (au lieu de 30 jours après la fin).
  - Avec Participation : une voix par personne gérée en commun, la possibilité de mettre quelqu'un en sourdine, et une mise à jour de l'écran plus douce qui ralentit toute seule quand il y a beaucoup de monde. Sans elle, tout marche comme avant.
  - Créez un sondage en une minute : une question, 2 à 8 choix, un choix ou plusieurs par personne.
  - Un lien à partager, une page publique avec les sondages en cours et l'historique des sondages passés, et un petit encart « Le sondage en cours » pour l'accueil.
  - Une date de fin facultative (l'heure et le fuseau sont écrits clairement) : le sondage se ferme tout seul et affiche son résultat final.
  - Résultats en barres lisibles (texte et pourcentage, jamais seulement la couleur), visibles tout de suite ou seulement après le vote, au choix.
  - Un vote par personne, sans compte ni cookie.
  - Un affichage en direct pour OBS, protégé par une adresse secrète.
  - L'assistant IA peut lister, lire, créer et fermer des sondages.
  - Messages d'erreur sous chaque champ, avec un exemple.
  - Actions graves (fermer, archiver, supprimer) avec une case de confirmation claire.
  - Les votes détaillés (sans aucun nom) sont effacés 30 jours après la fin ; les totaux restent.
  - Sauvegarde lisible (tableur) de tous les sondages.
- **Compte à rebours** (nouveau module).
  - Nouveau module « Compte à rebours » pour annoncer une sortie, un lancement, un anniversaire ou une convention.
  - Vos visiteurs voient le temps qui reste et l'heure chez eux, écrite en toutes lettres (« samedi à 21 h chez vous »).
  - Un bouton « Ajouter à mon agenda » pour chaque événement.
  - Un message de fin de votre choix quand l'heure arrive, avec un bouton ; l'événement disparaît tout seul après le délai que vous choisissez.
  - Plusieurs comptes à rebours, dont un « à la une », sur une page, sur l'accueil et dans votre stream (OBS).
  - Le passage à l'heure d'été et d'hiver est toujours juste, même pour un événement dans plusieurs mois ou dans un pays lointain. Si l'heure choisie n'existe pas ou existe deux fois, le module vous le dit.
  - Fonctionne sans réglage dès l'installation, sur téléphone, en français et en anglais.
  - Respecte la demande « moins de mouvement » des visiteurs ; sans JavaScript, la date et l'heure restent lisibles.
  - Aucune donnée de visiteur n'est gardée.
- **Cahier de contenu** (nouveau module).
  - Un cahier privé pour vos idées de vidéos, d'articles et de posts, en trois endroits : Idées, En préparation, Publié (plus les Archivées).
  - Un gros bouton « J'ai une idée ! » : un titre suffit, le reste vient après.
  - Pour chaque idée : une phrase, des étapes à cocher, une date visée, les réseaux concernés et des notes.
  - Un rythme facultatif (« 1 par semaine ») avec un message doux quand la dernière publication date un peu.
  - Recherche, listes de 50 idées par page, archivage, suppression définitive avec une question claire.
  - Téléchargement en CSV et sauvegarde lisible. Rien n'est jamais affiché sur votre site.
  - Votre assistant IA peut ajouter une idée, les lister, les déplacer et cocher une étape.
  - Pensé pour le téléphone : grandes zones à toucher, aucune barre de défilement sur le côté, pas de glisser-déposer obligatoire.
  - Les erreurs s'affichent sous le champ, avec un exemple.
- **Participation** (nouveau module).
  - Un nouveau module, **Participation**, qui s'installe tout seul avec les animations de stream qui en profitent (Sondages pour commencer).
  - **Un pseudo sans compte** : chaque personne peut choisir son pseudo (unique, sans insulte grâce à une liste de mots interdits que vous modifiez), ou ne pas en choisir. Une page « Participation » lui permet de l'effacer, avec toutes ses données, d'un bouton.
  - **Une voix par personne** et des limites contre les abus, sans jamais garder l'adresse de personne.
  - **Une télécommande pour votre téléphone** : une page secrète avec de GROS boutons (lancer, arrêter, suivant, « A ou B ? », sourdine, vider la salle). Un code à flasher dans l'administration pour l'ouvrir sans rien taper, une nouvelle adresse en un clic si quelqu'un l'a vue.
  - **Un écran qui se met à jour doucement** : l'écran de votre stream et les pages publiques se rafraîchissent sans surcharger le site, et ralentissent quand il y a beaucoup de monde ou quand rien ne change.
  - **Un journal** de qui a décidé quoi et quand, et un ménage automatique : personnes inactives effacées après 14 jours, journal après 30 jours.
  - L'assistant IA peut lire les salles et le journal, mettre quelqu'un en sourdine ou vider une salle (ces deux gestes ne sont jamais autorisés d'office).
  - Tout est en français et en anglais, utilisable au doigt (boutons de 44 à 76 px), avec des erreurs sous le champ et un exemple.
  - Les personnes en sourdine restent en sourdine si elles reviennent ; vider une salle est immédiat.
- **Autres plateformes** (nouveau module).
  - Ajoutez votre OnlyFans, Mym, Fansly, Patreon, Ko-fi, Tipeee, Liberapay, Buy Me a Coffee, Linktree ou n'importe quelle page en icône, à côté de vos autres réseaux en haut du site.
  - Collez l'adresse comme vous l'avez : « onlyfans.com/monnom » est complété tout seul. Jusqu'à 20 liens, rangés avec Monter et Descendre.
  - Une page d'avertissement « contenu pour adultes » peut s'afficher avant l'ouverture d'un lien : prévue par défaut pour OnlyFans, Mym et Fansly, jamais pour les autres, et vous pouvez la couper pour tous ou pour un seul lien. Elle ne vérifie pas l'âge. Elle fonctionne sans JavaScript, ne laisse aucune trace chez le visiteur et n'est pas référencée par les moteurs de recherche.
  - Un assistant IA peut lister, ajouter et modifier vos liens si vous lui en donnez l'accès.
  - Le message d'erreur sous le champ dit quoi écrire, avec un exemple, en français et en anglais.
  - Pour que la plateforme sache d'où viennent les visites, le nom de votre site est ajouté automatiquement à chaque lien (sans rien régler ; réglages fins en mode avancé).
  - Sur téléphone, la liste et les boutons tiennent à l'écran, sans défilement sur le côté.

### Pour les développeurs

**Story d'annonce 2.1.0 et sources d'événements**

- **Nouveau contrat `event.source`** (service version 1, `each: true`, besoin **facultatif** `requires[].optional` chez le consommateur) : `upcoming({ from, to, limit, locale })` → `{ ok, source: { kind, label }, state: "ok" | "setup" | "down", message?, note?, events: [{ id, title, start (UTC), timezone, end?, allDay?/day?, type, url?, image?, games? }] }`. Décrit dans le README du dépôt. Un module qui publie des événements datés n'a qu'à l'offrir ; aucun consommateur n'est à changer. Les agendas gardent le sujet `planning.slot`.
- **Story d'annonce** : `events.mjs` (contrat, `cleanEvent`, `aggregate` : doublons à 15 minutes près, tri sur l'instant UTC, 100 par source, 200 au total ; `pageOf` : curseur opaque, 50 par page ; `filterEvents`), `sources.mjs` (`loadEvents` : un appel borné par source, 10 sources, liste gardée 45 s, dernière bonne liste 15 min, partage des demandes simultanées, aucun minuteur de fond), routes `events` et `cover`, outil `story_events`, `story_prepare` accepte `event`. Les réglages gardent `eventId` et `eventSource` (jamais les modèles) ; `streamKey` reste rempli pour un événement d'agenda. `minCore` inchangé (0.2.2).
- **Chaîne YouTube** : `events.mjs`, service `event.source` (`channels.list` → `playlistItems.list` → `videos.list` avec `snippet,contentDetails,liveStreamingDetails`, 3 unités par chaîne et par 10 minutes). **Ma Chaîne Twitch** : `events.mjs`, `channelSchedule` dans `helix.mjs` (`GET schedule`, 15 minutes de cache, 404 = pas de planning). **Connecteurs** : `liveStreamingDetails` ajouté aux parties permises de `videos.list` (YouTube) ; `GET schedule` ajouté à la liste fermée des appels d'application (Twitch). Services `youtube.api` v1 et `twitch.api` v3 inchangés.
- Tests : `stream-story-events`, `stream-story-events-editor`, `youtube-channel-events`, `twitch-channel-events`, `event-source-contract` ; `fakeTwitch` sait répondre à `/helix/schedule`.

**Mentions légales** (`legal-pages`)

- Module `legal-pages` 1.0.0, `minCore` 0.2.5, une instance, page publique `/legal` (sous-pages `notice`, `privacy`, `cookies`), emplacement `layout.footer`, droit `publish`, outils `legal_status`, `legal_preview`, `legal_set_answers`.
- `known.mjs` : table de préremplissage des extensions (testée contre les manifestes) ; le cœur n'expose pas les déclarations `privacy`.
- Les textes publiés sont un instantané fabriqué en mode « final » (erreur au moindre manque) ; aperçu en mode « preview ».
- Ne pas oublier de classer chaque nouvelle extension du catalogue dans `known.mjs`.

**Mur des remerciements** (`thanks-wall`)

- Dépend de `contact.book` v2 (obligatoire, `min: 2`) : `categories`, `categoriesResolve`, `list` (curseur, 500 au plus), `resolve`, `search`. Réglages `choice` à source service (`createCategory` pour « Créer »). Aucun nom, photo ni pseudo n'est stocké : seuls `messages` et `honors`, par identifiant de fiche.
- Offre `privacy.subject` (`each`) : `export`, `erase`, `remap` ; `moved` suivi et `missing` retiré par l'action « Vérifier mes messages ».
- Mémoire du mur en processus (2 minutes, secours 24 h, 20 murs, reconstruction partagée), appels à Contacts bornés, aucun `fetch`, aucun minuteur de fond ; en cas de doute sur « ne pas montrer », rien de nouveau n'est publié.
- Photos : chargées par le navigateur du visiteur (liste blanche pour les photos de réseau). Droit `messages.edit`. Six outils MCP (écritures jamais accordées d'office). `minCore` 0.2.5.
- Tests : `tests/thanks-wall.test.mjs`, `tests/thanks-wall-admin.test.mjs`, `tests/helpers/thanks-wall-world.mjs` (avec `fakeContactBook`, non modifié).

**Commandes (la file de commandes)** (`commissions`)

- Module en code, une instance ; demande Curiosa 0.2.5 ; dépendance facultative à `contact.book` (v2), offre `privacy.subject`.
- Lien de suivi : 160 bits, seule l'empreinte SHA-256 est gardée (clé d'index du stockage), comparaison `timingSafeEqual`, réponse identique pour tout lien inconnu.
- Droits `manage`, `email.view`, `export` ; export par `adminDownloads` ; tâche quotidienne de conservation ; 5 outils MCP sans suppression.
- Détail : `docs/ideas/commissions.md`.

**Questions fréquentes** (`faq`)

- Module à code (`type: content` seulement pour le rangement du menu), `minCore` 0.2.6 (script de page), onglets « Ma FAQ » et « Questions reçues ».
- Fichiers : `text.mjs`, `data.mjs`, `ops.mjs`, `view.mjs`, `client.mjs`, `routes.mjs`, `admin.mjs`, `mcp.mjs`.
- Routes : `ask`, `vote` (JSON si `Accept: application/json`, sinon redirection 303 vers `#faq-…` construite côté serveur). Le script de confort n'est plus dans `layout.head` de toutes les pages : la page renvoie `scripts: ["faq.js"]` (`PageResult.scripts`, cœur 0.2.6) et le fichier `scripts/faq.js` est la copie exacte de `CLIENT_JS` (`client.mjs`), vérifiée par `tests/faq-public.test.mjs` (à régénérer si `client.mjs` change). La route `client.js` est retirée.
- FAQPage en JSON-LD dans le corps de la page (échappé, ≤ 17 000 caractères, ≤ 100 questions) via `ctx.api.seo.jsonLd`.
- Pas d'usage de `getByKey` ni de `generation` (absents du faux contexte du kit) ; écritures sérialisées par un verrou en mémoire.
- Tests : `tests/faq-public.test.mjs`, `tests/faq-routes.test.mjs`, `tests/faq-admin.test.mjs`, aide `tests/helpers/faqKit.mjs`.

**Témoignages** (`testimonials`)

- Module à code (`index.mjs`, `lib.mjs`, `data.mjs`, `view.mjs`, `admin.mjs`), `minCore` 0.2.5, onglet « Avis » (renommé) + un onglet ajouté « Partager » (blocs rangés par `tab`).
- Droits : `reviews.moderate`, `reviews.delete`, `email.view`, `reviews.export` ; téléchargement `adminDownloads.reviews` (flux, 500 lignes par lecture).
- Actions MCP : `testimonials_list`, `testimonials_summary`, `testimonials_decide`, `testimonials_delete` (destructive). Sujet fourni : `overlay.item`.
- Données : collections `reviews` et `drafts` ; tâche `tidy` quotidienne et idempotente.
- Données structurées d'évaluation : éteintes par défaut, JSON-LD posé dans le corps de la page des avis uniquement (le `layout.head` du cœur vaut pour tout le site).
- Limites de débit en mémoire, visiteur = dernier nom de `x-forwarded-for`, empreinte salée.

**Sondages, avec des manches** (`polls`)

- Module `polls` 1.1.0, `minCore` 0.2.5. Offre `audience.remote` v1 (`each`) ; demande `audience.session` en facultatif (mode autonome conservé, délai de 3 s puis repli).
- Données ajoutées : `rounds` (≤ 500), `series` dans `meta`, file d'attente du ménage dans `cfg` ; aucune migration (`dataVersion` 1).
- Une manche = un sondage (`round: { n, run }`, caché des listes). La série avance « à la lecture » (verrou `series:` distinct du verrou des votes) ; `syncLive` publie `screen` (privé, clé = adresse secrète) et `now` (public) chez Participation, regroupé quand plusieurs votes arrivent ensemble.
- Nouveaux fichiers : `bridge.mjs` (pont vers Participation), fonctions pures `pickWinner`, `validateSeriesForm`, `validateQuick` dans `lib.mjs`. Route `client` désormais asynchrone (bibliothèque du direct livrée devant si Participation est là).
- Nouveaux outils MCP : `rounds_status`, `rounds_history`, `round_control`, `poll_quick`.
# Sondages 1.0.0
- Module `polls` 1.0.0, `minCore` 0.2.5, type widget, instance unique, droits `manage` et `obs.view`.
- Stockage : `polls` (≤ 200), `archive` (≤ 800), `b-<id>` (≤ 5 000 bulletins), `meta`. Écritures sérialisées par instance, bulletin unique par clé (le plus ancien gagne), « Recompter » pour réparer.
- Limite de débit par empreinte HMAC à sel quotidien en mémoire ; aucun minuteur ni tâche de fond ; source OBS à interrogation douce bornée.
- Les actions d'admin sont des fonctions qui vérifient `ctx.can` (le kit 0.2.5 ne reconnaît pas la forme `{ right, run }` pour les actions liées à un formulaire).

**Compte à rebours** (`countdown`)

- Heure d'un événement = jour + heure du mur + nom du fuseau, instant calculé à la lecture (`time.mjs`) ; fonctions communes serveur et navigateur envoyées par `Function.prototype.toString`.
- Fichier .ics écrit à la main (pliage 75 octets, échappements, UID stable, SEQUENCE, DTSTAMP) et validé par un lecteur strict dans les tests.
- Source OBS (permission `overlay`) alimentée par une route en lecture seule `state` ; routes `ics`, `now`, `live.js` ; emplacement `layout.head`.
- Aucune tâche de fond ; disparition évaluée à la lecture ; 100 événements au plus.
- Actions d'administration en forme de fonction avec contrôle `ctx.can` (le kit refuse la forme objet pour les formulaires).
- Tests : `tests/countdown*.test.mjs`, aides `tests/helpers/countdownDom.mjs` (navigateur factice, horloge manuelle) et `countdownIcs.mjs` (lecteur strict).

**Cahier de contenu** (`content-planner`)

- Module `content-planner` 1.0.0 (`minCore` 0.2.5), une instance, permissions `admin`, `storage`, `mcp`. Aucune route, page, section ni sujet.
- Données : collection `ideas` (1 000 documents au plus), lue par pages de 500 ; tri, recherche et pages calculés en mémoire sur ce plafond.
- Actions d'administration en forme fonction : la forme `{ right, run }` n'est pas reconnue par la règle `def.matches` du kit de conformité (panneau → action), qui exige une fonction. Seul `adminDownloads.ideas` porte un droit (`ideas.export`).
- Outils MCP : `ideas_list` (curseur opaque, 50 au plus), `idea_get`, `idea_add`, `idea_update`, `idea_move`, `idea_step`.
- Tests : `tests/content-planner.test.mjs`, `tests/content-planner-tools.test.mjs`.

**Participation** (`audience`)

- Module `audience` 1.0.0, `minCore` 0.2.5, type widget, instance unique, droits `remote.use` et `moderate`.
- Offre `audience.session` v1 (16 méthodes, `mute` et `clearRoom` en `callerRights`) ; demande `audience.remote` en facultatif (offert `each` par les modules d'animation : `describe`, `press`, `tick`). Contrat exécutable : `tests/contract-ext/audience.md` + `audience.contract.mjs` + `tests/helpers/fakeAudience.mjs`.
- Stockage : `rooms` (≤ 200), `p-<salle>-<génération>` (personnes ≤ 5 000, index des pseudos), `c-<salle>-<génération>` (voix ≤ 20 000), `live` (≤ 100), `audit` (≤ 500), `meta`. Vider une salle = nouvelle génération et nouveau sel ; les anciennes collections partent au ménage.
- Aucun `fetch`, aucun minuteur ni tâche de fond ; limiteur en mémoire à sel quotidien ; un verrou d'écriture par instance.

**Autres plateformes** (`platform-links`)

- Fournit le sujet `social.link` (rendu par l'en-tête du cœur, comme les modules de réseaux) ; type `widget`, instance unique, `minCore` 0.2.5, droit `links.edit` sur chaque action d'administration, stockage `links`.
- Page d'avertissement : route `go` (`/m/<instance>/go?l=<clé>`), HTML sans script, `X-Robots-Tag: noindex`, CSP `default-src 'none'`, destination uniquement issue de la configuration ; l'icône directe et le bouton « continuer » utilisent la même fonction `destinationOf` (utm ajoutés côté serveur, fusion sans écrasement, encodage strict).
- Validation d'adresse pure (`links.mjs`, `normalizeUrl`) testée : schémas, identifiants, adresses internes ou numériques, ports, faux sites.
- Outils : `platform_links_list`, `platform_link_create`, `platform_link_update` (noms ≤ 31 caractères).
- Tests : `tests/platform-links.test.mjs`.

**Pour tout le dépôt**

- `catalogue/index.json` régénéré (`node scripts/build-index.mjs`).

## 1.14.0

*Finitions des modules existants : des limites anti-abus qui ne se contournent plus, la vie privée mieux expliquée, des textes d'aide plus justes. Pour Curiosa 0.2.6 ou plus.*

### Améliorations

- **Les limites anti-abus ne se contournent plus.** Le formulaire de contact (1.0.3), les suggestions de jeux (1.2.3) et le livre d'or d'exemple (1.0.5) comptent les essais d'un visiteur grâce à l'identifiant discret que fournit désormais votre site (Curiosa 0.2.6), et non plus d'après une adresse que le visiteur pouvait inventer. Cet identifiant ne permet jamais de retrouver l'adresse, change chaque jour et n'est pas partagé d'un module à l'autre. Ces trois modules demandent donc Curiosa 0.2.6.
- **La page « Politique de confidentialité » parle des services d'autres sites.** « Statut live » 1.3.2 (lecteur Twitch), « Ma Chaîne YouTube » 1.2.2 (vignettes YouTube), « Planning » 2.2.2 et « Suggestions de jeux » (jaquettes RAWG) disent en mots simples que le navigateur du visiteur contacte ces services pour afficher l'image ou le lecteur.
- **Textes d'aide plus justes** : « Press kit » 1.0.1 et « Discord » 1.1.4 ne renvoient plus à un endroit imprécis (« ici », « le bouton ci-dessus »).

### Pour les développeurs

- `contact-form` 1.0.3, `game-suggestions` 1.2.3 et l'exemple `guestbook` 1.0.5 : le débit se compte par `ctx.api.visitor.fingerprint(request, portée)` (portées `envoi`, `suggest` / `vote`, `sign`) ; plus aucune lecture de `X-Forwarded-For`. `minCore` 0.2.6 (l'API est protégée par `minCore`, pas de repli). La règle du kit `routes.visitorIp` est satisfaite par ces trois modules ; aucun autre module du dépôt ne lit d'en-tête d'adresse.
- Nouveau `tests/visitor-fingerprint.test.mjs` : un double espion de `ctx.api.visitor.fingerprint` désigne le visiteur ; il prouve que la limite suit l'empreinte et non l'en-tête, que les portées sont celles ci-dessus, qu'aucun des trois fichiers ne contient d'en-tête d'adresse et que `minCore` vaut 0.2.6 au moins. Il échoue sur le code de la 1.13.0.
- Déclaration `privacy` (FR+EN) de ce que le navigateur charge chez un tiers : `live-status` 1.3.2, `youtube-channel` 1.2.2, `planning` 2.2.2, `game-suggestions` (jaquettes RAWG). Textes d'aide : `press-kit` 1.0.1, `discord` 1.1.4.
- `catalogue/index.json` régénéré.

## 1.13.0

*Ajout rapide d'une chaîne dans Raid Twitch, et des pages de module mieux rangées, pour Curiosa 0.2.5 ou plus.*

### Nouveautés

- **« Raid Twitch » 2.1 : ajouter une chaîne en quelques secondes.** Un champ « Ajouter une chaîne » en haut de la page : tapez un nom pour le chercher dans vos contacts, ou un pseudo Twitch, un @pseudo ou un lien twitch.tv/… pour l'ajouter tout de suite. Plus besoin de remplir une fiche de Contacts : le nom et la photo sont repris sur Twitch tout seuls.
- **La liste « Cible de raid » se crée toute seule** dans Contacts à votre premier ajout. Vous n'avez rien à préparer.
- **Une personne de vos contacts n'a pas de chaîne Twitch ?** Raid le dit (« pas de chaîne Twitch ») et vous tapez son pseudo : il est ajouté à sa fiche, sans doublon. Personne ne correspond ? Un seul bouton « Créer … » fait la fiche avec ce seul pseudo.
- **Coller plusieurs chaînes d'un coup** (un pseudo ou un lien par ligne, 200 au plus). Un aperçu dit combien sont nouvelles, déjà dans Contacts, déjà dans votre liste ou invalides (avec la raison et un exemple) avant d'ajouter quoi que ce soit. Refaire le même envoi ne double rien.
- **« Retirer » sur chaque chaîne de la liste.** La liste se lit 50 par page et se cherche. « Retirer » sort la chaîne de la liste de raid seulement : sa fiche reste dans Contacts.

### Améliorations

- Une faute de frappe dans un pseudo est repérée (« Twitch ne connaît pas … ») au lieu de créer une fiche pour rien. Sans réponse de Twitch, l'ajout marche quand même : la fiche prend le pseudo comme nom et Contacts la complétera à sa première ouverture.
- Chaque erreur s'affiche sous le champ concerné et dit quoi faire. Les noms déjà saisis dans une fiche ne sont jamais changés.
- « Ranger mes chaînes » (venue de la version 1) crée aussi la catégorie toute seule si elle manque.
- **Contacts 2.2** : de quoi retrouver, chercher et ranger des comptes pour Raid (ajouter un compte à une fiche existante, sortir une fiche d'une catégorie). Rien ne change pour vous dans Contacts.

### Pour les développeurs

- Nouveau service `contact.curate` v1 offert par Contacts (extension additive, `tests/contract-ext/` : texte, double `tests/helpers/fakeContactCurate.mjs` et suite exécutable passée par le double et par le vrai module) : `lookupAccounts`, `searchAccounts`, `addAccount`, `removeCategory`. Le contrat `contact.book` v2 et ses fichiers d'exécution ne changent pas. À valider avant d'être reporté dans `docs/V2-CONTRACTS.md` du cœur.
- `offers[].callerRights: ["createCategory"]` sur `contact.book` : Raid appelle `createCategory` avec `{ asCaller: true }` depuis une action d'administration (cœur 0.2.4 ; branche `core/service-caller-rights`). Sur un cœur 0.2.2 ou 0.2.3, l'appel reste `denied` et Raid dit de créer la catégorie dans Contacts ; tout le reste marche. `tests/helpers/callerRights.mjs` simule le cœur pour les tests.
- Raid : `quick.mjs` (ajout, retrait, liste par pages, envoi en gros avec aperçu et reprise), `add-admin.mjs` (blocs et actions), `profiles.mjs` (`GET users` par 100 via `twitch.api`, attente bornée, trou noir et 429 testés), `settings.mjs`. Le dock et sa lecture de la liste ne changent pas.

## 1.12.0

*Livraison « Contacts 2.0 », pour Curiosa 0.2.2 ou plus : un carnet de contacts unique pour tout le site (Contacts), que Raid, Story d'annonce et Partenariats lisent au lieu de garder chacun leur liste ; des pages de module en onglets.*

### Nouveautés

- **Contacts 2.0** : le carnet gère maintenant les **organisations** (une personne y est rattachée avec sa fonction), les **comptes** sur les réseaux (Twitch, YouTube, TikTok, Instagram, Discord, X, Bluesky, Mastodon, site web) — collez le lien du profil ou tapez le pseudo —, des **catégories** (créer, renommer, « Mettre dans… », supprimer sans perdre aucune fiche) et une **photo** (automatique, celle du compte qui a le plus d'abonnés, ou choisie à la main).
- Nouvelle page **Contacts** pensée pour le téléphone : des cartes avec photo, organisation et petites icônes des réseaux, une recherche en haut (accents et majuscules ignorés), des filtres d'un clic et « Voir la suite ».
- Quand une fiche a un compte Twitch ou YouTube, Contacts propose d'installer ce qui relie votre site à ce service.
- Nouveaux droits pour vos rôles : « voir les e-mails et téléphones », « exporter le carnet », « créer des catégories ».
- **Importer vos contacts depuis un tableur.** Collez vos lignes ou choisissez un fichier CSV (5 Mo au plus, jusqu'à 100 000 lignes). Avant que quoi que ce soit soit ajouté, vous voyez un aperçu : fiches créées, fiches complétées, déjà dans le carnet, lignes à corriger, avec pour chaque ligne la raison et un exemple. Un modèle à remplir est à télécharger.
- **Réimporter le même fichier ne crée aucun doublon.** Une fiche qui existe déjà est complétée (un compte, une catégorie, une note, un champ vide en plus), jamais renommée.
- **Exporter tout le carnet en un clic** (CSV, avec le droit « exporter le carnet »). Le fichier a les mêmes colonnes que l'import : exporté puis réimporté, le carnet redevient identique.
- **Doublons : une page pour réunir deux fiches.** Le carnet repère les fiches qui se ressemblent (même compte, même e-mail, même nom dans la même organisation, nom presque identique). Vous comparez, choisissez la fiche à garder, lisez ce qui sera repris, puis validez. Tant que vous n'avez pas validé, rien ne change. Les autres modules sont prévenus et suivent.
- **Tout ce que le site sait d'une personne.** Sur chaque fiche, un bouton télécharge sa fiche, ses notes et ce que les autres modules gardent sur elle. Un autre bouton l'efface partout, après une case à cocher, avec un bilan module par module (« n'a pas répondu à temps » si l'un d'eux est muet).
- **« Actualiser la photo ».** La photo et le nombre d'abonnés se mettent à jour quand vous ouvrez une fiche (si elle date de plus de 24 h) ou quand vous cliquez : jamais en arrière-plan. Twitch et YouTube demandent leur connecteur (la fiche le propose), Bluesky marche tout seul.
- **La page du module s'ouvre sur « Mes contacts ».**
- **« Raid Twitch » 2.0 : votre liste de raid vit dans Contacts.** Vos partenaires à raider sont les personnes d'une catégorie de Contacts, « Cible de raid » par défaut, qui ont une chaîne Twitch. Une personne a une seule fiche pour tout le site : son nom et sa photo servent partout, et vous les changez à un seul endroit. Pas encore de catégorie ? Dans le réglage « Liste de raid », tapez « Cible de raid » puis « Créer ».
- **Rien à refaire en venant de la 1.x.** À la mise à jour, votre ancienne liste passe toute seule dans Contacts : une fiche par chaîne (jamais en double), avec le nom que vous aviez donné, et vos notes deviennent des notes des fiches. Si la catégorie « Cible de raid » n'existe pas encore, la page de Raid vous demande une dernière étape (la créer, puis « Ranger mes chaînes dans cette catégorie ») ; en attendant, le dock continue de marcher. Votre ancienne liste reste gardée telle quelle.
- **« Story d'annonce » 2.0 : vos co-streamers viennent de Contacts.** Tapez un nom ou un pseudo (sur n'importe quel réseau) : la liste montre la photo et les comptes de chaque personne, et un clic l'ajoute à la vidéo (6 au plus). Plus besoin de retaper un nom ou de recoller une photo : ils restent dans Contacts, et une correction faite là-bas se retrouve dans vos vidéos.
- **« Ajouter depuis une catégorie de Contacts ».** Choisissez une catégorie (par exemple celle de vos cibles de raid) et ajoutez ses personnes une à une, ou remplissez d'un clic les places libres de la vidéo. Ce bouton remplace « Reprendre mes partenaires de Raid Twitch ».
- **Sans Contacts, rien ne casse.** Vous pouvez toujours ajouter quelqu'un « pour cette vidéo seulement » (un pseudo, un nom, une photo, tous facultatifs) : cette personne n'est jamais enregistrée dans Contacts. Le panneau propose d'installer un module qui tient vos contacts, sans rien installer sans votre clic.
- **Partenariats ne garde plus de carnet de contacts à lui.** L'écran « Contacts à fusionner » et le bouton « Annuler la fusion » disparaissent : toutes vos personnes sont dans Contacts, et les fiches partenaires ne font que s'y référer.
- **Vos anciens contacts sont repris tout seuls à la mise à jour, sans rien à cliquer.** Ceux dont on est sûr (même e-mail, ou même nom et même organisation) sont créés dans Contacts ou rattachés à la personne qui y est déjà. Les cas douteux deviennent des fiches Contacts marquées « à vérifier », avec la note « Repris de Partenariats : à vérifier » : vous les confirmez quand vous voulez. Rien n'est jamais fusionné à votre insu et rien n'est perdu.
- **Les pages des modules se rangent en onglets, avec le bon nom.** Le premier onglet porte le nom de ce qu'on y fait : « Fabriquer la vidéo » (Story d'annonce), « Ma liste » (Raid Twitch), « Créneaux » (Planning), « Commandes » (Bot Twitch), « Partenaires », « Chiffres » (Statistiques de la communauté), « Mes streams » (Agenda manuel), « Annonces » (Annonces Discord), « Suggestions » (Suggestions de jeux), « Messages » (Livre d'or). Pour Discord, GitHub, Mastodon, Reddit, Bluesky et la Chaîne YouTube, l'onglet qui ne montre que des chiffres s'appelle « Statistiques » ; « Ma chaîne » pour Ma Chaîne Twitch.
- **Un onglet « Apparence » pour Planning et pour l'overlay Labyrinthe**, qui ont beaucoup de réglages d'aspect : ils ne se mélangent plus aux autres réglages.
- **Moins d'onglets inutiles.** Le Connecteur Twitch, le Connecteur YouTube et « En direct ? » (live-status) n'ont plus d'onglet « Utiliser » : leur état de connexion ou leurs avertissements s'affichent en haut de « Réglages », à côté de la clé ou du réglage concerné.

### Améliorations

- Vos fiches gardent tout à la mise à jour : le texte « organisation » devient une fiche organisation (une seule par nom), les notes restent, les liens de Partenariats restent valables. Le texte « Autres canaux » est gardé ; les comptes qu'on y repère s'ajoutent d'un clic.
- Les erreurs s'affichent sous le champ concerné et disent quoi faire.
- Supprimer une fiche prévient les modules qui la citaient ; s'il y en a un qui ne répond pas, le message le dit.
- L'assistant (MCP) ne voit plus les e-mails ni les téléphones dans la liste ; toutes ses écritures doivent être accordées explicitement.
- **Mettre une fiche dans une catégorie se fait en deux gestes** sur la fiche : un choix et un bouton, sans cocher une liste de centaines de catégories.
- **Les gros imports ne bloquent rien.** Ils avancent par petits paquets avec une barre de progression, et reprennent là où ils en étaient si la page se ferme ou si le site redémarre.
- **Aucun écran ne déborde sur téléphone** : les tableaux n'ont qu'une colonne et les textes longs passent à la ligne.
- **Quand un service (Twitch, YouTube, Bluesky) ne répond pas ou demande une pause**, la fiche s'ouvre quand même et garde ses dernières données ; elle ne réessaie pas avant 10 minutes.
- **Le dock ne change pas** : mêmes membres en direct, même tri, même bouton « au hasard » au-delà de 500 chaînes, même adresse secrète. Seule l'origine de la liste change.
- **La page de Raid est plus simple** : le nombre de chaînes, l'état du dock et un lien « Gérer mes partenaires dans Contacts ». Ajouter, importer, chercher ou retirer des partenaires se fait dans Contacts. (Depuis la 1.13.0, un champ « Ajouter une chaîne » et un bouton « Retirer » existent aussi dans Raid.)
- **Si la catégorie choisie disparaît**, la page et le dock disent « La catégorie choisie n'existe plus, choisissez-en une » ; si elle a été fusionnée avec une autre, Raid suit tout seul. **Si Contacts ne répond pas un moment**, le dock garde la dernière liste connue (10 minutes au plus) puis le dit clairement. **Sans Contacts**, la page propose de l'installer.
- **Vie privée** : une personne effacée dans Contacts est aussi retirée de ce que Raid garde, et l'export « tout ce que le site sait de cette personne » inclut la part de Raid.
- **Votre liste de co-streamers passe dans Contacts toute seule.** À la mise à jour, chaque personne de « Ma liste de co-streamers » devient une fiche de Contacts (ou retrouve celle qu'elle avait déjà), avec sa photo, et vos modèles enregistrés suivent. Rien n'est perdu : si Contacts n'est pas installé, la liste reste, elle est proposée comme « ponctuels », et le passage se fait dès que Contacts arrive. Le faire deux fois ne crée aucun doublon.
- **Les photos de Contacts s'affichent dans la vidéo** quand elles viennent de Twitch, YouTube ou Bluesky (ou d'une photo choisie dans Contacts sur l'un de ces sites). Sinon, la vidéo montre les initiales de la personne.
- Si Contacts ne répond pas, l'éditeur le dit et continue de marcher : la recherche attend quelques secondes au plus.
- **Si Contacts n'est pas prêt** (absent, pas encore à jour, ou qui ne répond pas), rien n'est modifié : un message le dit en haut de Partenariats, et la reprise se fait toute seule dès que Contacts répond.
- **Effacer ou fusionner une personne dans Contacts met aussi Partenariats à jour** : le lien est retiré de vos fiches, ou redirigé vers la personne gardée, sans doublon.
- **Une personne fusionnée ou supprimée dans Contacts** est suivie sur vos fiches partenaires (elle ne disparaît plus de la liste). Le comportement des partenariats, le journal et l'accès pour les assistants IA ne changent pas.
- **Raid Twitch ne partage plus ses partenaires sous forme de sujet** : personne ne le lisait plus depuis Story 2.0 (Story lit Contacts directement). Aucune donnée n'est touchée, le dock marche comme avant.

### Pour les développeurs

- `contacts` 2.0.0, `minCore` 0.2.1, `dataVersion` 2 (migration rejouable, testée sur 2 000 puis 10 000 fiches, stockage en mémoire et vrai SQLite). Offre `contact.book` **version 2** (contrat de `tests/contract/`, passé par le vrai module : `tests/contacts-v2-contract.test.mjs`) et `contact.store` inchangé ; requiert en facultatif `privacy.subject`, `twitch.api` (≥ 3), `youtube.api` (régénérer `catalogue/index.json` : besoins facultatifs).
- Index mémoire borné invalidé par `store.generation()` et un tampon d'écriture ; reconstruction par pages, attentes avec expiration ; plafond 100 000 fiches ; options de test internes `ctx.__contactsTest`.
- Nouveau double de stockage fidèle au contrat 5 : `tests/helpers/contactsStore.mjs` (clés, curseurs, `addMany`, `generation`, pannes « trou noir »).
- `contacts` 2.1.0, `minCore` 0.2.2 (`tabs` : « Utiliser » devient « Mes contacts », un seul onglet renommé, règle `tabs.reasonable`), `dataVersion` 2 (aucune migration : les nouvelles collections `imports`, `importRows`, `importLog`, `notdup`, `reports` sont bornées et créées à la demande). Le contrat de `contact.book` n'est pas modifié.
- Nouveaux fichiers : `csv.mjs`, `import.mjs` (`stage`, `step("preview" | "run")`, `evaluate` unique pour l'aperçu et l'import), `export.mjs` et `downloads.mjs` (`adminDownloads` : `contacts` avec le droit `export`, `template`, `importReport`, `person`), `dedupe.mjs` (`planMerge` partagé avec `merge`), `privacy.mjs`, `photos.mjs`, écrans `*-admin.mjs`.
- Bornes : import 100 000 lignes, paquets de 200, 100 lignes par verrou, 8 s par pas, un pas abandonné au bout de 28 s si le stockage ne répond plus ; export par pages de 500 ; doublons 20 groupes par page, 5 000 gardés ; photos 6 s, 10 comptes par service. Mesures à 2 000, 10 000 et 100 000 fiches dans `tests/contacts-volume.test.mjs` (stockage en mémoire fidèle au contrat 5).
- L'index mémoire garde l'e-mail de chaque fiche (`m`) pour le détecteur.
- `twitch-raid` 2.0.0 : `minCore` 0.2.1, `dataVersion` 3 (migration `3` : `upsertByAccount` par lots de 100 avec point de reprise `contactsMigration`, idempotente, ne lève pas pour une panne de Contacts, ancien document `partners` intact ; à retirer en phase 3). `requires` : `contact.book` `min: 2` (dur) ; `offers` : `privacy.subject` (`each`). Nouveau réglage `category` (`choice`, source `service` `categories` / `categoriesResolve` / `createCategory`, `allowCreate`, `refersTo: "category"`, facultatif). Raid n'appelle `createCategory` que depuis une action d'administration, avec le droit de la personne connectée (`asCaller`, cœur 0.2.4 ; voir 1.13.0).
- La liste est lue par `accounts({ network: "twitch", categoryId, cursor, limit: 500 })` (10 000 comptes au plus), gardée 30 s et partagée, bornée (4,5 s), avec la dernière liste connue 10 minutes en cas de panne. La logique du dock (paquets de 100, 3 en parallèle, mode « au hasard », souvenir d'une minute, plafond) est inchangée.
- Sortis en 1.12.0 (l'ajout rapide, le retrait et la liste par pages reviennent en 1.13.0) : l'administration de la liste (ajout, import par collage, pages, recherche, monter/descendre), `backup.readable`, l'appel `GET users` (photos lues dans Contacts).
- Délais du dock dans le navigateur : 14 s pour `live`, 18 s pour `pick` (lecture de Contacts comprise).
- `stream-story` 2.0.0 (`minCore` 0.2.1, `dataVersion` 2) : `requires: [{ service: "contact.book", min: 2, optional: true }]`, `offers: [{ service: "privacy.subject", each: true }]` (export, effacement et suivi des fusions sur les références gardées dans les modèles et les préparations). Le sujet `stream.partner` n'est plus consommé (aucun autre module du dépôt ne le lisait) : le module Raid peut cesser de l'offrir.
- Un co-streamer d'une vidéo est `{ id }` (référence de fiche, rien d'autre) ou `{ login, name, image }` (saisie pour cette vidéo seulement) ; un modèle de la version 1 (liste de pseudos) reste lisible. Nouvelles routes de l'éditeur : `people`, `members`, `categories`, `category` ; `costreamer.*` et `costreamers.import` disparaissent. Le document `story_costreamers` n'existe plus qu'avant la migration ; `story_adhoc` (20 au plus) garde les personnes que Contacts n'a pas pu accueillir.
- Migration 2 (« à retirer en phase 3 », `migrate.mjs`) : `upsertByAccount({ network: "twitch", handle, kind: "person", name?, source: "stream-story" })` par ancien co-streamer, `setAccountProfile` pour la photo quand l'hôte est relayable, puis les pseudos des modèles et préparations deviennent des identifiants. Sans `contact.book` v2, muet ou en panne : rien n'est touché, et la route `data` (ouverture de l'éditeur) la rejoue, une passe à la fois, bornée.
- Relais d'images : ajout de `yt3.ggpht.com`, `yt3.googleusercontent.com` et `cdn.bsky.app` (chemins exacts), mêmes bornes (3 Mo, aucune redirection, type lu dans les premiers octets). Une photo sur un autre hôte n'est pas relayée.
- Tests : `stream-story-contacts` (contre `fakeContactBook`), `stream-story-editor` (l'éditeur dans un faux navigateur) ; `hang-stream-story` (Contacts muet, migration bornée) ; le test « trou noir » du sujet `stream.partner` de Raid sort de ce fichier (il appartient au module Raid).
- Partenariats 2.0.0 : `dataVersion` 2 (reprise `migrations[2]` : `migrate.mjs`, à retirer en phase 3), `minCore` 0.2.1, `legacyCollections` : `contacts`, `legacyContacts`, `meta`. `merge.mjs`, les actions `merge*` et `backup.readable` (CSV de l'ancien carnet) sont supprimés.
- Offre `privacy.subject` (`each`, `export` en lecture seule) : export / erase / remap de ses `contactIds`, vérifié par `runPrivacySubjectContract`. Gère `missing` et `moved` (`resolve`). Tout appel à `contact.book` a une attente bornée (5 s).
- Retire l'entrée temporaire `partnerships` de la liste blanche de `tests/legacy-labels.test.mjs` : plus aucun libellé hérité n'est toléré.
- Nouveaux tests : `tests/partnerships-migration.test.mjs` (cas sûrs / douteux, Contacts absent, trop ancien, muet, arrêt en cours de route, rejeu, 50 liens, reprise après une fusion 1.x) et `tests/partnerships-privacy.test.mjs`, contre `fakeContactBook`.
- Onglets (cœur 0.2.2) : clé `tabs` (`{ id, label?, hidden? }`) et `settings[].tab`, `minCore` 0.2.2. Renommés (`use`) : `stream-story`, `twitch-raid`, `planning`, `twitch-bot`, `partnerships`, `community-stats`, `calendar-manual`, `discord-announcer`, `game-suggestions`, `twitch-channel` (« Ma chaîne » : connexion et chiffres, à garder car un panneau de statistiques ne doit pas passer au-dessus du réglage de la chaîne) et l'exemple `guestbook` ; « Statistiques » : `discord`, `github`, `mastodon`, `reddit`, `bluesky`, `youtube-channel`. Retirés (`hidden`) : `twitch-connector`, `youtube-connector`, `live-status`. Onglet ajouté `look` (« Apparence ») : `planning` (15 réglages `group: "appearance"`) et `maze-overlay` (9). Règle `tabs.reasonable` du kit : 0 ou 1 onglet ajouté, noms de 20 caractères au plus en FR+EN.
- Versions : `stream-story` 2.0.1, `twitch-raid` 2.0.1, `planning` 2.2.0, `maze-overlay` 1.1.0, `twitch-bot` 1.2.1, `partnerships` 2.0.1, `community-stats` 1.1.2, `calendar-manual` 1.0.1, `discord-announcer` 1.0.4, `game-suggestions` 1.2.1, `live-status` 1.3.1, `twitch-channel` 2.0.1, `twitch-connector` 1.0.1, `youtube-connector` 1.0.1, `discord` 1.1.3, `github`/`mastodon`/`reddit`/`bluesky` 1.1.2, `youtube-channel` 1.2.1, `guestbook` (exemple) 1.0.2.
- `twitch-raid` : le sujet `stream.partner` est retiré (`provides`, `exports`, `partners.mjs`, permission `topics`, ses 4 tests, l'exception `NOT_YET_DOCUMENTED` de `tests/repo-rules.test.mjs`, qui est maintenant vide). Vérifié par grep dans le dépôt et le catalogue : plus aucun consommateur depuis Story 2.0. Les tests « trou noir » de la lecture de la liste par le dock restent (`twitch-raid-contacts`, `twitch-raid-large`).
- Textes qui disaient « plus haut / plus bas » d'un réglage devenu un autre onglet : l'aperçu des apparences de `planning` (aide du réglage et introduction du panneau) et la dernière étape de migration de `twitch-raid` renvoient maintenant à l'onglet par son nom.

## 1.11.0

*Livraison « Connexions » et nettoyage, pour Curiosa 0.2.0 ou plus : un Connecteur Twitch et un Connecteur YouTube qui gardent vos accès à un seul endroit, « Ma Chaîne Twitch », et plus aucun réglage « ancien » à voir.*

### Nouveautés

- **Nouveau module « Connecteur Twitch ».** Il relie votre site à Twitch, une seule fois pour tout ce qui touche à Twitch : votre application Twitch et les comptes que vous connectez (votre chaîne, et le compte du bot si vous en avez un) sont gardés à un seul endroit, en sécurité, et jamais affichés. Sa page vous guide pas à pas chez Twitch, avec l'adresse à coller et un bouton « Copier », et dit en mots simples si Twitch répond bien (« trop de demandes, pause jusqu'à 11 h 00 »…).
- **« Chaîne Twitch » s'appelle maintenant « Ma Chaîne Twitch »** (version 2.0). Elle passe par le Connecteur Twitch, installé avec elle. **Rien à refaire** : à la mise à jour, votre application Twitch et vos connexions (chaîne et bot) passent toutes seules dans le Connecteur, sans rien ressaisir. L'adresse déjà enregistrée chez Twitch reste valable.
- **Nouveau module « Connecteur YouTube ».** Votre clé YouTube est rangée **à un seul endroit** pour tout le site : vous la saisissez une fois, elle n'est plus jamais affichée ni écrite dans un journal. La page du connecteur dit en une phrase où créer la clé gratuite, combien de la limite du jour de YouTube a déjà servi, et, si elle est atteinte, quand cela reprend (« La limite YouTube du jour est épuisée, reprise demain à 9 h »).
- **Le site ne tombe plus à court de la limite YouTube.** Chaque demande à YouTube est comptée ; le connecteur s'arrête avant la fin (9 000 sur 10 000 par défaut, dont 1 000 gardées pour ce que vous faites dans l'administration). Une même réponse sert 10 minutes, et si YouTube ne répond plus, le site montre les dernières données connues avec leur date.

### Améliorations

- **Plusieurs chaînes, une seule application Twitch.** Le réglage « Utiliser les identifiants d'une autre chaîne » disparaît : toutes vos chaînes passent par l'application du Connecteur. Si une chaîne utilisait une autre application, sa page vous demande de la reconnecter une fois ; l'ancien accès est ensuite retiré tout seul.
- **Twitch en pause ? Tout le site fait une pause ensemble.** Quand Twitch dit « trop de demandes », le Bot, le Raid et votre chaîne attendent tous l'heure indiquée, puis reprennent seuls.
- **Sans Connecteur Twitch**, le bouton de votre chaîne et son lien restent affichés, et la page propose d'installer ce qu'il faut.
- **« Raid Twitch » et « Bot Twitch » passent au Connecteur Twitch.** Rien à refaire : ils s'en servent tout seuls après la mise à jour.
- **Plusieurs chaînes : Raid et Bot servent bien celle que vous avez choisie.** Avant, un Raid ou un Bot réglé sur votre deuxième chaîne pouvait dire « chaîne inconnue » ; c'est corrigé. La chaîne se **choisit dans une liste** (vos « Ma Chaîne Twitch »), en mode avancé, au lieu d'être tapée ; avec une seule chaîne, il n'y a rien à choisir. Un pseudo tapé avant continue de servir, et la page vous propose de le confirmer dans la liste.
- **« Suggestions de jeux » : la clé RAWG se saisit une seule fois**, dans les Réglages du site. Le champ propre au module a disparu. S'il manque une clé, l'administration du module le dit tout en haut, avec le lien pour la saisir. Si le module gardait une clé de son côté, elle est effacée dès que le site a la sienne.
- **« Statut live Twitch » reprend tout seul vos identifiants Twitch** à la mise à jour (la chaîne dans Ma Chaîne Twitch, l'application dans le Connecteur Twitch) : plus de bouton à cliquer, plus de champs à vider. Si Ma Chaîne Twitch n'est pas disponible à ce moment-là, le module réessaie chaque heure. Sa page dit maintenant quoi régler, et où : l'application dans le Connecteur Twitch, ou la chaîne dans Ma Chaîne Twitch.
- **« Planning » ne montre plus de champ d'adresse de calendrier** : l'adresse reprise par « Agenda en ligne » n'est plus affichée nulle part.
- Quelques phrases de « Raid Twitch » (renouvellement de l'adresse du dock) sont reformulées sans parler d'« ancienne » adresse.
- **« Chaîne YouTube » : plus de clé à saisir ici.** Si vous en aviez mis une, elle est remise au connecteur à la mise à jour, puis effacée de « Chaîne YouTube » seulement quand le connecteur confirme l'avoir : rien à retaper. Sans connecteur, la page de « Chaîne YouTube » propose de l'installer en un clic ; votre clé reste gardée, masquée, en attendant, et la vidéo mise en avant continue de marcher avec le flux public.
- **« Chaîne YouTube » ne bloque plus jamais la page d'accueil** quand YouTube est lent : chaque demande a un délai, plus court encore dans une page publique.

### Pour les développeurs

- `twitch-connector` 1.0.0 (`minCore` 0.2.0, `instances: "single"`, type `integration`) : offre `twitch.api` **version 3, non `each`**, sur-ensemble de la v2 (`account`, `wantScopes`, `connectLink`, `disconnect`, `request`) + `connections`, `exchangeCode`, `adopt`, `status`, `register`, `retire`. Liste fermée élargie : `GET users` (`login` ou `id`), `GET streams` (`user_login` ou `user_id`), `GET games`, `GET channels`, `GET videos`, `GET clips`, EventSub ; compte connecté : `POST chat/messages`, `GET channels/followers`, `GET subscriptions`. Tout passe par `ctx.api.net` (seau `bucket` par application Twitch, 8 s par appel, 15 s par appel complet du service), bloc `netHealth`. Réglages `appClientId` / `appSecret` (noms distincts de l'ancien `clientSecret` de `live-status`, pour la règle « un propriétaire par secret »).
- Clé d'instance : le cœur 0.2.0 dérive la clé par défaut de l'identifiant du module, soit `twitch-connector` ; les nouvelles configurations ont donc l'adresse de retour `/m/twitch-connector/oauth/callback` (une clé `twitch` demanderait un réglage `defaultKey` du cœur, qui n'existe pas en 0.2.0).
- `twitch-channel` 2.0.0 (identifiant conservé, nom « Ma Chaîne Twitch », `minCore` 0.2.0, `dataVersion` 2) : n'offre plus `twitch.api` ; `requires: [{ service: "twitch.api", min: 3 }]` dur (le cœur 0.2.0 installe le Connecteur avant de migrer). `clientId`, `clientSecret` (secret), `useCredentialsOf` deviennent `legacySettings` ; `legacyCollections` liste les anciennes collections. Migration 2 (`handover.mjs`, rejouable) : `adopt` de l'application, des connexions et des demandes ; `ctx.legacy.clear` et suppression seulement après `ready` ; sinon état `pending` / `conflict`, nouvel essai à l'ouverture de l'administration et dans la tâche. La route `oauth/callback` relaie `code` + `state` au Connecteur (`exchangeCode`) pour les installations existantes. `oauth.mjs` et `access.mjs` retirés ; `helix.mjs` ne parle plus qu'au Connecteur. Sans Connecteur : bloc `suggestInstall` (service `twitch.api`, `min` 3).
- Tests : `twitch-connector`, `twitch-connector-contract` (Bot, Raid et Statut live d'aujourd'hui contre le vrai Connecteur), `twitch-channel-handover` (reprise, rejeu, échec sans perte, conflit, plusieurs instances, EventSub) ; `twitch-api.test.mjs` remplacé. `fakeTwitch` : en-têtes sans casse, corps de formulaire en texte, `retryAfter`, `silence`, `truncated`, `clips` ; `fakeLive.connect` écrit la connexion chez le Connecteur ; nouvelle aide `helpers/twitchConnector.mjs`.
- `twitch-raid` 1.3.0 et `twitch-bot` 1.2.0 (`minCore` 0.2.0, `dataVersion` 2) : `requires: [{ service: "twitch.api", min: 3 }, { service: "twitch.live" }]`. Le réglage `channel` devient un `choice` (`source: { kind: "providers", service: "twitch.live" }`, `fromText`, `refersTo: "channel"`, avancé, facultatif) : la valeur est l'id d'une instance de Ma Chaîne Twitch. Nouveau `channel.mjs` (même fichier dans les deux modules) : `resolveChannel` traduit le choix en pseudo (`ctx.resolveChoice`, puis `twitch.live` `channel` avec `{ provider }`), puis le Connecteur est appelé avec `account({ channel })` (sans `channel`, il ne répond que pour la première chaîne connue : c'était la cause de `channel_unknown`). Rien de choisi : la première chaîne prête, comme avant. Toutes les attentes sont bornées (3,5 s pour le choix, 2,5 s par appel).
- Migration 2 de `twitch-raid` et `twitch-bot` (`rememberTypedChannel`) : un module ne peut pas réécrire son propre réglage, et `fromText` du cœur ne compare qu'au nom et à la clé de l'instance. La migration note donc dans la collection `typedChannel` le pseudo tapé et l'instance de Ma Chaîne Twitch qui a cette chaîne (au plus 50 instances, 6 s en tout) ; le réglage n'est jamais modifié ni effacé. À l'exécution, une valeur tapée sert encore : l'instance notée, sinon le pseudo s'il est connu de Ma Chaîne Twitch ou du Connecteur (`connections`), sinon `channel_unknown` (jamais une autre chaîne en silence).
- `live-status` : `setupGap` (remplace `canTellLive`) distingue l'application manquante (lien vers le Connecteur, `/admin/modules/twitch-connector`) de la chaîne manquante (lien vers Ma Chaîne Twitch) ; nouveaux textes `needChannel`, `openConnector`.
- Tests : `twitch-connexions-e2e` (de bout en bout contre le faux Twitch : Connecteur installé vide, deux Ma Chaîne Twitch migrées, Raid et Bot sur la DEUXIÈME chaîne : migration, `GET streams` / `GET users`, autorisations, EventSub, message envoyé dans le bon chat, compte bot séparé ; cas limites de `channel.mjs`, dont le « trou noir »). `tests/srp-guard.test.mjs` : `googleapis.com` appartient au Connecteur YouTube.
- `scripts/build-index.mjs` recopie `requires[].optional` (et seulement la valeur `true`) dans `needs` de l'index : sans cela un cœur 0.2.0 traitait un besoin facultatif comme dur. Les fonctions partagées vivent dans `scripts/rules.mjs`. `build-index.mjs --check` vérifie en plus la règle `needs.optional`.
- `scripts/release-check.mjs` : règle `needs.optional` et règle `data.versionMonotonic` (un module ne baisse jamais sa `dataVersion` par rapport à l'étiquette précédente ; `dataFloor` ≤ `dataVersion`).
- `tests/legacy-labels.test.mjs` : copie du test du cœur 0.2.0 (aucun libellé visible ne dit « ancien », « legacy », « reprise automatiquement »), qui lit ce dépôt par défaut. Liste blanche temporaire, nommée et datée (2026-10-20), pour `partnerships` : à retirer avec Partenariats 2.0.
- `game-suggestions` 1.2.0, `live-status` 1.3.0, `planning` 2.1.0 : `minCore` 0.2.0, `dataVersion` montée (2, 2 et 3), anciennes clés déclarées dans `legacySettings` (`rawgApiKey`, `channel` / `clientId` / `clientSecret`, `icsUrl`), lues par `ctx.legacy.get` et effacées par `ctx.legacy.clear` seulement après reprise confirmée. `game-suggestions` n'a plus de repli `fetch` direct vers RAWG. Tests de migration : rejeu deux fois, secret jamais affiché ni journalisé.
- Nouveau module `youtube-connector` 1.0.0 (`type: "integration"`, `instances: "single"`, `minCore: "0.2.0"`) : offre `youtube.api` version 1 (contrat 11.2). Méthodes `request({ endpoint, params, priority?, timeoutMs? })` (liste fermée : `channels.list`, `playlistItems.list`, `videos.list`, 1 unité chacun ; `search.list` exclu), `channels({ ids?, handles? })` (1 à 50 par appel : nom, photo, abonnés), `adopt({ apiKey })` (jamais de valeur renvoyée, idempotent), `status()`. Tout passe par `ctx.api.net` ; la clé voyage dans l'en-tête `x-goog-api-key`, jamais dans l'adresse. Compteur d'unités du jour dans le stockage (remise à zéro à minuit `America/Los_Angeles`), budget `dailyBudget` (9 000, dont `min(1000, budget/9)` réservées à `priority: "interactive"`), refus `quota` sans réseau avant l'épuisement ou après un 403 `quotaExceeded`, pause de 10 min sur clé refusée, cache de 10 min, repli daté (`stale`, `at`), bloc `netHealth`. Aucune tâche.
- `youtube-channel` 1.2.0 (`minCore: "0.2.0"`, `dataVersion: 2`) : `apiKey` passe en `legacySettings` (secret), `requires: [{ service: "youtube.api", min: 1, optional: true }]`, migration 2 et ouverture du panneau : `adopt` puis `ctx.legacy.clear("apiKey")` seulement après `ready: true`. Sans fournisseur : bloc `suggestInstall` (service `youtube.api`). Flux RSS et contrôles « Short » par `ctx.api.net` ; `channelId` déclaré `refersTo: "external"`. Les fonctions exportées prennent maintenant `ctx` en premier argument (`listVideos(ctx, id)`, `viaFeed`, `viaApi`, `isShort`, `shortFlags`, `channelStats`).
- Tests : `youtube-connector` (faux YouTube : 403 `quotaExceeded`, 429, silence, JSON tronqué, disjoncteur, compteur d'unités, budget et réserve, clé refusée, `channels`, `adopt`, aucune fuite de la clé dans les retours, blocs, journaux et console), `youtube-channel` (migration rejouée deux fois, reprise en échec → rien d'effacé, `suggestInstall`), `hang-youtube` et `social-stat` passés sur le vrai connecteur. Aide de test `tests/helpers/fakeYoutube.mjs`.

## 1.10.0

*Changements depuis la 1.9.0. « Raid Twitch » sait maintenant servir une grande communauté : jusqu'à 2 000 chaînes, avec un bouton « au hasard » quand la liste est très longue.*

### Nouveautés

- **« Raid Twitch » pour les grandes communautés (associations, collectifs).** La liste peut contenir **jusqu'à 2 000 chaînes** (100 avant). Jusqu'à 500 chaînes, le dock montre toujours **tous les membres en direct**. Au-delà, il propose un grand bouton **« Trouver un streameur en ligne au hasard »** : un clic choisit un membre en direct, le met en évidence et **copie sa commande de raid**. « Un autre au hasard » en propose un différent. La page d'administration dit clairement dans quel cas vous êtes, et pourquoi (Twitch ne permet de vérifier que 100 chaînes à la fois).
- **Un seul dock pour toute l'association.** Une personne tient la liste sur un site ; les membres ajoutent l'adresse du dock dans OBS, sans rien installer. Le site n'interroge Twitch que lorsque quelqu'un regarde ou clique, et le nombre de demandes ne dépend pas du nombre de membres.

### Améliorations

- **Une liste de 2 000 chaînes reste agréable à gérer** : 50 chaînes par page, champ de recherche (pseudo, nom, note), nombre total affiché, retour à la même page après chaque action.
- **Importer toute une communauté d'un coup** : collez vos pseudos (un par ligne, ou séparés par des virgules ou des espaces). Un bilan dit combien ont été ajoutés, combien y étaient déjà et lesquels ne sont pas valables, sans bloquer les bons. Un texte trop long est signalé, avec l'endroit où reprendre.
- **Le dock ne se vide plus si quelques chaînes ne répondent pas** : il affiche ce qu'il a, avec le message « Certaines chaînes n'ont pas pu être vérifiées. »
- **Votre propre chaîne n'apparaît plus** dans votre dock ni dans les tirages au hasard.
- **« Nouvelle adresse » est plus clair** : il est écrit qu'elle coupe l'accès à tout le monde, membres compris.
- **Votre IA** : au-delà de 500 chaînes, l'outil « qui est en direct » donne un membre tiré au hasard plutôt que la liste. Il reste en lecture seule et n'est jamais accordé d'office.

### Pour les développeurs

- `twitch-raid` 1.2.0 (`twitch-channel` inchangé : `GET streams` garde sa forme stricte de 100 pseudos au plus). Constantes uniques dans `pure.mjs` : `MAX_PARTNERS = 2000`, `FULL_VIEW_MAX = 500`, `PACKET_SIZES = [100, 50, 20]`, `SEARCH_TRIES = 6`. Nouveaux fichiers : `streams.mjs` (appel `GET streams`, paquets, borne par appel, repli 100 → 50 → 20 sur erreur 400, taille retenue 10 minutes) et `search.mjs` (mode au hasard : tirage sans remise injectable, souvenir par instance d'une minute, une recherche en cours est rejointe, plafond de 12 recherches par minute). `live.mjs` : vue complète par paquets de 100, 3 à la fois, résultat partiel, cache de 30 s (15 s si partiel) partagé et jamais éternel.
- Nouvelle route `pick` (POST seulement, secret obligatoire). La route `live` ne fait aucune demande à Twitch au-delà de 500 chaînes. Le dock reste une seule page sans donnée : `canSearch` est recopiée dans la page comme les autres fonctions du dock.
- Administration : `pageOf`, `filterPartners`, `rowId` / `parseRowId` (la page et la recherche voyagent dans l'identifiant de ligne). Le cœur coupe les textes de formulaire à 20 000 caractères : un collage trop long ignore son dernier pseudo, peut-être coupé.
- Tests : `twitch-raid-large` (paquets, repli 400, partiel, 50 visiteurs = 1 jeu d'appels, tirage équitable et sans remise, 300 clics en une minute, plafond, « trou noir » de la vue complète et du mode au hasard, administration à 2 000 chaînes). `fakeTwitch` : `streamsMax` (400 au-delà), `streamsFail`, compteurs de demandes.

## 1.9.0

*Changements depuis la 1.8.0. Un nouveau module « Story d'annonce » fabrique la vidéo qui annonce votre prochain stream. Il faut Curiosa 0.1.22 ou plus.*

### Nouveautés

- **Nouveau module « Story d'annonce ».** Il fabrique une petite **vidéo animée** qui annonce votre prochain stream, prête à publier en **story Instagram**. Vous choisissez le stream (le prochain, un autre, ou un stream écrit à la main si vous n'avez pas d'agenda), ce que la vidéo montre (titre, jour et heure, compte à rebours « Dans 2 h 15 » / « Ce soir à 19 h 30 » / « Demain », jeu et jaquette, logo et nom de votre chaîne, votre phrase, vos co-streamers), le **style** (néon qui clignote, affiche qui glisse, compte à rebours animé, texte seul), le **format** (vertical 9:16, ou « Passeport » 4:5 presque carré) et la **durée** (5 à 15 secondes, 15 par défaut). Un aperçu animé vous montre le résultat avant de le fabriquer, avec une option pour afficher les **zones de sécurité** que cache Instagram.
- **La vidéo se fabrique dans votre navigateur, rien n'est gardé sur le site** : une barre d'avancement, un bouton « Annuler », puis le fichier se télécharge (par exemple `annonce-2026-10-22-vertical.mp4`). Vidéo muette. Chrome ou Safari récents donnent un fichier MP4 ; sinon la page le dit et vous conseille un autre navigateur.
- **Vos co-streamers** : une liste à vous (pseudo Twitch, nom et photo facultatifs), des cases pour choisir qui apparaît (6 au plus), et l'ajout d'un pseudo pour une seule vidéo. Si « Raid Twitch » est installé, un bouton **« Reprendre mes partenaires de Raid Twitch »** les ajoute avec leur photo de profil.
- **Vos modèles** : enregistrez vos réglages sous un nom (« Stream du soir néon »), chargez-les, remplacez-les ou supprimez-les, chaque fois avec une confirmation.
- **Votre IA peut préparer la vidéo pour vous** : elle remplit tout et vous donne un lien ; vous vérifiez l'aperçu et cliquez sur « Générer la vidéo ». Elle ne fabrique ni ne publie rien, et l'outil qui prépare n'est jamais accordé d'office.

### Améliorations

- **« Raid Twitch » 1.1.0 peut partager vos partenaires avec vos autres modules** (leur pseudo, leur nom et leur photo de profil Twitch, jamais vos notes ni l'adresse du dock). Rien ne change pour vous si vous n'en avez pas l'usage.
- **« Chaîne Twitch » 1.7.0 sait donner le nom affiché et la photo de profil d'une liste de chaînes** (100 au plus, en une seule demande). Rien à régler ; la mise à jour est proposée toute seule.

### Pour les développeurs

- `stream-story` 1.0.0 (`minCore` 0.1.22, instance unique, `platform: "instagram"`, aucune page publique, aucune dépendance forte) : **consomme** les sujets `planning.slot` (n'importe quel agenda ; lecture bornée `from` / `to`, plafond de 100, attente maximale 6 s) et `stream.partner` ; jaquettes par `ctx.api.rawg`. L'éditeur est une page servie par la route `studio` dans un cadre du panneau d'administration ; ses routes de données exigent un jeton signé (HMAC, 12 h) donné par le panneau dans la partie `#` de l'adresse. Relais d'images `img` : hôtes `static-cdn.jtvnw.net` et `media.rawg.io` seulement, chemin d'image connu, 3 Mo, type lu dans les premiers octets, aucune redirection, 4 téléchargements à la fois. Outils MCP : `story_models` et `story_next_streams` (lecture seule), `story_prepare` (`default: false` : écrit une préparation de 7 jours et rend un lien ; entrées vérifiées une à une).
- Fabrication dans le navigateur : `scenes.mjs` (chaque style est une fonction `draw(ctx, t)`), `mp4.mjs` (emballeur MP4 minimal écrit pour le module, essayé avec de vraies images x264 relues par `ffprobe`), `encode.mjs` (détection des capacités avant de commencer, WebCodecs H.264 à 30 images/s et environ 8 Mb/s, repli `MediaRecorder`), `pure.mjs` (formats dans une seule table `FORMATS`, dates, compte à rebours, mise en lignes, mise en page des co-streamers, couleurs). Fichiers purs, exécutables dans un `vm` vierge.
- `twitch-raid` 1.1.0 : fournit le sujet `stream.partner` (`id`, `login`, `title`, `image` seulement s'il y a une photo), photos lues par `GET users` en demandes de 20 pseudos au plus, bornées à 6 s, gardées 6 h. Permission `topics`. `twitch-channel` 1.7.0 : `GET users` (liste fermée `ALLOWED.app`) passe en forme stricte : seul `login`, 1 à 100 pseudos valables. `fakeTwitch` répond à `GET users` (`state.users`).
- Tests : `stream-story-pure`, `stream-story-scenes` (zone sûre de chaque style × format × 0 à 6 co-streamers), `stream-story-video`, `stream-story`, `hang-stream-story` (essais « trou noir »), `mp4probe` (analyseur de structure MP4) et `fakeCanvas` dans `tests/helpers`. Le sujet `stream.partner` est une exception documentée de `repo-rules.test.mjs` tant que le tableau des sujets du cœur ne le liste pas.

## 1.8.0

*Changements depuis la 1.7.1. Le Planning montre vos streams et deux nouveaux modules les fournissent ; un nouveau module « Raid Twitch » vous dit quels partenaires sont en direct. Il faut Curiosa 0.1.27 ou plus pour mettre le Planning à jour.*

### Nouveautés

- **Nouveau module « Raid Twitch ».** Vous y listez les chaînes de vos partenaires, et il vous donne un petit panneau (un « dock ») à ajouter à OBS, qui montre **uniquement ceux qui sont en direct en ce moment** : leur jeu, leur titre, leurs spectateurs et depuis combien de temps ils streament. Un clic sur un partenaire **copie la commande de raid** (`/raid pseudo`), prête à coller dans votre chat : c'est vous qui la lancez. Un bouton « Au hasard » en choisit un pour vous. Le panneau se met à jour tout seul, se lit bien même très étroit, et ne s'ouvre qu'avec son adresse secrète (que vous pouvez remplacer d'un clic si elle a été partagée par erreur). Il faut Curiosa 0.1.22 ou plus ; « Chaîne Twitch » s'installe avec lui.
- **« Agenda en ligne » : votre Google Agenda alimente le site.** Collez l'adresse secrète de votre agenda une seule fois, puis écrivez vos streams dans Google Agenda comme d'habitude. Un guide pas à pas et un bouton « Tester l'adresse » sont dans la page du module.
- **« Streams saisis à la main » : pas d'agenda en ligne ? Pas de problème.** Un petit formulaire pour écrire vos streams (jour, heure, jeux, « chaque semaine », semaines à sauter) directement dans l'administration.
- **Vous pouvez avoir un seul de ces modules, ou les deux.** Leurs streams s'ajoutent sur le planning, et un stream écrit deux fois n'est montré qu'une fois.

### Améliorations

- **Si vous aviez déjà le Planning, vous n'avez rien à faire.** En se mettant à jour, il reprend l'adresse de votre agenda dans « Agenda en ligne » (installé pour vous) : la page du planning, les blocs d'accueil et le bot du chat montrent exactement les mêmes streams.
- **Sans agenda, le Planning n'affiche plus d'erreur.** Vos visiteurs voient « Pas de stream planifié », et l'administration vous dit quoi installer.
- **Le bot Twitch répond à « !planning » avec un seul de ces modules.** Le Planning n'est plus nécessaire. Un stream annulé n'est jamais annoncé.
- **Les heures suivent par défaut le fuseau de votre agenda.** Le réglage « Fuseau horaire d'affichage » du Planning est facultatif.
- **Un agenda qui ne répond plus ne ralentit jamais votre site.** La lecture s'arrête au bout de quelques secondes et le site garde la dernière copie reçue.
- **Chaîne Twitch 1.6.0 peut dire qui est en direct parmi une liste de chaînes.** C'est ce qui permet à « Raid Twitch » de savoir qui est en ligne, en une seule demande à Twitch (jusqu'à 100 chaînes). Rien à régler et pas besoin de connecter votre compte. Le module est proposé en mise à jour automatiquement.
- **Chaîne Twitch ne peut plus rester en attente d'un Twitch qui ne répond pas quand un autre module l'interroge** (le Bot Twitch, par exemple) : la demande est abandonnée au bout de quelques secondes et le module appelant en est informé.

### Pour les développeurs

- `calendar-ical` 1.0.0 et `calendar-manual` 1.0.0 fournissent le sujet `planning.slot` : `id`, `title`, `start`, `end`, `allDay`, `day`, `games`, `text`, `status`, `timezone` (contrat dans le README de `calendar-ical`). Aucun service, aucune dépendance. Le lecteur d'iCal quitte le Planning (`ical.mjs`), avec un téléchargement borné d'un seul tenant (`fetch.mjs`, `timing.totalMs`).
- `planning` 2.0.0 (`minCore` 0.1.27) ne fournit plus `planning.slot` : il le consomme. `slots.mjs` met les créneaux au format des apparences (fonctions pures) ; la lecture est bornée (`timing.collectMs`). Les jeux viennent de l'agenda (`games`), plus d'une description.
- Migration 1 → 2 (`dataVersion` 2, **temporaire, à retirer en 0.3.0**) : `seeds` désigne `calendar-ical`, le lien est un sujet (le cœur doit accepter `seeds` avec `consumes`, 0.1.27). Elle sème une instance avec `{ url, timezone }` puis efface `icsUrl`, déclaré en réglage avancé le temps de la reprise.
- `twitch-bot` 1.1.1 : `!planning` lit `planning.slot` sans exiger le Planning, ignore les streams annulés, lecture bornée (`timing.collectMs`). Tests : `tests/hang-calendar.test.mjs` (serveur « trou noir »), `planning-slots.test.mjs`, `planning-migration.test.mjs`, `calendar-*.test.mjs`.
- `twitch-channel` 1.6.0 : le service `twitch.api` passe en **version 2** (`offers[].version`). La liste fermée `ALLOWED.app` gagne `GET streams`, avec une forme stricte (`access.mjs`) : seuls `user_login` (1 à 100 pseudos, des textes qui passent `LOGIN`) et `first` (1 à 100) sont permis, jamais `after`, `game_id` ni `user_id`, et jamais avec le jeton d'utilisateur ; les autres appels gardent leur plafond de 20 valeurs par paramètre. `request()` borne désormais l'ensemble de l'appel (jeton compris) à `timing.sharedMs` (`helix.within`) et rend `network` au-delà. `fakeTwitch` sait répondre à `GET streams` (`state.streams`).
- `twitch-raid` 1.0.0 (`minCore` 0.1.22) : `requires: [{ service: "twitch.api", min: 2 }]` (une Chaîne Twitch d'avant la 1.6.0 est refusée avec le message du cœur « mettez le module à jour »). Une instance unique. Le dock est une page complète servie par la route `dock` (`/m/<clé>/dock?k=<secret>`), qui lit la route `live` ; secret de 192 bits gardé dans le stockage de l'instance, comparé à temps constant (empreintes SHA-256), régénérable ; page avec politique de sécurité à `nonce`, sans aucune donnée dans le HTML. `live.mjs` : un appel groupé par actualisation, gardé 30 s (`timing.okMs`), 15 s après une erreur, partagé par `share()` (expire à `timing.callMs`, 8 s), dernière liste connue (10 min) jointe aux erreurs. `pure.mjs` : les fonctions `raidCommand`, `sortPartners`, `pickRandom(items, rng, avoid)` et `durationText` sont recopiées telles quelles dans la page (`toString`) et testées avec un générateur injectable. Un outil MCP en lecture seule, non accordé d'office : `raid_partners_live`.
- Tests : `twitch-raid.test.mjs` (dont les essais « trou noir » du service Twitch, de `account` et de la page d'administration), `hang-twitch.test.mjs` (GET streams), `twitch-api.test.mjs` (forme stricte de `GET streams`). `platform.test.mjs` connaît `twitch-raid`.


## 1.7.1

*Changements depuis la 1.7.0. Aucune nouveauté : cette version corrige un blocage possible de la page d'accueil.*

### Améliorations

- **Chaîne Twitch et Chaîne YouTube ne peuvent plus bloquer votre page d'accueil si Twitch ou YouTube cessent de répondre.** Avant, quand l'un des deux ne répondait plus du tout, une demande restée en attente pouvait faire patienter toutes les suivantes : la page d'accueil n'affichait plus rien (erreur 504) jusqu'au redémarrage du site. Maintenant, chaque attente a une limite : passé quelques secondes, le module abandonne, affiche ce qu'il sait déjà (ou rien) et réessaie plus tard, tout seul.
- **Chaîne YouTube : la bannière de la dernière vidéo s'affiche plus vite.** Savoir si une vidéo est un Short demandait un appel à YouTube par vidéo, l'un après l'autre. Ils se font maintenant plusieurs à la fois, avec une limite de temps pour l'ensemble, et la réponse est gardée 10 minutes. Ce que vos visiteurs voient ne change pas.
- **Bluesky, Mastodon, GitHub, Discord et Reddit : même protection.** Si l'un de ces réseaux ne répond plus, vos chiffres de communauté s'affichent en erreur au lieu de rester bloqués.
- **Statistiques de la communauté et Planning : même protection.** Un réseau qui ne répond pas ne bloque plus la mise à jour des chiffres ni l'affichage du calendrier.

### Pour les développeurs

- `twitch-channel` 1.5.1 : `helix.mjs` partage ses travaux en cours (jeton, état du direct, renouvellement, statistiques, vidéos, clips) par `share()`, qui retire l'entrée de `state.inflight` à l'expiration (`timing.sharedMs`, 15 s ; 45 s pour les vidéos) et pas seulement à la fin ; le résultat d'un travail resté en arrière-plan n'est jamais écrit. `oauth.mjs` exporte `timing` et `request()` : signal d'abandon (`requestMs`, 5 s) ET borne dure de 20 % en plus, lecture du corps comprise ; tous les appels de `helix.mjs` et d'`oauth.mjs` passent par elle. L'enregistreur de directs ne reste plus « busy » à cause d'un Twitch muet.
- `youtube-channel` 1.1.2 : mêmes `timing`, `get` et `share` ; `isShort` garde sa réponse par vidéo (10 min, « inconnu » 1 min) ; `shortFlags()` contrôle les vidéos en parallèle (4 à la fois) sous une borne globale (`timing.shortsMs`, 5 s) ; `longVideos` et `featured` s'en servent ; `statsPending` est borné.
- `bluesky`, `discord` 1.1.2, `github`, `mastodon`, `reddit` 1.1.1 : `lookup()` borne sa promesse partagée (`timing.sharedMs`) et retire l'entrée à l'expiration.
- `community-stats` 1.1.1 : `collectNow` borne la collecte (`limits.collectMs`, 60 s) pour que le verrou `running` se libère. `planning` 1.3.2 : `fetchIcs` a une borne globale (`icsTiming.totalMs`, 10 s) redirections comprises.
- Tests `tests/hang-*.test.mjs` : un `fetch` « trou noir » (qui ne se termine jamais, signal d'abandon ignoré), des délais raccourcis et l'horloge simulée ; chacun échoue sans le correctif.

## 1.7.0

*Changements depuis la 1.6.0.*

### Nouveautés

- **Bot Twitch : la commande d'un partenaire se règle dans sa fiche.** Ouvrez la fiche du sponsor : une section « Commande de chat pour ce partenaire » propose la case « Activer la commande dans le chat », le nom de la commande (celui de sa page, que vous pouvez changer), le texte déjà rempli et un aperçu. Elle s'enregistre sans quitter la fiche. Il faut Curiosa 0.1.24 ou plus.
- **Bot Twitch : la page du bot garde le résumé.** Chaque partenaire y apparaît avec sa commande et son état (active, désactivée, en pause), et « Modifier » ouvre sa fiche directement sur cette section. Une commande dont la fiche n'est plus publiée est dite « en pause » avec ce qui va se passer.
- **Bot Twitch : on ne remonte plus en haut de la page à chaque clic.** Activer une commande, créer la vôtre, couper les réponses, vider le journal : le message s'affiche à côté du bouton et vous restez où vous étiez. « Modifier » descend jusqu'au formulaire.
- **Bot Twitch : un lien vers le module du réseau.** Quand vous modifiez la commande d'un réseau, un lien vous mène aux réglages de ce réseau pour changer son adresse.

### Pour les développeurs

- `twitch-bot` 1.1.0 (`minCore` 0.1.24) : première utilisation du point d'extension `entryPanels` du cœur. `module.json` déclare la section (`for: { topic: "sponsor.card" }`), `entry.mjs` la fournit (`render` + action `save`), la donnée reste dans `botConfig` sous l'identifiant de la fiche. Sponsors n'a pas changé et ne connaît pas le bot.
- Un cœur plus ancien refuse la mise à jour (`minCore`) et garde le bot 1.0.0 avec son formulaire sur la page du bot : pas de code de repli à maintenir. La fonction ne s'active que si Sponsors ET le bot sont installés.
- Le formulaire de partenaire est retiré de la page du bot (`?edit=partner:…` renvoie vers la fiche). Les actions de la page ne redirigent plus (sauf supprimer et rétablir le texte) ; les liens « Modifier » portent l'ancre `#edit`.
- `sources.networks` lit `adminPath` dans `ctx.api.instances.list()` (cœur 0.1.24) pour lier vers le module du réseau.

## 1.6.0

*Changements depuis la 1.5.1.*

### Nouveautés

- **Nouveau : le Bot Twitch.** Votre site répond aux commandes tapées dans votre chat Twitch : `!planning`, `!jeu`, `!titre`, `!followers` et `!uptime` sont prêtes, et vous créez les vôtres (nom, réponse, autres noms, qui peut s'en servir, attente entre deux réponses). Les réponses peuvent contenir le jeu, le titre, la durée du direct, le nombre de followers, le prochain stream ou le pseudo de la personne. Il faut Curiosa 0.1.22 ou plus ; Chaîne Twitch s'installe avec lui.
- **Des commandes pour vos partenaires et vos réseaux.** Si Sponsors est installé, chaque partenaire peut avoir sa commande (`!tesla` donne l'adresse de sa page). Si vous avez installé des modules de réseaux (YouTube, TikTok, Instagram, Discord, X…), chacun peut avoir la sienne (`!youtube`, `!tiktok`…), et `!reseaux` donne tous les liens d'un coup. Sans ces modules, rien ne change et la page du bot l'explique.
- **Un arrêt d'urgence et un journal.** Un gros bouton en haut de la page coupe toutes les réponses tout de suite ; un court journal dit, pour chaque commande, si le bot a répondu ou pourquoi il s'est tu. Par défaut le bot ne répond que pendant vos directs, ne répond jamais à lui-même ni aux autres bots, et se retient s'il y a trop de messages d'un coup.
- **Votre IA peut lister, créer et modifier des commandes** (rien n'est accordé d'office, rien ne se supprime).
- **Chaîne Twitch 1.5.0 : elle prépare le terrain pour le bot.** Elle peut demander à Twitch l'autorisation de lire et d'écrire dans votre chat (un bouton, une seule fois) et parler à Twitch à la place d'autres modules sans jamais leur montrer vos accès. Rien ne change pour vous si vous n'installez pas le bot.
- **Une vérification automatique de chaque module.** Tous les modules (et les deux exemples) passent maintenant une même série de contrôles : fichier de description, langues, réglages, sécurité, vie privée, textes en mots simples. Un défaut est repéré avant que vous ne le voyiez. Les défauts trouvés à la mise en place sont tous corrigés ci-dessous.

### Améliorations

- **Livre d'or : la vie privée est annoncée.** La page de confidentialité de votre site dit maintenant que les noms et messages des visiteurs sont enregistrés, et comment les faire retirer. Les champs « Image de bannière » et « Code d'invitation », qui sont facultatifs, ne sont plus comptés « à remplir ». Il faut Curiosa 0.1.22 ou plus.
- **Suggestions de jeux : la vie privée est annoncée.** Votre page de confidentialité explique ce que les visiteurs laissent quand ils proposent un jeu ou votent (nom ou pseudo, note, un petit cookie pour les votes).
- **Bannière d'annonce : le lien est vraiment facultatif**, et sa description est plus claire. Il faut Curiosa 0.1.22 ou plus.
- **Contacts et Partenariats : votre IA n'écrit plus sans votre accord.** Créer ou compléter un contact, créer ou modifier un partenaire, tenir son journal, lier ou détacher un contact : ces outils ne sont plus donnés d'office à votre IA, vous les accordez vous-même dans son accès. La lecture reste possible. Si votre IA les utilisait, recochez-les.
- **Overlay alertes : des mots plus simples.** La description n'emploie plus de terme technique, et le réglage « Jeton d'envoi » est rangé dans les réglages avancés.
- **Annonces Discord : une aide plus claire** pour l'adresse du lien Discord, sans terme technique.

### Pour les développeurs

- `npm test` lance la suite de conformité du cœur (dossier `testsupport/`, Curiosa 0.1.23) sur chaque dossier de `modules/` et `examples/` : une exigence = un test nommé. Aucun défaut connu n'est toléré (le tableau `KNOWN` de `tests/conformance.test.mjs` est vide). Un nouveau module est contrôlé sans rien écrire.
- Tests retirés car la suite les couvre : `optional-settings`, et des contrôles de `repo-rules`, `srp-guard` et des tests de modules (manifeste valide, langues, réglages, correspondance code/manifeste).
- Le test du Planning « carte prochain stream » ne dépend plus de l'heure.

## 1.5.1

*Changements depuis la 1.5.0.*

- **Les champs facultatifs ne sont plus marqués « à remplir ».** Dans Discord, les annonces Discord, le statut du live, Planning, le formulaire de contact, la Chaîne Twitch et la Chaîne YouTube, un réglage qui dit « facultatif » le reste vraiment : le laisser vide ne met plus l'extension « À configurer ». Il faut Curiosa 0.1.22 ou plus.

## 1.5.0

*Changements depuis la 1.4.0.*

- **Le site mesure maintenant vos directs Twitch et les vues de vos vidéos.** Il note les spectateurs moyens, le pic, les heures de live et regardées et les followers gagnés par jeu, à partir de l'activation du suivi (déjà active si « Suivre mes statistiques » était coché). Il faut Curiosa 0.1.17 ou plus.
- **Votre IA comprend mieux les chiffres de vos réseaux.** Quand il n'y a encore rien à lire, elle sait maintenant pourquoi et quoi faire. L'outil de saisie à la main change de nom (stats_set_manual) : recochez-le dans votre accès si vous l'utilisiez.
- **Un guide pour créer votre clé YouTube.** Le module Chaîne YouTube explique pas à pas, en haut de sa page, comment obtenir la clé gratuite dont il a besoin pour suivre vos abonnés, avec le lien vers la console Google et les pistes si la clé est refusée.

## 1.4.0

*Changements depuis la 1.3.3.*

- **Le site peut maintenant tenir à jour les chiffres de vos réseaux.** Vos abonnés, publications et vues sont notés régulièrement, avec leur évolution, pour vous et pour votre IA ; rien n'est montré sur votre site sans votre accord. Nouveau : Statistiques de la communauté ; il faut Curiosa 0.1.16 ou plus.
- **Vos réseaux peuvent maintenant partager le nombre de leurs abonnés.** YouTube, Twitch, Bluesky, Mastodon, GitHub, Discord et Reddit s'en occupent chacun, avec une case « Suivre mes statistiques ». Pour Twitch, un bouton « Connecter ma chaîne » suffit.

## 1.3.3

*Changements depuis la 1.3.2.*

- **Statut live annonce maintenant toutes vos chaînes Twitch, pas une seule.** Si plusieurs sont en direct, vous les voyez toutes, avec un petit choix pour passer de l'une à l'autre dans le lecteur. Mettez à jour Chaîne Twitch avec Statut live ; il faut Curiosa 0.1.14 ou plus.

## 1.3.2

*Changements depuis la 1.3.1.*

- **Le Catalogue propose maintenant tous les modules.** Blog, liens, pages, codes promo et les autres y figurent, au même titre que les autres. Il sait aussi quels modules ont besoin d'un autre, pour l'installer avec lui.

## 1.3.1

*Changements depuis la 1.3.0.*

- **Statut live et Chaîne Twitch partagent maintenant les mêmes identifiants.** Vous ne les saisissez qu'une fois, dans la Chaîne Twitch ; si vous les aviez déjà dans Statut live, un bouton les y reprend sans rien perdre. Sans identifiants, le lecteur n'apparaît plus (plus de panneau blanc « hors ligne »). Mettez à jour les deux ensemble.
- **Planning : choisissez l'apparence.** Liste classique, liste en alternance comme sur l'ancien site, semaine en grille, timeline, affiches, ou « à la une » : un aperçu de chaque choix est montré dans l'admin. Rien ne change tant que vous ne choisissez pas (module 1.3.0).

## 1.3.0

*Changements depuis la 1.2.1.*

- **Un seul carnet de contacts.** Chaque personne n'existe plus qu'une fois, dans le module Contacts ; les partenariats ne font que s'y référer. Les assistants savent désormais dans quel module écrire (mises à jour 1.1.0 de Contacts et de Partenariats).
- **Les contacts d'un partenaire sont de retour sur sa fiche.** On y retrouve leur nom, leur fonction et leur e-mail, on en ajoute ou on en retire, sans jamais effacer la personne du carnet.
- **Un bouton pour fusionner vos contacts existants.** Il montre d'abord ce qui serait fait, ne touche à rien sans votre accord, garde vos anciens contacts en copie et peut être annulé.

## 1.2.1

*Changements depuis la 1.2.0.*

- **Labyrinthe : le marcheur ne s'arrête plus.** Il pouvait se figer pour de bon après quelques instants, surtout avec un tracé dessiné à la main. Il continue sa promenade et se remet tout seul en route si quelque chose le bloque (module 1.0.2).
- **Overlay sponsors : plus de texte coupé.** Le titre et la légende du QR code s'affichent en entier (sur deux lignes si besoin), et le bandeau se réduit tout seul pour rester visible dans une petite source navigateur d'OBS. Mise à jour 1.0.1.

## 1.2.0

*Changements depuis la 1.1.0.*

- **Planning : les jaquettes des jeux sont de retour.** Pour chaque jeu écrit dans la description d'un événement (ligne « Jeu : … »), l'image du jeu s'affiche sur la page du planning, sur l'accueil, dans l'admin et sur l'image à partager. La clé RAWG se saisit une seule fois, dans Réglages du site ; sans elle, seul le nom du jeu s'affiche, et l'admin vous le dit.
- **Planning : le « prochain stream » de l'accueil devient une vraie carte.** Jaquette du jeu, jour et heure bien lisibles, « dans 3 h » ou « demain », bouton vers votre chaîne ; sans jeu (soirée caritative…), le logo de votre site sur fond mauve Twitch ; et un joli message quand rien n'est prévu.
- **Planning : un tutoriel et un fichier pour votre IA.** Dans la page du module, « Comment remplir mon agenda Google ? » explique où écrire le titre, le jeu et l'heure. « Télécharger le skill pour mon IA » donne un fichier à confier à votre assistant pour qu'il remplisse l'agenda correctement.
- **Statut live Twitch : le lecteur n'apparaît plus quand vous êtes hors ligne.** Avec vos identifiants Twitch, il ne s'affiche qu'en direct, plus de grand panneau blanc « hors ligne » (réglage « Quand afficher le lecteur » pour le garder toujours). Mise à jour 1.0.2.
- **Planning : l'image du panneau Twitch reprend l'allure de l'ancienne.** Une ligne par jour, deux streams au plus, avec les jaquettes à côté de l'heure et du titre. Elle se trouve à l'adresse `/m/<nom du module>/image` ; `?week=1` donne la semaine suivante.
- **Suggestions de jeux : les jaquettes manquantes sont retrouvées toutes seules.** Les suggestions arrivées sans image (reprises de l'ancien site, restaurées d'une sauvegarde, ou ajoutées pendant une panne de RAWG) sont cherchées petit à petit, sans jamais ralentir le site ni harceler RAWG. Dès qu'une clé est saisie ou corrigée, la recherche reprend.
- **Suggestions de jeux : un bouton « Rechercher les jaquettes manquantes ».** Il lance la recherche tout de suite et dit en clair ce qui s'est passé : combien de jaquettes trouvées, combien sans résultat, ou si la clé est absente, refusée ou si RAWG ne répond pas.
- **Une seule clé RAWG pour tout le site.** Les modules utilisent la clé des Réglages du site (il faut une version de Curiosa qui la propose). Sur une version plus ancienne, les suggestions de jeux gardent leur ancien champ de clé.
- **Les réseaux sont rangés par plateforme.** Les modules Twitch, Discord, YouTube et les réseaux sociaux se déclarent comme appartenant à leur plateforme, pour que l'administration puisse bientôt les regrouper au même endroit. Ils proposent une mise à jour (1.0.1) sans autre changement pour vous.
- **Labyrinthe : les boutons du tracé ne détruisent plus rien.** « Générer un nouveau tracé » et « Supprimer le tracé » préparent seulement le changement dans l'éditeur : rien n'est modifié tant que vous n'avez pas enregistré, et « Annuler les modifications » revient en arrière. Il faut Curiosa 0.1.10.

## 1.1.0

*Changements depuis la 1.0.0.*

- **Un module par réseau social.** Instagram, TikTok, X, Facebook, Discord, GitHub, Bluesky, Mastodon, Threads, Kick, Spotify, Reddit, Patreon, Ko-fi, Snapchat, Pinterest, Telegram, Steam, SoundCloud et Bandcamp. Vous indiquez votre identifiant ou l'adresse de votre profil, et l'icône apparaît dans l'en-tête du site.
- **Plusieurs comptes du même réseau.** Vous pouvez ajouter le même module plusieurs fois : votre chaîne Twitch et celle d'un ami, par exemple. Les modules Twitch et YouTube en profitent aussi.
- **Twitch et YouTube affichent leur bouton.** Ils s'ajoutent aux réseaux de l'en-tête, sans les saisir une deuxième fois.
- **Bandeau d'accueil plus simple.** Le titre et l'introduction sont déjà remplis avec ceux du site. Le bouton et la vidéo de fond s'ajoutent seulement si vous en voulez.
- **« Réseaux sociaux » devient « Liste de liens ».** Ce module sert pour vos sites et vos projets ; les réseaux ont maintenant les leurs.

## 1.0.0

*Première version du dépôt de modules, séparé du cœur de Curiosa.*

- **Tous les modules au même endroit.** Blog, réseaux sociaux, codes promo, pages, formulaire de contact, sponsors, planning, chaînes Twitch et YouTube… 21 modules et 2 exemples, installables depuis le Catalogue.
- **Une version figée pour chaque module.** Le Catalogue installe exactement la version relue, jamais un travail en cours.
- **Modules suggérés au départ.** Blog, réseaux sociaux et pages sont proposés lors de la première installation, et peuvent être passés sans risque.
