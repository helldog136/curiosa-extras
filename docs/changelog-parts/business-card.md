## Business cards 0.1.0: a new module (not published yet) / Cartes de visite 0.1.0 : un nouveau module (pas encore publié)

*EN: Business cards 0.1.0, new module, kept out of the catalogue until it is released. For Curiosa 0.66.0 or later. Nothing changes on a site that does not install it.*
*FR : Cartes de visite 0.1.0, nouveau module, gardé hors du catalogue jusqu'à sa publication. Pour Curiosa 0.66.0 ou plus. Rien ne change sur un site qui ne l'installe pas.*

### What changes for you / Ce qui change pour vous

- **EN: each person makes a business card in the colours and fonts of the site and downloads it as a PDF for the printer or as a PNG.** One sentence and one button are enough; eight folded groups hold the rest (identity, layout, colours, text, logo, background, QR code, printing). **FR : chaque personne compose une carte de visite aux couleurs et aux polices du site et la télécharge en PDF pour l'imprimeur ou en PNG.** Une phrase et un bouton suffisent ; huit groupes repliés gardent le reste (identité, modèle, couleurs, texte, logo, fond, QR code, impression).
- **EN: a card is private until its owner publishes it.** Then it has its own page on the site with the image and a PDF made in the visitor's browser; a switch takes it off the site, and the Administration can do so for any card. **FR : une carte est privée tant que sa personne propriétaire ne la publie pas.** Elle a alors sa propre page sur le site, avec l'image et un PDF fabriqué dans le navigateur de la personne qui visite ; un interrupteur la retire du site, et l'Administration peut le faire pour toutes les cartes.
- **EN: publishing says what becomes public** (the picture you see, the name, the role and the sentence of the card, the site address). **FR : la publication dit ce qui devient public** (l'image que vous voyez, le nom, le rôle et la phrase de la carte, l'adresse du site).
- **EN: two rights, "create your own business card" and "see and delete every business card".** **FR : deux droits, « créer sa propre carte de visite » et « voir et supprimer toutes les cartes de visite ».**

### For developers

- `business-card` is listed in `catalogue/unpublished.json`: it stays out of `catalogue/index.json` and has no version tag. It needs core 0.66.0: conditional store writes and the failed-attempt limiter (0.62.0) and `ctx.viewer` for the per-person ownership (0.66.0).
- Public side: `/card/<address>` and `GET /m/<key>/file/<address>`. One `notFound()` for every address that is not public; the limit on unknown addresses (30, then a neutral 429) is on the picture route only, because a page of the site is not given the request. See the README of the module.
