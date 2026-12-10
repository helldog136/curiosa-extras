# SumUp payments (beta)

**This module is in beta.** It has only been tried against a fake SumUp server in the tests, never against SumUp itself.

## Trial mode and real payments

The module has two modes, chosen in its settings window: **Trial mode** (the default) and **Real payments**.

- In trial mode the module creates **no payment at all**: it answers "not ready" to the shop, nothing is sent to SumUp to take money. That is all "trial" means here. SumUp has no separate test environment that we could find in its documents, so a try-out with a SumUp test account is for you to do.
- Choosing Real payments needs an explicit confirmation box. Going back to trial mode needs none.
- The wording of that confirmation is neutral and still to be confirmed.

## What it does

- Lets a shop take online payments with **your own SumUp account**, in **euros**, for creators in **Belgium and France**. The money goes straight to you, nothing passes through Curiosa.
- Offers the `payment.provider` service (version 1): `describe`, `createCheckout`, `getStatus`. The customer pays on SumUp's hosted page; no card detail ever reaches your site.
- Receives SumUp's notification (a plain POST with no signature). It only carries the checkout reference: the module passes it on and the shop reads the real state back from SumUp, so a forged call can never mark an order as paid. Without a public https address the shop checks payments itself every few minutes.
- A setup page with ONE card for the state (Configured, Degraded, Not configured) and one "Edit" button that opens the SumUp access code, the merchant code and the trial box in a window. Neither code is ever shown again once saved.

## What you need

- A SumUp account with online payments, its access code and its merchant code (both created and found by you in SumUp). They are kept sealed by the core (`ctx.api.secrets`, core 0.48.0).
- The module talks to `api.sumup.com` only.

## Limits

- **Trial mode or real payments.** An explicit switch turns real payments on. In trial mode no payment is created at all.
- **Never tried with a real account.** Only a fake SumUp server was used. Make a full test order with a SumUp test account, from the shop to the payment and back, before anything else.
- **Refunds are done by hand.** The module refuses every refund; refund in SumUp's own tool. The shop drops its journal line and shows "the payment module refused this refund".
- **Bancontact is not verified.** SumUp documents it for Belgian merchants through its Payment Widget, not for the hosted page. The code tries it (`payment_type: "bancontact"`) when the shop sends a Belgian customer and falls back to the hosted card page when the answer is not a plain redirect. The shop (from 0.3.0) sends the first name, the last name and the delivery country chosen in the cart; a shop that asks no country, or an older shop, sends no country, so only the hosted page is used there. In France no source says Bancontact exists: it is not offered there.
- **Legal pages are drafts.** The shop stays closed until you publish them, and they are to be confirmed before any real use.
- **One server only.** The "already asked" memory and the locks live in one process and in the module store.
- **Belgium and France, in euros.** Nothing international is promised.
- Everything marked `UNVERIFIED` in the code is a guess from what SumUp's pages do not say (formats of the codes and ids, extra statuses, payment time, the lookup after a duplicate checkout). An unknown status reads as "open", never as paid or failed.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/payment-sumup.test.mjs tests/payment-sumup-state.test.mjs`. All data is invented.
