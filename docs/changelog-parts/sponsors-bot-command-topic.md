## Sponsors 1.3.0 and Twitch bot 1.30.0: a sponsor card can tell which partner it is, and the bot shares the name of a partner's command / Sponsors 1.3.0 et Bot Twitch 1.30.0 : une carte de sponsor dit de quel partenaire elle vient, et le bot partage le nom de la commande d'un partenaire

*EN: groundwork for a future premium partners overlay. Nothing changes on screen and there is nothing to set. Needs Curiosa 0.63.0 (unchanged).*
*FR : préparation d'un futur overlay des partenaires premium. Rien ne change à l'écran et il n'y a rien à régler. Demande Curiosa 0.63.0 (inchangé).*

### What changes for you / Ce qui change pour vous

- **EN: nothing visible.** Another module can now read, for a sponsor, the name of its chat command (for example `!etoile_nord`) when that command is on. The reply text and the settings of the command stay private.
- **FR : rien de visible.** Un autre module peut désormais lire, pour un sponsor, le nom de sa commande de chat (par exemple `!etoile_nord`) quand cette commande est activée. Le texte de la réponse et les réglages de la commande restent privés.

### For developers / Pour les développeurs

- Sponsors 1.3.0: the topic `sponsor.card` gains an optional `partner` (id of the linked Partnerships card; absent without a link). Other fields unchanged; a consumer that does not know `partner` ignores it.
- Twitch bot 1.30.0: new topic `sponsor.command`, `{ sponsorId, name }` (`sponsorCommand.mjs`): one record per sponsor card whose partner command is `on` now (not off, not outside its period, card present); `name` carries the prefix, 40 characters at most. Never the reply text, aliases, delays or role. Computed on read, nothing stored, no new permission or setting.
- Tests: `tests/sponsors.test.mjs`, `tests/twitch-bot-sponsor-command.test.mjs`.
