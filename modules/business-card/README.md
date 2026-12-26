# Cartes de visite

Chaque personne de l'équipe compose une carte de visite aux couleurs et aux polices du site. Elle la télécharge ensuite en PDF pour l'imprimeur (91 x 61 mm avec 3 mm de fond perdu, la carte rognée fait 85 x 55 mm) ou en PNG à 600 dpi. Une carte peut alors être **publiée** sur une page du site, `/card/<adresse>`, où n'importe qui peut la télécharger.

*English version: see « English » below.*

**Une carte est privée tant que sa personne propriétaire ne la publie pas.** `/card` et `/card/<tout ce qui n'est pas une carte publiée>` répondent par la page 404 du site. L'atelier, `/card/studio`, n'affiche rien sans une clé créée depuis l'administration.

## Comment ça marche

1. Dans l'administration, **Créer ma carte** (un nom) ou **Ouvrir l'atelier** sur une carte. Les deux passent par un lien à usage unique, valable une minute ; la page affiche ensuite **Ouvrir l'atelier (valable 30 minutes)**.
2. L'atelier dessine la carte dans votre navigateur, avec le logo du site et le QR code de l'adresse du site. Un seul écran : l'aperçu, grand et collant (colonne de gauche sur ordinateur, bandeau en haut sur téléphone, réduit quand le clavier est ouvert), puis trois choix sur vignettes (**modèle**, **thème**, **polices**), trois champs (nom, rôle, phrase), **Télécharger la carte** (le seul gros bouton) et **Enregistrer** (discret, 44 px de haut). Tout le reste est replié sous **Plus d'options** : sous-titre, taille du texte, police du nom et des autres lignes, couleurs libres, logo (afficher, taille, position), QR code (afficher, position), fond de la carte, impression (recto seul ou recto verso, fond perdu, PDF ou PNG).
3. **Télécharger** fabrique le fichier dans le navigateur. Le PDF est construit à partir des pixels mêmes du PNG. **Enregistrer** envoie les images et la recette au serveur, qui les garde comme **brouillon**.

## Modèles, thèmes, fond de la page (version 1.1.0)

