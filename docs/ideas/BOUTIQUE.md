# Shop module (`shop`): exploration notes

> **Status: exploration only.** Branch `explore/shop-module`. Nothing here is released, no pull request is open, no real payment key is ever used. This file records decisions, open questions and proposals. Core 0.15.0, extras 1.82.0.

## 1. Decisions so far

| # | Decision | Source |
|---|---|---|
| D1 | Curiosa is for everyone, not only its first owner: the module is designed for an **international** audience. It never claims legal compliance; each shop owner stays responsible for their own legal setup (see section 6). | Owner |
| D2 | **First version: physical goods in limited quantity** (example: a maker of hand-made plush toys). | Owner |
| D3 | The product model is **generic from day one** so that later versions can add **downloadable digital content**, **voluntary donations** and **ticketing** without migrating data. | Owner |
| D4 | Payments are **separate modules, one per provider**, offering one common service that the shop consumes. The shop depends on no specific provider. | Owner |
| D5 | Card data never passes through Curiosa: hosted payment pages only. | Owner mission |
| D7 | **Feature target: the level of SumUp's free online store** (section 10). Nothing is taken from the payment by the module; only the payment provider's own fee applies (to verify per provider). Using the shop module to put a shop and a workshop in touch carries a participation that supports the development of the platform. | Owner |
| D8 | **Slicing agreed**: (1) catalogue, variants, stock with low-stock alert, announcement bar, shop page and cart; (2) shipping zones + pickup + tracking number, order list, payment; (3) discount codes, promotions, cross-selling, reports. The first delivery must be **designed with the later ones in mind** (order lines, price snapshots, stock reservation, discount hooks), even though they are not built yet. | Owner |
| D9 | **Stock is reserved when an item goes into the cart. The cart expires after 5 minutes if no payment has been started**; the reserved pieces then go back on sale. What happens once a payment is started, and a payment arriving after expiry, are still open (section 7). | Owner |
| D10 | **Cart timer resets to 5 minutes on every cart change** and when the payment page is opened; the remaining time is shown. **Hold once payment starts:** card, Bancontact, PayPal: until the provider reports failure or expiry, 30 minutes at most; manual bank transfer: 24 hours (configurable), then released. Limits against stock hoarding: max quantity per cart, carts per visitor per hour, global cap of reserved pieces (imperfect without customer accounts). | Owner |
| D11 | **E-mail:** the core mail limits will be raised (core change, to be made in the core repository, not here), and the shop still keeps its own **outgoing queue**: when the limit is reached, order e-mails wait and go out in batches, retried later, never lost. The private tracking link stays the reference confirmation; e-mail is a complement. Seller notifications can be grouped into one digest when several orders arrive together. | Owner |
| D12 | **Data retention:** keep what the law requires the seller to keep; everything else is configurable by the seller and by the customer. Because the module cannot know the legal duties of every country, it carries **no hard-coded legal duration**: a per-country table of required retention is data, each row marked "checked by a human on <date>" with its source, and a country without a checked row defaults to "keep order lines, never delete automatically" plus a notice to ask an accountant. Personal contact data (address, phone, e-mail) that is not required is erased after a delay chosen by the seller. The customer can ask, from the private tracking page, to erase their personal data; the module erases what is not required and tells what it must keep and why. **Needs a human legal review before any real sale** (privacy law versus accounting duties differ per country). | Owner |
| D13 | **Admin layout:** three tabs. **Orders** (opens first): one table, live search, state filters (To prepare, Shipped, To resolve, All), late-paid orders highlighted in colour and text, empty state offers "Add a product". **Products**: searchable table, product sheet in a dialog with 5 visible fields (name, photos, price, stock, variants), the rest under "More options", stock editable in the row with a low-stock alert. **Settings**: at most 7 simple settings (currency, shipping zones and prices, pickup, tax rates, announcement bar, data retention; hold durations in advanced), working with defaults. Manual orders work without any payment provider; connecting one is a wizard of at most 3 steps. Rules R1 to R32 apply and the PR will need the ergonomics section when the time comes. | Owner |
| D14 | **Guest checkout, no customer accounts.** Name, e-mail and address at checkout, a private tracking link as confirmation (model: `commissions`). The cart needs a small functional cookie, declared in the module's privacy statement; whether it needs a consent banner is a legal question, not concluded here. Customer accounts, if ever, come much later. | Owner |
| D15 | **Every shop owner has their own contract and their own keys with each payment provider.** There is no Curiosa platform account and no money passing through the project or its servers (Connect / OAuth marketplace modes are refused: they would need a central application with legal duties). A provider module asks for the owner's own key (a secret setting), starts in test mode, and the owner switches to the live key themselves. | Owner, from self-hosting |
| D16 | **First provider is validated against a fake provider server** (no account, no key); a real test-mode run is a later step and needs the owner's own free test account entered through a secure form. **A public https address is a prerequisite**, handled like the Twitch activity module: no install gate in the core (none exists), the module shows a clear blocking state (site not reachable, it needs a public secure address) and refuses live mode until `ctx.api.siteUrl` is a public https address. Test mode works anywhere, and the polling fallback covers the missing notifications. | Owner |
| D17 | **No e-mail, no shop.** The shop is closed (no catalogue page to buy from, no cart, no order) while the site cannot send e-mail; the administration says so with a link to the e-mail settings, and the shop opens again by itself. Orders already placed stay followable. The check is `ctx.api.mail.configured()` (a server is set up); a later send failure is for the e-mail delivery to handle. The e-mails themselves are built (section 16). | Owner |
| D18 | **Shipping is chosen by the seller, in three modes**, with nothing mandatory: **one price** for everybody, **three fixed zones** (the seller's own country, Europe, the rest of the world; a zone left empty is not delivered), or **no shipping** (pickup only, with an optional note on how to pick up; the default, so that nothing is charged and no address is asked until the seller says so). The customer chooses a country in the cart only in zone mode, sees the price before paying; the price is copied into each order. Editable zones, weight-based rates and carriers are left for later. | Owner |
| D6 | **Prices are tax-inclusive.** The seller enters their own tax rates (a small list in the shop settings, e.g. "Standard", "Reduced", "None"); each product or variant picks one. The module shows the included tax amount on the order for information only, with no per-country rules, and states no legal conclusion. Exact rounding rules and invoice wording need a human accounting review. | Owner |

## 2. What the core already gives us (read, not yet tested)

Verified by reading `docs/MODULES.md` and `src/app/m/[instance]/[...path]/route.ts` of the core:

- `offers` / `requires` services: the core installs a missing provider by itself, supports several providers of one service (master/replicas), and `callAll` to ask every provider.
- Public HTTP routes `/m/<instance>/<name>` accept GET and POST. The core only rejects a write whose `Origin` header names another host; a server-to-server webhook normally has no `Origin`, so it should pass. **To confirm in a test.**
- Route handlers receive a standard `Request`, so the raw body is probably available for signature checks. **Not verified.**
- E-mail: `ctx.api.mail.send`, plain text only, 10 per hour per instance and 40 per hour for the whole site. **Too tight for order confirmations once sales grow**: possible core need (see section 8).
- `ctx.api.net.request` is the core HTTP client (timeouts, circuit breaker, no retry for POST). Idempotency keys must be handled by the provider module.
- The `commissions` module is the closest model: public form, private tracking link (160-bit token, only the hash is stored), rate limits, mailer, queue.

## 3. Product model (draft)

All amounts are **integers in the smallest currency unit** (cents) plus a currency code. One currency per shop in v1 (the owner picks it).

```
Product
  id, slug, title, description (per language), images[]
  kind: "physical" | "digital" | "donation" | "ticket"     // v1 enables "physical" only
  status: "draft" | "published" | "archived"
  variants[]            // always at least one ("Default"); plush: size, colour
Variant
  id, label, sku?
  price: { amount, currency }      // donation: { min, suggested[] }, no fixed price
  stock: { mode: "tracked" | "unlimited" | "single", onHand, reserved }
  // single = one-of-a-kind item (hand-made piece); tracked = counted; unlimited = no limit
  fulfilment: depends on kind (below)
Order
  id, number, state, lines[] (snapshot of title, variant, price at purchase),
  customer { name, email, shippingAddress? }, totals, currency,
  payment { provider, providerRef, state }, history[], notes (private)
```

What changes per `kind` (the form shows only the fields that apply):

| kind | stock | needs address | after payment | later version |
|---|---|---|---|---|
| physical | counted or single | yes | order to prepare, then shipped (tracking number optional) | v1 |
| digital | usually unlimited | no | private download link, limited in time and count | later |
| donation | none | no | thank-you, optional receipt | later |
| ticket | per date or session | no | ticket code by e-mail, check-in list | later |

## 4. Proposed order states (physical)

`pending_payment` → `paid` → `preparing` → `shipped` → `delivered`; side exits: `expired` (reservation lapsed, never paid), `cancelled`, `refunded`, `partially_refunded`. Every change is appended to `history` with a date and the actor.

## 5. Payment service contract (first proposal, to discuss later)

Service `payment.provider`, version 1. Provider modules offer it; the shop `requires` it, with at least one active provider needed to sell online.

- `capabilities()` → currencies, countries, payment methods, refund support.
- `createCheckout({ orderId, amount, currency, description, returnUrl, cancelUrl, idempotencyKey })` → `{ checkoutUrl, providerRef }` (hosted page, redirect).
- Webhook route owned by each provider module: verifies the provider signature, then calls the shop service `shop.paymentEvent({ providerRef, orderId, state, amount, currency, eventId })`. The shop never trusts the redirect back from the provider; it only trusts the confirmed event (and may re-fetch the payment status from the provider).
- `refund({ providerRef, amount, idempotencyKey })` → `{ ok, refundRef }`.
- A manual provider (bank transfer / cash on pickup) is the simplest implementation and gives a payment-free first delivery.

Not designed yet: fees, payment expiry, partial captures, disputes. Provider APIs and fees are **not verified yet**; web research is planned (see section 9).

## 6. Legal and compliance: what the module will and will not do

Principle: **the module helps, it never certifies.** Anything below needs a human legal or accounting review before any real sale.

- International use means VAT/sales-tax rules, consumer withdrawal rights, mandatory shop information, privacy law and invoicing rules differ per country. The module will store configurable fields (seller identity, return policy text, tax mode) and show them; it will not compute or assert correct taxes in v1.
- Open: link with the `legal-pages` module for terms of sale.

## 7. Open questions

1. ~~Tax handling in v1~~ settled by D6.
2. Shipping: flat price per country zone, or "contact me for shipping" only? (to ask)
3. Late payment after the hold ended: order accepted if the piece is still free, otherwise state `paid_to_resolve` and the seller decides the refund, never automatic (proposed; the owner agreed on the durations, not yet explicitly on this rule). Risk to handle: bots filling carts to block stock (limits per cart, per visitor, per hour).
4. Customers: stored in the shop only, or linked to the `contacts` module?
5. ~~E-mail volume limit of the core~~ settled by D11 (exact new limits still to set in the core).

## 7b. Reliability design (draft, from reading the storage API)

Finding (read in `docs/MODULES.md`, "ctx.api.store"): the store has `add`, `get`, `update` (replaces the whole document), `list`, `page`, `getByKey`, `addMany` (one transaction) and `remove`. **There is no atomic increment, no compare-and-set and no lock.** A stock counter updated by read-modify-write would lose updates when two buyers act at the same time. Not verified: whether the core runs a single Node process (an in-memory lock would then help but is not enough alone).

Proposed approach, to prove with tests in the prototype:

- **Never store a mutable stock counter that buyers write to.** Stock is `onHand` (written only by the seller) minus the sum of **reservation documents**, each created with `add` (one document per reserved line, with an expiry time and an owner cart id).
- **Reserve = add, then verify.** Add the reservation, re-read all active reservations for the variant in a total order (creation order, id as tie-break), and keep it only if the cumulative quantity up to and including it fits in `onHand`. Otherwise remove it and answer "no longer available". Two buyers of the last piece: both add, both re-read, only the first in the total order keeps it. Needs the order of ids and `createdAt` to be stable: to check in the real store.
- **Expiry is computed, not deleted by a timer**: a reservation past its time simply stops counting; a task cleans old documents (tasks must be idempotent).
- **Payments:** every provider event carries an event id; the order stores the ids already processed (idempotent replay). A paid event is accepted only if the amount and currency equal the order totals; the status is re-read from the provider (D5 consequence). Late payment: see open question 3.
- **Webhook route hardening:** method check, size limit, no secrets in logs, same answer for unknown payments, rate limit that cannot block the provider's real calls (to check how the core's route limiter behaves).

