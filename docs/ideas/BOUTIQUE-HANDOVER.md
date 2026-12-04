# Shop exploration: handover

Branch `explore/shop-module` of `helldog136/curiosa-extras`. Exploration only: no PR, no merge, no release. No real payment key was ever used (fake Mollie only). Last commit at handover: `4e0333c`. The working tree was clean and everything is pushed.

Read first: `docs/ideas/BOUTIQUE.md` (decisions D1–D19 and sections 1–21). Then `modules/shop/README.md` and `modules/payment-mollie/README.md`.

## 1. What exists

| Part | State |
|---|---|
| `modules/shop/` | Prototype: products and variants (tracked or unlimited stock), cart reserving stock (5 min), checkout without account, order tracking by private link, manual and online payment holds, shipping (none/pickup, flat, three zones), order e-mails through an outbox that waits for the core's hourly limit, resend of the tracking link, windows for editing, on-sale switch, guarded delete, up to 8 photos per product. The shop is closed while the site cannot send e-mail. |
| `modules/payment-mollie/` | Provider extension for the common service `payment.provider` v1, tested against a fake Mollie only. |
| Contract | `payment.provider` v1 (describe, createCheckout, getStatus, refund) and `payment.consumer` v1 (notify only triggers a re-read of the real state). The shop depends on no provider. |
| Tests | 6324 tests, 0 failures (shop, shop-mail, shop-shipping, shop-photos, payment-mollie, conformance incl. `admin.ergonomics`). Deliberate-defect checks were run on the stock, mail and photo logic. |
| Real core | Run once on a throwaway core (dev server): reservation race fixed with a per-variant lock (0 oversells in 100 rounds; 11/100 without), e-mail queue against the real 10/hour limit, windows, switch, delete, shipping and cart at 1280 and 390 px. |

## 2. Not verified (do not assume it works)

- Photos in the real core: upload through the gallery field, display on the shop page and in the list, files really gone after deletion, acceptance of the crop address in the table image cell, phone/desktop screenshots. Only unit tests exist.
- Mollie against the real Mollie (needs the owner's own free test account entered through a secure form, never in chat).
- Dark administration variant, an error shown in the real core, the "everything open" view of the product window.
- The French pages in the real core.
- Reservation lock is valid for one process per data volume only.

## 3. Not done (planned V1 lots)

- Lot 3: seller legal information (identity, terms of sale, withdrawal information) and an acceptance checkbox at order. Fields only, no compliance conclusion.
- Lot 4: customer data: seller-configurable retention (no hard-coded duration), erasure on request from the tracking page, readable backup, CSV export of orders.
- Lot 5: consolidated risks list, security review, remaining screenshots.
- Lot 6: real test with a Mollie test account.
- Known gaps: order sheet is a page, not a window; variants are a free-text mini-format ("Large | 24.00 | 3"); no refund screen; no discount codes or promotions.
- Print on demand: idea only (section 21 of `BOUTIQUE.md`). Nothing built; no provider API was read.

## 4. Decisions that need the owner or the core team

1. Core mail limits: raise them (D11). The shop works with the current limit through its outbox.
2. `docs/ideas/CORE-UPLOAD-LIMITS.md`: proposed core change (daily-count reset, 10/30/60 min owner-only lift of assistant upload limits). Nothing applied.
3. Possible generic core needs: an "add if absent" store primitive (optional, would replace the lock); saving a file downloaded by a module (needed for print-on-demand mockups, to check first).
4. Core dev server (Next.js 16.4.1) prints a security-vulnerability notice on start. Not read, not acted on, nothing upgraded. For the core maintainers.
5. Print on demand: which provider first; currency policy (shop currency must equal the provider's); tax and customs for non-EU shipments.
6. Human legal and accounting review is required before any real use: consumer law per country, withdrawal rights, tax rates and invoices, data retention and erasure, who is the legal seller in print on demand. No legal conclusion is made anywhere in this work.

## 5. How to run the tests

From `/home/user/curiosa-extras` with the core cloned read-only next to it:
`CURIOSA_DIR=<core clone> node scripts/test.mjs tests/shop.test.mjs tests/shop-mail.test.mjs tests/shop-shipping.test.mjs tests/shop-photos.test.mjs tests/payment-mollie.test.mjs tests/conformance.test.mjs`
The core needed `npm ci --ignore-scripts` and `npx prisma generate` once. `scripts/shop-real-store-stress.mjs` runs the reservation stress against the core's real store.

## 6. Suggested split for the team

- Shop: lots 3 and 4, then lot 5, then photo verification in a real core.
- Payments: real Mollie test (owner's account), then a second provider to prove the contract holds.
- Core: items 1–3 of section 4.
- Owner/legal: item 6, and the print-on-demand questions.
- Print on demand: after V1, one provider first, after reading its official documentation.
