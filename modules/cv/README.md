# Curriculum vitae

A résumé editor: a job, an education, a skill, a language or a link takes **two fields**; the rest (dates, place, description, other languages) is folded under "More options". Texts exist per site language; dates, company and addresses are shared by all languages. Add the example (Camille Exemple, an invented name) in one click.

## For an AI assistant (MCP)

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

Status: 0.1.0, work in progress — the lists and their editor. There is no public page and no PDF yet: the module declares no page until they exist.

Files: `text.mjs` (text and date tools) · `sections.mjs` (the five lists) · `data.mjs` (storage) · `example.mjs` · `admin.mjs` (administration) · `mcp.mjs` (assistant tools).
