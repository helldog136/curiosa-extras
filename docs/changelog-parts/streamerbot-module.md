## New module Streamer.bot connector 0.1.0 (MVP), Twitch bot 1.25.0 / Nouveau module Connecteur Streamer.bot 0.1.0 (MVP), Bot Twitch 1.25.0

*EN: Streamer.bot connector 0.1.0 (new module, first version) and Twitch bot 1.25.0. For Curiosa 0.53.0 or later. Streamer.bot is an independent program, with no link to Curiosa.*
*FR : Connecteur Streamer.bot 0.1.0 (nouveau module, première version) et Bot Twitch 1.25.0. Pour Curiosa 0.53.0 ou plus. Streamer.bot est un logiciel indépendant, sans lien avec Curiosa.*

### What changes for you / Ce qui change pour vous

- **EN: your rewards run your Streamer.bot actions.** Pair Streamer.bot in three steps (a C# code to paste, a timer every 3 seconds). Choose the actions your site may run, or create a reward "Run a Streamer.bot action" in the Twitch bot. Streamer.bot comes to fetch the orders: nothing is opened on your computer, and the site only sends the name of an allowed action, never code.
- **FR : vos récompenses lancent vos actions Streamer.bot.** Associez Streamer.bot en trois étapes (un code C# à coller, un minuteur toutes les 3 secondes). Choisissez les actions que votre site peut lancer, ou créez une récompense « Lancer une action Streamer.bot » dans le Bot Twitch. Streamer.bot vient chercher les ordres : rien n'est ouvert sur votre ordinateur, et le site n'envoie que le nom d'une action permise, jamais de code.
- **EN: Streamer.bot tells your site the scene, the game or an event**, through a secret address: a short C# code to paste for the scene and the game, Fetch URL for a named event. Other modules can read it.
- **FR : Streamer.bot dit à votre site la scène, le jeu ou un événement**, par une adresse secrète : un court code C# à coller pour la scène et le jeu, « Fetch URL » pour un événement nommé. Les autres modules peuvent la lire.
- **EN: safe by default.** Only while you are live, an action not run within 60 seconds is given up and refunded, "Stop everything", a log of the last 50 actions. Windows; Linux and macOS: experimental, not officially supported.
- **FR : sûr par défaut.** Seulement en direct, une action non lancée en 60 secondes est abandonnée et remboursée, « Tout couper », un journal des 50 dernières actions. Windows ; Linux et macOS : expérimental, sans prise en charge officielle.
- **EN: not in this version:** an OBS overlay talking to Streamer.bot's WebSocket server, and an import code for Streamer.bot.
- **FR : pas dans cette version :** un overlay OBS qui parle au serveur WebSocket de Streamer.bot, et un code d'import pour Streamer.bot.

### For developers

- New module `streamerbot` 0.1.0 (`minCore` 0.53.0, permissions `routes`, `storage`, `admin`, `topics`, `secrets`): service `streamerbot.bridge` v1 (`enqueue({ name, viewer?, reward?, text?, ref, test? })`, `status`, `stop`, `start`), topics provided `streamerbot.result`, `streamerbot.state`, `streamerbot.signal`, topic consumed `streamerbot.actions`. Routes `pair`, `pull`, `ack`, `event/:slug`. Token kept as a SHA-256 hash; the event address secret sealed with `ctx.api.secrets`.
- Twitch bot 1.25.0: a named action may carry `target: "streamerbot"` (key unchanged, `perso:<name>`); redemptions go to `streamerbot.bridge`, results read from `streamerbot.result` (reasons `sb_*`); new export `streamerbot.actions`; optional requirement `streamerbot.bridge`. Home pausing (`applyHouseState`) and `home.actions` leave Streamer.bot actions out. Commands engine untouched.
- Tests: `tests/streamerbot.test.mjs` (19), `tests/twitch-bot-streamerbot.test.mjs` (7, both real modules wired); version, topics and module count updated in the existing tests.
