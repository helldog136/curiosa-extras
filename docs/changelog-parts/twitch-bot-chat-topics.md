## Twitch bot 1.26.0: the chat, readable by other modules (off by default) / Bot Twitch 1.26.0 : le chat, lisible par d'autres modules (éteint par défaut)

*EN: Twitch bot 1.26.0, a step toward a chat overlay. Nothing changes for you unless you turn on the new setting. Needs Curiosa 0.36.0 (unchanged).*
*FR : Bot Twitch 1.26.0, une étape vers un overlay de chat. Rien ne change pour vous tant que vous n'activez pas le nouveau réglage. Demande Curiosa 0.36.0 (inchangé).*

### What changes for you / Ce qui change pour vous

- **EN: a switch "Make the chat available to other modules" (off by default).** Once on, a future chat overlay can show your chat. Commands, known bots and the bot's own messages are left out. The last messages stay in the site's memory for 5 minutes at most, never in storage or in the journal. Once on, a card on the bot page says Configured, Degraded (with what to do) or Not configured.
- **FR : un interrupteur « Rendre le chat disponible pour d'autres modules » (éteint par défaut).** Activé, un futur overlay de chat pourra afficher votre chat. Les commandes, les bots connus et les messages du bot sont écartés. Les derniers messages restent dans la mémoire du site 5 minutes au plus, jamais dans le stockage ni dans le journal. Une fois activé, une carte sur la page du bot dit Configuré, Dégradé (avec la marche à suivre) ou Non configuré.
- **EN: a second switch "Tell the sponsors overlay when a partner is promoted" (off by default).** It tells a future sponsors overlay that a partner's command was just posted in the chat.
- **FR : un second interrupteur « Signaler à l'overlay sponsors une promotion de partenaire » (éteint par défaut).** Il dit à un futur overlay sponsors que la commande d'un partenaire vient d'être postée dans le chat.
- **EN / FR: no new permission to give at Twitch.** The three new subscriptions need the same permissions as the chat. / **Aucune nouvelle autorisation à donner chez Twitch.** Les trois nouveaux abonnements demandent les mêmes autorisations que le chat.

### For developers / Pour les développeurs

- Topics provided: `chat.message`, `chat.remove`, `chat.clear`, `sponsor.promo` (see `docs/TOPICS.md` and the README section "Chat feed for modules"). In-memory buffer (`chatfeed.mjs`): 100 messages, 100 removals, 50 promotions, 5 minutes. A consumer reads with `topics.collect(topic, { from })` (`from` inclusive; deduplicate on `id`). Records are flat (a consumer schema holds strings, numbers, booleans and lists of strings only): `{ id, ts, key (salted hash), login, display, color, badges: string[], frags: string[] }`, each frag `"t:<text>"` or `"e:<emoteId>:<name>"`; `decodeFrags` in `chatfeed.mjs` reads them.
- `eventsub.mjs`: `parseChat` gains `color`, `badgeIds`, `fragments`, `ts` (existing fields unchanged); `parseRemove`; subscriptions `channel.chat.message_delete`, `channel.chat.clear_user_messages` and `channel.chat.clear` (v1, webhook; field names checked against Twitch's documentation). `listRequest`, `createRequest`, `subscriptionBody` and `classify` take an optional `type` (default: the chat, unchanged).
- `listen.mjs`: `ensureFeedListening` (state `feedSub`), called by the 10-minute task and when the page opens; nothing is asked of Twitch while the setting is off. Settings `chatShare` and `sponsorPromo`; hook `onPartnerPromo` after a partner command is really posted.
- Tests: `twitch-bot-chat-feed`.
