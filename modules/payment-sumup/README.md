# SumUp payments (beta, trial only)

**This is a beta, for trial use only.** It has only been tried against a fake SumUp server in the tests, never against SumUp itself, and it takes no real money: payments stay off until the person ticks "I am in trial mode" in the module's settings window. SumUp has no test code prefix we know of, so that box is the only guard for now.

## What it does

- Lets a shop take online payments with **your own SumUp account**, in **euros**, for creators in **Belgium and France**. The money goes straight to you, nothing passes through Curiosa, and the project takes no commission.
- Offers the `payment.provider` service (version 1): `describe`, `createCheckout`, `getStatus`. The customer pays on SumUp's hosted page; no card detail ever reaches your site.
- Receives SumUp's notification (a plain POST with no signature). It only carries the checkout reference: the module passes it on and the shop reads the real state back from SumUp, so a forged call can never mark an order as paid. Without a public https address the shop checks payments itself every few minutes.
- A setup page with ONE card for the state (Configured, Degraded, Not configured) and one "Edit" button that opens the SumUp access code, the merchant code and the trial box in a window. Neither code is ever shown again once saved.

## What you need

- A SumUp account with online payments, its access code and its merchant code (both created and found by you in SumUp). They are kept sealed by the core (`ctx.api.secrets`, core 0.48.0).
- The module talks to `api.sumup.com` only.

## Not done, not checked

- **No refunds.** `refund` always answers a clear refusal; the shop drops its journal line and shows "the payment module refused this refund". Refund in your SumUp account. Planned apart.
- **Bancontact is not verified.** SumUp documents it for Belgian merchants through its Payment Widget, not for the hosted page. The code tries it (`payment_type: "bancontact"`, with first name, last name and country only) when the shop sends a Belgian customer, and falls back to the hosted card page when the answer is not a plain redirect. Today the shop sends no customer details, so only the hosted page is used. Try it with a SumUp test account before relying on it.
  - Plan B if Bancontact needs a script on a page of the site: a small public page of this module that runs SumUp's widget. Not built, and never added to the admin page, which runs no script.
- France: no source says Bancontact exists there. Only Belgian customers are offered it.
- Everything marked `UNVERIFIED` in the code is a guess from what SumUp's pages do not say (formats of the codes and ids, extra statuses, payment time, the lookup after a duplicate checkout). An unknown status reads as "open", never as paid or failed.
- Only one server: the "already asked" memory and the locks live in this process and the module store.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/payment-sumup.test.mjs tests/payment-sumup-state.test.mjs`. All data is invented.