- **4 modèles** dessinés par `scripts/render.js` (`layout()`, pur) : Classique (à gauche, filet d'accent), Centré (sur l'axe), Bandeau (aplat de pied qui porte l'adresse et le QR code), Affiche (la phrase devient le visuel, repliée sur 2 à 4 lignes si elle est longue). Nom 15 pt, rôle 7 pt en capitales espacées, phrase 7,5 pt, adresse 7 pt, marge de 6 mm. Les tailles du logo restent 8, 11 et 14 mm.
- **9 thèmes** : **Mon site** d'abord (fond, texte et accent du site : `--v-bg`, `--v-fg`, `--v-accent`, comme l'atelier les lisait déjà ; le logo et les polices du site), puis Ivoire, Encre, Sauge, Océan, Prune, Blanc net, Graphite, Rose poudré. Les couleurs libres restent sous « Plus d'options ». Chaque vignette est un `role="radio"` nommé (« Ivoire »…, « Mon site »), dans un `role="radiogroup"` qui se parcourt aux flèches.
- **3 appariements de polices** en plus des « Polices du site » : Éditorial (Cormorant Garamond + Inter), Net (DM Sans), Affiche (Oswald + Work Sans). **Le cœur ne charge que les polices que la personne a choisies dans Apparence** et n'en donne pas l'adresse à un module : un appariement dont les familles ne sont pas chargées par le site est remplacé par la police du système, et l'atelier le dit (« Police remplacée : … »), jamais en silence.
- **Fond de la page** (« Mon site » seulement) : un dégradé calculé de l'accent du site vers son second accent (une couleur unie s'il n'en a qu'un), **sous un voile** de la couleur de fond. Le voile est la plus petite opacité (55 à 92 %) pour laquelle le texte ET l'accent restent à 4,8:1 (4,5:1 plus une marge) sur le **pire pixel**, un pixel blanc pur ET un pixel noir pur, pour chaque encre. Si aucune ne suffit, la carte retombe sur la couleur unie et l'atelier le dit (« Fond de la page trop chargé »). Le cœur ne donne à un module ni l'image ni les motifs du fond d'un skin (il expose `ctx.theme` : couleurs, `gradient`, `accent2`) : les images et motifs ne sont pas faits ici.
- **Textes longs** : jamais à moins de 1,5 mm de la tuile du QR code ni de 2 mm du logo (sous un logo large, la phrase de l'Affiche descend) ; la phrase passe sur 3 lignes au plus, la taille baisse par paliers sans passer sous 7 pt (8 pt sur zone foncée), puis le texte est coupé net avec « … » et l'atelier le dit. Si le rôle n'a pas de place à côté du nom (Affiche, logo large), il passe sous la phrase.
- **Règles d'impression, contrôlées par `tests/business-card-render.test.mjs`** : texte 7 pt au moins ; texte clair sur une zone foncée (luminance relative < 0,18, jugée sur la **zone** du texte, pas sur le thème) 8 pt et graisse 500 au moins ; Cormorant 9 pt au moins ; texte 4,5:1 ; un accent qui ne se lit pas n'est jamais une couleur de texte ; fond perdu jusqu'au bord de la feuille et 5 mm de sécurité.
- **QR code** : tuile claire de 20 mm, code de 15 mm au moins jusqu'à 33 modules, module d'un nombre entier de pixels à 600 dpi, au moins 3 modules de silence ; un module de moins de 0,41 mm (41 modules : une adresse d'environ 107 caractères et plus avec la correction d'erreur la plus légère) est signalé. Le fond ne touche jamais les modules.
- **Cartes enregistrées avant la 1.1.0** : elles s'ouvrent et se redessinent avec leurs choix (couleurs, polices, positions). La recette reçoit trois clés facultatives (`theme`, `fonts.pair`) et des valeurs en plus (`back: "site"`, `logo.pos` et `qr.pos` : `"auto"`). **Une carte enregistrée par la 1.1.0 n'est pas lue par la 1.0.x** (clés inconnues) : ne revenez pas en arrière sur une carte déjà enregistrée.

## Ce qui est gardé, et ses limites

| Quoi | Où | Limite |
|---|---|---|
| La recette d'une carte (textes, choix, personne propriétaire, adresse) | collection `cards`, une ligne par carte | schéma strict (les clés inconnues sont refusées), textes de 80 caractères, 4096 octets par ligne |
| Les images (recto, verso) | collection `images`, à part de la carte, une ligne nommée par l'adresse de la carte : `{ cardId, draft, published, bytes }` | un PNG de 1,5 Mo au plus, **300 Mo pour tout le site** (un seul compteur, déplacé de façon atomique : c'est lui qui compte). Le compteur compte les octets des fichiers PNG ; les lignes les gardent en texte base64, un tiers plus gros, donc les 300 Mo font environ 400 Mo sur le disque |
| Cartes | | 20 par personne, 300 par site |
| Clés de l'atelier | collection `tokens`, seulement l'empreinte SHA-256 d'une clé | 128 bits aléatoires, 30 minutes, une carte, 10 enregistrements et 20 images |

Un enregistrement n'écrit que le **brouillon**. La partie `published` des images n'est écrite que par un seul endroit : les actions de publication de l'administration.

## Publication

Dans **Mes cartes**, l'interrupteur **Publiée** publie la carte (activé) ou la retire du site (désactivé). **Aperçu et publication** montre l'image du brouillon, dit ce qui devient public, et a un seul bouton, **Publier la carte** (**Remplacer la carte publique** quand le dessin est plus récent que le public).

