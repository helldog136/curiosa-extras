# Business cards

Each person of the team designs a business card in the colours and fonts of the site, then downloads it as a PDF for the printer (91 x 61 mm with a 3 mm bleed, the trimmed card is 85 x 55 mm) or as a PNG at 600 dpi.

**This first version publishes nothing.** There is no public address for a card: `/card` and `/card/<anything>` answer 404. The only page the module adds to the site is the studio, `/card/studio`, and it shows nothing without a key made from the administration.

## How it works

1. In the administration, **Create my card** (a name) or **Open the studio** on a card. Both go through a one-time link that is valid for a minute; the page then shows **Open the studio (valid for 30 minutes)**.
2. The studio draws the card in your browser, with the colours and fonts the site already shows (`--v-*`, `--v-font`, `--sk-font-heading`), the site logo and the QR code of the site address. At the start you only see the sentence (filled with the tagline of the site), **Download the card** and **Save**. Eight folded groups hold the rest: identity, layout (4), colours, text, logo, background, QR code, printing (front only or front and back, bleed, PDF or PNG).
3. **Download** makes the file in the browser. The PDF is built from the very pixels of the PNG. **Save** sends the pictures and the recipe to the server, which keeps them as a **draft**.

## What is kept, and how it is limited

| What | Where | Limit |
|---|---|---|
| The recipe of a card (texts, choices, owner, address) | collection `cards`, one row per card | strict schema (unknown keys refused), texts of 80 characters, 4096 bytes a row |
| The pictures (front, back) | collection `images`, apart from the card: `{ cardId, draft, published, bytes }` | a PNG of 1.5 MB at most, **300 MB for the whole site** (one counter, moved atomically: it is the one that counts) |
| Cards | | 20 per person, 300 per site |
| Studio keys | collection `tokens`, only the SHA-256 hash of a key | 128 random bits, 30 minutes, one card, 10 saves and 20 pictures |

A save writes the **draft** only. The `published` part of a card is never touched by the studio, and there is no way to publish in this version.

## The server checks what it receives

- A picture is accepted only if it is a PNG with exactly 2150 x 1441 px (with bleed) or 2008 x 1299 px (without), 8 bits, and only the chunks `IHDR`, `IDAT`, `pHYs` and `IEND` (text, profile or metadata chunks are refused), with a good CRC on every chunk. **The server checks the format, not what is drawn**: a person who may create cards can draw anything. That is one reason nothing is public yet.
- The length of a request is read **before** its body; a body that is too large, or whose length is missing, is never read.
- Every call of the studio checks again: the key exists, has not expired and has not done its share; the person is still an account of the site (topic `core.user`); the card still exists and belongs to that person; and it is the card the key was made for. Anything wrong gets the same answer (403, same body). Wrong keys are counted per visitor with the limiter of the core (5 in a row, then a block of one hour, then longer).
- The key travels in the address **fragment** (`#t=…`), which the browser never sends to the server, is removed from the address bar when the studio starts, and is kept in memory only. It is never written to a journal, a message or a URL.

## Rights

- `cards.create`: create, open the studio for, change and delete **your own** cards. On by default for Administration and Editor (an editor still needs access to the module page: `business-card:open`).
- `cards.all`: see every card (with an Owner column and the preview) and delete any of them. Changing a card stays reserved to its owner. On by default for Administration.

Every action reads the card again and checks the person on the server; hiding a button is never the protection.

### Who is asking (read this before releasing)

The core tells a module what a person may do (`ctx.can`), not **who** the person is. The module needs the account key and display name of the person at the admin page and in admin actions, and reads them from `ctx.viewer` (`{ id, name }`, never an e-mail), which **the core does not provide yet** (0.65.0 and the development branch). Until it does, the module stays safe and works in a shared way: a person with `cards.all` creates and changes cards that belong to the site, and a person with only `cards.create` is refused with a clear sentence. With `ctx.viewer`, every card belongs to its person and nothing else changes. The only place that reads it is `lib/access.mjs`, `viewerOf`.

## Daily clean-up

A task removes expired keys and tickets, the cards (and pictures) whose owner is no longer an account of the site, and puts the counters back in line with what is stored. It does nothing when the core answers an empty account list (an older core: "unknown", never "nobody").

## Limits

- The fonts are the ones of the skin of the site. If one cannot be loaded, the studio says which one was replaced; the file uses the system font for it.
- The text colour is corrected to black or white when it does not reach a 4.5:1 contrast on the background, and the studio says so.
- The core does not let a module choose the response headers of a page: the studio page asks the browser for no referrer with a meta tag and for no indexing with `robots: "noindex"`. The routes of the module send `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` themselves.
- The preview of a card in the administration is a `data:` picture built from the draft; it never goes through a public address.
