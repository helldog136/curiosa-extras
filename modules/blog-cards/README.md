# Cartes de carrousel

Prépare des images de carrousel (JPEG pour Instagram, ou PNG) à partir d'un article publié du blog, à télécharger ou à partager depuis un téléphone.

*English version: see « English » below.*

## Utilisation

1. Publiez un article du blog.
2. Dans l'éditeur de l'article, la section « Cartes de carrousel » a un seul bouton, « Préparer les cartes ». Il ouvre la page des cartes de cet article.
3. La page dessine les cartes en bande : une carte d'ouverture (image ou nom du site, puis le titre), les cartes du texte, et une carte finale avec l'adresse du site. La case « Ajouter la carte finale » (cochée) ajoute ou retire la dernière carte. Chaque carte porte son numéro de page « n/x » en bas à droite, où x compte toutes les cartes, la carte finale comprise (« 6/6 » sur la dernière de six).
4. « Télécharger en JPEG (Instagram) » (le bouton principal) ou « Télécharger en PNG ». Sur un téléphone qui peut partager des fichiers, les cartes vont à la feuille de partage ; ailleurs, un seul zip, ou un seul fichier pour une seule carte.

Ce que dit la page :

- Sous les boutons (une région vivante polie) : l'avancement, le fichier téléchargé, et les avertissements du téléchargement (voir « Téléchargements »).
- Au-dessus de la bande : les avertissements qui demandent une action (un titre trop long, une image d'un autre site, une image de moins de 1080 px, des polices non chargées, un texte trop long pour une carte).
- Pendant le dessin des cartes : « Préparation des cartes… ». Une fois les cartes dessinées, ce message est vidé et masqué, si bien que la page n'affiche qu'un seul état (celui sous les boutons). `.bc [hidden]` est forcé à `display: none` : un skin qui affiche tous les paragraphes ne peut pas le faire revenir.

**Un seul réglage** : la phrase de la carte finale, une ligne par langue du site. Vide, c'est la phrase d'origine (« Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse] » en français, « Want to know more? Come to my site at [address] » en anglais). `[adresse]` ou `[address]` devient l'adresse du site, écrite en texte (une image n'a pas de lien).

## Seulement les articles publiés

Un article qui n'est pas publié (un brouillon, un article repassé en brouillon, un article planifié pour plus tard) ne donne aucune carte : la section de l'éditeur n'est pas affichée, et son adresse donne le même « page introuvable » qu'une adresse qui n'existe pas. La page ne lit les articles que par le cœur, qui ne donne que les articles publiés, et vérifie une seconde fois que la date de publication est arrivée. `tests/blog-cards-publication.test.mjs` prouve la règle sur le vrai cœur ; `tests/blog-cards-page.test.mjs` prouve seul la seconde vérification.

## Comment les cartes sont dessinées

La page est `/cartes/<adresse de l'article>` (ou `/cartes/<blog>/<adresse>` quand le site a plusieurs blogs), cachée des moteurs de recherche et dans aucun menu. Le serveur découpe l'article en cartes (`split.mjs`) pour chaque plafond de mots, de 45 à 15. Le script de la page (`scripts/cards.js`) attend les polices du site (3 secondes au plus), lit l'apparence du site sur les sondes, mesure le vrai texte, garde le premier plafond dont le texte tient dans chaque carte à 46 px ou plus, et dessine chaque carte dans un canvas sRGB de 1080 × 1350. Rien n'est envoyé et rien n'est enregistré.

- `split.mjs` : les phrases restent entières ; une carte contient 45 mots, 280 caractères et 2 paragraphes au plus ; un intertitre ouvre une carte et n'est jamais la dernière ligne ; une liste reste entière quand elle tient ; une citation garde le nom de la personne citée ; un long article se termine à sa sixième carte par « la suite sur le site ». Les abréviations comme « M. », « Dr. » ou « etc. » ne terminent pas une phrase. Ce que dit un `<script>` ou un `<style>` n'est jamais gardé. La fin « la suite sur le site » existe en français et en anglais seulement ; une autre langue reçoit celle en anglais.
- `closing.mjs` écrit la carte finale ; `names.mjs` fabrique des noms de fichiers sûrs (`<adresse>-01.jpg`, `<adresse>-instagram-jpeg.zip`) ; `zip.mjs` écrit un zip sans compression ; `contrast.mjs` mesure le contraste de deux couleurs (WCAG 2) ; `download.mjs` contient les choix du téléchargement ; `probes.mjs` écrit les sondes.

