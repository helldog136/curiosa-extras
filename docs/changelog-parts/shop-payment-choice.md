## Shop: you choose the payment method / Boutique : vous choisissez le moyen de paiement

*EN: the shop (beta) asks you to choose the payment method once; it stays closed until you do.*
*FR : la boutique (bêta) vous demande de choisir le moyen de paiement une fois ; elle reste fermée tant que ce n'est pas fait.*

### What changes for you / Ce qui change pour vous

- **EN: you choose the payment method of your shop yourself, and you can change it.** After the update, open the shop and choose it once, even if only one module is ready: the shop is closed until you do. **FR : vous choisissez vous-même le moyen de paiement de votre boutique, et vous pouvez le changer.** Après la mise à jour, ouvrez la boutique et choisissez-le une fois, même si un seul module est prêt : la boutique reste fermée jusque-là.

### For developers

- `shop` 0.1.0 to 0.2.1. No implicit provider any more: `pickProvider(ctx, id)` returns that ready provider or null; the choice is stored in `config/payment` (`providerId`), saved by the admin action `savePayment` (right `setup`) from the window `?payment=1` (one select, ready modules only, an empty first entry selected; the empty entry is refused under the field). The payment card is « Degraded » when the chosen module is no longer ready, and uses the core's standard « Edit ». `setup()` returns `choice` and `chosen`; the payment step is done only when the chosen module is ready. The checkout route ignores a `provider` form field; another payment page of an order uses the module the order started with (`retryProvider`). The `payment.provider` contract is unchanged (v1). Tests: `tests/shop-payment-choice.test.mjs`; `tests/helpers/shopOpen.mjs` takes `choose`.
