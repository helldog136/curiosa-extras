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
| The pictures (front, back) | collection `images`, apart from the card, one row named by the address of the card: `{ cardId, draft, published, bytes }` | a PNG of 1.5 MB at most, **300 MB for the whole site** (one counter, moved atomically: it is the one that counts). The counter counts the bytes of the PNG files; the rows keep them as base64 text, a third larger, so the 300 MB are about 400 MB on disk |
| Cards | | 20 per person, 300 per site |
| Studio keys | collection `tokens`, only the SHA-256 hash of a key | 128 random bits, 30 minutes, one card, 10 saves and 20 pictures |

A save writes the **draft** only. The `published` part of a card is never touched by the studio, and there is no way to publish in this version.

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

A task removes expired keys and tickets, the cards (and pictures) whose owner is no longer an account of the site, and puts the counters back in line with what is stored. It does nothing about owners when the core answers an empty account list (a core without the topic: "unknown", never "nobody").

- A row of pictures weighs up to 4 MB, so it is **never listed**: the studio, the preview and a deletion read it by its name. The store removes a named row only through an internal id a module cannot know, so deleting a card erases its pictures at once and leaves a row of about 50 bytes (`{ cardId, gone: true }`); the clean-up removes it, together with any row of pictures that belongs to no card (left by a crash).
- The clean-up reads the pictures 10 rows at a time (the only place that reads them all), and lists the cards after the pictures, so a card made meanwhile is never taken for a missing one.
- The core gives the module 200 accounts at most and does not page that topic. On a site of 200 people or more the module cannot tell a deleted account from a missing one: it removes nothing, and the studio key of a deleted account works until it ends (30 minutes).
- One visitor who sends 5 wrong keys is slowed down for an hour, and so is everybody behind the same fingerprint (a shared network). This is chosen: there is no global counter that anyone could use to lock the authors out.

## Limits

- The fonts are the ones of the skin of the site. If one cannot be loaded, the studio says which one was replaced; the file uses the system font for it.
- The text colour is corrected to black or white when it does not reach a 4.5:1 contrast on the background, and the studio says so.
- The core does not let a module choose the response headers of a page: the studio page asks the browser for no referrer with a meta tag and for no indexing with `robots: "noindex"`. The routes of the module send `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` themselves.
- The preview of a card in the administration is a `data:` picture built from the draft; it never goes through a public address.