## 8. Possible core needs (not changed, only described)

- **Raise the mail limits** (agreed by the owner). Suggestion to discuss: a separate "transactional" allowance, for example 60 per hour per instance and 200 per hour for the site (numbers are a guess, to size against typical SMTP provider limits), plus an optional simple HTML format. Without it the shop's queue (D11) still works, just slower.
- Confirm a raw request body is available to routes (webhook signatures).
- A way for a module to declare an HTTP route that is exempt from the visitor rate limiter, if any exists.

## 9. Planned slicing (superseded in part by D8; to refine)

| # | Delivery | Effort | Risk |
|---|---|---|---|
| 1 | Products and catalogue, public shop page, no payment | M | low |
| 2 | Manual orders, stock, reservation | M | medium (stock races) |
| 3 | `payment.provider` contract + first provider in test mode | L | high (money, webhooks) |
| 4 | E-mails and order documents | M | medium |
| 5 | Other providers | M each | medium |
| 6 | Digital, donations, tickets | M each | medium |

## 10. Research log

### SumUp Online Store (feature benchmark)

Checked on 2026-11-15 from SumUp's own UK pages ([online store](https://sumup.com/en-gb/online-store), [2021 press release](https://www.sumup.com/en-gb/press/sumup-online-store-revamp-powers-new-wave-of-smart-tools-for-small-business/)). The pages are marketing text: they name features without detail, and the press release is from 2021.