- **Ce qui devient public** : l'image du recto exactement telle que la personne propriétaire la voit dans l'aperçu, le nom, le rôle et la phrase que la carte avait à ce moment (le texte alternatif de l'image est construit sur le serveur à partir d'eux), ainsi que l'adresse et le logo du site, qui sont déjà publics. Jamais une adresse e-mail, un numéro de téléphone, ni rien de pris dans le compte. **Le serveur vérifie le format de l'image, pas ce qui est dessiné** : la personne propriétaire publie explicitement (une carte commence privée), l'Administration voit chaque carte avec son image publique et peut la retirer, et chaque publication est écrite dans le journal d'activité (`card.publish`, `card.unpublish`) avec l'adresse de la carte et rien de ce qu'elle contient.
- **Qui** : seule la personne propriétaire (`cards.create`, la carte relue sur le serveur) publie. `cards.all` peut retirer et supprimer n'importe quelle carte, jamais publier à la place d'une autre personne ; sur les cartes des autres, l'interrupteur n'est dessiné que tant qu'une carte est publique, pour l'éteindre.
- **Un enregistrement ne change jamais l'image publique.** Publier copie le recto du brouillon dans `published` après l'avoir vérifié de nouveau (même contrôle du PNG qu'un enregistrement) ; republier la remplace. Il y a une seule image publique par carte, jamais une liste.
- **Retirer la carte du site, la supprimer, ou supprimer le compte** efface l'image publique et rend ses octets au compteur. Retirer du site fait deux écritures, l'indicateur d'abord et l'image ensuite, si bien que rien n'est servi entre les deux ; supprimer la carte ou le compte retire les lignes (la tâche quotidienne termine ce qu'un incident a laissé). Des copies peuvent rester jusqu'à 5 minutes dans les navigateurs des personnes qui visitent (`Cache-Control: public, max-age=300`, jamais `immutable`) ; la confirmation le dit.
- **Si un incident survient entre les deux écritures** (l'indicateur sur la carte, l'image dans la ligne des images), rien n'est servi tant que les deux ne concordent pas, et le nettoyage quotidien efface une image publique dont la carte n'est pas publiée.

## La carte publique

`/card/<adresse>` (l'adresse est la partie lisible suivie de 6 signes aléatoires créés avec la carte, par exemple `camille-k3x9q2` ; les signes viennent de 32 lettres et chiffres sans les ambigus, ni `l`, ni `o`, ni `0`, ni `1`, ce qui donne 32^6 = 1 073 741 824 (environ un milliard) de terminaisons pour un même nom, tirées de la source aléatoire du système ; il n'existe pas de liste publique des cartes) : l'image publiée, **Télécharger l'image** (le PNG lui-même, `carte-<adresse>.png`, un simple lien avec l'attribut `download`) et **Télécharger en PDF**. Le PDF est **fabriqué dans le navigateur de la personne qui visite**, à partir du même PNG, par `scripts/pdf.js` (`CardPdf.pdfFromPngs`, la fonction que l'atelier utilise aussi) : MediaBox 91 x 61 mm, TrimBox 85 x 55, BleedBox 91 x 61. Un test vérifie que les pixels du PNG stocké sont les pixels de l'image à l'intérieur de ce PDF, et que le PDF de la personne qui visite et celui de la personne qui a créé la carte sont les mêmes octets. Le serveur ne dessine rien et ne construit rien. La page a `robots: noindex` et charge deux scripts (`pdf.js`, `public.js`), chacun sous 32 Ko.

L'image est servie par `GET /m/<clé>/file/<adresse>` (`image/png`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=300`).

### Une seule 404, et une limite

