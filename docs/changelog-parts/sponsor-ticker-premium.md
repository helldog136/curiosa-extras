## Sponsor ticker 1.9.0 and Partnerships 2.8.2: the "Premium partners" overlay element, and a refused logo you can see / Sponsor ticker 1.9.0 et Partenariats 2.8.2 : l'élément d'overlay « Partenaires premium », et un logo refusé que l'on voit

*EN: a small constant frame shows your premium partners one after the other on stream. Nothing changes until you add the element to an overlay page. Needs Curiosa 0.57.0 (unchanged); the premium partners themselves come from Partnerships 2.8.0 or later.*
*FR : un petit cadre montre vos partenaires premium l'un après l'autre à l'antenne. Rien ne change tant que vous n'ajoutez pas l'élément à une page d'overlay. Demande Curiosa 0.57.0 (inchangé) ; les partenaires premium viennent de Partenariats 2.8.0 ou plus.*

### What changes for you / Ce qui change pour vous

- **EN: new overlay element "Premium partners".** Each premium partner takes a turn of its logo, its tagline, then its chat command (for example `!etoile_nord`); an empty page is skipped. Its share sets how often it comes round, never how long it stays. No premium partner: nothing on screen. Options: pace, how a page arrives, a single pulse of the command, logo alone without a tagline; the seconds per page are under "More options" of the module.
- **FR : nouvel élément d'overlay « Partenaires premium ».** Chaque partenaire premium a un tour : son logo, son accroche, puis sa commande de chat (par exemple `!etoile_nord`) ; une page vide est sautée. Sa part règle la fréquence de passage, jamais la durée. Aucun partenaire premium : rien à l'écran. Options : rythme, arrivée d'une page, une seule pulsation de la commande, logo seul sans accroche ; les secondes par page sont sous « Plus d'options » du module.
- **EN: the plate of the element is dark by default** (option "Background": dark or light), a partner at 0 % is never sent to the public page, and the "Length of the movement" of the sponsor banner now defaults to 0.25 s (0.8 s at most) with its two tautological help lines removed.
- **FR : le fond de l'élément est sombre par défaut** (option « Fond » : sombre ou clair), un partenaire à 0 % n'est jamais envoyé à la page publique, et la « Durée du mouvement » du bandeau sponsors vaut 0,25 s par défaut (0,8 s au plus), sans ses deux aides tautologiques.
- **EN: a "Length of the movement" you saved between 0.8 and 2 seconds is still used, but the settings form will ask for 0.8 or less the next time you save.**
- **FR : une « Durée du mouvement » enregistrée entre 0,8 et 2 secondes reste utilisée, mais le formulaire demandera 0,8 ou moins à la prochaine sauvegarde.**
- **EN: new assistant tool `premium_carousel_read`** (read only, granted by default): who comes round, how often, what each turn shows.
- **FR : nouvel outil d'assistant `premium_carousel_read`** (lecture seule, accordé par défaut) : qui passe, à quelle fréquence, ce que montre chaque tour.
- **EN: Partnerships 2.8.2: the logo of a premium partner stays in sight in the edit window**, and when the Editors are refused a change of logo without the right to change a premium partner's name and logo, those two fields are shown as locked (Administration only) instead of being refused after saving.
- **FR : Partenariats 2.8.2 : le logo d'un partenaire premium reste visible dans la fenêtre « Modifier »**, et quand la Rédaction se voit refuser un changement de logo, sans le droit de changer le nom et le logo d'un partenaire premium, ces deux champs sont montrés verrouillés (Administration seulement) au lieu d'être refusés après l'enregistrement.

### For developers / Pour les développeurs

- Sponsor ticker 1.9.0 (`minCore` 0.57.0 unchanged, no migration): `premium.mjs`, routes `premium` and `premium/data`, element `premium` (scale 320×88, `tvScale`, `demo`), 3 folded number settings, tool `premium_carousel_read`. Consumes `partnership.partner` `{ id!, title!, tier!, logo?, hook?, command?, share? }`, `sponsor.command` `{ sponsorId!, name! }` and `partner?` on `sponsor.card`. Same smoothed draw as "Appearance frequency" (`weightedPick`), copied as text into the page.
- The reused topic: `sponsor.promo` (chat promotion events `{ sponsorId, ts }`) carries no command name, so it is not used here; `sponsor.command` (lot 2) is the source of the command.
- Partnerships 2.8.2: `logo` is `folded: false` on a premium file; `savePartner` adds `error` (with the key `premiumLogoDenied`) when the logo is the refused field (the core cannot mark a picture field under the field itself).
- Tests: `tests/sponsor-ticker-premium.test.mjs` (draw frequencies, 0 %, all at 0 %, single, no immediate repeat, pages and empty pages, no premium, reduced motion, schemas, a fake clock in Chromium), `tests/tv-sponsor-ticker-premium.test.mjs`, `tests/partnerships-premium-rights.test.mjs`.
