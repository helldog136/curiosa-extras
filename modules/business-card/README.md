# Business cards

Each person of the team designs a business card in the colours and fonts of the site, then downloads it as a PDF for the printer (91 x 61 mm with a 3 mm bleed, the trimmed card is 85 x 55 mm) or as a PNG at 600 dpi. A card can then be **published** on a page of the site, `/card/<address>`, where anybody can download it.

**A card is private until its owner publishes it.** `/card` and `/card/<anything that is not a published card>` answer the 404 of the site. The studio, `/card/studio`, shows nothing without a key made from the administration.

## How it works

1. In the administration, **Create my card** (a name) or **Open the studio** on a card. Both go through a one-time link that is valid for a minute; the page then shows **Open the studio (valid for 30 minutes)**.
2. The studio draws the card in your browser, with the colours and fonts the site already shows (`--v-*`, `--v-font`, `--sk-font-heading`), the site logo and the QR code of the site address. At the start you only see the sentence (filled with the tagline of the site), **Download the card** and **Save**. Eight folded groups hold the rest: identity, layout (4), colours, text, logo, background, QR code, printing (front only or front and back, bleed, PDF or PNG).
3. **Download** makes the file in the browser. The PDF is built from the very pixels of the PNG. **Save** sends the pictures and the recipe to the server, which keeps them as a **draft**.

## What is kept, and how it is limited

| What | Where | Limit |
|---|---|---|
| The recipe of a card (texts, choices, owner, address) | collection `cards`, one row per card | strict schema (unknown keys refused), texts of 80 characters, 4096 bytes a row |
| The pictures (front, back) | collection `images`, apart from the card, one row named by the address of the card: `{ cardId, draft, published, bytes }` | a PNG of 1.5 MB at most, **300 MB for the whole site** (one counter, moved atomically: it is the one that counts). The counter counts the bytes of the PNG files; the rows keep them as base64 text, a third larger, so the 300 MB are about 400 MB on disk |
| Cards | | 20 per person, 300 per site |
| Studio keys | collection `tokens`, only the SHA-256 hash of a key | 128 random bits, 30 minutes, one card, 10 saves and 20 pictures |

A save writes the **draft** only. The `published` part of the pictures is written by one place only: the publication actions of the administration.

## Publishing

In **My cards**, the **Published** switch publishes the card (on) or takes it off the site (off). **Preview and publication** shows the draft picture, says what becomes public, and has the one button **Publish the card** (**Replace the public card** when the drawing is newer than the public one).

- **What becomes public**: the front picture exactly as the owner sees it in the preview, the name, role and sentence the card had at that moment (the alternative text of the picture is built on the server from them), and the address and logo of the site, which are public already. Never an e-mail address, a phone number, or anything taken from the account. **The server checks the format of the picture, not what is drawn**: the owner publishes explicitly (a card starts private), the Administration sees every card with its public picture and can unpublish it, and each publication is written to the activity log (`card.publish`, `card.unpublish`) with the address of the card and nothing of what is on it.
- **Who**: only the owner (`cards.create`, the card read again on the server) publishes. `cards.all` can unpublish and delete any card, never publish in somebody's place; on other people's cards the switch is drawn only while a card is public, to turn it off.
- **A save never changes the public picture.** Publishing copies the draft front into `published` after checking it again (same PNG check as a save); republishing replaces it. There is one public picture per card, never a list.
- **Unpublishing, deleting the card, or deleting the account** erases the public picture and gives its bytes back to the counter. Unpublishing makes two writes, the flag first and the picture second, so nothing is served between them; deleting the card or the account removes the rows (the daily task finishes what a crash left). Copies may stay up to 5 minutes at visitors' browsers (`Cache-Control: public, max-age=300`, never `immutable`); the confirmation says so.
- **If a crash happens between the two writes** (the flag on the card, the picture in the row of pictures), nothing is served unless both agree, and the daily clean-up erases a public picture whose card is not published.

## The public card