- Une seule fonction (`notFound()` dans `lib/public.mjs`) répond à une adresse mal formée, à une adresse inconnue, à une carte non publiée et à une carte dont la personne propriétaire n'existe plus : même statut, même corps, mêmes en-têtes (testé). Le travail avant la réponse est le même dans les quatre cas : la carte est lue, puis la personne propriétaire, puis les images.
- **La limite vit sur la route de l'image seulement.** Le cœur ne donne aucune requête à une page du site, donc la page ne peut pas compter les personnes qui visitent : `/card/<adresse>` répond la même 404 sans limite. La route de l'image compte les adresses inconnues d'une personne qui visite (`ctx.api.visitor.fingerprint`) avec le limiteur du cœur : 30 adresses inconnues, puis un `429` neutre avec `Retry-After` (le premier palier du cœur : une heure), le même pour tout type d'adresse inconnue. Une adresse qui existe n'est jamais refusée ni comptée. Cela se fait avec six clés de 5 échecs chacune, car le limiteur du cœur bloque une clé après 5 ; les paliers du cœur montent ensuite (3, 5, 8 heures). Il n'y a pas de compteur global (il ne ferait que masquer les fautes de frappe ordinaires : les cartes valides ne sont de toute façon jamais bloquées). Deviner une adresse demande d'abord sa partie lisible, puis 30 bits.
- Une route qui n'atteint pas le module (un dernier segment avec un point, par exemple) reçoit la 404 du cœur.

## Le serveur vérifie ce qu'il reçoit

