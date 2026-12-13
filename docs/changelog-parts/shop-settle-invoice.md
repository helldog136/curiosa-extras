## Statements between shops 0.1.0 (beta) / Relevés entre boutiques 0.1.0 (bêta)

*EN: A new module in beta, for a workshop of the shop network. No money moves through the site.*
*FR : Un nouveau module en bêta, pour un atelier du réseau de boutiques. Aucun argent ne passe par le site.*

### What changes for you / Ce qui change pour vous

- **EN: Your shop can now keep one line for each order another shop places with your workshop, and a monthly statement of orders for each shop.** **FR : Votre boutique peut maintenant garder une ligne par commande qu'une autre boutique passe à votre atelier, et un relevé de commandes mensuel par boutique.**
- **EN: Your shop can now mark a line as paid once the money arrived outside the site.** **FR : Votre boutique peut maintenant marquer une ligne comme payée une fois l'argent arrivé en dehors du site.**
- **EN: Your shop can now download a statement, or every line, as a file for a spreadsheet.** **FR : Votre boutique peut maintenant télécharger un relevé, ou toutes les lignes, dans un fichier pour un tableur.**
- **EN: Your workshop now takes an order only when the way of settling chosen by the other shop is ready; the tab « Paired shops » says what is missing.** **FR : Votre atelier ne prend maintenant une commande que si le mode de règlement choisi par l'autre boutique est prêt ; l'onglet « Boutiques jumelées » dit ce qui manque.**

### Known limits / Limites connues

- **EN: A statement of orders is a list of orders, not an invoice.** The module's « Beta limits » says what each limit means for you.
- **FR : Un relevé de commandes est une liste de commandes, pas une facture.** La section « Beta limits » du module dit ce que chaque limite veut dire pour vous.

### For developers

- New module `shop-settle-invoice` 0.1.0 (beta, `catalogue/beta.json`, `minCore` 0.59.0): offers `shop.settlement` v1 (mode `invoice`), right `settlement.manage` (sensitive), downloads `statement` and `lines`. Contract `shop.settlement` v1 and `shop.settlement.consumer` v1: `modules/shop/README.md`, « Settlement between shops ». Tests: `tests/shop-settlement.test.mjs`, helper `tests/helpers/settlement.mjs`.
