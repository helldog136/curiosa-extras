## Shop and payments: now in beta / Boutique et paiements : en bêta

*EN: a shop and two payment modules (Mollie and SumUp), in beta. For Curiosa 0.59.0 or later. Nothing changes on a site that does not install them.*
*FR : une boutique et deux modules de paiement (Mollie et SumUp), en bêta. Pour Curiosa 0.59.0 ou plus. Rien ne change sur un site qui ne les installe pas.*

### What changes for you / Ce qui change pour vous

- **EN: a shop and two payment modules (Mollie and SumUp) arrive in beta.** They are made to be tried and have never been used with a real account. **FR : une boutique et deux modules de paiement (Mollie et SumUp) arrivent en bêta.** Ils sont faits pour être essayés et n'ont jamais servi avec un vrai compte.
- **EN: beta modules are hidden by default in the catalogue, and you confirm before installing one.** **FR : les modules en bêta sont masqués par défaut dans le catalogue, et vous confirmez avant d'en installer un.**

### For developers

- `catalogue/beta.json` lists `payment-mollie`, `payment-sumup` and `shop`; `build-index.mjs` leaves them out of `index.json` and writes `beta-index.json`. They are removed from `catalogue/unpublished.json`.