- Une image n'est acceptée que si c'est un PNG d'exactement 2150 x 1441 px (avec fond perdu) ou 2008 x 1299 px (sans), en 8 bits, avec seulement les blocs `IHDR`, `IDAT`, `pHYs` et `IEND` (les blocs de texte, de profil ou de métadonnées sont refusés), et un bon CRC sur chaque bloc. **Le serveur vérifie le format, pas ce qui est dessiné** : une personne qui peut créer des cartes peut dessiner n'importe quoi. C'est une des raisons pour lesquelles rien n'est public d'office.
- La longueur d'une requête est lue **avant** son corps ; un corps trop grand, ou dont la longueur manque, n'est jamais lu.
- Chaque appel de l'atelier vérifie de nouveau : la clé existe, n'a pas expiré et n'a pas épuisé sa part ; la personne est toujours un compte du site (sujet `core.user`) ; la carte existe toujours et appartient à cette personne ; et c'est la carte pour laquelle la clé a été faite. Tout ce qui ne va pas reçoit la même réponse (403, même corps). Les mauvaises clés sont comptées par personne qui visite avec le limiteur du cœur (5 de suite, puis un blocage d'une heure, puis plus long).
- La clé voyage dans le **fragment** de l'adresse (`#t=…`), que le navigateur n'envoie jamais au serveur ; elle est retirée de la barre d'adresse au démarrage de l'atelier et n'est gardée qu'en mémoire. Elle n'est jamais écrite dans un journal, un message ou une adresse.

## Droits

- `cards.create` : créer, ouvrir l'atelier pour, modifier et supprimer **ses propres** cartes. Activé par défaut pour l'Administration et la Rédaction (la Rédaction a encore besoin d'accéder à la page du module, `business-card:open`, que la personne propriétaire du site accorde à un rôle en un clic).
- `cards.all` : voir toutes les cartes (avec une colonne Propriétaire et l'aperçu) et supprimer n'importe laquelle. Modifier une carte reste réservé à sa personne propriétaire. Activé par défaut pour l'Administration.

Chaque action relit la carte et vérifie la personne sur le serveur ; masquer un bouton n'est jamais la protection.

### Qui demande (à lire avant de publier une version)

Le cœur dit à un module ce qu'une personne peut faire (`ctx.can`) et, depuis la 0.66.0, qui regarde l'administration : `ctx.viewer` (`{ id, name }`, jamais une adresse e-mail). Chaque carte appartient à la personne qui l'a créée ; le seul endroit qui la lit est `lib/access.mjs`, `viewerOf`. Sans personne identifiée (`viewer` est nul), toute action est refusée et rien n'est listé, quels que soient les droits.

## Nettoyage quotidien

Une tâche retire les clés et les tickets expirés, les cartes (et les images, les publiques comprises) dont la personne propriétaire n'est plus un compte du site, efface une image publique dont la carte n'est pas publiée, et remet les compteurs en accord avec ce qui est stocké (calculés à partir des images elles-mêmes). Elle ne fait rien au sujet des personnes propriétaires quand le cœur répond une liste de comptes vide (un cœur sans le sujet : « inconnu », jamais « personne »).

- Une ligne d'images pèse jusqu'à 4 Mo, elle n'est donc **jamais listée** : l'atelier, l'aperçu et une suppression la lisent par son nom. Le stockage ne retire une ligne nommée que par un identifiant interne qu'un module ne peut pas connaître ; supprimer une carte efface donc ses images aussitôt et laisse une ligne d'environ 50 octets (`{ cardId, gone: true }`) ; le nettoyage la retire, ainsi que toute ligne d'images qui n'appartient à aucune carte (laissée par un incident).
- Le nettoyage lit les images 10 lignes à la fois (le seul endroit qui les lit toutes), et liste les cartes après les images, si bien qu'une carte créée entre-temps n'est jamais prise pour une carte manquante.
- Le cœur donne au module 200 comptes au plus et ne pagine pas ce sujet. Sur un site de 200 personnes ou plus, le module ne sait pas distinguer un compte supprimé d'un compte manquant : il ne retire rien, la clé d'atelier d'un compte supprimé fonctionne jusqu'à son terme (30 minutes), et **la carte publique d'un compte supprimé reste publique jusqu'à ce qu'une personne la retire du site**.
- Une personne qui visite et envoie 5 mauvaises clés est ralentie pendant une heure, et toutes celles qui ont la même empreinte (un réseau partagé) aussi. C'est un choix : il n'y a aucun compteur global que n'importe qui pourrait utiliser pour bloquer l'accès aux personnes qui créent des cartes.

## Limites

- Les polices sont celles du site (ou l'un des trois appariements, si le site en charge les familles). Si l'une ne peut pas être chargée, l'atelier dit laquelle a été remplacée ; le fichier utilise la police du système à sa place.
- La couleur du texte est corrigée en noir ou en blanc quand elle n'atteint pas un contraste de 4,5:1 sur le fond, et l'atelier le dit.
- Le cœur ne laisse pas un module choisir les en-têtes de réponse d'une page : la page de l'atelier demande au navigateur de n'envoyer aucun référent avec une balise meta, et de ne pas l'indexer avec `robots: "noindex"`. Les routes du module envoient elles-mêmes `Cache-Control: no-store` et `X-Content-Type-Options: nosniff`.
- L'aperçu d'une carte dans l'administration est une image `data:` construite à partir du brouillon ; elle ne passe jamais par une adresse publique.

## English

Each person of the team designs a business card in the colours and fonts of the site, then downloads it as a PDF for the printer (91 x 61 mm with a 3 mm bleed, the trimmed card is 85 x 55 mm) or as a PNG at 600 dpi. A card can then be **published** on a page of the site, `/card/<address>`, where anybody can download it.

**A card is private until its owner publishes it.** `/card` and `/card/<anything that is not a published card>` answer the 404 of the site. The studio, `/card/studio`, shows nothing without a key made from the administration.

### How it works

1. In the administration, **Create my card** (a name) or **Open the studio** on a card. Both go through a one-time link that is valid for a minute; the page then shows **Open the studio (valid for 30 minutes)**.
2. The studio draws the card in your browser, with the site logo and the QR code of the site address. One screen: the preview, large and sticky (left column on a computer, a band at the top on a phone, smaller while the keyboard is open), then three choices on thumbnails (**layout**, **theme**, **fonts**), three fields (name, role, sentence), **Download the card** (the only full button) and **Save** (quiet, 44 px high). Everything else is folded under **More options**: subtitle, text size, font of the name and of the other lines, free colours, logo (show, size, position), QR code (show, position), card background, printing (front only or front and back, bleed, PDF or PNG).
3. **Download** makes the file in the browser. The PDF is built from the very pixels of the PNG. **Save** sends the pictures and the recipe to the server, which keeps them as a **draft**.

### Layouts, themes, page background (version 1.1.0)

- **4 layouts** drawn by `scripts/render.js` (`layout()`, pure): Classic (left, accent rule), Centred (on the axis), Band (a foot band that carries the address and the QR code), Poster (the sentence becomes the picture, folded on 2 to 4 lines when it is long). Name 15 pt, role 7 pt in spaced capitals, sentence 7.5 pt, address 7 pt, 6 mm margin. The logo sizes stay 8, 11 and 14 mm.
- **9 themes**: **My site** first (background, text and accent of the site: `--v-bg`, `--v-fg`, `--v-accent`, as the studio already read them; the logo and the fonts of the site), then Ivory, Ink, Sage, Ocean, Plum, Pure white, Graphite, Powder rose. Free colours stay under "More options". Each thumbnail is a named `role="radio"` ("Ivory"…, "My site") in a `role="radiogroup"` that the arrow keys walk through.
- **3 font pairings** next to "Site fonts": Editorial (Cormorant Garamond + Inter), Clean (DM Sans), Poster (Oswald + Work Sans). **The core only loads the fonts the person chose under Appearance** and gives a module no address for the others: a pairing whose families the site does not load is replaced by the system font, and the studio says so ("Font replaced: …"), never silently.
- **Page background** ("My site" only): a gradient computed from the accent of the site to its second accent (a flat colour when it has one), **under a veil** of the background colour. The veil is the lowest opacity (55 to 92 %) for which the text AND the accent stay at 4.8:1 (4.5:1 plus a margin) on the **worst pixel**, a pure white one AND a pure black one, for every ink. When none does, the card falls back to the plain colour and the studio says so ("Page background too busy"). The core gives a module neither the image nor the patterns of the background of a skin (it exposes `ctx.theme`: colours, `gradient`, `accent2`): images and patterns are not done here.
- **Long texts**: never closer than 1.5 mm to the QR tile nor 2 mm to the logo (under a wide logo, the sentence of the Poster moves down); the sentence takes 3 lines at most, the size steps down but never under 7 pt (8 pt on a dark zone), then the text is cut cleanly with "…" and the studio says so. When the role has no room beside the name (Poster, wide logo), it goes under the sentence.
- **Printing rules, checked by `tests/business-card-render.test.mjs`**: text 7 pt at least; light text on a dark zone (relative luminance < 0.18, judged on the **zone** of the text, not on the theme) 8 pt and weight 500 at least; Cormorant 9 pt at least; text 4.5:1; an accent that does not read is never a text colour; the background runs to the edge of the sheet (bleed) and 5 mm of safety.
- **QR code**: a light tile of 20 mm, the code 15 mm at least up to 33 modules, a module of a whole number of pixels at 600 dpi, 3 modules of silence at least; a module under 0.41 mm (41 modules: an address of about 107 characters or more with the lightest error correction) is flagged. The background never touches the modules.
- **Cards saved before 1.1.0** open and redraw with their choices (colours, fonts, positions). The recipe gets two optional keys (`theme`, `fonts.pair`) and extra values (`back: "site"`, `logo.pos` and `qr.pos`: `"auto"`). **A card saved by 1.1.0 is not read by 1.0.x** (unknown keys): do not roll back on a card that is already saved.

### What is kept, and how it is limited

| What | Where | Limit |
|---|---|---|
| The recipe of a card (texts, choices, owner, address) | collection `cards`, one row per card | strict schema (unknown keys refused), texts of 80 characters, 4096 bytes a row |
| The pictures (front, back) | collection `images`, apart from the card, one row named by the address of the card: `{ cardId, draft, published, bytes }` | a PNG of 1.5 MB at most, **300 MB for the whole site** (one counter, moved atomically: it is the one that counts). The counter counts the bytes of the PNG files; the rows keep them as base64 text, a third larger, so the 300 MB are about 400 MB on disk |
| Cards | | 20 per person, 300 per site |
| Studio keys | collection `tokens`, only the SHA-256 hash of a key | 128 random bits, 30 minutes, one card, 10 saves and 20 pictures |

A save writes the **draft** only. The `published` part of the pictures is written by one place only: the publication actions of the administration.

### Publishing

In **My cards**, the **Published** switch publishes the card (on) or takes it off the site (off). **Preview and publication** shows the draft picture, says what becomes public, and has the one button **Publish the card** (**Replace the public card** when the drawing is newer than the public one).

- **What becomes public**: the front picture exactly as the owner sees it in the preview, the name, role and sentence the card had at that moment (the alternative text of the picture is built on the server from them), and the address and logo of the site, which are public already. Never an e-mail address, a phone number, or anything taken from the account. **The server checks the format of the picture, not what is drawn**: the owner publishes explicitly (a card starts private), the Administration sees every card with its public picture and can unpublish it, and each publication is written to the activity log (`card.publish`, `card.unpublish`) with the address of the card and nothing of what is on it.
- **Who**: only the owner (`cards.create`, the card read again on the server) publishes. `cards.all` can unpublish and delete any card, never publish in somebody's place; on other people's cards the switch is drawn only while a card is public, to turn it off.
- **A save never changes the public picture.** Publishing copies the draft front into `published` after checking it again (same PNG check as a save); republishing replaces it. There is one public picture per card, never a list.
- **Unpublishing, deleting the card, or deleting the account** erases the public picture and gives its bytes back to the counter. Unpublishing makes two writes, the flag first and the picture second, so nothing is served between them; deleting the card or the account removes the rows (the daily task finishes what a crash left). Copies may stay up to 5 minutes at visitors' browsers (`Cache-Control: public, max-age=300`, never `immutable`); the confirmation says so.
- **If a crash happens between the two writes** (the flag on the card, the picture in the row of pictures), nothing is served unless both agree, and the daily clean-up erases a public picture whose card is not published.

### The public card

`/card/<address>` (the address is the readable part and 6 random signs made when the card was created, for example `camille-k3x9q2`; the signs come from 32 letters and digits without the ambiguous ones, no `l`, `o`, `0`, `1`, so there are 32^6 = 1,073,741,824 (about a billion) endings for one name, drawn from the system's random source; there is no public list of cards): the published picture, **Download the image** (the PNG itself, `carte-<address>.png`, a plain link with the `download` attribute) and **Download as PDF**. The PDF is **made in the visitor's browser**, from the same PNG, by `scripts/pdf.js` (`CardPdf.pdfFromPngs`, the function the studio uses too): MediaBox 91 x 61 mm, TrimBox 85 x 55, BleedBox 91 x 61. A test checks that the pixels of the stored PNG are the pixels of the image inside that PDF, and that the PDF of the visitor and the PDF of the author are the same bytes. The server draws and builds nothing. The page has `robots: noindex` and loads two scripts (`pdf.js`, `public.js`), each under 32 KB.

The picture is served by `GET /m/<key>/file/<address>` (`image/png`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=300`).

#### One 404, and a limit

- One function (`notFound()` in `lib/public.mjs`) answers a badly formed address, an unknown one, a card that is not published and a card whose owner no longer exists: same status, same body, same headers (tested). The work before the answer is the same in the four cases: the card is read, then the owner, then the pictures.
- **The limit lives on the picture route only.** The core gives a page of the site no request, so the page cannot count visitors: `/card/<address>` answers the same 404 without a limit. The picture route counts the unknown addresses of a visitor (`ctx.api.visitor.fingerprint`) with the limiter of the core: 30 unknown addresses, then a neutral `429` with `Retry-After` (the first tier of the core: one hour), the same for every kind of unknown address. An address that exists is never refused and never counted. It is done with six keys of 5 failures each, because the core's limiter blocks a key after 5; the core's tiers rise afterwards (3, 5, 8 hours). There is no global counter (it would only hide ordinary typos: valid cards are never blocked anyway). Guessing an address needs its readable part first, then 30 bits.
- A route that does not reach the module (a last segment with a dot, for example) gets the 404 of the core.

### The server checks what it receives

- A picture is accepted only if it is a PNG with exactly 2150 x 1441 px (with bleed) or 2008 x 1299 px (without), 8 bits, and only the chunks `IHDR`, `IDAT`, `pHYs` and `IEND` (text, profile or metadata chunks are refused), with a good CRC on every chunk. **The server checks the format, not what is drawn**: a person who may create cards can draw anything. That is one reason nothing is public yet.
- The length of a request is read **before** its body; a body that is too large, or whose length is missing, is never read.
- Every call of the studio checks again: the key exists, has not expired and has not done its share; the person is still an account of the site (topic `core.user`); the card still exists and belongs to that person; and it is the card the key was made for. Anything wrong gets the same answer (403, same body). Wrong keys are counted per visitor with the limiter of the core (5 in a row, then a block of one hour, then longer).
- The key travels in the address **fragment** (`#t=…`), which the browser never sends to the server, is removed from the address bar when the studio starts, and is kept in memory only. It is never written to a journal, a message or a URL.

### Rights

- `cards.create`: create, open the studio for, change and delete **your own** cards. On by default for Administration and Editor (an editor still needs access to the module page, `business-card:open`, which the site owner grants to a role in one click).
- `cards.all`: see every card (with an Owner column and the preview) and delete any of them. Changing a card stays reserved to its owner. On by default for Administration.

Every action reads the card again and checks the person on the server; hiding a button is never the protection.

#### Who is asking (read this before releasing)

The core tells a module what a person may do (`ctx.can`) and, since 0.66.0, who looks at the administration: `ctx.viewer` (`{ id, name }`, never an e-mail). Every card belongs to the person who created it; the only place that reads it is `lib/access.mjs`, `viewerOf`. Without an identified person (`viewer` is null) every action is refused and nothing is listed, whatever the rights.

### Daily clean-up

A task removes expired keys and tickets, the cards (and pictures, public ones included) whose owner is no longer an account of the site, erases a public picture whose card is not published, and puts the counters back in line with what is stored (computed from the pictures themselves). It does nothing about owners when the core answers an empty account list (a core without the topic: "unknown", never "nobody").

- A row of pictures weighs up to 4 MB, so it is **never listed**: the studio, the preview and a deletion read it by its name. The store removes a named row only through an internal id a module cannot know, so deleting a card erases its pictures at once and leaves a row of about 50 bytes (`{ cardId, gone: true }`); the clean-up removes it, together with any row of pictures that belongs to no card (left by a crash).
- The clean-up reads the pictures 10 rows at a time (the only place that reads them all), and lists the cards after the pictures, so a card made meanwhile is never taken for a missing one.
- The core gives the module 200 accounts at most and does not page that topic. On a site of 200 people or more the module cannot tell a deleted account from a missing one: it removes nothing, the studio key of a deleted account works until it ends (30 minutes), and **a public card of a deleted account stays public until somebody unpublishes it**.
- One visitor who sends 5 wrong keys is slowed down for an hour, and so is everybody behind the same fingerprint (a shared network). This is chosen: there is no global counter that anyone could use to lock the authors out.

### Limits

- The fonts are the ones of the site (or one of the three pairings, when the site loads their families). If one cannot be loaded, the studio says which one was replaced; the file uses the system font for it.
- The text colour is corrected to black or white when it does not reach a 4.5:1 contrast on the background, and the studio says so.
- The core does not let a module choose the response headers of a page: the studio page asks the browser for no referrer with a meta tag and for no indexing with `robots: "noindex"`. The routes of the module send `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` themselves.
- The preview of a card in the administration is a `data:` picture built from the draft; it never goes through a public address.
