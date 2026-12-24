# Sponsors — module communautaire de Curiosa

Affiche vos sponsors et leurs codes promo sur le site. Un module **à contenu** : l'éditeur multilingue, les pages
publiques (`/sponsors`, `/sponsors/<sponsor>`), le sitemap et les liens courts `/go/sponsors/<sponsor>` viennent du cœur.

Ce que ce module ajoute :

- **La mention de partenariat**, affichée au-dessus de la liste et de chaque page de sponsor (réglable, une par langue).
  La réglementation sur la publicité d'influence l'exige : elle ne peut pas être oubliée.
- **Un champ « Partenaire »** : une référence vers une fiche du module *Partenariats* (liste déroulante). Rien de ce
  lien n'apparaît sur le site public.
- **Le sujet `sponsor.card`** (nom, texte, lien, code, logo, date) qui alimente les overlays — l'overlay *Overlay
  sponsors* le digère, sans que ce module le connaisse. Le logo vient de l'image du sponsor, à défaut du logo du partenaire. Depuis 1.3.0 la carte porte aussi `partner` (facultatif) : l'identifiant de la fiche Partenariats liée, absent sans lien.
- **Le niveau premium (1.4.0)** : une partie « À l'écran » dans chaque fiche (premium oui/non, accroche de 45 caractères, commande de chat ; accroche et commande peuvent rester vides) et un onglet « À l'écran » (tableau des fiches publiées avec recherche et interrupteur, fenêtre « Modifier » avec les parts quand il y a au moins deux fiches premium). La donnée est rangée dans le stockage du module, une ligne par fiche (`tier`, `hook`, `command`, `share`), **jamais** dans les champs de la page publique. Les parts des fiches premium **publiées** font toujours 100 : une nouvelle fiche premium prend une part égale, une fiche dépubliée ou supprimée rend la sienne, un brouillon peut être premium et prend sa part à la publication, 0 % reste premium sans affichage. Le droit `premium.edit` (Administration oui, Rédaction non) est vérifié par chaque action, côté serveur. Les outils MCP `sponsor_premium_list` et `sponsor_premium_set` (niveau publication, désactivé d'office) font la même chose.
- **Le sujet `sponsor.card`** porte en plus `tier`, `hook`, `command` et `share` pour une fiche premium seulement. `sponsor.command` ne change pas.
- **Reprise des partenaires premium** : une tâche reprend, une seule fois par partenaire, les partenaires premium du module Partenariats vers leur fiche (fiche liée par `partner`, sinon fiche dont le titre est exactement le nom, casse et accents ignorés). Une ligne existante n'est jamais écrasée ; un partenaire sans fiche (ou avec plusieurs) est signalé dans l'onglet « À l'écran ». Un brouillon n'est pas visible d'un module : son partenaire attend la publication.
- Actions MCP éditoriales générées par le cœur : un assistant peut proposer des **brouillons** de sponsors, jamais les publier.

Plusieurs instances possibles (une liste de sponsors par chaîne, par exemple).
