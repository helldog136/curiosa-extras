## Payment link between shops 0.1.0 (beta, test mode only) / Lien de paiement entre boutiques 0.1.0 (bêta, mode test seulement)

*EN: A new module in beta, for a workshop of the shop network, in test mode only: no real payment can be taken.*
*FR : Un nouveau module en bêta, pour un atelier du réseau de boutiques, en mode test seulement : aucun vrai paiement ne peut être pris.*

### What changes for you / Ce qui change pour vous

- **EN: Your workshop can now ask for a test payment link for each order another shop places with it, made by your own payment module.** **FR : Votre atelier peut maintenant demander un lien de paiement de test pour chaque commande qu'une autre boutique lui passe, créé par votre propre module de paiement.**
- **EN: Your shop can now pay a workshop with « Pay », which says which site you will leave for.** **FR : Votre boutique peut maintenant payer un atelier avec « Payer », qui dit vers quel site vous partez.**
- **EN: Your workshop now makes the order only once the payment is confirmed by your payment module.** **FR : Votre atelier ne fabrique maintenant la commande qu'une fois le paiement confirmé par votre module de paiement.**
- **EN: Your workshop can now make a new payment link when the first one ended unpaid.** **FR : Votre atelier peut maintenant créer un nouveau lien de paiement quand le premier a pris fin sans paiement.**

### Known limits / Limites connues

- **EN: Test mode only: every link is refused while a payment module is in real-payment mode.** The module's « Beta limits » says what each limit means for you.
- **FR : Mode test seulement : tout lien est refusé tant qu'un module de paiement est en mode réel.** La section « Beta limits » du module dit ce que chaque limite veut dire pour vous.

### For developers

- New module `shop-settle-paylink` 0.1.0 (beta, `catalogue/beta.json`, `minCore` 0.59.0): offers `shop.settlement` v1 (mode `paylink`), requires `payment.provider` and `shop.settlement.consumer` (optional), right `settlement.manage` (sensitive), route `back`, task `watch`. No `secrets` permission.
- A payment address must be https on a public name; a payment module that declares `checkoutHosts` is held to them; out of test mode one that declares none is refused (neither `payment-mollie` nor `payment-sumup` declares them yet).
- Tests: `tests/shop-settle-paylink.test.mjs`; helper `tests/helpers/settlement.mjs` (`fakeProvider`, `paylinkCtx`, `plugPaylink`).
