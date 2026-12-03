# Curriculum vitae

A résumé editor: a job, an education, a skill, a language or a link takes **two fields**; the rest (dates, place, description, other languages) is folded under "More options". Texts exist per site language; dates, company and addresses are shared by all languages. Add the example (Camille Exemple, an invented name) in one click.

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
- **No contact details.** An e-mail address or a phone number in a text is refused when written, and replaced by "…" when read. The module has no field for them.
- Every tool needs the `open` right of the module (what the editor needs), and the core refuses any tool the access was not granted.

## The public page and the PDF

The page is at `/cv` and shows only the rows you turned on with "Show in the résumé". A list with no shown row is not on the page. The page uses the fonts and colours of the site skin.

**Print or save as PDF** (top of the page) opens the print dialog of the browser: choose "Save as PDF". The print view is A4, on a white background with dark text; the site header, footer and menu are not printed, and every link is written out in full. Accent colour and fonts stay those of the skin. The button needs JavaScript; without it the button is not drawn (Ctrl+P still prints the page).

There are no contact details (e-mail, phone, address) on the page yet.

Status: 0.1.0, not published yet.

Files: `text.mjs` (text and date tools) · `sections.mjs` (the five lists) · `data.mjs` (storage) · `example.mjs` · `admin.mjs` (administration) · `view.mjs` (public page and print sheet) · `scripts/cv.js` (the PDF button) · `mcp.mjs` (assistant tools).
