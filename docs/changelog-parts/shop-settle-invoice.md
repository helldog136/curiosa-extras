## Statements between shops 0.1.0 (beta), and the settlement of network orders / Relevés entre boutiques 0.1.0 (bêta), et le règlement des commandes du réseau

*EN: A new module in beta, Statements between shops: one line per order another shop places with your workshop, a monthly statement per shop, « Mark as paid ». No money moves through the site.*
*FR : Un nouveau module en bêta, Relevés entre boutiques : une ligne par commande qu'une autre boutique passe à votre atelier, un relevé mensuel par boutique, « Marquer comme payé ». Aucun argent ne passe par le site.*

### What changes for you / Ce qui change pour vous

- **EN: a workshop takes an order only when the way of settling the other shop chose is ready.** The tab « Paired shops » says which one is missing and how to fix it.
- **FR : un atelier ne prend une commande que si le mode de règlement choisi par l'autre boutique est prêt.** L'onglet « Boutiques jumelées » dit lequel manque et comment y remédier.
- **EN: the way of settling is shown as « Statement of orders »: a list of orders, not an invoice.**
- **FR : le mode de règlement s'affiche « Relevé de commandes » : une liste de commandes, pas une facture.**
- **EN: a reused proof needs the same option and the same print zone; on the proof page, one card with two buttons; one row of filters in Messages.**
- **FR : une épreuve réutilisée demande la même option et la même zone d'impression ; sur la page de l'épreuve, une seule carte à deux boutons ; une seule rangée de filtres dans Messages.**

### For developers

- New contract `shop.settlement` v1 (`describe`, `open`, `status`, `onEvent`, `cancel`; states `due`, `pending`, `paid`, `held`, `released`, `cancelled`, `failed`), required `optional` by `shop`, which offers `shop.settlement.consumer` v1 (`check`, `notify`). Documented in `modules/shop/README.md`, « Settlement between shops ». New file `modules/shop/settlement.mjs`; new signed op `order.settle`; workshop network orders keep their verified quote and print zone.
- New module `shop-settle-invoice` 0.1.0 (beta, `catalogue/beta.json`, `minCore` 0.59.0): offers `shop.settlement` (mode `invoice`, `each`), right `settlement.manage` (sensitive), downloads `statement` and `lines` (CSV).
- `approvedArtworks` records keep `optionId` and `zone`; a record without them is never reused.
- New tests `tests/shop-settlement.test.mjs` and helper `tests/helpers/settlement.mjs` (`plugInvoice`, `plugMode`, `fakeMode`, `conformance`).
