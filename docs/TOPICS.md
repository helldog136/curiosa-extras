# Registre des sujets

Un **sujet** est le nom d'un échange d'informations entre modules (`domaine.objet`, en anglais, en minuscules). Ce fichier est le
**registre** des sujets utilisés par les modules de ce dépôt. Le test `tests/repo-rules.test.mjs` le lit : un sujet utilisé par un
module (dans `module.json` ou dans le code) et absent d'ici fait échouer les tests ; une ligne mal formée aussi.

Le cœur de Curiosa ne tient **aucun** registre : il ne documente (dans son `docs/MODULES.md`) que les sujets qu'il lit ou fournit lui-même,
`core.entry`, `core.user`, `social.link` et `feed.item`. Tout autre sujet est une affaire entre modules, donc se déclare ici. Publier un nouveau
sujet ne demande donc jamais une nouvelle version du cœur.

## Comment ajouter un sujet

1. Ajouter **une ligne** au tableau ci-dessous : `sujet | fournisseurs | consommateurs | champs | depuis`.
2. Colonne « Champs » : les champs du schéma, `?` après le nom si facultatif, les valeurs fermées entre parenthèses, les bornes (nombre
   d'éléments, longueur) et la règle de vie privée s'il y en a une.
3. Colonne « Depuis » : la version du dépôt des modules qui introduit le sujet (pour les sujets anciens : la version du cœur dont la
   documentation les listait, marquée « cœur »).
4. Un champ ajouté plus tard est **facultatif** et se note dans la colonne « Champs » ; on ne retire ni ne renomme jamais un champ (un
   champ renommé est un nouveau champ, l'ancien reste lu).

Les noms entre accolades `{…}` regroupent des fournisseurs ou consommateurs de même famille ; `*` veut dire « tout module qui le
souhaite ».

## Sujets lus par le cœur

Le cœur possède le schéma de ces sujets (voir `docs/MODULES.md` du cœur) ; ils sont répétés ici pour que la liste soit complète.

| Sujet | Fournisseurs | Consommateurs | Champs | Depuis |
|---|---|---|---|---|
| `core.entry` | le cœur | `discord-announcer`, `maze-overlay`, `sponsor-ticker`, `ticker-overlay` | entrées publiées de toute instance à contenu | cœur 0.2.0 |
| `core.user` | le cœur (aucun module ne peut le fournir) | `contacts` | les comptes qui se connectent : `id`, `name`, `email`, `level`, `roles`, `createdAt`, `updatedAt` (jamais un secret) | cœur 0.47.0 |
| `feed.item` | `youtube-channel`, `*` | le cœur (flux RSS), `discord-announcer`, `mascot` | éléments proposés au flux RSS | cœur 0.1.23 |
| `social.link` | tout module « réseau social » (`bluesky`, `discord`, `github`, `youtube-channel`, `twitch-channel`, `platform-links`…) | le cœur (en-tête et pied de page), `planning`, `twitch-bot` | `label`, `url`, `icon`, et les champs facultatifs de liens définis par le cœur | cœur 0.2.13 |

## Sujets entre modules

| Sujet | Fournisseurs | Consommateurs | Champs | Depuis |
|---|---|---|---|---|
| `overlay.item` | `testimonials`, `*` | `ticker-overlay` | `title`, `text?`, `image?`, `url?` : éléments simples pour les overlays | cœur 0.1.x |
| `guestbook.message` | `guestbook` (exemple) | tout module qui affiche un livre d'or | `id`, `name`, `text`, `publishedAt` : message validé | cœur 0.1.x |
| `sponsor.card` | `sponsors` | `sponsor-ticker` | nom, code, logo, lien : carte de sponsor ; `partner?` (1.3.0 : id de la fiche Partenariats liée, absent sans lien) | cœur 0.1.x |
| `partnership.partner` | `partnerships` | `sponsors` | nom, logo : fiche de partenaire | cœur 0.1.x |
| `planning.slot` | `calendar-manual`, `calendar-ical`, tout module « agenda de streams » | `planning`, `stream-story`, `twitch-bot` | `id`, `title`, `start`, `end?`, `allDay?`, `day?`, `games?`, `partners?` (pseudos Twitch en minuscules, 5 au plus), `status?`, `timezone?` ; reçoit une période `from` / `to` | cœur 0.1.27 |
| `calendar.event` | tout module « calendrier » (réservé) | lecteurs d'agenda qui ne parlent pas de streams | `id`, `title`, `start`, `end?`, `allDay?`, `description?`, `location?`, `url?`, `status?`, `category?`, `color?`, `sourceLabel?` ; reçoit une période `from` / `to`. Les streams passent par `planning.slot` | cœur 0.1.17 |
| `social.stat` | `bluesky`, `discord`, `github`, `mastodon`, `reddit`, `twitch-channel`, `youtube-channel` | `community-stats`, `stream-goals`, `twitch-bot` | `id`, `metric` (`followers`, `paying`, `content`, `views`), `value`, `asOf`, `error?` | cœur 0.1.17 |
| `maze.poster` | `twitch-channel`, `youtube-channel`, `*` | `maze-overlay` | affiche pour le labyrinthe | cœur 0.1.x |
| `stream.live` | `twitch-channel` | `discord-announcer` | `id`, `title`, `url`, `startedAt`, `game` ; vide hors ligne | cœur 0.1.x |
| `ha.result` | `home-assistant` | `twitch-bot`, `youtube-live-actions` | `ref`, `id`, `status` (`done`, `failed`, `ignored`, `expired`, `refused`), `code`, `at` : issue d'un ordre confié à Home Assistant, pour valider, rembourser ou afficher | cœur 0.2.8 |
| `ha.state` | `home-assistant` | `twitch-bot` | `enabled`, `live`, `paired`, `lastSeenAt?` : un seul élément, l'état du pont (le bot met ses récompenses en pause ou les réactive) | cœur 0.2.8 |
| `home.actions` | `twitch-bot` | `home-assistant` | `key` (`^[a-z0-9][a-z0-9:_-]{0,39}$`), `label` (texte nettoyé, 60 caractères au plus, dans la langue du site) : les NOMS des actions de la maison que les récompenses peuvent lancer, 50 au plus, sans secret ni récompense ni pseudo. Les actions de base (lumières, voix) n'y sont que si une récompense les utilise ; les actions nommées y sont toutes. Le connecteur les ajoute à `pull` (champ `catalog`) pour que l'intégration propose de les relier | 1.23.0 |
| `streamerbot.actions` | `twitch-bot` | `streamerbot` | `name` (texte nettoyé, 60 caractères au plus) : les NOMS des actions Streamer.bot des récompenses, 50 au plus, sans clé ni récompense ni pseudo. Le Connecteur Streamer.bot les ajoute à sa liste des actions permises | 1.25.0 |
| `chat.message` | `twitch-bot` (setting « Make the chat available to other modules », off by default) | `chat-overlay` (1.0.0) | flat: `id`, `ts` (ISO date), `key` (a salted hash of the person's Twitch id that cannot be reversed, same for all their messages; not anonymous: `login` is in the same record), `login`, `display` (40 characters at most), `color` (`#RRGGBB` or empty), `badges` (list of ids, 6 at most), `frags` (list of 60 at most, 300 characters of text in all: `"t:<text>"` or `"e:<emoteId>:<name>"`; only the first two characters are a prefix, a text containing `e:` or `:` stays intact; an emote is its identifier only, the reader builds the picture address; plain text, never HTML; `decodeFrags` in the module reads them). Oldest first, 100 at most, 5 minutes at most, **in memory only**. Never: a Twitch identifier, a token, a command (starts with `!` or the bot's sign), a message of a bot of the list, a message the bot wrote itself, a message of another channel. `from` is inclusive: drop what you already have by `id` | 1.26.0 |
| `chat.remove` | `twitch-bot` (same setting) | `chat-overlay` (1.0.0) | `id` (one message deleted) and `key` (all the messages of that person: ban, timeout, same key as in `chat.message`), one of the two empty; `ts`. Same bounds and rules; the removed messages also leave the `chat.message` memory at once | 1.26.0 |
| `chat.clear` | `twitch-bot` (same setting) | `chat-overlay` (1.0.0) | `ts` only: the whole chat was cleared. 20 at most, 5 minutes at most; the `chat.message` memory is emptied | 1.26.0 |
| `chat.status` | `twitch-bot` (same setting) | `chat-overlay` (1.0.0) | ONE flat record `{ ts, sharing, state, reason }`, worked out at each reading and never kept: `sharing` (boolean, the switch), `state` (`off`, `configured`, `degraded`, `not_configured`: exactly the state of the card of the bot page), `reason` (empty unless `degraded` or `not_configured`; one of `no_message`, `waiting_twitch`, `permission_missing`, `refused`, `twitch_down`, `twitch_busy`, `chat_not_connected`, `unknown`). No Twitch identifier, no channel, no free text. Lets a consumer tell "sharing is off" or "degraded" from "nothing was said yet" | 1.26.1 |
| `sponsor.promo` | `twitch-bot` (setting « Tell the sponsors overlay when a partner is promoted », off by default) | `sponsor-ticker` (1.8.0, the sponsors overlay) | `sponsorId` (the sponsor card of the partner command that was really posted in the chat), `ts` (ISO date). 50 at most, 5 minutes at most, in memory only | 1.26.0 |
| `sponsor.command` | `twitch-bot` (always on, nothing to turn on) | `sponsor-ticker` (the sponsors overlay, from 1.9.0) | `sponsorId` (the id of the sponsor card), `name` (the public name of its active chat command with the prefix, `!etoile_nord`, 40 characters at most). One record per card whose partner command is active now; off, paused or absent: no record. Never the reply text, aliases, delays or role. 200 at most, not kept | 1.30.0 |
| `streamerbot.result` | `streamerbot` | `twitch-bot` | `ref`, `id`, `status` (`done`, `failed`, `ignored`, `refused`, `expired`), `code`, `at` : ce qui est arrivé aux actions envoyées à Streamer.bot (50 au plus, 24 h) ; le bot valide ou rembourse l'échange | 1.25.0 |
| `streamerbot.state` | `streamerbot` | — | `enabled`, `live`, `paired`, `lastSeenAt?`, `scene?`, `game?` : un seul élément, l'état du lien et la scène et le jeu dits par Streamer.bot | 1.25.0 |
| `streamerbot.signal` | `streamerbot` | — | `kind` (`scene`, `game`, `event`), `name?`, `value?`, `at` : les 20 dernières infos envoyées par Streamer.bot | 1.25.0 |
| `home.info` | `sponsor-ticker`, `*` (any module with a small thing to show) | `home-assistant` | `key` (`^[a-z0-9][a-z0-9._:-]{0,59}$`, unique), `label` (cleaned text, 60 code points at most, in the site language), `value` (a string of 120 code points at most, or a finite number below 1e12 in absolute value, or a boolean, or `null` when the provider has nothing to say right now), `unit?` (12 code points at most, only with a number): small pieces of display information, 20 at most, no secret and no personal data. `sponsor-ticker` computes its value from the server clock (the scheduled sponsor during its display time, else `null`): nothing is reported by a page. The connector cleans them again and adds them to `pull` (field `info`) | 1.110.0 |
| `live.event` | `youtube-live-actions` | `alerts-overlay` | `id`, `platform`, `kind` (`superchat`, `supersticker`, `member`, `gift`), `who`, `at`, et selon le cas `amount` (toujours avec `currency`), `count`, `text` ; en mémoire seulement (15 minutes, 50 au plus) | cœur 0.2.8 |
| `map.place` | `events`, `directory`, tout module qui a des lieux | `map` | `id`, `title`, `lat` (-90 à 90), `lng` (-180 à 180, jamais le point 0,0, 5 décimales), `kind`, `url?`, `at?` (date ISO), `note?` ; 200 éléments au plus. **Jamais d'adresse personnelle sans consentement** : lieu public ou ville arrondie d'une personne qui a dit oui. La carte n'écrit jamais chez la source | cœur 0.2.11 |
| `mascot.hint` | `daily-game`, tout module qui a une nouveauté à annoncer | `mascot` | `id` (change quand l'état change), `text` (140 caractères, sans balise), `url?` (page du site) ; 10 au plus. Un module qui n'a rien à dire ne publie rien | cœur 0.2.11 |
| `twitch.event` | `alerts-overlay` (1.95.0: the copy that listens to Twitch; `twitch-events` until it hands over) | `alerts-overlay` (its other copies), `stream-goals`, `*` (thanks wall, story, statistics…) | `id`, `type` (`follow`, `sub`, `resub`, `gift`, `cheer`, `raid`, `online`, `offline`, `hype_begin`, `hype_progress`, `hype_end`, `redeem`, 1.97.0: `sub_end`, the end of a subscription, no alert), `at` (ISO date), `test?`, `replay?`, `missed?`, `of?` (id of the replayed line), `name?`, `login?`, `anonymous?`, `tier?` (`1`, `2`, `3`), `gifted?` (a sub that is part of a gift), `months?`, `streak?`, `count?` (gifted subs), `cumulative?`, `amount?` (bits or channel points), `rewardId?` (1.93.0: the Twitch id of the channel point reward of a `redeem`), `viewers?`, `text?` (public message, 250 characters), `title?`, `level?`, `total?`, `goal?`, `progress?`, `expiresAt?` (1.97.0: milliseconds, when a hype train ends without a new contribution), `trainType?`, `shared?`, `contributors?` (up to 3 names), `bestLevel?`, `streamType?`; newest first, 200 at most. **Public data only** (display names, amounts): never an e-mail, an account detail or a token. Consumers deduplicate on `id` | 1.59.0 |

## Services entre modules (hors sujets)

Un **service** est un appel direct d'un module à un autre (`ctx.api.services.call`). Le détail de chacun est dans le README du module qui le fournit ; seul celui-ci, qui ajoute des données chez un autre module, est répété ici. Même format de ligne que les sujets.

| Service | Fournisseurs | Appelants | Méthodes | Depuis |
|---|---|---|---|---|
| `alerts.queue` | `alerts-overlay` (one answer per overlay, `each`) | none since 1.95.0 (the OBS dock of the Twitch events is the overlay's own); offered unchanged | `state()` → `{ paused, held, staged }` ; `pause()` → `{ paused: true, held }` (new alerts are HELD, in order, kept across a restart) ; `resume()` → `{ paused: false, released }` ; `clear()` → `{ cleared: true, dropped }` (empties what waits and the pages) | 1.62.0 |
| `twitch.events.handover` | `twitch-events` 1.13.0 (bridge) | `alerts-overlay` 1.18.0 (optional, once) | `release({ by })` → `{ ok, key, at, callback }` (deletes its own subscriptions at Twitch, withdraws its permission wish, retires the module) ; `export({ after, limit })` → `{ ok, key, state, options, lines, next }` (the journal page by page, oldest first; never the secret shared with Twitch) ; `flag(input)` (as `twitch.journal`) | 1.95.0 |
| `game.cover` | `game-covers` | `planning`, `stream-story`, `game-suggestions` (besoin facultatif) | `cover({ title })` → `{ status: "found" \| "none" \| "no-key" \| "refused" \| "unreachable", url, name?, id?, ambiguous?, source? }` ; `candidates({ title, search? })`, `status()`, `fix(…)` (droit « fix »), `adopt(…)`. **Depuis la 1.3.0** : la jaquette est cherchée dans une chaîne de sources (RAWG, puis Steam, puis en dernier secours les jaquettes de boîte de Twitch par le Connecteur Twitch ; aucune clé obligatoire) et `url` est la **copie gardée sur le site** (adresse https absolue `/m/<clé>/cover/<repère>`), jamais celle de la source : le public ne contacte personne. Ajouts compatibles : `source` ("rawg" \| "twitch" \| "steam"), `status().sources`, `keyHeld` ; `ready` et `configured` valent « au moins une source est disponible ». Une copie qui n'est pas encore prête rend `unreachable` (jamais `none`) | 1.0.0 (chaîne : 1.3.0) |
| `game.played` | `game-suggestions` | `planning` (besoin facultatif, réglage « Ajouter les jeux joués à la liste » coupé par défaut) | `add({ title, via? })` → `{ ok: true, added, status }` ou `{ ok: false, error: "invalid" \| "full" \| "failed" }` : ajoute le jeu en « Déjà joué » s'il n'est pas déjà dans la liste (comparaison sans accents, majuscules ni ponctuation, tous statuts) ; ne modifie jamais une ligne existante ; 100 caractères, un jeu à la fois, plafond de 2000 ; aucune jaquette cherchée | 1.41.0 |
