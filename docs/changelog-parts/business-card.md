## Business cards 0.1.0: a new module / Cartes de visite 0.1.0 : un nouveau module

*EN: Business cards 0.1.0, new module. For Curiosa 0.66.0 or later. Nothing changes on a site that does not install it.*
*FR : Cartes de visite 0.1.0, nouveau module. Pour Curiosa 0.66.0 ou plus. Rien ne change sur un site qui ne l'installe pas.*

### What changes for you / Ce qui change pour vous

- **EN: each person designs a business card in the colours and fonts of your site and downloads it as a PDF for the printer (85 x 55 mm with a 3 mm bleed) or as a PNG.** **FR : chaque personne compose une carte de visite aux couleurs et aux polices de votre site et la télécharge en PDF pour l'imprimeur (85 x 55 mm avec 3 mm de fond perdu) ou en PNG.**
- **EN: a card is private until its owner publishes it; then it has its own page on the site, with the image and a PDF made in the visitor's browser.** **FR : une carte est privée tant que sa personne propriétaire ne la publie pas ; elle a alors sa propre page sur le site, avec l'image et un PDF fabriqué dans le navigateur de la personne qui visite.**
- **EN: publishing shows what becomes public (the picture, the name, the role and the sentence of the card, the site address); you can take a card off the site with one switch, and the Administration can do so for any card.** **FR : la publication dit ce qui devient public (l'image, le nom, le rôle et la phrase de la carte, l'adresse du site) ; une carte se retire du site d'un geste, et l'Administration peut le faire pour toutes.**

### For developers

- Needs core 0.66.0 (`ctx.viewer`). The public side is `/card/<address>` (the module `basePath`) and `GET /m/<key>/file/<address>`; one `notFound()` for every address that is not public, and the limit on unknown addresses is on the picture route only (a page of the site has no request). See the README of the module.
