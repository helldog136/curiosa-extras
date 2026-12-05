# Actions du live YouTube

Quand une personne soutient votre **direct YouTube**, quelque chose se passe chez vous : vos lumières changent de couleur, un message est lu à voix haute. Le module ne fait que **décider** (« ce Super Chat déclenche telle action ») ; c'est le **Connecteur Home Assistant** qui envoie l'ordre chez vous, avec son gros bouton « Tout couper », sa vérification du texte lu et son interrupteur.

C'est le pendant, pour YouTube, des récompenses de points de chaîne Twitch.

## Ce qui déclenche une action

| Soutien | Ce que YouTube annonce | Réglage de la règle |
|---|---|---|
| **Super Chat** | un montant, une devise, un message | devise + montant minimum, lire le message ou non |
| **Super Sticker** | un montant, une devise | devise + montant minimum |
| **Nouvelle adhésion** | une nouvelle personne membre | rien de plus |
| **Adhésions offertes** | un cadeau de N adhésions | nombre minimum |

Il n'y a **pas** de déclencheur sur un mot écrit dans le chat : seuls les dons et adhésions comptent (et deux commandes réservées, plus bas).

## Pas à pas

1. Installez le module (avec le **Connecteur Home Assistant**, **Chaîne YouTube** et **Connecteur YouTube** : le module propose d'installer ce qui manque). La page « En direct » vous le dit à chaque étape.
2. Écrivez une première règle : par exemple **Super Chat de 5 € ou plus → `lumieres:rouge`**. Le nom de l'action est celui que vous avez relié dans Home Assistant.
3. **Simulez un Super Chat** (« Simuler un don ») pour voir l'action arriver chez vous, sans rien demander à YouTube.
4. Le jour du direct, **ouvrez la page « En direct » et gardez-la ouverte**.

## À savoir (important)

- **Le chat n'est lu que pendant que la page est ouverte** dans un navigateur. Aucun processus ne tourne en arrière-plan : page fermée, plus rien n'est lu et YouTube n'est plus interrogé. Plusieurs onglets ouverts partagent une seule lecture.
- **Un don ne se rembourse pas.** Si Home Assistant refuse (tout est coupé, vous n'êtes pas en direct, le texte du message est refusé…), l'action n'est pas jouée et le motif est écrit dans le journal. Pour le message d'un Super Chat refusé, un réglage dit ce qui se passe : ne pas le lire (par défaut ; les autres règles jouent quand même) ou dire seulement un merci.
- **Les devises ne sont jamais converties.** Une règle « 5 EUR au moins » ne se déclenche pas pour un don en dollars. « Toutes les devises » accepte n'importe quel montant, sans minimum ; sinon une règle par devise.
- **« !stop » et « !start » dans le chat** : la personne propriétaire de la chaîne et l'équipe de modération YouTube (réglable) peuvent écrire « !stop » pour tout couper ; seule la personne propriétaire peut écrire « !start ». On reconnaît ces personnes aux indicateurs que YouTube donne sur la personne qui a écrit le message, jamais à leur pseudo. Ces commandes **ne marchent que pendant la lecture** : vos vraies protections sont le gros bouton « Tout couper » de la page, et l'interrupteur dans Home Assistant.
- **Répondre dans le chat (facultatif)** : par défaut, le module n'écrit rien dans le chat. Si vous connectez votre compte YouTube dans le *Connecteur YouTube* et activez « Laisser le site répondre dans le chat » (options avancées du connecteur), il répond **seulement** à « !stop » et « !start » (« Tout est coupé. », « Tout est repris. »), un message par ordre. Jamais pour un don ni pour un autre message.
- **« Connectez votre compte YouTube »** : si YouTube refuse de laisser lire le chat avec la seule clé du site, la page l'écrit en mots simples avec un lien vers le Connecteur YouTube, et ne retente rien tant que ce n'est pas réglé (la lecture reprend tout de suite après la connexion).
- **Un seul état « en direct »**, celui de Home Assistant, qui le tient de Twitch. Si vous diffusez seulement sur YouTube, Home Assistant ne vous voit pas en direct et refuse les dons (la page le dit). Voir `docs/ideas/youtube-live-actions.md`.

## What the page shows (1.3.0)
Two cards, each in one of the three states written by the core (Configured, Degraded, Not configured). **YouTube chat reading**: what is read and when it was last read on one line, with the share of the daily allowance used; when something is wrong, the reason and the button that fixes it (open the settings, connect the YouTube account, install the missing module). **Home Assistant**: paired and seeing you live, or the reason it does not play (not installed, not paired, cut, not answering, not live); when everything is cut, the card holds the button “Resume everything”. The big “Cut everything” button stays visible while the house can be cut. The only sentence left is the warning that the chat is read only while the page is open.

## La limite du jour de YouTube

YouTube donne 10 000 unités par jour à la clé du site. Lire le chat d'un direct en coûte 5 à chaque lecture : environ **12 % de la limite par heure** à une lecture toutes les 15 secondes. La carte du chat l'affiche sur une ligne (« limite du jour : N % sur 50 % »). Le module **s'arrête doucement** à 50 % de la limite du jour (valeur fixe depuis la 1.5.0), pour laisser de la place aux autres modules YouTube, et reprend à la remise à zéro. Chercher un direct (chaque minute tant que la page est ouverte hors direct, soit environ 1 % de la limite par heure) coûte 2 unités.

## Alertes à l'écran (OBS), version 1.1.0

Le module **publie** les Super Chats, Super Stickers, adhésions et adhésions offertes qu'il voit dans le chat (sujet `live.event`) ; l'**Overlay alertes (OBS)** peut les afficher (il les lit s'il est installé, aucun des deux n'a besoin de l'autre). Que le don déclenche une règle ou non.

- Réglage **Laisser l'overlay d'alertes afficher les dons** (oui par défaut ; sans l'overlay, il ne fait rien).
- Réglage **Lire le chat même sans Home Assistant (alertes OBS seulement)** (non par défaut ; sous « Plus d'options » depuis la 1.5.0) : pour qui veut seulement les alertes à l'écran. Le chat est alors lu comme d'habitude (même limite du jour, page « En direct » ouverte) et les dons sont notés « Affiché en alerte seulement » dans le journal. Par défaut, sans Home Assistant, rien n'est lu, comme avant.
- **Comme pour les actions, le chat n'est lu que page « En direct » ouverte** : pas de page ouverte, pas d'alerte. L'overlay ne déclenche jamais cette lecture.
- Les alertes vivent **en mémoire**, 15 minutes au plus, 50 au plus : rien sur le disque, rien à effacer. Un montant n'est jamais publié sans sa devise, et jamais converti.

## Réglages

- **Chaîne YouTube** : rien à choisir s'il n'y en a qu'une.
- **Lire le chat pendant le direct** (oui) ; **l'équipe de modération YouTube peut écrire !stop** (oui).
- Sous « Plus d'options » (depuis la 1.5.0) : **si le message d'un Super Chat est refusé** (ne pas le lire / dire seulement un merci) et **lire le chat même sans Home Assistant** (non).
- Options avancées : phrase de remerciement, autres devises.
- **Valeurs fixes (1.5.0)** : le chat est lu au plus toutes les 15 s, le module utilise au plus 50 % de la limite du jour de YouTube, et un don de plus de 120 s n'est jamais rejoué (ouvrir la page en plein direct n'allume jamais vos lumières pour un ancien don). C'étaient des réglages avancés ; une valeur enregistrée par une version précédente est conservée et toujours lue (mêmes bornes : 5–60 s, 5–90 %, 30–600 s), jamais réécrite. Quand la part du jour est utilisée, la carte du chat dit « Dégradé » avec l'heure de reprise de la lecture, sans bouton pour changer la limite.

## Droits

`yt.manage` (règles, journal, reprendre), `yt.stop` (Tout couper), `yt.test` (simuler). Administration : oui ; rédaction : non.

## Vie privée

Le journal garde le pseudo YouTube, le montant et le résultat (50 lignes). **Le texte des messages n'est jamais écrit sur le disque.** « Vider le journal » efface tout. Si le partage avec l'overlay d'alertes est actif (réglage ci-dessous), le pseudo, le montant et le texte du message restent 15 minutes au plus **en mémoire** (50 évènements au plus), le temps que l'overlay les lise.

## Pour qui développe

Service demandés (tous facultatifs) : `home-assistant.bridge` (`enqueue`, `stop`, `start`, `status`), `youtube.api` (`request` avec `liveChatMessages.list`, version 1.2.0 du connecteur ; `status` (champ `chat: { read, write }`, connecteur 1.3.0) ; `chatPost` seulement pour répondre à `!stop` / `!start` quand `chat.write` est vrai) et `youtube.live` (`current`, Chaîne YouTube 1.4.0). Sujet consommé : `ha.result` (suivi de ce qui s'est passé chez vous). Sujet publié : `live.event` (`{ id, platform, kind, who, at, amount?, currency?, count?, text? }`, `amount` seulement avec `currency` ; file en mémoire de `events.mjs`, 50 évènements, 15 minutes). Outils pour les assistants : `youtube_live_status`, `youtube_live_journal`, `youtube_live_rules` (lecture) et `youtube_action_simulate` (écriture, jamais accordée d'office).

Since 1.5.0, `intervalSec`, `budgetPercent` and `maxAgeSec` are `legacySettings` (never shown, never rewritten): `readSettings(ctx)` (settings.mjs) reads a value saved by an older version with `ctx.legacy.get` and bounds it as before (`BOUNDS`), otherwise the fixed default. The tool `youtube_live_status` still answers `limit.budgetPercent` (the share in force: 50, or the saved value). The degraded state `budget` has no button any more (the text key `set_limit` is removed).