Stated by SumUp: item catalogue, templates / fonts / colours and a theme editor, custom domain, shipping methods, in-store pickup, shipment tracking, discount codes, sales promotions, cross-selling, announcement bar, inventory management with restock alerts, order summary, real-time reports, secure online payments, sharing product links on social media. Fees on the UK page: 0 to create, 0 per month, 2.5 % per transaction; an Irish pricing page shows 1.69 % for pay-as-you-go digital payments (a third-party review, less reliable, mentions refund and chargeback charges). **No Belgian figure was found.**

**Not stated** (do not assume): variants, taxes, customer e-mails, digital goods, product limits, shipping zones or rates.

How the benchmark maps to this exploration:

| SumUp feature | Shop module | Where |
|---|---|---|
| Item catalogue, images | yes | delivery 1 |
| Templates, colours, fonts | the site's own skins; the shop adds no theme editor | core |
| Custom domain | the site's own domain | core |
| Shipping methods, pickup, tracking | zones with a flat price, a pickup option, a tracking number typed by hand | delivery 2 |
| Inventory + restock alerts | counted / single / unlimited stock, low-stock alert | delivery 2 |
| Order summary, reports | order list with search and state filters, simple totals | delivery 2 |
| Discount codes, sales promotions | codes (percent or amount, limited uses, dates) | delivery 5 |
| Announcement bar | optional banner on the shop page | delivery 1 |
| Cross-selling | "goes well with" products on a product page | delivery 5 |
| Secure online payments | `payment.provider` service and provider modules | delivery 3 |

### Payment providers (first pass, 2026-11-15, search snippets only)

Only search results were read, not the full official pages. Treat every figure as **to re-check on the live pricing page for the seller's country before use**.