`/card/<address>` (the address is the readable part and 6 random signs made when the card was created, for example `camille-k3x9q2`; the signs come from 32 letters and digits without the ambiguous ones, no `l`, `o`, `0`, `1`, so there are 32^6 = 1,073,741,824 (about a billion) endings for one name, drawn from the system's random source; there is no public list of cards): the published picture, **Download the image** (the PNG itself, `carte-<address>.png`, a plain link with the `download` attribute) and **Download as PDF**. The PDF is **made in the visitor's browser**, from the same PNG, by `scripts/pdf.js` (`CardPdf.pdfFromPngs`, the function the studio uses too): MediaBox 91 x 61 mm, TrimBox 85 x 55, BleedBox 91 x 61. A test checks that the pixels of the stored PNG are the pixels of the image inside that PDF, and that the PDF of the visitor and the PDF of the author are the same bytes. The server draws and builds nothing. The page has `robots: noindex` and loads two scripts (`pdf.js`, `public.js`), each under 32 KB.

The picture is served by `GET /m/<key>/file/<address>` (`image/png`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=300`).

### One 404, and a limit

- One function (`notFound()` in `lib/public.mjs`) answers a badly formed address, an unknown one, a card that is not published and a card whose owner no longer exists: same status, same body, same headers (tested). The work before the answer is the same in the four cases: the card is read, then the owner, then the pictures.
- **The limit lives on the picture route only.** The core gives a page of the site no request, so the page cannot count visitors: `/card/<address>` answers the same 404 without a limit. The picture route counts the unknown addresses of a visitor (`ctx.api.visitor.fingerprint`) with the limiter of the core: 30 unknown addresses, then a neutral `429` with `Retry-After` (the first tier of the core: one hour), the same for every kind of unknown address. An address that exists is never refused and never counted. It is done with six keys of 5 failures each, because the core's limiter blocks a key after 5; the core's tiers rise afterwards (3, 5, 8 hours). There is no global counter (it would only hide ordinary typos: valid cards are never blocked anyway). Guessing an address needs its readable part first, then 30 bits.
- A route that does not reach the module (a last segment with a dot, for example) gets the 404 of the core.

## The server checks what it receives

- A picture is accepted only if it is a PNG with exactly 2150 x 1441 px (with bleed) or 2008 x 1299 px (without), 8 bits, and only the chunks `IHDR`, `IDAT`, `pHYs` and `IEND` (text, profile or metadata chunks are refused), with a good CRC on every chunk. **The server checks the format, not what is drawn**: a person who may create cards can draw anything. That is one reason nothing is public yet.
- The length of a request is read **before** its body; a body that is too large, or whose length is missing, is never read.
- Every call of the studio checks again: the key exists, has not expired and has not done its share; the person is still an account of the site (topic `core.user`); the card still exists and belongs to that person; and it is the card the key was made for. Anything wrong gets the same answer (403, same body). Wrong keys are counted per visitor with the limiter of the core (5 in a row, then a block of one hour, then longer).
- The key travels in the address **fragment** (`#t=…`), which the browser never sends to the server, is removed from the address bar when the studio starts, and is kept in memory only. It is never written to a journal, a message or a URL.

## Rights

- `cards.create`: create, open the studio for, change and delete **your own** cards. On by default for Administration and Editor (an editor still needs access to the module page, `business-card:open`, which the site owner grants to a role in one click).
- `cards.all`: see every card (with an Owner column and the preview) and delete any of them. Changing a card stays reserved to its owner. On by default for Administration.

Every action reads the card again and checks the person on the server; hiding a button is never the protection.

### Who is asking (read this before releasing)

The core tells a module what a person may do (`ctx.can`) and, since 0.66.0, who looks at the administration: `ctx.viewer` (`{ id, name }`, never an e-mail). Every card belongs to the person who created it; the only place that reads it is `lib/access.mjs`, `viewerOf`. Without an identified person (`viewer` is null) every action is refused and nothing is listed, whatever the rights.

## Daily clean-up

A task removes expired keys and tickets, the cards (and pictures, public ones included) whose owner is no longer an account of the site, erases a public picture whose card is not published, and puts the counters back in line with what is stored (computed from the pictures themselves). It does nothing about owners when the core answers an empty account list (a core without the topic: "unknown", never "nobody").

- A row of pictures weighs up to 4 MB, so it is **never listed**: the studio, the preview and a deletion read it by its name. The store removes a named row only through an internal id a module cannot know, so deleting a card erases its pictures at once and leaves a row of about 50 bytes (`{ cardId, gone: true }`); the clean-up removes it, together with any row of pictures that belongs to no card (left by a crash).
- The clean-up reads the pictures 10 rows at a time (the only place that reads them all), and lists the cards after the pictures, so a card made meanwhile is never taken for a missing one.
- The core gives the module 200 accounts at most and does not page that topic. On a site of 200 people or more the module cannot tell a deleted account from a missing one: it removes nothing, the studio key of a deleted account works until it ends (30 minutes), and **a public card of a deleted account stays public until somebody unpublishes it**.
- One visitor who sends 5 wrong keys is slowed down for an hour, and so is everybody behind the same fingerprint (a shared network). This is chosen: there is no global counter that anyone could use to lock the authors out.

## Limits

- The fonts are the ones of the skin of the site. If one cannot be loaded, the studio says which one was replaced; the file uses the system font for it.
- The text colour is corrected to black or white when it does not reach a 4.5:1 contrast on the background, and the studio says so.
- The core does not let a module choose the response headers of a page: the studio page asks the browser for no referrer with a meta tag and for no indexing with `robots: "noindex"`. The routes of the module send `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` themselves.
- The preview of a card in the administration is a `data:` picture built from the draft; it never goes through a public address.
