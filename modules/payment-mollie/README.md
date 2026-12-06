# Mollie payments (experimental prototype)

**A throwaway prototype on the branch `explore/shop-module`. It has only been tried against a fake Mollie server, never against Mollie itself, and it is not meant to be released.** The design is in [docs/ideas/BOUTIQUE.md](../../docs/ideas/BOUTIQUE.md), section 14.

## What it is

A small module that lets a shop take online payments with **your own Mollie account**. Each site owner opens their own account and pastes their own access code: the money goes straight to you, nothing passes through Curiosa, and the project takes no commission. The customer pays on Mollie's own page; no card or bank detail ever reaches your site.

## What it does

- Tells the shop whether it is ready. **Test mode only**: an access code that starts with `live_` is refused when you paste it, never stored and never sent to Mollie.
- Creates a payment page for an order, asks Mollie for the real state of a payment, and can refund an amount when a person asks.
- Receives Mollie's notification. The notification only carries the payment reference: the module passes it on and the shop asks Mollie for the real state, so a forged call can never mark an order as paid.
- A setup page with ONE card for the state: Configured, Degraded or Not configured, with what to do when it is not fine and one "Edit" button that opens the access code in a window. A test payment can be made when the test code works.
- Only people with the right to change the payment settings see that page (the Administration by default); anyone else is told to ask the site owner.

## What you need

- A Mollie account and its test access code (it starts with `test_`). The code is kept sealed by the core (`ctx.api.secrets`, core 0.48.0), never shown again.
- Any address works for your site. Without a public secure address (https), Mollie cannot send its notification, so the shop checks payments itself every few minutes.

## Not done or not checked

Not tried against Mollie. Refunds are only a service call: no screen asks for them yet. Cancelling an unpaid payment when the shop releases the items is not implemented (Mollie's cancel call has not been read). Mollie's bank transfer, recurring payments and order lines are left out.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/payment-mollie.test.mjs`. All data is invented.
