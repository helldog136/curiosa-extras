# Curriculum vitae

A résumé editor: your name and job, then a job, an education, a skill, a language or a link takes **two fields**; the rest (dates, place, description, other languages) is folded under "More options". Texts exist per site language; dates, company and addresses are shared by all languages. Add the example (Camille Exemple, an invented name) in one click.

## For an AI assistant

An assistant can fill in the résumé. Five tools, granted one by one by the site owner (`Assistants IA`):

| Tool | What it does | Granted by default |
|---|---|---|
| `cv_read` | Reads the five lists, every row with its id, position, texts and whether it is shown | yes (read only) |
| `cv_row_add` | Adds a row to a list | no |
| `cv_row_update` | Changes a row (omitted fields are kept; a language is added with `locale`) | no |
| `cv_row_move` | Moves a row up or down, one or several places | no |
| `cv_row_remove` | Deletes a row for good (marked destructive) | never |

- **Same rules as the editor.** The tools call the editor's own validation (`readForm` in `admin.mjs`) and its data functions (`data.mjs`): same errors, same cleaning, same limits.
- **Hidden until the person shows it.** A row added or changed by an assistant is stored with `shown: false`. The administration table has a switch "Show in the résumé" on every row; only the person turns it on. A row edited by hand never changes its state.
- **No identity, no contact details.** Your name, job, place, e-mail, phone and profile never go through the tools: there is no tool for them and `cv_read` does not return them. An e-mail address or a phone number in a text is refused when written, and replaced by "…" when read.
- Every tool needs the `open` right of the module (what the editor needs), and the core refuses any tool the access was not granted.

## The public page and the PDF

The page is at `/cv` and shows only the rows you turned on with "Show in the résumé". A list with no shown row is not on the page. The page uses the fonts and colours of the site skin.

**Print or save as PDF** (top of the page) opens the print dialog of the browser: choose "Save as PDF". The print view is A4, on a white background with dark text; the site header, footer and menu are not printed, and every link is written out in full. Accent colour and fonts stay those of the skin. The button needs JavaScript; without it the button is not drawn (Ctrl+P still prints the page).

## Identity and contact details

The card at the top of the administration ("Add my name and job", then one line and an "Edit my identity" button) opens a window. **Name** and **target job** are the two fields of the short path; place, the other languages of the job and the contact details are under "More options".

| Information | What it writes | Where |
|---|---|---|
| Name and target job | The page title: "Name, job" (the tab and the heading of the page, set by the core). Only the name, or only the job, if the other is empty. | page and PDF |
| Place | A line under the title | page and PDF |
| E-mail, phone, online profile | Each one has a state, **Hidden by default** | see below |

The three states of a contact detail:

| State | On the page | In the PDF | In the code of the page |
|---|---|---|---|
| **On the page and the PDF** | yes | yes | written |
| **On the page only** | yes | no (class `cv-noprint`, hidden by the print sheet) | written |
| **Hidden** (default) | no | no | **not written at all** (not even the domain or a `mailto:`) |

- A detail you wrote but left hidden stays in the administration and in the readable backup (`identity.csv`: name, job per language, place, e-mail, phone, online profile and the state of each); it is never sent to the browser. In `identity.csv` an apostrophe is added in front of any value that starts with `=`, `+`, `-` or `@` (protection against formula injection in a spreadsheet): a phone number written `+44 …` is saved as `'+44 …`.
- The e-mail must be a plain address: a query such as `?subject=…` is refused, the `mailto:` link carries the address only.
- The page is public: the name and job are in the title of the tab and can be indexed by search engines, and everything that is not "Hidden" can be read by everyone. The window says so in help bubbles.
- The e-mail address and the phone number are written as character references (`&#x63;…`): the browser shows them and the `mailto:` / `tel:` links work, but a program that looks for `…@…` in the code of the page finds nothing. This slows down simple harvesting; it does not stop a program that reads the page like a browser. The address is written twice (in the link and in its text) and nowhere else: no data attribute, no structured data.
- The profile is a link written as "Online profile"; the print sheet writes its address after it, like every link.
- Nothing is mandatory: a résumé without identity renders exactly as in 0.1.0.

**Title of the printed document.** When the person gave a name or a job, the page carries `data-cv-print-title="Name, job"` and `scripts/cv.js` sets `document.title` to it on `beforeprint` and puts the previous title back on `afterprint`. Browsers propose the document title as the name of the saved file, so the PDF is named after the person and not after the site. The page itself has no inline script.

## Status

0.1.0, not published yet.

Files: `text.mjs` (text and date tools) · `sections.mjs` (the five lists) · `data.mjs` (storage, identity card) · `example.mjs` · `admin.mjs` (administration) · `view.mjs` (public page and print sheet) · `scripts/cv.js` (the PDF button and the title of the printed document) · `mcp.mjs` (assistant tools).
