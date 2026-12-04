## Twitch bot 1.27.0: the bot works live or not / Bot Twitch 1.27.0 : le bot marche en direct ou pas

*EN: Twitch bot 1.27.0. Needs Curiosa 0.36.0 (unchanged). No data migration: nothing is rewritten.*
*FR : Bot Twitch 1.27.0. Demande Curiosa 0.36.0 (inchangé). Aucune migration de données : rien n'est réécrit.*

### What changes for you / Ce qui change pour vous

- **EN: commands, timers, word triggers and giveaway entries work outside your streams too.** You can test the bot without going live.
- **FR : les commandes, les timers, les mots déclencheurs et les inscriptions au tirage marchent aussi hors direct.** Vous pouvez essayer le bot sans lancer de stream.
- **EN: one setting less.** "Answer only while I am live" is gone from the settings, and "When it repeats" (live only / always) is gone from the repeat of a command.
- **FR : un réglage de moins.** « Répondre seulement quand je suis en direct » disparaît des réglages, et « Quand elle se répète » (en direct seulement / toujours) disparaît de la répétition d'une commande.
- **EN: if your bot answered only while you were live, it now answers outside your streams too.** The setting was on by default, and there is no setting to go back. If you counted on the bot staying quiet offline, that is no longer the case: press "Emergency stop" on the bot page (and "Switch answers back on" to resume), or turn off the switch of a command, word or timer in its list. A timer saved as "live only" now runs like "always".
- **FR : si votre bot ne répondait que pendant vos directs, il répond maintenant aussi hors direct.** Le réglage était allumé par défaut, et aucun réglage ne permet de revenir en arrière. Si vous comptiez sur le silence du bot hors direct, ce n'est plus le cas : appuyez sur « Arrêt d'urgence » sur la page du bot (puis « Réactiver les réponses » pour le relancer), ou éteignez l'interrupteur d'une commande, d'un mot ou d'un timer dans sa liste. Un timer réglé « en direct seulement » marche maintenant comme « toujours ».
- **EN: channel point rewards and Home Assistant keep their "live" check.** Offline, a home reward is still refused ("not live") and its points are given back, so your audience cannot switch your lights on outside a stream.
- **FR : les récompenses en points de chaîne et Home Assistant gardent leur contrôle « en direct ».** Hors direct, une récompense de la maison est toujours refusée (« pas en direct ») et ses points sont rendus : votre public ne peut pas allumer vos lumières hors stream.
- **EN: the card "Chat for other modules" no longer turns "Degraded" when the chat stays quiet for 10 minutes.** A quiet chat is normal, live or not.
- **FR : la carte « Chat pour d'autres modules » ne passe plus en « Dégradé » quand le chat reste calme 10 minutes.** Un chat calme est normal, en direct ou pas.

### For developers / Pour les développeurs

- Removed: the setting `onlyWhenLive` (a stored value is inert, never read, never rewritten), the guards in `engine.mjs` (commands, words) and `draw.mjs`, `liveGate` and `timing.liveStaleMs` in `sources.mjs`, the repeat field `when` (`REPEAT_WHEN`, `timer_when`, the live tracking of `timers.mjs`), the form field `repeatWhen`, the admin summary "Answers during your streams", and the degraded state `silent` of the chat sharing (`shareState` no longer reads the live state). `readLive` / `liveState` stay: they fill `{jeu}`, `{titre}`, `{uptime}`, `{viewers}` (with their readable fallback outside a live).
- Compatibility: `readRepeat` reads an old `repeat.when` and ignores it; the document is not modified on reading. A form or a tool that still sends `repeatWhen` / `when` is accepted and ignored (MCP schemas keep both, described "Ignored (deprecated)"); a call that sends only that field answers `{ updated: false, note }`. The remote control's "still the one we added" signature reads the repeat like the bot (`readRepeat`), so a leftover `when` changes nothing.
- `chat.status`: `no_message` is never sent any more; it stays in the closed list (README, `docs/TOPICS.md`) for consumers that read an older bot. `chat-overlay` is unchanged.
- Journal: old lines with the reasons `offline` / `live_unknown` still read (texts kept, without pointing to a setting that is gone).
- Unchanged: `redeem.mjs`, `rewards.mjs`, `rewardsService.mjs`, the `rw_*` texts, roles, the emergency stop, the anti-loop guards, the send limits.
- Tests: `twitch-bot`, `-words`, `-draw`, `-timers`, `-timers-migration`, `-admin`, `-dialogs`, `-latency`, `-chat-feed`, `-remote`, `channel-rewards` (identity: an offline home reward is refused "not live", whatever the old setting).
