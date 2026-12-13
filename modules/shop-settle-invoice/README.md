# Statements between shops (beta)

**This module is in beta.** It has only been tried with two simulated shops in the tests, never between two real sites.

## Beta limits

Read this before you install the module. Each line says what the limit means for you.

- **No real money in this beta.** No money moves through any site: the two shops settle outside it, and "Mark as paid" is what a person says. What it means: use it to follow test orders between shops.
- **The statement of orders is not an invoice.** It lists orders and amounts, nothing more. What it means: keep your own records with your usual tools.
- **The shop network works only on a single server.** What it means: the Shop's setting "This site runs on one server" must be on.
- **A protection against address tricks is not complete (DNS rebinding)**, as in the Shop. What it means: pair only with shops you know.
- **The shop's signing key cannot be replaced in place**, as in the Shop. What it means: after "My key leaked", every pairing must be made again.
- **Only tried in tests**, with two simulated shops. What it means: expect rough edges and report them.

## What it is

The first way of settling for the shop network: a **statement of orders**. When your workshop accepts an order from a paired shop, this module keeps one line for it; at the start of each month it issues one statement per paired shop. The two shops settle outside the site, as they agreed; when the money has arrived, a person of the workshop clicks "Mark as paid". **No money moves through any site**, and nothing here takes, holds or sends a payment.

It offers the service `shop.settlement` (contract v1, mode `invoice`), which the Shop module calls. It knows no shop by name.

## What it does

- **One line per network order**, made when the workshop accepts it: the order's number and date, the product's title, the quantity, the unit price, the items, the shipping, the total, the currency, and what the workshop's conditions say about VAT ("VAT charged" or "No VAT charged", as the workshop stated it; nothing is computed or checked about tax). The amounts come ONLY from the frozen quote the Shop checked again: unit price × quantity, plus the quote's own shipping to the order's delivery zone. Any other number given to the module is ignored.
- **A monthly statement per paired shop**, issued by the hourly task on the first pass of a month for the lines of the month before. Statements are numbered in order for your site, from 1 (000001), and a number is never used twice. A stop of the server between the writing of a statement and the update of its number is caught up by the next statement.
- **An issued statement never changes.** It is written once, with a frozen copy of its lines and its total, and no code of the module updates it. A correction is a **credit line** (the same amounts, negative): an order refused or cancelled after it entered a statement, or after it was marked as paid, gets one, and it goes into the next statement. An order cancelled before any statement simply never enters one.
- **"Mark as paid"**, only on a line that is "To be paid" (column "To do"), in a window that names the order and its amount. The Shop is asked first whether the pairing is open: a paused shop or a suspended pairing refuses it, with the way to fix it. The Shop then reads the new state back and tells the other shop, which sees the order as paid.
- **Files**: one statement (`?statement=<number>`, "Download the statement (CSV)") and every line ("Download all lines (CSV)"). Plain text, amounts as plain numbers, cells safe for a spreadsheet.
- **The page** (right "handle statements between shops", `settlement.manage`: sensitive, Administration yes, Editorial no): one sentence, ONE table of the lines (live search, a filter on the state, the state as a pill: To be paid, Paid, Cancelled, Credit; "Mark as paid" only on the rows "To be paid"), the table of the statements ("Open" shows one, with its file), and the file of all lines. Without the right, the page says who can help.

## What you need

- The Shop module (0.5.0 or later), in workshop mode, paired with at least one shop that chose this way of settling.

## Limits

- **A list of orders, nothing more.** The statement lists orders and amounts as this module keeps them. It is not an invoice, it is not checked against any rule, and it is not sent anywhere.
- **Settled by hand.** "Mark as paid" is what a person says; the module never sees a payment. A line cannot be marked back as "To be paid".
- **Months in UTC.** A statement's month is the calendar month in UTC, the same on every server.
- **One currency per statement.** The lines of one paired shop come from your own quotes, in your shop's currency; lines in two currencies are not put in one statement.
- **One server only.** The locks that keep the numbers in order live in one process (like the shop network itself).
- **The shop that sells keeps no statement.** It sees the state of each order in the Shop ("to be paid", or "Paid, according to the workshop": it cannot check it); the file is the workshop's.
- No reminder, no due date, no partial payment, no e-mail of the statement.

## The contract

`describe()`, `open({ netOrder, quote, role })`, `status({ ref })`, `onEvent({ ref, event })`, `cancel({ ref })`: see the Shop module's README, "Settlement between shops". This module answers `{ ok: false, reason: "role" }` to `role: "client"`: the shop that sells has nothing to keep here.

## Test

`CURIOSA_DIR=../Curiosa node scripts/test.mjs tests/shop-settlement.test.mjs`. All names and amounts are invented.
