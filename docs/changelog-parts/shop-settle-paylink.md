## Payment link between shops 0.1.0 (beta, test mode only) / Lien de paiement entre boutiques 0.1.0 (bêta, mode test seulement)

*EN: A new module in beta, test mode only: a payment link for each order another shop places with your workshop, made by your own payment module. The order is made once the payment is read back as paid.*
*FR : Un nouveau module en bêta, mode test seulement : un lien de paiement pour chaque commande qu'une autre boutique passe à votre atelier, créé par votre propre module de paiement. La commande se fabrique une fois le paiement relu comme payé.*

### What changes for you / Ce qui change pour vous

- **EN: a workshop can offer a second way of settling, « Payment link (test) », in its window (folded field « Ways of settling »).**
- **FR : un atelier peut proposer un second mode de règlement, « Lien de paiement (test) », dans sa fenêtre (champ replié « Modes de règlement »).**
- **EN: the shop that sells sees « Pay » on the order's page, in its ticket and in « To do by you ».**
- **FR : la boutique qui vend voit « Payer » sur la page de la commande, dans son ticket et dans « À faire par vous ».**
- **EN: with a statement of orders, the shop that sells reads « Paid, according to the workshop »; « Mark as paid » is shown only on the lines to be paid; « Degraded » is said once, on its card, with one main button.**
- **FR : avec un relevé de commandes, la boutique qui vend lit « Payé, selon l'atelier » ; « Marquer comme payé » n'apparaît que sur les lignes à payer ; « Dégradé » n'est dit qu'une fois, sur sa carte, avec un seul bouton principal.**
- **EN: « Pay » writes the host of the payment page in clear (« You will leave this site for … ») and opens it in a new tab; on the order's ticket it is the one main button. An address that is not https on a public name is refused; a payment module that declares the hosts of its pages is held to them.**
- **FR : « Payer » écrit en clair l'hôte de la page de paiement (« Vous quitterez ce site pour … ») et l'ouvre dans un nouvel onglet ; sur le ticket de la commande, c'est le seul bouton principal. Une adresse qui n'est pas en https sur un nom public est refusée ; un module de paiement qui déclare les hôtes de ses pages y est tenu.**
- **EN: « Degraded » says why: a payment module in real-payment mode, or a set-up not finished, each with its own way to fix it. The window « New payment link » has a short title.**
- **FR : « Dégradé » dit pourquoi : un module de paiement en mode réel, ou une mise en place inachevée, chacun avec sa marche à suivre. La fenêtre « Nouveau lien de paiement » a un titre court.**
- **EN: messages about orders met while a pairing is suspended are put aside: they leave again only after a click on « Send again » in « To do by you », never by themselves when the suspension is lifted. An erasure of a customer's details always goes.**
- **FR : les messages de commande rencontrés pendant une suspension sont mis de côté : ils repartent seulement après un clic sur « Envoyer de nouveau » dans « À faire par vous », jamais seuls à la levée. L'effacement des données d'un client part toujours.**

### For developers

- New module `shop-settle-paylink` 0.1.0 (beta, `catalogue/beta.json`, `minCore` 0.59.0): offers `shop.settlement` (mode `paylink`, `each`), requires `payment.provider` and `shop.settlement.consumer` (both optional), right `settlement.manage` (sensitive), route `back` (GET, changes nothing), task `watch` (2 minutes). No `secrets` permission. Live mode (a provider whose `describe().mode` is not `test`, or whose `problems` holds `live_key`) refuses every call.
- `shop.settlement` v1, additive: `status` may carry `action` (like `open`); `check` answers `productOpen`. The shop compares every total a mode answers with its frozen quote before any state changes (`settleMismatch`, journal `settle_mismatch`).
- `order.settle` may carry `settlement.action: { href }` (https, only with `pending`). New frieze point `payment`; `ship`/`deliver` answer `unpaid` for a paylink order not paid.
- `shop-settle-invoice`: the statement counter recovers after a stop between the write of a statement and the counter update.
- New test `tests/shop-settle-paylink.test.mjs`; helper `tests/helpers/settlement.mjs` gains `fakeProvider`, `paylinkCtx`, `plugPaylink`.