## Téléchargements

`scripts/export.js` fabrique les fichiers dans le navigateur, une fois que `scripts/cards.js` a dessiné les cartes.

1. **Contraste.** `cards.js` écrit sur la page la couleur de chaque texte dessiné et la couleur unie derrière lui (`data-bc-pairs`). Avant tout fichier, chaque paire est mesurée par rapport à 4,5 (WCAG AA, texte normal). Une paire sous 4,5, ou une couleur impossible à mesurer, **ne bloque pas** : le premier clic écrit un avertissement sous les boutons (la partie, comme « Numéro de carte », le contraste mesuré arrondi à l'inférieur, 4,5, et « Changez sa couleur dans l'apparence du site »), et le bouton cliqué devient « Télécharger quand même en JPEG » (ou en PNG). Un second clic dessus fabrique les fichiers. Chaque nouveau téléchargement redemande ; un nouveau dessin des cartes (la carte finale cochée ou décochée) oublie la confirmation. Il n'y a aucune fenêtre bloquante.
2. **JPEG (Instagram)** : 1080 × 1350, sRGB, posé sur du blanc (un JPEG n'a pas de transparence), qualité 0,92, puis 0,85, 0,78, 0,7, 0,6 et 0,5 tant qu'un fichier pèse plus de 8 Mo. Une carte encore au-dessus de 8 Mo à 0,5 ne donne aucun fichier, et un message.
3. **PNG** : 1080 × 1350, tel que dessiné. Son poids n'est pas vérifié : une image de 1080 × 1350 contient 5,8 Mo de pixels bruts, et un PNG de cette image reste près de cette taille au plus, sous les 8 Mo d'un JPEG.
4. **Remise.** Sur un écran tactile dont le navigateur peut partager ces fichiers (`navigator.canShare({ files })`), les fichiers image vont à la feuille de partage ; une feuille fermée ne fait rien de plus, une feuille refusée donne le téléchargement ordinaire. Ailleurs : un seul zip (`<adresse>-instagram-jpeg.zip` ou `-png.zip`), ou le fichier lui-même quand il n'y a qu'une carte.

Le cœur sert les scripts de page comme de simples fichiers (aucun import dans le navigateur). `scripts/export.js` porte donc une copie de `zip.mjs`, `contrast.mjs` et `download.mjs`, entre des repères ; `tests/blog-cards-download.test.mjs` échoue quand une copie diffère de son fichier. Après un changement de l'un d'eux : `node tests/helpers/blogCardsBundle.mjs --write`. Les deux scripts doivent rester sous 32 Ko (le cœur n'en sert pas plus).

## Parties de skin (contrat)

Le module déclare 12 parties, le maximum que le cœur accepte. **Leurs noms sont définitifs** : les skins s'y réfèrent, et un renommage casse tous les skins qui les habillent. Un skin qui n'en habille aucune donne des cartes sobres, aux couleurs et aux polices du site.

| Partie | Où | Ce que les cartes y lisent |
|---|---|---|
| `blog-cards.card` | le fond de chaque carte | fond (couleur, images, dégradés linéaires) ; sa couleur de texte et sa police se transmettent aux parties qu'il contient |
| `blog-cards.page` | une feuille posée sur le fond, à 48 px des bords | la boîte (fond, bordure, coins arrondis, une ombre) ; sans apparence, il n'y a pas de feuille |
| `blog-cards.card-title` | le titre de la carte d'ouverture et les intertitres | couleur, police, graisse, espacement des lettres, capitales |
| `blog-cards.card-text` | le texte des cartes et de la carte finale | couleur, police, graisse, espacement des lettres, capitales |
| `blog-cards.card-number` | la plaque du numéro de page « 2/6 » (en bas à droite), le nom du site (en haut à gauche), le nom de la personne citée | la boîte de la plaque (fond, images, bordure, coins arrondis, une ombre, largeur, hauteur, marge gauche) ; couleur, police, graisse, espacement des lettres, capitales des trois textes |
| `blog-cards.card-rule` | le filet sous un intertitre, les points d'une liste | la boîte ; largeur, et hauteur de 2 à 40 px |
| `blog-cards.card-ornament` | une image en bas des cartes de texte | images de fond ; hauteur jusqu'à 240 px, prise sur la place du texte |
| `blog-cards.card-corner` | les quatre coins, en miroir | images de fond, jusqu'à 200 px |
| `blog-cards.card-cover` | l'image de l'article sur la carte d'ouverture | coins arrondis, bordure, une ombre |
| `blog-cards.card-cta` | l'adresse sur la carte finale ; la boîte avec le nom du site quand l'article n'a pas d'image | la boîte et le texte (couleur, police, capitales) |
| `blog-cards.card-logo` | le logo du site sur la carte d'ouverture | hauteur (96 px au plus) |
| `blog-cards.card-quote` | le texte d'une citation | couleur, police, italique, espacement des lettres, capitales |

### Le numéro de page (en bas à droite)

- **Zone** : une plaque ancrée en bas à droite de la carte : bord droit à 1080 − 90 px (− 96 px avec une feuille), bas à 1350 − 90 px (− 96 px). 160 × 72 px sauf si le skin règle `width` et `height` sur `blog-cards.card-number` ; 240 × 160 px au plus, 48 px de haut au moins.
- **Texte** : « n/x », centré, 40 px ; quand il ne tient pas dans 240 px, jusqu'à 32 px. La plaque s'agrandit jusqu'à 240 px quand le numéro l'exige. La marge gauche de la partie compte, 14 px au plus (une marge plus grande est lue comme 14 px). Mesuré dans Chromium (sans-serif, 40 px) : « 12/12 » et « 99/99 » font 101 px de large, 129 px avec la marge, donc ils tiennent dans 160 px ; « 999/999 » (145 px) élargit la plaque à 173 px. Un carrousel a 8 cartes au plus (la carte d'ouverture, six cartes de texte, la carte finale).
- **Ordre de dessin** : le fond de la carte, la feuille, les coins (avec la zone de la plaque découpée), l'ornement (relevé au-dessus de la bande du numéro : 32 px au-dessus de la plaque), les textes (gardés au-dessus de la même bande), puis la plaque et son numéro, en dernier. Rien ne recouvre le numéro.
- **Avec un ornement pour ce coin** : donnez-le comme image de fond de `blog-cards.card-number` ; le numéro est écrit dedans.
- **Sans skin** : une pastille discrète, fond `var(--v-surface)`, bordure de 1 px `var(--v-line)`, texte `var(--v-fg)`. Son contraste est mesuré comme celui de tout texte sur une couleur unie (4,5 au moins, « Numéro de carte ») ; sur une image ou un dégradé il n'est pas mesuré (voir « Limites »).
- **Limite** : `blog-cards.card-number` habille aussi le nom du site et le nom de la personne citée. Un skin qui l'habille habille la plaque ET ces textes (la boîte n'est dessinée que pour la plaque).
- **Pourquoi pas de partie à part** : le cœur accepte 12 parties de skin par module au plus (`src/core/modules/skinDecl.ts:21`, `MODULE_SKIN_MAX_PARTS = 12`, utilisé à la ligne 60). Une 13ᵉ partie rend toute la déclaration invalide : chaque partie du module est alors ignorée, et les règles des skins pour ces cartes sont retirées.

### Règles pour les skins

- Lu : couleurs, polices, espacement des lettres, capitales, la couleur de fond, images de fond (`url(skin:…)`) et dégradés linéaires, en plusieurs couches, avec leur taille, leur position et leur répétition, une bordure simple (pleine, tiretée, pointillée, double), coins arrondis et une ombre simple.
- Non lu : `outline`, plusieurs ombres, ombres intérieures, dégradés radiaux, filtres et animations (une carte est une image fixe). Les tailles de police viennent du module.
- Une image doit venir du site lui-même : une image d'un autre site est écartée.
- Une police n'est ajoutée à un skin qu'avec une licence écrite (voir « Polices »).

## Polices

Le module n'embarque aucun fichier de police et ne charge rien d'un autre site. Les cartes utilisent, exactement :

- `var(--v-font)` : la police du site, pour le texte, les numéros et le nom du site ;
- `var(--sk-font-heading)`, sinon `var(--v-font)` : la police des titres du skin, pour les titres, l'adresse de fin et les citations ;
- `sans-serif` : la famille générique du navigateur, seulement quand le site ne donne ni l'une ni l'autre. C'est un mot-clé de CSS, pas un fichier de police : le navigateur choisit une police de l'appareil.

Le module ne nomme aucune famille de polices : il ne porte donc aucune licence de police. Les familles derrière `--v-font` et `--sk-font-heading` sont choisies par le site (cœur et skin) ; leurs licences appartiennent au cœur ou au skin qui les sert et ne sont **pas vérifiées ici**. Quand les polices ne sont pas chargées après 3 secondes, la page le dit et les cartes sont dessinées avec ce que le navigateur a.

## Limites

- **Contraste non mesuré** : un texte sur une image ou sur un dégradé (il n'y a pas de couleur unie derrière), et l'ombre ou la bordure d'une boîte de texte. Une couleur hors sRGB (`display-p3`, `oklch`…) n'est pas mesurée non plus : la page le dit par un avertissement, et le téléchargement attend un second clic.
- **Une feuille translucide** (`blog-cards.page`) n'est posée sur la couleur de la carte en dessous que lorsque les deux sont des couleurs sRGB et que la carte n'a ni image ni dégradé ; sinon la vérification la pose sur du blanc, ce qui peut différer de ce que montre la carte.
- **Polices** : le module n'en embarque aucune ; les licences des polices du site et du skin ne sont pas vérifiées ici (voir « Polices »).
- **Le poids du PNG** n'est pas vérifié (voir « Téléchargements » : un PNG de 1080 × 1350 reste près de 5,8 Mo au plus).
- Les fichiers JPEG viennent d'un canvas sRGB ; la question de savoir si un navigateur y écrit un profil de couleur n'est pas vérifiée (un fichier sans profil est lu comme sRGB).
- La feuille de partage d'un téléphone exige que le clic soit récent : après une longue préparation, un navigateur peut la refuser, et les cartes sont alors téléchargées.
- Une image de l'article venue d'un autre site est écartée : la première carte montre alors le nom du site.
- Le cœur donne les 200 articles publiés les plus récents d'un blog : un article plus ancien n'a pas de page de cartes.

## Tests

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-*.test.mjs`. Tous les articles, noms et sites des tests sont inventés.

`tests/blog-cards-render.test.mjs` compare le dessin à des références dans `tests/golden/blog-cards/` :

- **Partout** : `cards.js` tourne sur une doublure de la page avec un contexte 2D enregistreur ; chaque appel de dessin (forme, texte, police, couleur, position) de six cartes (ouverture, texte, intertitre, liste, citation, finale) doit être égal à `draw-log.json`. Les largeurs de texte viennent d'une règle (caractères × taille × 0,55), pas d'une vraie police.
- **Là où Chromium et Playwright existent** : la vraie page est dessinée dans Chromium, chaque carte est réduite à 108 × 135 et comparée à `card-<n>.png` (différence moyenne de 4/255 au plus, 2 % de pixels très éloignés au plus). Ailleurs, cette partie est sautée, et la sortie du test le dit.
- **Non mesuré** : les vrais pixels en pleine taille, le rendu d'une police donnée (les polices diffèrent d'une machine à l'autre, d'où la tolérance), un petit changement de couleur sur une petite zone dans Chromium (le dessin enregistré l'attrape), les images, les skins avec images, et d'autres navigateurs que Chromium.

Après un changement voulu du dessin : `BLOG_CARDS_WRITE_REFS=1 CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-render.test.mjs`, puis regardez les images avant de les valider.

## English

Prepares, from a published blog article, images ready for a carousel (JPEG for Instagram, or PNG), to download or to share from a phone.

### Use

1. Publish an article of the blog.
2. In the editor of the article, the section "Carousel cards" has one button, "Prepare the cards". It opens the page of the cards of this article.
3. The page draws the cards in a strip: an opening card (picture or site name, then the title), the cards of the text, and a closing card with the address of the site. The box "Add the closing card" (ticked) adds or removes the last one. Every card carries its page number "n/x" at the bottom right, where x counts every card, the closing card included ("6/6" on the last of six).
4. "Download as JPEG (Instagram)" (the main button) or "Download as PNG". On a phone that can share files, the cards go to the share sheet; elsewhere one zip, or one file for a single card.

What the page says:

- Under the buttons (a polite live region): the progress, the file downloaded, and the warnings of the download (see "Downloads").
- Above the strip: the warnings that need an action (a title too long, a picture from another site, a picture under 1080 px, fonts not loaded, a text too long for a card).
- While the cards are drawn: "Preparing the cards…". Once they are drawn, this message is emptied and hidden, so the page shows one status only (the one under the buttons). `.bc [hidden]` is forced to `display: none`, so a skin that shows every paragraph cannot bring it back.

**One setting**: the sentence of the closing card, one line per language of the site. Empty, it is the original sentence ("Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse]" in French, "Want to know more? Come to my site at [address]" in English). `[adresse]` or `[address]` becomes the address of the site, written as text (an image has no link).

### Only published articles

An article that is not published (a draft, an article taken back to draft, an article planned for later) gives no card: the section of the editor is not shown, and its address gives the same "page not found" as an address that does not exist. The page reads articles only through the core, which gives published articles only, and checks once more that the publication date has come. `tests/blog-cards-publication.test.mjs` proves the rule on the real core; `tests/blog-cards-page.test.mjs` proves the second check alone.

### How the cards are drawn

The page is `/cartes/<address of the article>` (or `/cartes/<blog>/<address>` when the site has several blogs), hidden from search engines and in no menu. The server cuts the article into cards (`split.mjs`) for every ceiling of words, from 45 down to 15. The script of the page (`scripts/cards.js`) waits for the fonts of the site (3 seconds at most), reads the look of the site on the probes, measures the real text, keeps the first ceiling whose text fits every card at 46 px or more, and draws each card in a 1080 × 1350 sRGB canvas. Nothing is sent and nothing is stored.

- `split.mjs`: sentences stay whole; a card holds 45 words, 280 characters and 2 paragraphs at most; a heading opens a card and is never the last line; a list stays whole when it fits; a quote keeps its author; a long article ends on its sixth card with "read more on the site". Abbreviations such as "M.", "Dr." or "etc." do not end a sentence. What a `<script>` or a `<style>` says is never kept. The ending "read more on the site" exists in French and English only; another language gets the English one.
- `closing.mjs` writes the closing card; `names.mjs` makes safe file names (`<address>-01.jpg`, `<address>-instagram-jpeg.zip`); `zip.mjs` writes a zip without compression; `contrast.mjs` measures the contrast of two colours (WCAG 2); `download.mjs` holds the choices of the download; `probes.mjs` writes the probes.

### Downloads

`scripts/export.js` makes the files in the browser, after `scripts/cards.js` has drawn the cards.

1. **Contrast.** `cards.js` writes on the page the colour of every text it drew and the solid colour behind it (`data-bc-pairs`). Before any file, every pair is measured against 4.5 (WCAG AA, normal text). A pair under 4.5, or a colour that cannot be measured, **does not block**: the first click writes a warning under the buttons (the part, such as "Card number", the measured contrast rounded down, 4.5, and "change its colour in the look of the site"), and the button clicked becomes "Download as JPEG anyway" (or PNG). A second click on it makes the files. Every new download asks again; a new drawing of the cards (the closing card ticked or unticked) forgets the confirmation. There is no blocking window.
2. **JPEG (Instagram)**: 1080 × 1350, sRGB, laid on white (a JPEG has no transparency), quality 0.92, then 0.85, 0.78, 0.7, 0.6 and 0.5 while a file weighs more than 8 MB. A card still over 8 MB at 0.5 gives no file and a message.
3. **PNG**: 1080 × 1350, as drawn. Its weight is not checked: a 1080 × 1350 picture holds 5.8 MB of raw pixels, and a PNG of it stays near that size at most, under the 8 MB of a JPEG.
4. **Hand-over.** On a touch screen whose browser can share these files (`navigator.canShare({ files })`), the image files go to the share sheet; a closed sheet does nothing more, a refused one gives the ordinary download. Elsewhere: one zip (`<address>-instagram-jpeg.zip` or `-png.zip`), or the file itself when there is only one card.

The core serves page scripts as plain files (no import in the browser). `scripts/export.js` therefore carries a copy of `zip.mjs`, `contrast.mjs` and `download.mjs`, between marks; `tests/blog-cards-download.test.mjs` fails when a copy differs from its file. After a change of one of them: `node tests/helpers/blogCardsBundle.mjs --write`. Both scripts must stay under 32 KB (the core serves no more).

### Skin parts (contract)

The module declares 12 parts, the most the core accepts. **Their ids are final**: skins refer to them, and a rename breaks every skin that styles them. A skin that styles none of them gives sober cards in the colours and fonts of the site.

| Part | Where | What the cards read on it |
|---|---|---|
| `blog-cards.card` | the background of every card | background (colour, pictures, linear gradients); its text colour and font reach the parts inside |
| `blog-cards.page` | a sheet laid on the background, 48 px from the edges | the box (background, border, rounded corners, one shadow); with no look, there is no sheet |
| `blog-cards.card-title` | the title of the opening card and the headings | colour, font, weight, letter spacing, capitals |
| `blog-cards.card-text` | the text of the cards and of the closing card | colour, font, weight, letter spacing, capitals |
| `blog-cards.card-number` | the plate of the page number "2/6" (bottom right), the site name (top left), the author of a quote | the box of the plate (background, pictures, border, rounded corners, one shadow, width, height, left padding); colour, font, weight, letter spacing, capitals of the three texts |
| `blog-cards.card-rule` | the line under a heading, the dots of a list | the box; width, and height from 2 to 40 px |
| `blog-cards.card-ornament` | a picture at the bottom of the cards of text | background pictures; height up to 240 px, taken from the room of the text |
| `blog-cards.card-corner` | the four corners, mirrored | background pictures, up to 200 px |
| `blog-cards.card-cover` | the picture of the article on the opening card | rounded corners, border, one shadow |
| `blog-cards.card-cta` | the address on the closing card; the box with the site name when the article has no picture | the box and the text (colour, font, capitals) |
| `blog-cards.card-logo` | the logo of the site on the opening card | height (96 px at most) |
| `blog-cards.card-quote` | the text of a quote | colour, font, italic, letter spacing, capitals |

#### The page number (bottom right)

- **Zone**: a plate anchored at the bottom right of the card: right edge at 1080 − 90 px (− 96 px with a sheet), bottom at 1350 − 90 px (− 96 px). 160 × 72 px unless the skin sets `width` and `height` on `blog-cards.card-number`; 240 × 160 px at most, 48 px high at least.
- **Text**: "n/x", centred, 40 px; when it does not fit 240 px, down to 32 px. The plate grows up to 240 px when the number needs it. The left padding of the part counts, 14 px at most (a larger one is read as 14 px). Measured in Chromium (sans-serif, 40 px): "12/12" and "99/99" are 101 px wide, 129 px with the padding, so they fit 160 px; "999/999" (145 px) widens the plate to 173 px. A carousel has 8 cards at most (the opening card, six cards of text, the closing card).
- **Order of drawing**: the card background, the sheet, the corners (with the zone of the plate cut out), the ornament (lifted above the band of the number: 32 px above the plate), the texts (kept above the same band), then the plate and its number, last. Nothing covers the number.
- **With an ornament for this corner**: give it as the background picture of `blog-cards.card-number`; the number is written inside it.
- **Without a skin**: a discreet pill, `var(--v-surface)` background, 1 px `var(--v-line)` border, `var(--v-fg)` text. Its contrast is measured like every text on a solid colour (4.5 at least, "Card number"); on a picture or a gradient it is not measured (see "Limits").
- **Limit**: `blog-cards.card-number` also styles the site name and the author of a quote. A skin that styles it styles the plate AND these texts (the box is drawn for the plate only).
- **Why no part of its own**: the core accepts 12 skin parts per module at most (`src/core/modules/skinDecl.ts:21`, `MODULE_SKIN_MAX_PARTS = 12`, used at line 60). A 13th part makes the whole declaration invalid: every part of the module is then ignored, and the rules of the skins for these cards are taken out.

#### Rules for skins

- Read: colours, fonts, letter spacing, capitals, the background colour, background images (`url(skin:…)`) and linear gradients, in several layers, with their size, position and repetition, a simple border (solid, dashed, dotted, double), rounded corners and one simple shadow.
- Not read: `outline`, several shadows, inset shadows, radial gradients, filters and animations (a card is a still image). Font sizes come from the module.
- A picture must come from the site itself: a picture from another site is left out.
- A font is added to a skin only with a written licence (see "Fonts").

### Fonts

The module embeds no font file and loads nothing from another site. The cards use, exactly:

- `var(--v-font)`: the font of the site, for the text, the numbers and the site name;
- `var(--sk-font-heading)`, else `var(--v-font)`: the font of the headings of the skin, for the titles, the closing address and the quotes;
- `sans-serif`: the generic family of the browser, only when the site gives neither. It is a keyword of CSS, not a font file: the browser picks a font of the device.

The module names no font family of its own, so it carries no font licence. The families behind `--v-font` and `--sk-font-heading` are chosen by the site (core and skin); their licences belong to the core or to the skin that serves them and are **not checked here**. When the fonts are not loaded after 3 seconds, the page says so and the cards are drawn with what the browser has.

### Limits

- **Contrast not measured**: a text on a picture or on a gradient (there is no solid colour behind it), and the shadow or border of a text box. A colour outside sRGB (`display-p3`, `oklch`…) is not measured either: the page says so with a warning, and the download waits for a second click.
- **A translucent sheet** (`blog-cards.page`) is laid on the colour of the card under it only when both are sRGB colours and the card has no picture or gradient; otherwise the check lays it on white, which can differ from what the card shows.
- **Fonts**: the module embeds none; the licences of the fonts of the site and of the skin are not checked here (see "Fonts").
- **PNG weight** is not checked (see "Downloads": a 1080 × 1350 PNG stays near 5.8 MB at most).
- The JPEG files come from an sRGB canvas; whether a browser writes a colour profile in them is not checked (a file without one is read as sRGB).
- The share sheet of a phone needs the click to be recent: after a long preparation a browser can refuse it, and the cards are then downloaded.
- A picture of the article from another site is left out: the first card then shows the name of the site.
- The core gives the 200 most recent published articles of a blog: an older one has no page of cards.

### Tests

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-*.test.mjs`. All articles, names and sites in the tests are invented.

`tests/blog-cards-render.test.mjs` compares the drawing with references in `tests/golden/blog-cards/`:

- **Everywhere**: `cards.js` runs on a stand-in of the page with a recording 2D context; every drawing call (shape, text, font, colour, position) of six cards (opening, text, heading, list, quote, closing) must equal `draw-log.json`. Text widths come from a rule (characters × size × 0.55), not from a real font.
- **Where Chromium and Playwright exist**: the real page is drawn in Chromium, each card is shrunk to 108 × 135 and compared with `card-<n>.png` (mean difference 4/255 at most, 2 % of pixels far apart at most). Elsewhere this part is skipped, said in the test output.
- **Not measured**: the real pixels at full size, the rendering of a given font (fonts differ between machines, hence the tolerance), a small change of colour on a small area in Chromium (the recorded drawing catches it), pictures, skins with pictures, and other browsers than Chromium.

After a wanted change of the drawing: `BLOG_CARDS_WRITE_REFS=1 CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/blog-cards-render.test.mjs`, then look at the pictures before committing them.
