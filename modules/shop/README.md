# Shop (experimental prototype)

**This is a throwaway prototype, kept on the branch `explore/shop-module`. It is not meant to be released, and it takes no real payment.** The ideas behind it are in [docs/ideas/BOUTIQUE.md](../../docs/ideas/BOUTIQUE.md).

## What it does

- A page `/shop` that lists the products you put on sale, with an announcement bar and a "few left" or "sold out" note.
- A cart. An item is held for the customer as soon as it goes into the cart. The cart is released after 5 minutes without a change, and every change restarts the 5 minutes.
- An order without an account. The customer gives a name, an e-mail address and a delivery address, then gets a private link to follow the order.
- A manual payment: you mark the order as paid when the money arrives. Items are held for 24 hours while waiting.
- If the payment is marked after the hold ended, the items are taken again only if they are still free. Otherwise the order shows "Paid, to resolve" and you decide. Nothing is ever refunded automatically.
- An administration page that opens with the state of the shop and what needs a decision, then products (search, status filter, an on-sale switch, a window with name, price and stock, variants edited one at a time, a low-stock word next to the switch), orders (with search and filters) and shipping.
- **Pause the shop**: one button at the top of the page, with a pill that says Open or Paused. While paused the public page says "The shop is closed.", no cart can be filled, no checkout can start and no new payment page is made. Orders already placed carry on: the payment module's notifications are still read, the team still marks payments and ships, e-mails still go out. Pausing and reopening are written to the core journal, with no personal data.
- **Setup**: three steps with their state (your details, payment, legal pages). The shop is closed to the public until the three are done; the card goes when they are. A shop also stays closed where the site cannot send e-mail. Without the right to set up the shop, the page shows the pill and its tooltip, and nothing to act on.
- **Your details**: name, address, e-mail address, how you sell (a business or a person, no default), VAT status (two choices, no default), and, folded, the VAT number (required for "Subject to VAT"), the company number (required for a business, cleared for a person), the legal form, the dispute resolution body of your country (optional: the line is left out when empty) and the address of the site's privacy page. Step 1 is "Done" only when all of that is complete, "To complete" when the contact details are there but a required detail is missing. The legal pages are written from them.
- **Legal pages** (`/m/<shop>/legal` and `/m/<shop>/terms`): the legal notice and the terms of sale, in English and French, written from your details and the shop settings (VAT status, delivery, cart time, the days personal data is kept). **They are a draft template, not legal advice: have them checked before real sales.** You edit both languages, then publish; every publication is a version (an id and a time), the page shows the current one, and an order keeps the id of the terms its customer accepted. "Start again from my details" writes the text again from your details; "Details changed" says the text was written from other details. The right of withdrawal is worded with "may not apply" exceptions, the dispute resolution line is only what you write, the terms hold a model withdrawal form (copy and fill in, with your name, address and e-mail address), the personal data section gives who is responsible, why, who receives the data, how long it is kept, the rights and how to use them, and the right to complain to the data protection authority, and nothing in the public text mentions the test mode. The text says personal data is erased 30 days after the order ends: that is the default of the order-data task (setting `retentionDays`, 14 to 365 days); until that task exists nothing erases it, so the shop stays unpublished.
- **Terms at the checkout**: the button reads "Order with obligation to pay" (to be confirmed before real use). The box "I have read the terms of sale" is required before paying, and the server refuses an order without it (or with a version that is no longer the current one). The order stores the version id and the time, nothing else. Orders placed before this have no acceptance and work as before.
- **Rights**: "manage the shop" (products, orders, the pause) and "set up the shop" (your details, the legal pages, the payment link), both for the Administration by default; "see customers' contact details" as before. A person without a right does not see what it opens, and a refusal says to ask the administration.

## What it does not do yet

No weight-based rates or carriers (online payment is a separate module, see `payment-mollie`), no discount codes, no photos, no download or ticket products, no link with the Contacts module, no refund of a real-money payment (test mode only), no refund of a manual payment (the payment never went through the payment module).

## Orders

