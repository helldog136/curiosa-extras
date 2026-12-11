## Shop 0.3.1: the payment list is no longer cut / Boutique 0.3.1 : la liste du moyen de paiement n'est plus coupée

*EN: Shop 0.3.1. Nothing to set up: one list entry is shorter (two in French).*
*FR : Boutique 0.3.1. Rien à régler : seules deux entrées de liste sont plus courtes.*

### What changes for you / Ce qui change pour vous

- **EN: the empty entry of the payment method list is no longer cut.** It now says "Choose…". In French, the refund reason is shorter too.
- **FR : l'entrée vide de la liste du moyen de paiement n'est plus coupée.** Elle dit maintenant « Choisir… ». Le motif de remboursement « Demande de la personne » est aussi plus court.

### For developers

- `shop` 0.3.0 to 0.3.1: texts only (`paymentPick`, `refundReason_customer_request` in EN and FR). New test in `tests/shop-payment-choice.test.mjs`: every list option of the admin is at most 30 characters in EN and FR.