- **Mollie.** Its own Bancontact pages state a flat 0.39 EUR per successful transaction ([mollie.com/payments/bancontact](https://mollie.com/payments/bancontact)); a third-party blog gives a different figure, so it is discarded. Flow described in Mollie's docs ([docs.mollie.com](https://docs.mollie.com/docs/online-payments), [webhooks](https://docs.mollie.com/docs/webhooks)): create a payment with a `webhookUrl`, get a checkout link, redirect the customer with a GET; the return redirect is **not** proof of payment. A classic webhook carries only the payment id, so the handler fetches the payment from the API and acts on its status ([Hookdeck guide](https://hookdeck.com/webhooks/platforms/guide-to-mollie-webhooks-features-and-best-practices), third party). Sources disagree on signatures: classic webhooks are said to be unsigned, while Mollie's "next-gen webhooks" page mentions signature verification ([docs.mollie.com/reference/webhooks-new](https://docs.mollie.com/reference/webhooks-new.md)). **To verify in the official docs.**
- **Stripe.** Standard EU cards 1.5 % + 0.25 EUR, premium EU cards 1.9 % + 0.25 EUR, from an EEA pricing page dated 2023 ([support.stripe.com](https://support.stripe.com/questions/pricing-updates-for-businesses-based-in-the-european-economic-area-(eea))). Bancontact is available through Checkout ([stripe.com Bancontact](https://stripe.com/en-dk/payment-method/bancontact)); no Belgian Bancontact fee found. Webhook signing (`Stripe-Signature`): **not checked**.
- **PayPal, manual transfer:** not researched yet.

Design consequence (assumption, to validate): the shop treats any provider webhook as a **notification only** and asks the provider module to re-fetch the payment status (`payment.provider.status`). This works for signed and unsigned webhooks and keeps the shop independent of each provider's signing scheme.

## 11. Prototype status (`modules/shop/`, version 0.1.0, 2026-11-15)

Throwaway code on this branch only. Not released, not in `catalogue/index.json` (so `node scripts/build-index.mjs --check` reports an out-of-date index on this branch **on purpose**; do not regenerate it unless the module is ever meant to be published).

**What exists:** products with variants and tax rate, stock modes (counted, one of a kind, unlimited), stock by reservation documents, cart with the 5-minute timer restarting on every change, checkout without an account, manual payment, 24 h hold, late-payment handling (`paid_to_resolve`, never an automatic refund), order states, seller administration (orders, products, low-stock banner), public page, private tracking page, cart script, daily-style clean-up task, EN/FR texts.

**Checked (commands run on 2026-11-15):**
- `CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/shop.test.mjs`: 27 tests pass. They include 20 simultaneous buyers of the last piece (exactly one wins, losers leave nothing behind), 25 randomised rounds of simultaneous buyers (never more held than in stock), cart expiry and timer restart, price and tax snapshot, idempotent payment events, late payment with all-or-nothing re-reservation, routes (methods, honeypot, rate limits, cookie flags), escaping, rights, French page.
- `tests/conformance.test.mjs` (the core's suite, run on every module): 0 failures, including `admin.ergonomics` for this module.
- A browser run (Chromium, 1280 px and 390 px) against a throwaway server using the real module code and an in-memory store: add to cart, countdown, stale page cannot take the one-of-a-kind item, fresh page shows it sold out, remove, errors under the fields with focus on the first, checkout to the private page, no horizontal scroll, controls at least 44 px high. Screenshots were looked at.

**NOT verified:**
- ~~The reservation algorithm on the real core storage~~ tested in section 12: the first version **oversold**; the version with a lock does not, in one process. Still unknown: behaviour with several processes (see section 12).
- No real core was started: page rendering, the `scripts` mechanism, CSP and the admin blocks were not seen in the real site. The administration page was only built as blocks and tested as data, not looked at.
- Ergonomics rules R1 to R32 are **not** met in full: no edit dialog, no inline stock editing, no payment wizard, no screenshots of the administration. A real delivery needs the "Ergonomics" section.
- No payment provider, no e-mail, no shipping prices, no data retention or erasure (D12), no photos, no tax rate list (a rate is typed per product), no link with `contacts`.
- Small known flaws: field errors stay visible after the field is corrected; the stock note on the shop page does not refresh without reloading; opening the payment page does not yet restart the timer (`cart.touch` exists but is not wired); the `Secure` cookie flag was not exercised over plain HTTP.

**Findings for the core:** a public `page()` cannot read cookies, so a per-visitor cart needs a route plus a page script; the store has no atomic operation (see 7b); mail limits (D11).

## 12. Reservation on the real core store, and core needs (2026-11-15)

### What was measured

Real core code (`src/core/services/store.ts`, Prisma, SQLite, migrations applied to a throwaway database), invented data, script `scripts/shop-real-store-stress.mjs` (usage in its header). One round = one product with capacity 1, 2 or 3 and 30 simultaneous buyers each adding one piece to a cart; an oversale is a round where more buyers got the piece than the capacity.

| Version of the reservation step | Database connections | Rounds x buyers | Oversold rounds |
|---|---|---|---|
| add, read in order, keep if it fits (as first built) | pool (production setting) | 60 x 20 | **9** |
| same | pool | 100 x 30 (control run, lock switched off) | **11** (210 pieces sold for 199 in stock) |
| same | 1 (setting of the core's own tests) | 60 x 20 | 0 |
| **same, steps of one variant run one after the other (lock in the module)** | pool | 150 x 30 and 100 x 30 | **0** (exactly 199 pieces sold for 199 in stock) |
| same, with the lock | 1 | 150 x 30 and 100 x 30 | **0** |

**Why it failed.** The store stamps a document with its creation time and id *before* the write is committed, and in production several connections write at once. A document can therefore get an earlier place in the order than another one and become visible later; the other buyer has already read the list without it and kept the piece. The in-memory store used by the unit tests cannot show this, and the core's own database helper uses a single connection, so it would not show it either. **Suggestion for the core:** let its database test helper offer a multi-connection mode.

**Fix in the module, no core change:** `withLock` in `modules/shop/lib.mjs` runs the reservation steps of one variant one after the other inside the process. The lock lives on `globalThis` so that a module update (which reloads the files under a new version) shares it. Unit test: `tests/shop.test.mjs`.

**Limit, stated plainly.** The lock protects one process. The core starts one `next start` process per data volume and its own notes say "one container per volume" (`scripts/docker-entrypoint.mjs`, `docs/ideas/update-paths.md`), so this holds for the normal setup, but a deployment with several processes on one database would oversell again. Not tested, not supported.

### Core functions the shop needs, checked one by one

Read in the core source or the docs, not all run:

| Need | State | Verdict |
|---|---|---|
| Provider webhooks: raw body for signatures, no `Origin` header, POST | `src/app/m/[instance]/[...path]/route.ts` hands the untouched `Request` to the module, rejects a write only when an `Origin` names another host, and applies no rate limit of its own | OK, nothing to add (the signature check itself is not written yet) |
| Calling provider APIs: POST, headers, idempotency key, timeout | `ctx.api.net.request` supports method, headers and body, never retries a POST, 20 s at most, text answers | OK |
| Provider modules calling the shop without forcing its installation | optional `requires` is never installed by itself; `offers.each` lets every provider instance answer | OK on paper (design, not yet built) |
| Scheduled clean-up | tasks every minute at the earliest | OK |
| Fresh stock on the shop page | `page()` is rendered on every request (`force-dynamic`) | OK |
| Cart per visitor | a public `page()` cannot read cookies | Worked around: route plus page script |
| Atomic stock | no atomic operation in the store | Worked around by the lock. **Optional hardening, generic:** `store.addIfAbsent(collection, key, data)`, an atomic insert when no record has that key. Polls (one vote per person) and promo codes (usage limits) have the same need. Not indispensable now; build only if several processes ever become supported. |
| Order e-mails | 10 per hour per instance, 40 per site, text only | **Indispensable before real sales** (agreed in D11): a separate, higher allowance for transactional mail. HTML mail is optional. |
| Private downloads for digital products (later) | uploads are served publicly with a one-year cache; a module cannot read files itself | Needed **only** for the digital delivery (later). Generic: a core function to deliver a stored file after a check made by the module (press kit and deliverables could use it). Not for delivery 1 or 2. |
| PDF invoices, HTML mail (later) | not offered | Later, after the legal review; not decided. |

**So the only core change the first deliveries need is the mail allowance.** Everything else is either done, worked around inside the module, or belongs to a later delivery.

## 13. Payment providers when every site is self-hosted (2026-11-15)

### Consequences of "each owner has their own contract" (D15)

1. **The money goes straight from the customer to the owner's provider account.** Curiosa never holds funds, never needs a platform account and takes nothing.
2. **The owner opens the provider account themselves** and passes the provider's own checks (identity, business details, bank account). Nothing in the module can speed that up; it only explains it, and manual payment (bank transfer, cash on pickup) works meanwhile, so a shop is never blocked by the provider's checks.
3. **A provider module is a form for the owner's own key**, in three steps at most (rule R8): (1) a link to open the provider account, (2) paste the test key, (3) a test payment with the result shown; then a clearly worded switch to the live key. A banner "Test mode" stays on the shop administration until the live key is in.
4. **The provider's fees and rules are the owner's.** The shop shows no fee. The module's page points to the provider's own price list; it does not promise any figure.
5. **Which provider is possible depends on the owner's country and activity.** Not verified per country. The module only says which providers are installed; the provider tells the owner whether their account is accepted.
6. **No key ever goes through a conversation or a repository.** Keys are secret settings (they never leave memory, per `docs/MODULES.md`). Tests use an invented key and a fake provider server only.

### The webhook problem of self-hosting

Mollie's documentation says the webhook address must be reachable from Mollie, so `localhost` does not work, and that live mode needs HTTPS ([webhook docs](https://docs.mollie.com/docs/webhooks), [next-gen webhooks](https://docs.mollie.com/reference/webhooks-new.md)). A site on a home connection, a NAS without a public address, or behind a router with no forwarding therefore cannot receive notifications. Two consequences for the design:

- **A notification is only a nudge** (already decided in section 5): the shop asks the provider for the payment's real state.
- **A fallback that needs no incoming connection:** when the customer comes back from the provider's page, and in a scheduled task every few minutes for open payments, the provider module asks for the state itself. A shop on a private address still works, only a few minutes later. The module tells the owner whether its public address works (a "reachable from the internet" check) instead of failing silently.

### Test and live keys, as far as verified

Mollie's authentication page says each website profile has a Live key and a Test key, to use the Test key while building and the Live key for real payments; keys beginning `test_` and `live_` come from partner documentation, not from Mollie's own reference ([authentication](https://docs.mollie.com/docs/authentication)). The page also says the key is shown only when it is created. **Not verified:** whether live payments require the account checks to be finished first, the checks themselves, and the same details for Stripe and PayPal.

### What the first provider delivery will and will not prove

Built and tested against a **fake provider server** that follows the documented flow (create payment, redirect, notification with only an identifier, state fetch, refund). That proves our side of the contract: idempotency, amounts, late payments, the polling fallback. It does **not** prove that Mollie accepts our calls: that needs the owner's own free test account and key, entered through a secure form, and a run in test mode.

### Public address prerequisite: what the Twitch modules actually do (checked in this repository)

- There is **no install-time prerequisite mechanism in the core** (searched the manifest schema and `MODULES.md`). `twitch-events` installs normally, then `diagnose()` calls its own `isPublicSite(ctx.api.siteUrl)` (https, real domain name, no IP address, no `localhost`, `.local` or `.lan`, default port) and reports the state `site_private`: "Twitch cannot reach your site: it needs a public secure address (https)". Its README says "needs a public https address: yes (the page says so)".
- The same helper is copied into more than one module. A third copy in the shop would be the cue for a **small generic core addition** (for example `ctx.api.siteIsPublic`), optionally with a "needs a public address" line on the extension sheet. Not indispensable: a copy in the module works. Not requested yet.
- A shop needs a public address anyway (customers must reach it); only live mode additionally needs https. That is why test mode can stay open on a private site.

## 14. The payment contract, as built and tested against a fake Mollie (2026-11-15)

Code: `modules/payment-mollie/` (new, version 0.1.0, experimental), `modules/shop/payments.mjs`, `tests/payment-mollie.test.mjs`, `tests/helpers/fakeMollie.mjs`. Same status as the shop: throwaway, not in the catalogue index, never run against Mollie itself.

### Two services, no module knows another by name

| Service | Offered by | Used by | Declared as |
|---|---|---|---|
| `payment.provider` v1 (`each: true`: every provider answers for itself) | each provider extension | the shop | the shop `requires` it **optionally**; a provider never forces the shop to be installed, and the shop works without any provider (manual payment) |
| `payment.consumer` v1 | the shop | providers, from their notification address | each provider `requires` it **optionally** |

Tests assert both declarations, that the shop's code never contains a provider name, and that the provider imports nothing from the shop.

### `payment.provider` v1

All amounts are integers in the smallest unit; every answer is plain data and never contains a secret.

- `describe()` → `{ id, name, mode: "test" | "live", ready, problems: ["no_key" | "bad_key" | "site_private"], publicSite }`. Real mode is not ready on a non-public address (D16); test mode is.
- `createCheckout({ idempotencyKey, amount, currency, description, returnUrl, metadata: { orderId }, locale, customer? })` → `{ ok: true, providerRef, checkoutUrl, expiresAt }` or `{ ok: false, reason: "not_ready" | "invalid" | "amount" | "currency" | "rejected" | "rejected_key" | "unavailable" }`. The provider keeps the idempotency key itself (Mollie's pages say nothing about an idempotency header) and a lock makes two simultaneous identical requests create one payment.
  - `customer` (optional, added in shop 0.3.0 without changing the version of the contract): `{ firstName, lastName, country? }`, nothing else (no e-mail address, no street, no phone). `country` is an ISO 3166-1 two-letter code, sent only when the shop asked the customer for one (the delivery country chosen in the cart); the shop never guesses it. An order placed before shop 0.3.0 has one name only: `customer` is left out. A provider that needs none of it ignores it; a provider must never require it (an older shop does not send it).
- `getStatus({ providerRef })` → `{ ok: true, state: "open" | "pending" | "paid" | "canceled" | "expired" | "failed", amount, currency, paidAt, refunded }` or `{ ok: false, reason: "unknown" | "unavailable" | "invalid" }`. A status or amount it does not recognise is an error, never a guess.
- `refund({ providerRef, amount, currency, reason, idempotencyKey })` → `{ ok, refundRef, state }`. Only a person ever asks (no screen yet); never automatic.

### `payment.consumer` v1

- `notify({ providerRef })`. The shop looks the reference up, **asks the provider for the real state**, and applies it. An unknown reference is answered "ok, unknown". At most one read per payment per 5 seconds, so a flood of forged calls costs nothing. If the provider cannot be asked, the call fails so that the provider answers "try again later".

### What the shop does with a state (`modules/shop/payments.mjs`)

`paid` → the same `markPaid` as the manual path, with the amount and currency checked, one event id per payment (`<ref>:paid`), so a replay changes nothing; late payment follows decision D10. `failed`, `canceled`, `expired` → the order keeps waiting until its hold ends and the customer can ask for another payment page (5 at most). A wrong amount never marks an order paid and flags it. A payment for a cancelled order flags it. **Nothing is ever refunded automatically.**

### Mollie facts used, from Mollie's own reference (read 2026-11-15)

Base `https://api.mollie.com/v2`; bearer key, `test_` or `live_`; `amount` is `{ currency, value }` with a string value; create answers 201 with `id`, `status` and `_links.checkout.href`; seven statuses, of which `paid`, `canceled`, `expired` and `failed` are final; `webhookUrl` cannot be `localhost`; the notification is a POST with one form field `id`, **no status and no signature**, only `200 OK` is expected, 10 calls over about 26 hours, an unknown id should still be answered 200; refunds cannot exceed the remaining amount and two identical refunds in a row give 409. Open payments expire after a time that depends on the method: **Bancontact 1 hour**, cards and iDEAL 15 minutes, PayPal 6 hours, bank transfer about 12 days. Mollie itself advises not to predict expiry.

**Consequence:** with a 30-minute hold and a one-hour Bancontact page, a customer can pay after our hold ended. That case is real, not theoretical, and the late-payment rule (D10) covers it. Cancelling the unpaid payment at Mollie when our hold ends would help; Mollie's cancel call was not among the pages read, so it is **not** built.

Not stated in the pages read, so assumed in the fake: the exact text of the 401 answer, and that a refund on an unpaid payment is a 422.

### Checked

- `tests/payment-mollie.test.mjs`: 17 tests pass, including webhook answers (405, 400, 413, 200 for unknown, 503 only when the state is unreadable), forged and repeated notifications, no incoming connection at all (polling), return to the tracking page, failed payment and retry, late payment with the piece free or taken, wrong amount, payment after cancellation, provider down at checkout, the access code never leaving the provider's header.
- **The tests were checked against deliberate defects:** removing the amount check, the idempotency lookup, or the re-reading of the real state each makes the matching tests fail; the code was restored afterwards.
- The core's conformance suite, run on every module, passes for both modules (one name clash was found and fixed: a secret setting called `apiKey` already exists in `youtube-connector`, so ours is `mollieCode`).

### NOT checked

Against Mollie itself (needs the owner's own free test account, D16). In a running core: the setup page and the shop's administration were tested as data, not looked at. No screen for refunds. The customer cannot choose between several providers (until shop 0.1.0 the first ready one was used; since shop 0.2.0 the seller chooses one in the setup, the shop stays closed until then, and every call names that module with `{ provider: id }`). No e-mail. No cancellation at Mollie. The text of the setup page has not been reviewed against the ergonomics rules by a person.

## 15. Run in a real core (2026-11-15)

A real Curiosa 0.15.0 (`next dev`), an empty throwaway database, the first-run wizard walked with invented data, both extensions installed with the core's own installer from a local git copy, pages opened in Chromium at 1280 and 390 px, screenshots looked at. Nothing was sent anywhere: the e-mail setting was a dummy server name, no Mollie key was entered (a made-up string that does not look like a key, to see the state), and the mail and payment calls were never made.

### What the real core showed

- The catalogue lists the two extensions; the shop's sheet reads correctly.
- **Install path.** The core's installer reported a real defect that the conformance suite only advises about: neighbour files were imported statically, which breaks the hot update (an update would keep old code in memory). Fixed in both extensions (neighbours are imported with the module version, as `commissions` does) and re-installed without warnings.
- **No first copy from `installModule` alone.** The installer does not create an instance; the catalogue flow does it through `ensureDefaultInstance` (I called that function, as the catalogue flow does, and it created one for each extension). So the owner's rule "an installed extension creates its first copy by itself" holds through the catalogue flow, not through the bare installer. Worth knowing for the core change that is in progress.
- **The core's own catalogue refuses a `file:` repository inside its index** (`recognized.ts` drops it), so a local catalogue cannot point at a local clone; the custom-repository path and `CURIOSA_ALLOW_LOCAL_MODULES=1` are the way to test locally.
- **Without e-mail (D17): closed, as asked.** The public page says "The shop is closed for now. Please come back later." with no product and no cart; the administration shows the closed banner with a link. With a mail setting, the shop opens.
- **The whole buying path works:** two products created through the real admin form (name, price, stock mode, number: four visible fields, the rest under "More options"), both listed on the shop page with the site's own theme (dark here, accent colour picked up), the cart script served and run by the core (no console error), an order placed, the private tracking page shown, the order and the reduced stock visible in the admin, with search boxes, state filters and coloured state pills. On a phone width: no horizontal scroll, readable.
- **Mollie setup page:** before any code the core itself opens the extension on its settings tab with "Still to fill in: Mollie access code"; after a wrong code, the setup page says so and shows three lines, ending with the public-address check (correctly "not public" for `http://localhost`).

### Defects found by looking, and fixed

1. A new product was a **draft hidden under "More options"**, so nothing appeared in the shop after creating one. A new product is now on sale by default.
2. The **low-stock alert named one-of-a-kind pieces** ("1 left" is always true for them). Excluded.
3. With an extension installed but not ready, the shop's admin said nothing (the core's install suggestion disappears once a provider exists). Now: "A payment extension is installed but not ready. Open it to finish." with a link to it.
4. The Mollie setup page ticked "Open your own Mollie account" as soon as a code was typed. Only checkable lines carry a tick now.

### Seen and NOT fixed (for the owner)

- "Pieces in stock" stays visible when the stock is "One of a kind" or "Unlimited", where it means nothing (a static form cannot hide a field).
- The "back" button of the product form is an arrow with no text (rendered by the core from `cancelHref`).
- The admin list shows the **available** quantity (stock minus what is held), under the title "In stock": a seller may expect the number in hand.
- The "open your own Mollie account" link is only visible once a code is filled, because the core shows the settings tab first. A real first-run helper would put that link in the field's help.
- No product photo, no edit dialog, no stock editing in the list, no tax-rate list: ergonomics rules R1 to R32 are still not met in full.

### Still not checked

Mollie itself; e-mails (not built); several providers; the order sheet and the product edit screen in the real core (only the creation form and the lists were seen); dark and light variants of the admin; a core with several processes.

## 16. Order e-mails and their queue (2026-11-16)

Code: `modules/shop/mail.mjs`, hooks in `orders.mjs`, `payments.mjs`, `routes.mjs`, `admin.mjs`; tests `tests/shop-mail.test.mjs`.

### How it works (decision D11 made real)

- **The order is saved first.** Every message is written into an outbox (`outbox`, keyed by `<kind>:<order>`), and sent from there. A failure of the mail server never touches the order.
- **Messages:** to the customer, *placed* (with the private tracking link and, if set, the "how to pay by hand" text of the new setting, or the online-payment sentence), *paid*, *shipped* (with the tracking number), *cancelled*; to the owner, one digest.
- **One message per event and order**, however often the event is replayed: tested on the outbox itself and on what is sent.
- **The core's hourly limit** (10 per instance, 40 per site today): when the core answers "rate limited", or no mail setting exists, the pass **stops, nothing is counted as a failure**, the first waiting message is retried 10 minutes later and the rest follows in the order of the orders. A real failure is retried after 5 min, 30 min, 2 h, 12 h, 24 h and given up at the sixth; anything unsent after 3 days is given up. An address the server refuses is given up at once. A pass that stops halfway can resend one message (at least once, noted in the code).
- **The owner's digest** is written ten minutes after the first event, so a burst of orders makes one message, and at most once an hour. It holds counts and order numbers, **never a name, address or e-mail**, and mentions messages that could not be sent. A setting turns it off (and then nothing piles up).
- **The tracking link is sent once**, in the first message; later ones point back to it (the link is not kept anywhere else, same choice as `commissions`).
- **Third parties:** at most 12 messages a day to one address (a typed address is not a consent), and every confirmation says to ignore it if the order is not theirs.
- **No personal data left:** once a message is sent or given up, its address and text are erased; a small log line (kind, order id, state, reason) stays 14 days. The administration shows a banner when something could not be sent, or has waited more than 15 minutes.
- **Text only, in the customer's language** (the language of the order, with the matching path), as the core allows.

### A bug found by the tests, and a decision changed by them

- The per-address limit **never applied**: `DAY` was not defined in the shop's library, so the window was empty. Found by the test of the limit, fixed.
- The first design sent the owner's digest at the first order, so a burst made one message *plus* a second one an hour later. The ten-minute grouping window came out of that test.

### Checked

- 16 tests in `tests/shop-mail.test.mjs`, the whole suite and the core's conformance pass. **Deliberate defects were caught:** counting the limit as a failure, keeping the address in the log, removing the hourly gap of the digest, removing the protection against writing the same message twice. (The last one was first *not* caught, because a second protection at sending hid it; the test now looks at the outbox itself.)
- **Real core, real mail path** (a small local SMTP receiver, nothing relayed): twelve customers ordered within a minute; the core's own limit let **10 messages** through, **4 stayed in the outbox** with no try used up and a retry in 10 minutes, the log lines held no address, link or text, and the received message read correctly (`€` included, tracking link `http://localhost:3100/shop/track/...`). The 14 owner events were waiting for the digest.

### NOT checked

The digest and the retries over real time in the real core (they need 10 minutes and an hour); a real mail failure there (the core's limit was already reached); French mails in the real core; any real mail provider; the two administration banners in the real core.

### Open for the owner

A customer who loses the first message cannot get the link again: it is not stored. `commissions` solves it with an action of the team that makes a new link and sends it. The same here would be small and safe.

## 17. Administration, first ergonomics pass (2026-11-16)

Against `docs/ERGONOMIE-ADMIN.md`. Code: `modules/shop/admin.mjs`, `data.mjs`; tests in `tests/shop.test.mjs`.

### Done

- **Windows instead of a form pushed into the page (R2, R3, R16, R24).** A product opens in a window above the list (`presentation: "dialog"`, address `?edit=`), with one precise main button ("Save the product"), a **separate** red "Delete the product" whose confirmation says what is lost ("Orders already placed keep their lines"), and a cancel address. The list stays behind with its search and place; the saved row shows "Saved.". On a phone the window is full screen.
- **Stock in one field (D13).** A second row action, "Change stock", opens a window with one number (plus a choice of option only when there are several). The list shows what is *available*; what a visitor holds is untouched by the change.
- **On-sale switch in the row (R17).** The action says the state wanted and never flips, so a double click cannot undo itself; the shop page follows at once. People who cannot manage see a plain label.
- **Delete (R3, R24).** Refused while the product is in a live cart or an order waiting for payment (with the reason and what to do instead); otherwise gone, and placed orders keep their own copy of the lines.
- **Only what has a meaning is shown:** "Pieces in stock" disappears for an existing one-of-a-kind or unlimited product (saving without it keeps the number in hand); the "on sale" field left the window (the list has the switch; a new product is on sale; saving a window never changes the state of an existing one); the low-stock alert ignores one-of-a-kind pieces.
- **Visible fields:** 4 in the window for a new product, the rest under "More options", closed by default.

### Bugs the tests caught on the way

An empty stock field was read as zero and would have emptied the stock silently (now an error under the field, with an example). A product saved from the window could have been put back on sale or taken off by the missing field. Both fixed and tested.

### Checked

- 5 new groups of tests (windows and their flags, absent fields, stock, switch, delete) and the core's conformance, including `admin.ergonomics`, pass. Two deliberate defects (delete without the busy check, a switch that flips) are caught.
- **In the real core:** the window opens above the list with `?edit=` in the address, saves and closes, the list shows the new price and "Saved."; the stock window saves and the list shows the available number; the switch takes the owl off the shop page and back; the delete confirmation shows its text. Looked at: the edit window, the delete confirmation, and the new-product window at 1280 and 390 px.

### Rules still not met, and not checked

- **No product photo yet** (planned with delivery 1); the order sheet is still a page, not a window; the "other options" of a product are a small free-text format ("Large | 24.00 | 3"), which breaks R6 (one notion, one control): it needs a repeatable control the core does not offer.
- Captures asked by section 9 of the rules that were **not** taken: the dark variant of the administration, an error shown in the real core (the number field refuses letters natively; the server-side messages are only tested as data), the "everything open" view of the product window.
- No review by a person of the wording.

## 18. Upload limits of AI assistants (2026-11-16)

Not a shop topic, but it came up while planning product photos. The analysis and the request for the core are in [CORE-UPLOAD-LIMITS.md](CORE-UPLOAD-LIMITS.md): the hourly counters of an access can already be reset and changed; the 3 MB image size and the daily site quota (100 images or 60 MB per 24 hours) cannot, and nothing can be lifted for a few minutes. A reset of the daily count and a time-boxed, owner-only lift are proposed there, as a change for the core repository (read, not run, not applied). Product photos in the shop do not depend on it: they would be sent from the product window with its own file field, not through an assistant.

## 19. Shipping (lot 1 of the V1 plan, 2026-11-17)

Code: `modules/shop/shipping.mjs`, hooks in `orders.mjs`, `routes.mjs`, `public.mjs`, `admin.mjs`, `scripts/shop.js`; tests `tests/shop-shipping.test.mjs`.

### What exists

- **Setup in the administration**, as a "Shipping" section above the products: the present setup in one line, a warning until it has been chosen, and three links that each open **a window showing only what that mode needs** (one price: 1 field; by zone: your country and three prices, 4 visible fields; no shipping: one note). An optional tax rate included in the shipping (for information) is under "More options".
- **In the cart:** a country list (only in zone mode, only the countries that are delivered, named in the language of the page), the shipping line, and the total to pay; the button waits for a country that is delivered. A country nobody delivers to is not in the list, and is refused with a clear error if someone forces it.
- **In the order:** the price is copied (mode, zone, country, price, tax), the total includes it, the online payment asks for the whole amount, and the tracking page, the owner's order sheet and the confirmation e-mail all show it. A pickup order stores no address unless one was typed.
- **Zones:** "Europe" = the EU, the rest of the EEA, the United Kingdom, Switzerland, the micro-states, the western Balkans, Moldova and Ukraine (a plain list in the code, tested for consistency with the country list); everything else is "the rest of the world"; the seller's own country is always the home zone, even outside Europe.

### Bugs found by the work

- Two older tests depended on **the date of the day** (a fixed date that had become the past): they would have failed from the next day on. Their "now" is now the real now.
- Starting the cart script before the framework had "woken up" the page made it see a different page than the one it expected (the browser console showed a hydration warning, visible as a red "1 Issue" badge in development mode, only on the shop page). The script now waits for the page to be complete; checked in the real core: no warning with the script running.
- The first zone price was labelled "Inside …" at first setup (the label followed a country not chosen yet): it now reads "In your country".

### Checked

- 11 new tests (and the rest of the suite) pass, including the core's conformance and ergonomics check. Three deliberate defects are caught: shipping missing from the total, an undelivered zone accepted at price 0, the page offering every country.
- **In the real core**: the warning "Shipping is not set up" and the pickup-only line before any setup; the "By zone" window with a country list, three prices and the rest of the world left empty; the summary after saving; on the shop page, in desktop and phone width, the country list without the United States, France giving shipping 9.00 and total 11.00 with a Sticker at 2.00, Belgium giving 5.00; an empty form refused under the fields (the address is needed for a delivery); the order placed, its tracking page showing "Shipping (BE)" and the total, and the owner's list showing the total with the shipping. Looked at: the zones window, the cart with the country at 1280 and 390 px.

### Not checked, and left out

The "no shipping" and "one price" windows in the real core (only tested as data); the French pages in the real core; the dark administration; free shipping above an amount; editable zones; weight-based rates; carriers; the shipping tax rate beyond a single rate; a country list in a language other than English or French (names come from the platform).

### Seen in passing (not caused by the shop)

The core's development server (Next.js 16.4.1) prints, on every start, a notice that this version "is affected by a known security vulnerability" with a command to upgrade, and the notice is also shown as an "Insight" badge on every page in development mode. I did not read the advisory and did not upgrade anything; it is for whoever maintains the core to look at.

## 20. Product photos (lot 2)

**Decision D19.** A product has up to 8 photos, chosen with the core's gallery field (one field, a description under each image). The first photo is the cover.

- **Only the site's own uploads.** A photo address must look like `/uploads/<id>.png|jpg|webp|gif`: no other folder, no crop suffix, no outside address, no video, no vector drawing. The core already checks this; the shop checks again because the data can also arrive from elsewhere.
- **Files are kept and released by the shop.** On save, each new file is claimed (`files.claim`; `files.owns` if it was already ours); if a file cannot be kept, the error appears under the field and nothing is saved. A photo taken out is released after the save succeeded. Deleting a product releases all its photos. A save from a window that does not carry the field leaves the photos alone.
- **Orders never hold a photo.** An order keeps title, option and price only, so deleting a photo never breaks an old order.
- **Shop page.** The cover is shown 4:3 through the core's cached crop address, with its description (the product title when none), lazy loading and fixed width/height (no jump). Up to four small links open the other photos. A product without photo shows no empty box.
- **Administration.** The list shows a square thumbnail before the name. The product window still has 5 visible fields (photos are the fifth); the rest stays under "More options".
- Permission `files` added; minimum core raised to 0.14.0 (gallery field).

**Checked:** 8 tests (field flags, address rules, claim and refusal, release on removal, no claim when reordering, release on delete, escaping on the shop page, no empty box, list thumbnail, order holds no photo); three deliberate defects (no release, delete keeps files, always claim) are each caught. Full suite: 6324 tests, 0 failures.

**Not checked yet:** the real core (upload through the gallery field, display on the shop page and in the list, files really gone after deletion, acceptance of the crop address in the table image cell), and the phone/desktop screenshots.

## 21. Print on demand (idea, nothing built)

**Goal.** Like Fourthwall, but the seller picks the printing service. The seller designs a product (for example a logo on a t-shirt), sets the selling price through a margin, and the service prints and ships after each paid order. The seller keeps their own shop and their own payment provider. No commission on our side.

**Modules.** One module per printing service (same pattern as payments), offering a common service `fulfillment.provider` v1; the shop offers `fulfillment.consumer` v1 and depends on no service. Sketch of the service: `catalog()` (blank products, colours, sizes, base cost), `mockups(design, product)`, `quote(items, address)` (shipping per destination), `createOrder(order)` (idempotent: the order number is the external reference), `getStatus(ref)`, `cancel(ref)`. As for payments, a notification only triggers a re-read of the real state, and a regular reading is the fallback when no public address exists.

**Product.** A product of kind "print": the design file (own upload), the chosen blank product, the offered colours and sizes. Each variant keeps the provider reference and the base cost last read. No stock (made on demand).

**Prices and margin (seller's decision).**
- The seller enters a margin either as a net amount or as a percentage; the selling price is computed (base cost + margin, all taxes included, rounded to a clean price) and shown next to an estimate "you keep about X per sale" (price − tax − base cost − estimated payment fee). The estimate is labelled as an estimate.
- Base costs change on the provider's side. Prices never change silently: the seller sees "cost changed, new price proposed" and confirms. A variant whose margin would become negative is taken off sale until the seller decides.
- The order copies the selling price and the base cost at the time of the order, so old orders stay exact.
- Shipping comes from the provider's quote per destination; the seller chooses to include it in the price or to charge it on top, with an optional margin.

**Order flow.** Paid → send to the provider (never before payment is confirmed) → "sent to provider" → printed/shipped with tracking → mail to the customer (existing outbox). A refusal by the provider (product withdrawn, address refused, seller's account not funded) never refunds by itself: it alerts the seller, as for a late payment. Every step is idempotent so a retry never prints twice.

**Open points.**
1. Currency: providers bill in their own currency. First version: the shop currency must equal the provider's, otherwise the product cannot be put on sale (no silent conversion).
2. Design file and mockups: the provider must fetch the design from a public address (needs the public HTTPS prerequisite already decided); mockup images must be downloaded and stored, and it is not known whether the core lets a module save a downloaded file. To check; if not, it is a generic core need to describe, not to build here.
3. Tax and customs for shipments outside the EU, and who is the legal seller towards the buyer: needs a human legal and accounting review, no conclusion here.
4. Which service first: not decided.

**Not verified.** None of the providers' APIs were read for this section; the sketch above comes from general knowledge and must be checked against each official documentation before any code.
