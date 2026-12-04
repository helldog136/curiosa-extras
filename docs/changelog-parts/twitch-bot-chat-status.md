## Twitch bot 1.26.1: the chat sharing status for other modules / Bot Twitch 1.26.1 : l'état du partage du chat pour d'autres modules

*EN: Twitch bot 1.26.1. Nothing changes for you. Needs Curiosa 0.36.0 (unchanged).*
*FR : Bot Twitch 1.26.1. Rien ne change pour vous. Demande Curiosa 0.36.0 (inchangé).*

### What changes for you / Ce qui change pour vous

- **EN: a chat overlay can now tell whether the chat sharing is off, working or degraded,** instead of showing "Not configured" until a message arrives. It is the same state as the card "Chat for other modules" on the bot page.
- **FR : un overlay de chat peut maintenant savoir si le partage du chat est éteint, en marche ou dégradé,** au lieu d'afficher « Non configuré » tant qu'aucun message n'est arrivé. C'est le même état que la carte « Chat pour d'autres modules » de la page du bot.

### For developers / Pour les développeurs

- New provided topic `chat.status` (pull, like `chat.message`): one flat record `{ ts, sharing, state: "off" | "configured" | "degraded" | "not_configured", reason }`, worked out at each reading and never kept; `reason` is empty or one of `no_message`, `waiting_twitch`, `permission_missing`, `refused`, `twitch_down`, `twitch_busy`, `chat_not_connected`, `unknown`. No identifier. See `docs/TOPICS.md` and the README.
- `chatfeed.mjs`: `shareState` is the single decision used by the admin card and the topic. Additive: nothing existing changes.
- Tests: `twitch-bot-chat-feed`.
