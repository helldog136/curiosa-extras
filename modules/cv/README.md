# Curriculum vitae

A résumé editor: your name, job and a short summary, then a job, an education, a skill, a language or a link takes **two fields**; the rest (dates, place, description, other languages) is folded under "More options". Texts exist per site language; dates, company and addresses are shared by all languages. Add the example (Camille Exemple, an invented name) in one click.

## For an AI assistant

An assistant can fill in the résumé. Five tools, granted one by one by the site owner (`Assistants IA`):

| Tool | What it does | Granted by default |
|---|---|---|
| `cv_read` | Reads the five lists, every row with its id, position, texts and whether it is shown, and the summary | yes (read only) |
| `cv_row_add` | Adds a row to a list | no |
| `cv_row_update` | Changes a row (omitted fields are kept; a language is added with `locale`) | no |
| `cv_row_move` | Moves a row up or down, one or several places (refused for experience and education while the order is "By date") | no |
| `cv_row_remove` | Deletes a row for good (marked destructive) | never |

- **Same rules as the editor.** The tools call the editor's own validation (`readForm` in `admin.mjs`) and its data functions (`data.mjs`): same errors, same cleaning, same limits.
- **Hidden until the person shows it.** A row added or changed by an assistant is stored with `shown: false`. The administration table has a switch "Show in the résumé" on every row; only the person turns it on. A row edited by hand never changes its state.
- **No identity, no contact details.** Your name, job, place, e-mail, phone and profile never go through the tools: there is no tool for them and `cv_read` does not return them. The summary is returned by `cv_read` (e-mail addresses and phone numbers masked) and has no write tool: you write it. Bullets (see below) are ordinary text of a row and go through the same validation. An e-mail address or a phone number in a text is refused when written, and replaced by "…" when read.
- Every tool needs the `open` right of the module (what the editor needs), and the core refuses any tool the access was not granted.

## Order of experience and education

The module setting **Order of experience and education** has two choices. **By date** (the default) sorts experience and education, newest first, on the page, in the PDF, in the administration table and in `cv_read`: ongoing rows (a period with a start and no end) first, then the end date descending, then the start date descending, then the position, then the creation time; rows without a period come after, in position order. **Manual** keeps the order of 0.2.x: the position, changed with "Move up" and "Move down". Skills, languages and links always keep the position order. Nothing stored changes when you switch: the position of every row is kept, so going back to "Manual" gives back the order you had. A résumé that already exists switches to "By date" with this version (wanted); choose "Manual" to keep a hand-made order. In "By date" the administration shows no "Move up" or "Move down" for experience and education, and `cv_row_move` is refused for them. The one comparator (`compareByDate` in `data.mjs`) is shared by the editor, the public page and the assistant tools.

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

## Summary and achievements

**Summary.** The window "My identity" has a third visible field, **Summary** (400 characters at most, one text per language of the site; the other languages are under "More options"). It is written under the header, on the page and in the print view, **without a section title**. One text, no line breaks (they become a space). An empty summary writes nothing: a résumé without one renders exactly as in 0.1.0. A summary may be written without a name. Too long: the error under the field says "Write 400 characters at most. You wrote N." It is public, like the name and the job. **Known limit:** an e-mail address or a phone number typed into the summary is public too: the summary is page text, so the states of the contact details do not protect it, and no check refuses it (the help says "No contact details here"). A visually hidden heading "Summary" (screen readers and résumé parsers, not drawn, not printed) comes before it. It is stored in the identity record (`summary`, per language), is in `identity.csv` (`summary_<lang>` columns, after the profile) and is returned by `cv_read`.

**Achievements as bullets.** In the description of a job or an education, a line that starts with `- ` (a dash and a space) or `•` is a bullet; a run of bullet lines is one `<ul class="cv-bullets">`. Any other line stays a paragraph (blank line = new paragraph, a single line break = `<br>`), and a text with no bullet line is written exactly as before (a dash in the middle of a line, `-5 %` or `---` are not bullets). A blank line between two bullets keeps one list. Every bullet is escaped text. The print view keeps each bullet whole (`break-inside: avoid`) with a left margin for the dot. The help bubble of the field says "One achievement per line, starting with "- ". Verb, what you did, a number, the period." and the field shows a concrete example. The stylesheet of bullets and of the summary is added only when there is one.

**PDF style.** "PDF style" (under "More options" of the window "My identity") has two choices. **Plain**: fixed system fonts, black text and one accent colour, one hierarchy (section, job, detail), tags written as running text with commas (`Accessibility (Advanced), Page design`), and does not depend on the skin of your site; it is the start of a new résumé. **Site skin**: the print view of 0.1.0, with the fonts and the accent of the skin. A résumé that already had rows before this version and never chose keeps **Site skin** (the choice is read, never written, until the person saves it); a new résumé records "Plain" when its first row is written, so adding rows never flips it. The screen is not changed by the choice: the commas and parentheses are real characters that the screen hides (`.cv-pr`) and the plain print shows.

**Skill categories.** A skill has an optional **Category** (40 characters, one text per language, under "More options"; stored in the `text` of the row). Skills with a category are written in one block per category, in the order of first appearance (a skill without one is in a block with no title); without any category the markup is the one of 0.1.0. In the plain print a block reads `Tools: HTML, CSS`. The assistant tools do not write a category (they keep the one that is there).

**The example** (one click, only on an empty résumé): the first job has three bullets, each with a verb, a figure and a period, the second stays a paragraph, and a summary is written (only if you have none; your name, job and contact details are never touched).

## Status

0.1.0, not published yet.

## Known limits

Checked with Chromium (print view A4, 1280 and 390 px, light and dark): the six skins of the catalogue on 0.2.0, then four of them (Verre doux, the base skin, Éditorial papier, Brutaliste clair) again on 0.2.1; nothing else was checked.

- **Not checked**: Firefox, Safari, a real printer, and a PDF in English.
- **Plain print and `:has()`**: the rules that keep the PDF independent of the skin use `:has()` (Chrome 105, Firefox 121, Safari 15.4 and later). In an older browser the plain print still has its own fonts and commas, but the page title and the decoration of the skin may show.
- **"Verre doux"**: in the plain print the column keeps a right margin of 24 px (the cause is in the skin, not isolated).
- **"Globe-trotter", dark**: the contrast on screen was 4.54:1 on 0.2.0, just above the 4.5:1 threshold; not measured again on 0.2.1 (the panels now have a background of their own). On the four skins measured on 0.2.1 the lowest contrast is 4.74:1.
- The font of the plain PDF is the system font of the computer that prints.

Files: `text.mjs` (text and date tools) · `sections.mjs` (the five lists) · `data.mjs` (storage, identity card) · `example.mjs` · `admin.mjs` (administration) · `view.mjs` (public page and print sheet) · `scripts/cv.js` (the PDF button and the title of the printed document) · `mcp.mjs` (assistant tools).
