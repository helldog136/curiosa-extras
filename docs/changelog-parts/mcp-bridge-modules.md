## Admin buttons of four modules offered to assistants / Boutons d'administration de quatre modules proposés aux assistants

*EN: Twitch activity 1.15.3, Streamer.bot 0.1.1, On-screen chat 1.1.1, Hand-written streams 1.5.0. For Curiosa 0.63.0 or later (provisional: the release of the core fixes this version). Nothing changes until you grant these actions to an assistant.*
*FR : Activité Twitch 1.15.3, Streamer.bot 0.1.1, Chat à l'écran 1.1.1, Streams saisis à la main 1.5.0. Pour Curiosa 0.63.0 ou plus (provisoire : la publication du cœur fixe cette version). Rien ne change tant que vous n'accordez pas ces actions à un assistant.*

### What changes for you / Ce qui change pour vous

- **EN: an assistant can press some buttons of these modules for you, once you grant them.** Twitch activity: turn an alert type or a reward alert on or off, check the Twitch listening, remove the reaction of a reward, remove a line from the journal. Streamer.bot: stop everything, resume, remove an allowed action, clear the log. On-screen chat: show or hide the chat page for phones. Hand-written streams: schedule or change a stream, delete a stream, and list the streams (an assistant reads them before it changes one). **FR : un assistant peut appuyer pour vous sur certains boutons de ces modules, une fois que vous les lui accordez.** Activité Twitch : allumer ou éteindre un type d'alerte ou l'alerte d'une récompense, vérifier l'écoute de Twitch, retirer la réaction d'une récompense, retirer une ligne du journal. Streamer.bot : tout couper, reprendre, retirer une action permise, vider le journal. Chat à l'écran : afficher ou masquer la page du chat pour téléphone. Streams saisis à la main : programmer ou modifier un stream, supprimer un stream, et voir les streams (un assistant les lit avant d'en modifier un).
- **EN: every deletion, resuming Streamer.bot and showing the chat page wait for your approval of each call.** No action is granted by default. **FR : chaque suppression, la reprise de Streamer.bot et l'affichage de la page du chat attendent votre accord à chaque appel.** Aucune action n'est accordée d'office.

### Fixed / Corrigé

- **EN: Twitch activity, once taken over by the alerts overlay, runs no admin action any more.** It answers with the sentence of its page, which says where everything went. **FR : Activité Twitch, une fois reprise par l'Overlay alertes, ne lance plus aucune action d'administration.** Elle répond par la phrase de sa page, qui dit où tout est parti.

### For developers

- `assistantActions` (the core's bridge, T-095) in `twitch-events` (`setEnabled`, `check`, `setRewardOn`, `forgetReward`, `remove`), `streamerbot` (`stop`, `start`, `allowRemove`, `clearLog`, with the rights `sb.stop` and `sb.manage` of the code), `chat-overlay` (`setPublic`, `publishes`) and `calendar-manual` (`save`, `remove`). Every destructive action has `request: true`. No file, audio, image, gallery, shares or secret field. The row switches are bridged as a `segmented` field `enabled` with the values `1` and `0`, what the switch posts (a `switch` field would post `on`).
- Not offered: `saveReaction`, `testReaction` (files), `renewDock`, `newAddress` (secret addresses), `pair`, `unpair`, `eventOn`, `eventOff` (account and secret address), the actions other tools already do (`test`, `testReward`, `replay`, `createReward`), and `retry`, `setUpAlerts`, `allowAdd`, `test` of Streamer.bot (to review).
- `twitch-events`: every admin action refuses once the module is retired (`handover.mjs`), so a bridged call never restarts the listening at Twitch.
- `calendar-manual` 1.5.0: a new read tool `streams_list` (`mcp`, read-only, right `open`, area live, French description in `i18n`): the stored streams under the names of the form's fields, and the time zone. `stream_save` replaces a whole stream, so the assistant reads first and sends every value back.
- `minCore` 0.63.0 for the four modules (provisional). `tests/mcp-bridge-modules.test.mjs`: the closed list of approved opt-ins, checked with the core's validators (`parseManifest`, `bridgeDeclIssues`, `bridgeMatchesCode`, `toolLabelProblem`).
