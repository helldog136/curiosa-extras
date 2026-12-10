## Shop 0.3.2: the order button says why it is greyed / Boutique 0.3.2 : le bouton de commande dit pourquoi il est grisé

*EN: Shop 0.3.2. Nothing to set up.*
*FR : Boutique 0.3.2. Rien à régler.*

### What changes for you / Ce qui change pour vous

- **EN: with delivery zones, a line under the greyed order button says "Choose a country to continue".** It goes away once a country is chosen.
- **FR : avec des zones de livraison, une ligne sous le bouton de commande grisé dit « Choisissez un pays pour continuer ».** Elle disparaît dès qu'un pays est choisi.
- **EN: without a delivery country, the shipping section now says "Without a delivery country, some payments are not offered."**
- **FR : sans pays de livraison, la section Livraison dit maintenant « Sans pays de livraison, certains paiements sont écartés. »**
- **EN: the links to the legal notice and the terms of sale now open the pages.** They pointed at an address that did not exist.
- **FR : les liens vers les mentions légales et les conditions de vente ouvrent maintenant les pages.** Ils menaient à une adresse qui n'existait pas.

### For developers

- `shop` 0.3.1 to 0.3.2. New text `countryToContinue` (EN and FR), shown under the button only when the cart answers `shipping.reason: "country"`, with `aria-describedby` and `aria-live="polite"`. Changed text `shipNoCountryPayment`.
- The links to the legal pages (under the shop, on each legal page, in the cart and in the administration) used `/m/<key>/legal` and `/m/<key>/terms`: `/m/<key>/` serves only the module's routes, so they were not found. They now use the shop's own address (`/shop/legal`, with the visitor's language in front when it is not the site's). New test `tests/shop-checkout-hint.test.mjs` runs the real cart script against the real routes.
