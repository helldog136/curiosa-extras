## Business cards 0.1.0: a new module (not published yet) / Cartes de visite 0.1.0 : un nouveau module (pas encore publié)

*EN: Business cards 0.1.0, new module, kept out of the catalogue until it is released. For Curiosa 0.62.0 or later. Nothing changes on a site that does not install it.*
*FR : Cartes de visite 0.1.0, nouveau module, gardé hors du catalogue jusqu'à sa publication. Pour Curiosa 0.62.0 ou plus. Rien ne change sur un site qui ne l'installe pas.*

### What changes for you / Ce qui change pour vous

- **EN: each person makes a business card in the colours and fonts of the site and downloads it as a PDF for the printer or as a PNG.** One sentence and one button are enough; eight folded groups hold the rest (identity, layout, colours, text, logo, background, QR code, printing). **FR : chaque personne compose une carte de visite aux couleurs et aux polices du site et la télécharge en PDF pour l'imprimeur ou en PNG.** Une phrase et un bouton suffisent ; huit groupes repliés gardent le reste (identité, modèle, couleurs, texte, logo, fond, QR code, impression).
- **EN: nothing is public in this version.** A card has no address on the site; the studio only opens from the administration. **FR : rien n'est public dans cette version.** Une carte n'a pas d'adresse sur le site ; l'atelier ne s'ouvre que depuis l'administration.
- **EN: two rights, "create your own business card" and "see and delete every business card".** **FR : deux droits, « créer sa propre carte de visite » et « voir et supprimer toutes les cartes de visite ».**

### For developers

- `business-card` is listed in `catalogue/unpublished.json`: it stays out of `catalogue/index.json` and has no version tag. It needs core 0.62.0 (conditional store writes and the failed-attempt limiter); the per-person ownership needs a core that gives modules `ctx.viewer` (see the README).
