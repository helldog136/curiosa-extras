# Payment link between shops (beta, test mode only)

**This module is in beta and works in TEST MODE ONLY.** No real payment can be taken through it. It has only been tried with simulated shops and simulated payment modules in the tests, never between two real sites and never against a real payment service.

## Beta limits

Read this before you install the module. Each line says what the limit means for you.

- **Test payments only: no real money in this beta.** Every link is refused while any payment module of your site is in real-payment mode. What it means: use the test account of your payment provider; no real payment can be taken.
- **Real money would need more work first.** Out of test mode, payment modules must declare the hosts of their payment pages, and neither Mollie payments nor SumUp payments does yet. What it means: this module cannot be used for real money, even after this beta, until they do.
- **The shop network works only on a single server.** What it means: the Shop's setting "This site runs on one server" must be on.
- **A protection against address tricks is not complete (DNS rebinding)**, as in the Shop. What it means: pair only with shops you know.
- **The shop's signing key cannot be replaced in place**, as in the Shop. What it means: after "My key leaked", every pairing must be made again.
- **Only tried in tests**, with simulated shops and payment modules. What it means: expect rough edges and report them.

## What it is

A second way of settling for the shop network: a **payment link per order**. When your workshop accepts an order from a paired shop that chose this way, this module asks **your own payment module** (any module that offers `payment.provider`, for example Mollie payments) for a payment page for that order, in test mode. The shop that sells sees « Pay » on the order's page and on the order's ticket, and pays on that page. Your workshop makes the order only once the payment is read back from your payment module as paid.

It offers the service `shop.settlement` (contract v1, mode `paylink`), which the Shop module calls. It knows no shop and no payment module by name.

## What it does

- **Test mode only, checked on every call.** The mode is ready only when a payment module is installed and ready in test mode. When any payment module of your site says it is in real-payment mode, or reports a real-money key (the payment module's own detector: Mollie refuses a key that starts with `live_`; SumUp is in real-payment mode as soon as it is ready), the mode is not ready, every new link is refused with the fixed answer « test mode only in this beta », and no payment is read from any module.
- **No key here.** This module never asks for, reads, keeps or shows a key. Your payment module keeps its own, in its own settings.
- **The amount** comes from the frozen quote only (unit price × quantity, plus the quote's shipping to the order's zone), never from a request, a browser or the other shop. The Shop checks the total again against its own copy of the quote.
- **Paid only by reading back.** A link becomes « Paid » only when the payment module, asked by this module, says paid with the same amount and currency. A person coming back from the payment page, a message from the other shop or anything in an address never says paid. Confirming twice is one confirmation.
- **Cut and ended links.** A refusal or a cancellation of the order cuts its open link. The emergency control of the Shop (pause), a suspended pairing or a product no longer offered to other shops cut it too (the task every 2 minutes asks the Shop), and no new link is made meanwhile. An unpaid link ends after 2 days (`EXPIRY_MS`): its line says « Payment to redo », and the order shows « Payment to redo ». « New payment link » makes a new one (same order, next attempt).
- **Money that arrives anyway.** A link that was cut is still read for 7 days (`LATE_WATCH_MS`): a payment found then is held and shown « To give back » (the Shop shows « Payment: to give back »; the order is never made from it). A paid order that is later cancelled is shown « To give back » too. Nothing is given back by itself: a person does it in the payment module.
- **The page** (right « handle payment links between shops », `settlement.manage`: sensitive, Administration yes, Editorial no): one sentence, the test-mode warning, one card only when something blocks (no payment module in test mode, or one in real-payment mode, with the way to fix it), and ONE table of the links (live search, a filter on the state, the state as a pill: Waiting for payment, Paid, Payment to redo, Cancelled, To give back). The column « To do » shows « New payment link » or « Check now » only on the rows that need it. Without the right, the page says who can help.
- **Return page** `back`: where the payment module sends the person after paying. It says that the payment is being checked and changes nothing.

## What you need

- The Shop module (0.5.0 or later), in workshop mode, paired with a shop that chose « Payment link (test) ».
- A payment module ready in test mode (for example Mollie payments with its test access code).

## Limits

- **Test mode only.** There is no real-money path in the code.
- **The payment module cannot cancel a page.** The contract `payment.provider` v1 has no way to cancel a payment page: a cut link disappears from the Shop and is no longer read as a payment of the order, but the page itself ends only when the payment service ends it. A payment made on it anyway is shown « To give back ».
- **No notification.** The payment module's notification goes to the Shop's own online orders; this module reads the state every 2 minutes and when the Shop asks.
- **One page at a time.** After « New payment link », only the new page is read. A payment made on an older page of the same order is not seen here: check the payment module.
- **The address of the payment page (P-1).** It must be https on the default port, with no user name or password, on a public name (never an IP literal or a local name). When your payment module declares the hosts of its payment pages in its `describe()` (`checkoutHosts`), a page on any other host is refused and no link is opened. That declaration is TRUSTED as the payment module gives it: this module cannot check it. A payment module that declares no host is not held to one; the shop that sells then reads the host written in clear next to « Pay » (« You will leave this site for … »), the link opens in a new tab, and neither shop ever fetches it (no redirect is followed by the site).
- **Several payment modules.** The first one ready in test mode (by its id) makes the links.
- **One server only.** The locks live in one process (like the shop network itself).
- No partial payment, no refund from this page, no reminder.

## The contract

`describe()`, `open({ netOrder, quote, role })`, `status({ ref })`, `onEvent({ ref, event })`, `cancel({ ref })`: see the Shop module's README, « Settlement between shops ». `open` answers `{ ok: true, ref, state: "pending", action: { label: "Pay", href } }`; `status` gives the same `action` while the link waits. `role: "client"` answers `{ ok: false, reason: "role" }`.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/shop-settle-paylink.test.mjs`. All names and amounts are invented.
