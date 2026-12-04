## New module On-screen chat 1.0.0 / Nouveau module Affichage du chat 1.0.0

*EN: On-screen chat 1.0.0 (new module, first version). For Curiosa 0.48.0 or later, with the Twitch bot 1.26.0 (1.26.1 or later for the page to tell the state of the sharing).*
*FR : Affichage du chat 1.0.0 (nouveau module, première version). Pour Curiosa 0.48.0 ou plus, avec le Bot Twitch 1.26.0 (1.26.1 ou plus pour que la page dise l'état du partage).*

### What changes for you / Ce qui change pour vous

- **EN: your Twitch chat in OBS, at any size.** Choose a ready size (side column 400 × 1080, bottom banner 1920 × 300, full screen 1920 × 1080) or your own: the page gives the address and the exact width and height to type in OBS, with a preview at that size. The text follows the size of the source; no message is ever cut in half and there is no scroll bar.
- **FR : votre chat Twitch dans OBS, à toute taille.** Choisissez une taille prête (colonne latérale 400 × 1080, bandeau bas 1920 × 300, plein écran 1920 × 1080) ou la vôtre : la page donne l'adresse et la largeur et la hauteur exactes à saisir dans OBS, avec un aperçu à cette taille. Le texte suit la taille de la source ; aucun message n'est coupé en deux et il n'y a jamais de barre de défilement.
- **EN: moderation shows within three seconds.** A deleted message, the messages of a banned person or a cleared chat leave the screen in less than three seconds, with a short fade.
- **FR : la modération se voit en moins de trois secondes.** Un message supprimé, les messages d'une personne bannie ou un chat vidé quittent l'écran en moins de trois secondes, avec un court fondu.
- **EN: a page for phones, off by default.** Once shown, anyone with its address sees the same chat, light or dark depending on the phone, with « Freeze ».
- **FR : une page pour téléphone, éteinte par défaut.** Une fois affichée, toute personne qui a son adresse voit le même chat, claire ou sombre selon le téléphone, avec « Figer ».
- **EN: the look in seven settings** (font, text size, text colour, background, direction, messages shown, display time), and four more under « Advanced settings ».
- **FR : l'allure en sept réglages** (police, taille du texte, couleur du texte, fond, sens, messages affichés, durée d'affichage), et quatre de plus sous « Réglages avancés ».

### For developers

- New module `chat-overlay` 1.0.0 (`minCore` 0.48.0, type `overlay`, `instances: multiple`, permissions `routes`, `storage`, `overlay`, `admin`, `topics`, `secrets`). Consumes `chat.message`, `chat.remove`, `chat.clear` (twitch-bot 1.26.0) and `chat.status` (twitch-bot 1.26.1, `docs/TOPICS.md`): the admin state (configured, degraded, not configured, sharing off) comes from `chat.status`, its reason from a closed list in plain words; with 1.26.0 (topic absent) a received message still shows « Configured », otherwise the page asks to update the bot. The feed never reads `chat.status`.
- OBS address `/overlays/<key>?k=<secret>&size=col|band|full|free`: the secret is sealed with `ctx.api.secrets`, checked against a SHA-256 hash in constant time; a wrong secret gives an empty page. Routes: `feed` (`k=` or `pub=1`, `since=`; JSON `{ now, msgs, rm, clear }`, `no-store`, 150 per minute per visitor fingerprint) and `chat` (the phone page, 404 while off, strict `Content-Security-Policy` with a nonce).
- The chat is untrusted: checked again on the server (ids, `#RRGGBB` colours, known badges, emote ids `[A-Za-z0-9_]`, 40/60/300 bounds, control and direction characters removed) and in the browser, written with `textContent` only. Emote pictures are built from the id with one constant template (`EMOTE_URL` in `feed.mjs`, `static/dark/1.0`, checked against Twitch's documentation). The person `key` and the `login` never leave the server: a removal by key becomes a list of message ids.
- Engine ported from the T-040 design (container units, ResizeObserver fit, line clamp, 120 ms fade, nothing under reduced motion); a JS fallback computes the text size where container units are missing. Tests: `tests/chat-overlay.test.mjs`, `tests/chat-overlay-browser.test.mjs` (real Chromium, four sizes).
