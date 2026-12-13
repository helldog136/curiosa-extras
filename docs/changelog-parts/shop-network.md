## Shop 0.5.0 (beta): a network of shops / Boutique 0.5.0 (bêta) : un réseau de boutiques

*EN: Shop 0.5.0, still in beta, for test payments only. The shop network stays off until you declare the site runs on one server and set up a workshop, and no real payment is possible. Read « Beta limits » in the module's description before you try it.*
*FR : Boutique 0.5.0, toujours en bêta, pour des paiements de test seulement. Le réseau de boutiques reste éteint tant que vous ne déclarez pas que le site tourne sur un seul serveur et que vous ne mettez pas un atelier en place, et aucun paiement réel n'est possible. Lisez « Beta limits » dans la description du module avant de l'essayer.*

### What changes for you / Ce qui change pour vous

- **EN: Your shop can now make products for other shops, in a new tab « Workshop ».** **FR : Votre boutique peut maintenant fabriquer pour d'autres boutiques, dans un nouvel onglet « Atelier ».**
- **EN: Your shop can now offer a product to other shops, with its template image and its print zone.** **FR : Votre boutique peut maintenant proposer un produit à d'autres boutiques, avec son image de gabarit et sa zone d'impression.**
- **EN: Your shop can now pair with another shop, in a new tab « Paired shops », once both of you check the same control number.** **FR : Votre boutique peut maintenant se jumeler avec une autre boutique, dans un nouvel onglet « Boutiques jumelées », une fois le même nombre de contrôle vérifié des deux côtés.**
- **EN: Your shop can now sell a product made by a paired workshop, created in two fields.** **FR : Votre boutique peut maintenant vendre un produit fabriqué par un atelier jumelé, créé en deux champs.**
- **EN: Your shop can now send an order to the workshop once the customer's test payment is confirmed.** **FR : Votre boutique peut maintenant envoyer une commande à l'atelier une fois le paiement de test de la personne confirmé.**
- **EN: Your shop can now approve the workshop's proof before the product is made.** **FR : Votre boutique peut maintenant approuver l'épreuve de l'atelier avant la fabrication.**
- **EN: Your shop can now follow each order between shops step by step, and see what waits for you in « To do by you ».** **FR : Votre boutique peut maintenant suivre chaque commande entre boutiques étape par étape, et voir ce qui vous attend dans « À faire par vous ».**
- **EN: Your shop can now exchange text messages with a paired shop, in « Messages ».** **FR : Votre boutique peut maintenant échanger des messages écrits avec une boutique jumelée, dans « Messages ».**
- **EN: Your shop can now suspend or end a pairing; what waited during a suspension leaves only after you click « Send again ».** **FR : Votre boutique peut maintenant suspendre ou terminer un jumelage ; ce qui attendait pendant une suspension ne repart qu'après un clic sur « Envoyer de nouveau ».**
- **EN: Your shop can now pass on the erasure of a customer's details to the other shop, even after a pairing ends.** **FR : Votre boutique peut maintenant transmettre l'effacement des données d'une personne à l'autre boutique, même après la fin d'un jumelage.**
- **EN: On update, the shop asks for one more permission (keeping a sealed secret), adds three rights for the Administration (make products for other shops, pair the shop, handle orders between shops), and its public privacy summary now says a workshop receives the customer's name, address and country for workshop orders.** **FR : À la mise à jour, la boutique demande une permission de plus (garder un secret scellé), ajoute trois droits pour l'Administration (fabriquer pour d'autres boutiques, jumeler la boutique, traiter les commandes entre boutiques), et son résumé public de confidentialité dit maintenant qu'un atelier reçoit le nom, l'adresse et le pays de la personne pour les commandes d'atelier.**

### Known limits / Limites connues

- **EN: This beta takes test payments only; messages are text only; artwork supplied by a customer is not supported; the network needs a site on one server.** The module's « Beta limits » says what each limit means for you.
- **FR : Cette bêta ne prend que des paiements de test ; les messages sont écrits seulement ; les visuels fournis par la clientèle ne sont pas pris en charge ; le réseau demande un site sur un seul serveur.** La section « Beta limits » du module dit ce que chaque limite veut dire pour vous.

### For developers

- `shop` 0.3.2 to 0.5.0 (0.4.0 was never released on its own). Permission `secrets`; `minCore` stays 0.59.0. New rights `supplier.manage`, `network.pair`, `network.orders` (sensitive). New files: `supplier.mjs`, `supplieradmin.mjs` (workshop), `net.mjs`, `netaddr.mjs`, `pairing.mjs`, `netroutes.mjs`, `netadmin.mjs`, `pairadmin.mjs` (pairing), `netcatalog.mjs`, `netprice.mjs`, `netproduct.mjs` (catalogue, frozen quotes), `netorder.mjs`, `netorderadmin.mjs`, `netfrieze.mjs` (orders, proofs, « To do by you »), `desk.mjs`, `desknet.mjs` (messages), `settlement.mjs` (contract `shop.settlement` v1, see the two modules below).
- After a pairing ends, `erase.request` and `erase.receipt` still pass both ways for `ERASE_AFTER_END_MS` (90 days after the end); nothing else does.
- Tests: `tests/shop-supplier.test.mjs`, `tests/shop-pairing*.test.mjs`, `tests/shop-net*.test.mjs`, `tests/shop-network-catalog.test.mjs`, `tests/shop-desk.test.mjs`, `tests/shop-net-e2e.test.mjs`, `tests/shop-net-review.test.mjs`.
