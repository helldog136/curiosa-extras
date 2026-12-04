## Twitch bot 1.26.2: finding the on-screen chat / Bot Twitch 1.26.2 : trouver l'affichage du chat

*EN: Twitch bot 1.26.2. Nothing changes unless the chat sharing is on and the "On-screen chat" module is not installed. Needs Curiosa 0.36.0 (unchanged).*
*FR : Bot Twitch 1.26.2. Rien ne change, sauf si le partage du chat est allumé et que le module « Affichage du chat » n'est pas installé. Demande Curiosa 0.36.0 (inchangé).*

### What changes for you / Ce qui change pour vous

- **EN: one line under the card "Chat for other modules": "On-screen chat · Add the chat overlay".** It opens the page to add modules, already searching for that module. It shows only while the sharing is on and the module is not installed; once installed, nothing is shown.
- **FR : une ligne sous la carte « Chat pour d'autres modules » : « Affichage du chat · Ajouter l'overlay du chat ».** Elle ouvre la page d'ajout de module, déjà filtrée sur ce module. Elle n'apparaît que si le partage est allumé et que le module n'est pas installé ; une fois installé, rien n'est affiché.

### For developers / Pour les développeurs

- `admin.mjs`: `overlayHint` reads `ctx.api.instances.list({ module: "chat-overlay" })` (an error shows nothing). The card, its state, the `chat.*` topics, the switches (off by default), commands, timers and rewards are unchanged. New text key `overlay_hint` (EN and FR).
- Tests: `twitch-bot-chat-feed`.
