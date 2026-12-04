## On-screen chat 1.0.1: the page says why there is no chat / Affichage du chat 1.0.1 : la page dit pourquoi il n'y a pas de chat

*EN: On-screen chat 1.0.1. For Curiosa 0.48.0 or later. The feed, the removals, the phone page, the sizes, the safety and the OBS address do not change.*
*FR : Affichage du chat 1.0.1. Pour Curiosa 0.48.0 ou plus. Le flux, les retraits, la page pour téléphone, les tailles, la sécurité et l'adresse OBS ne changent pas.*

### What changes for you / Ce qui change pour vous

- **EN: when the chat does not show, the page tells you why and what to do.** « The Twitch bot module is not installed » comes with « Add the Twitch bot » (the module's page in the catalogue); « Chat sharing is off in the Twitch bot » comes with « Open the Twitch bot ». When all is well, nothing more is written.
- **FR : quand le chat n'apparaît pas, la page dit pourquoi et quoi faire.** « Le module Bot Twitch n'est pas installé » vient avec « Ajouter le Bot Twitch » (la fiche du module dans le catalogue) ; « Le partage du chat est éteint dans le Bot Twitch » vient avec « Ouvrir le Bot Twitch ». Quand tout va bien, rien de plus n'est écrit.

### For developers

- `admin.mjs`: the Twitch bot is looked for with `ctx.api.instances.list({ module: "twitch-bot" })`. When the call fails, nothing is claimed about the bot (no false « not installed »): the state comes from `chat.status`, without a link to the bot. The add link is `/admin/extensions/add/details?id=twitch-bot`. New text `botName`; `sourceShare` is now an instruction.
- Tests: `tests/chat-overlay.test.mjs` (states, link only when useful, unreadable list, unchanged feed).