An order opens in a window above the list (`?order=<id>`): the next status, the tracking number and the delivery address in view; the customer's name and e-mail address, the private note and the hold folded. The items and the total are in the list and in the window's title (the core's window holds a form only, so there is no read-only sheet inside it). The one destructive button, apart, erases the customer's data. "Mark as paid" and "Send a new tracking link" are the two extra buttons.

**Refunds** (menu "Refund" of a row, `?refund=<id>`): whole or partial, in cents, through the payment module that took the payment (`payment.provider` `refund`), test mode only (a payment marked live is refused). The amount offered is the whole amount still refundable; it can never be larger than what the payment module says is left. A box confirms the refund. The window carries the number the next journal line will have: the same window sent twice finds its line and does not call the payment module again (which also keeps the idempotency key `<order>:rf:<payment>:<n>`). The journal of the order (amount, date, reason code, state) holds no name, no address and no free text. The order status does not change. A refund whose answer was lost (the payment module could not be reached): check the payment in the payment module's own account before trying again. Rights: money out uses the existing sensitive right `setup` (Administration only by default), never `manage`.

**Paid twice** (a customer pays an older payment page and the current one): the order is paid once; the second payment is recorded on the order (`doublePaid`, with its amount), shown as one banner and one pill "Second payment to refund", and refunded from the same window ("Refund the second payment"). It is read from the payment module's notification, or by the scheduled pass for three days when no notification can arrive.

## Customer data

- **Delay**: setting `retentionDays` (advanced), 30 days by default, between 14 and 400. It runs from the end of the order: delivered, cancelled or expired (a refund made later restarts it). An order still going on is never erased.
- **Erased**: name, delivery address, e-mail address, private note, carrier tracking number, the private tracking link (it stops working), the payment page address, and any e-mail of the order still waiting to go out.
- **Kept**, for the accounts, with no personal detail: order id and number, date, items, totals, tax, shipping price and country, the payment reference, the accepted terms (version and time), the refund journal. The core's journal says only how many orders were erased.
- **On hold, not erased**: a dispute the team marked (switch in the order window), a refund the payment module has not confirmed (it stops holding after 45 days), a second payment or a payment for a cancelled order not yet refunded.
- **When**: the core runs the task `retention` every hour for each active shop; the Administration can also erase one finished order at once ("Erase customer data now", with the loss written in the confirmation). Replaying either changes nothing.
- **Export** ("Export customer data" in the row menu): a file of the orders placed with the same e-mail address, for the people who may see contact details, at most 20 a hour. The private note is NOT in the export. It is on a page of its own because the core's window holds a form only.
- **Limits**: the 2-year legal guarantee and how long accounting records must be kept are NOT decided here: the default 30 days is a technical default, to be confirmed before any real sale. A dispute marked by the team, a second payment or a payment for a cancelled order holds the erasure with no upper limit until it is handled; only an unconfirmed refund stops holding after 45 days, and then shows "Refund to check" (a refund the payment module never confirms is not detected as failed, and keeps lowering what can still be refunded). A refund made later restarts the delay. An erasure and an edit of the same order take the same lock, but a backup restored later brings the old data back, and backups of the site keep older copies until they rotate. The export leaves out the private note. The export counter is in memory (reset at a restart) and unknown ids use it too. The order list stops at 1000 orders for the list and for keeping the versions of the legal texts (an old accepted version can be pruned after 30 newer ones beyond that). No tool for an AI assistant is declared: none can read a name, an address, an e-mail address or a phone number.
- **Lost answer**: a refund is written to the journal as "requested" before the payment module is called, with what it showed as refunded. If no answer comes, the line stays; the window then reopens on that same line, and a retry first checks the payment module: if the refunded amount rose by that much, it went through and nothing is sent again. The payment module does not send an idempotency key to Mollie (not confirmed in this repo), so check the refund in Mollie's account before real money is used.

## Photos

Up to 8 photos per product (first = cover), each with a short description. Files are kept when saved and released when removed or when the product is deleted.

## Shipping

The seller chooses: one price for everyone, three fixed zones (your country, Europe, the rest of the world, a zone left empty is not delivered), or no shipping (pickup only, the default, nothing is charged until you decide). In zone mode the customer picks a country in the cart and sees the price before paying. The price is copied into every order.

## E-mails

The shop only opens where the site can send e-mail. Each event writes **one** message into an outbox: the confirmation with the private link (the only message that holds it), then "payment received", "shipped" (with the tracking number) and "cancelled". The owner gets a single summary at most once an hour, ten minutes after the first event, with order numbers only. The core limits how many e-mails a site may send per hour: when it is reached, the rest waits in order and goes out later, nothing is lost. A real failure is retried with growing delays and given up after six tries or three days. A sent or given-up message keeps no address and no text.

## How the stock stays right

Buyers never change a counter. The stock you type is the number in hand; what is available is that number minus the reservations that are valid. A reservation is a small record. When two people want the last piece, both records are added, then each person reads all the records in order and keeps theirs only if it fits. Only the first one fits. This is tested with simultaneous purchases, in memory and on the real storage of the core (`scripts/shop-real-store-stress.mjs`). On the real storage the steps of one product must run one after the other: the module does it with a lock, which holds for one process only.

## Test

From the extras repository: `CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/shop.test.mjs`. All test data is invented.
