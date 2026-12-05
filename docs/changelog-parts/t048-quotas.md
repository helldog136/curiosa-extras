## Quotas and announcements: fewer settings / Quotas et annonces : moins de réglages

*EN: Discord announcements 1.6.0, YouTube live actions 1.5.0, YouTube connector 1.6.0. Need Curiosa 0.36.0 (unchanged). No data migration: nothing is rewritten.*
*FR : Annonces Discord 1.6.0, Actions du live YouTube 1.5.0, Connecteur YouTube 1.6.0. Demandent Curiosa 0.36.0 (inchangé). Aucune migration de données : rien n'est réécrit.*

### What changes for you / Ce qui change pour vous

- **EN: seven advanced settings less, with a fixed value instead.** Discord announcements: only announce recent content (24 hours), time between two live announcements (2 hours), time between two YouTube checks (10 minutes). YouTube live actions: read the chat at most every 15 seconds, use at most 50 % of YouTube's daily limit, ignore donations older than 120 seconds. YouTube connector: daily allowance used by the site (9,000).
- **FR : sept réglages avancés de moins, remplacés par une valeur fixe.** Annonces Discord : n'annoncer que le contenu récent (24 heures), délai entre deux annonces de direct (2 heures), délai entre deux vérifications YouTube (10 minutes). Actions du live YouTube : lire le chat au plus toutes les 15 secondes, utiliser au plus 50 % de la limite du jour de YouTube, ignorer les dons de plus de 120 secondes. Connecteur YouTube : part de la limite du jour utilisée par le site (9 000).
- **EN: nothing to redo, your old values are kept.** If you had changed one of these settings, your value is still read and still applies. It is never rewritten.
- **FR : rien à refaire, vos anciennes valeurs sont conservées.** Si vous aviez changé l'un de ces réglages, votre valeur est toujours lue et s'applique toujours. Elle n'est jamais réécrite.
- **EN: the protections do not change.** An old item is still never announced, two close lives still give one message, an old donation still never turns your lights on, and the site still stops before YouTube's daily limit.
- **FR : les protections ne changent pas.** Un ancien contenu n'est toujours jamais annoncé, deux directs rapprochés donnent toujours un seul message, un ancien don n'allume toujours pas vos lumières, et le site s'arrête toujours avant la limite du jour de YouTube.
- **EN: two choices of YouTube live actions are folded under "More options"**: what happens when a Super Chat message is refused, and reading the chat without Home Assistant. They work as before.
- **FR : deux choix des Actions du live YouTube passent sous « Plus d'options »** : ce qui se passe quand le message d'un Super Chat est refusé, et la lecture du chat sans Home Assistant. Ils marchent comme avant.
- **EN: when the share of the day is used up, the chat card of YouTube live actions no longer offers "Set the daily limit".** It says "Degraded" and when reading resumes, on its own.
- **FR : quand la part du jour est utilisée, la carte du chat des Actions du live YouTube ne propose plus « Régler la limite du jour ».** Elle dit « Dégradé » et quand la lecture reprend, toute seule.

### For developers / Pour les développeurs

- The removed settings become `legacySettings` (never shown by the core, never rewritten nor cleared by the modules) and are read with `ctx.legacy.get`, bounded exactly as before; absent, empty, out of bounds or without `ctx.legacy`, the fixed value applies. A leftover value of the same key in `ctx.setting` is not read.
- `discord-announcer`: `FIXED` and `timingOf(ctx)` (index.mjs) replace the three `ctx.setting` reads; `youtubeLives` takes the minutes as an option. `liveBoth` is unchanged (already `rare`).
- `youtube-live-actions`: `readSettings(ctx)` / `storedOf(ctx)` / `LEGACY_KEYS` (settings.mjs); `settingsOf(ctx, stored)` keeps `BOUNDS`. `ifRefused` and `readWithoutHouse` are `rare`. The degraded state `budget` has no `primary` any more; the text key `set_limit` is removed. The unused import of `settingsOf` in admin.mjs is removed. MCP: no tool took these values as input; `youtube_live_status` still answers `limit.budgetPercent`, the share in force.
- `youtube-connector`: `budgetOf(ctx)` is now async and reads the saved `dailyBudget`, otherwise `DEFAULT_BUDGET` (9,000); the reserve `min(1000, budget/9)` is unchanged. `migrateSettings` only clears its three codes, never `dailyBudget`.
- Tests: identity (a saved value is read and wins) for each fixed setting, guards (fresh window, anti-duplicate between lives, YouTube check pace, replay > 120 s, chat pace, budget, connector quota), the `budget` state without a button, versions pinned in `places`, `youtube-oauth`, `youtube-channel-events`. `tests/ergonomics-baseline.json` shrinks by one line (`--write`).
