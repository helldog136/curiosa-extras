# Curriculum vitae

A résumé editor: your name, job and a short summary, then a job, an education, a skill, a language or a link takes **two fields**; the rest (dates, place, description, other languages) is folded under "More options". Texts exist per site language; dates, company and addresses are shared by all languages. Add the example (Camille Exemple, an invented name) in one click.

## For an AI assistant

An assistant can fill in the résumé. Six tools, granted one by one by the site owner (`Assistants IA`):

| Tool | What it does | Granted by default |
|---|---|---|
| `cv_read` | Reads the five lists, every row with its id, position, texts and whether it is shown, and the summary | yes (read only) |
| `cv_row_add` | Adds a row to a list | no |
| `cv_row_update` | Changes a row (omitted fields are kept; a language is added with `locale`) | no |
| `cv_row_publish` | Shows one hidden row on the public résumé (only the visibility changes; the header figures are recomputed from the jobs shown) | never (a publishing action at level "publish"; not destructive, nothing is deleted) |
| `cv_row_move` | Moves a row up or down, one or several places (refused for experience and education while the order is "By date") | no |
| `cv_row_remove` | Deletes a row for good (marked destructive) | never |

- **Same rules as the editor.** The tools call the editor's own validation (`readForm` in `admin.mjs`) and its data functions (`data.mjs`): same errors, same cleaning, same limits.
- **Hidden until the person shows it.** A row added or changed by an assistant is stored with `shown: false`. The administration table has a switch "Show in the résumé" on every row; the person turns it on, or an assistant that was granted `cv_row_publish` does. A row edited by hand never changes its state.
- **No identity, no contact details.** Your name, job, place, e-mail, phone and profile never go through the tools: there is no tool for them and `cv_read` does not return them. The summary is returned by `cv_read` (e-mail addresses and phone numbers masked) and has no write tool: you write it. Bullets (see below) are ordinary text of a row and go through the same validation. An e-mail address or a phone number in a text is refused when written, and replaced by "…" when read.
- **Next step after a write.** The answer of `cv_row_add` and of `cv_row_update` (a new text, title or place hides the row again) says to publish the row with `cv_row_publish` once the person has read it, and that the figures in the header are recomputed when a job is shown. A change of the type alone still keeps the row shown or hidden as it is.
- **`cv_row_publish`.** Takes the id of a row, sets it shown, touches no text, refuses an unknown id, and leaves a row that is already shown as it is (`changed: false`). **Approval: this is the owner's decision, not the module's.** The tool is never granted by default and is not part of any starting profile (it is not marked `destructive`: it only changes the visibility, and declares the level `publish`): ticking it for an access is the approval. The core's "ask me first" request (`pending_approval`, approved in one click in Administration, AI assistants) exists only for the content engine's `<instance>__publish` and for core tools; a module tool cannot declare it today, so with "ask me first" this tool still acts at once when it is granted. Do not grant it to an access you want to keep asking. The description the owner reads when ticking the tool says so. The tool only looks at the visibility: it also shows a row the person hid on purpose (the answer says so). Each call writes a journal line `row.published` (row id, list, whether it changed; never a text).
- Every tool needs the `open` right of the module (what the editor needs), and the core refuses any tool the access was not granted.

## Order of experience and education

The module setting **Order of experience and education** has two choices. **By date** (the default) sorts experience and education, newest first, on the page, in the PDF, in the administration table and in `cv_read`: ongoing rows (a period with a start and no end) first, then the end date descending, then the start date descending, then the position, then the creation time; rows without a period come after, in position order. **Manual** keeps the order of 0.2.x: the position, changed with "Move up" and "Move down". Skills, languages and links always keep the position order. Nothing stored changes when you switch: the position of every row is kept, so going back to "Manual" gives back the order you had. A résumé that already exists switches to "By date" with this version (wanted); choose "Manual" to keep a hand-made order. In "By date" the administration shows no "Move up" or "Move down" for experience and education, and `cv_row_move` is refused for them. The one comparator (`compareByDate` in `data.mjs`) is shared by the editor, the public page and the assistant tools.

## Presentation of the page

The module setting **Presentation** picks the look of `/cv`: **Timeline** (the default) or **Cards**. Both are made from **one markup** and two stylesheets that share most of their rules (`view.mjs`: `BASE`, `LOOK_TIMELINE`, `LOOK_CARDS`, `PRINT`); only the chosen sheet is written. An unknown value means Timeline. Colours come from the skin of your site.

| | Timeline | Cards |
|---|---|---|
| Jobs | A column of dates on the left, a line and a dot per job (the ongoing one filled) | A card per job, the ongoing one on the full width, technologies in a band at the foot |
| Header | Plain text | A tinted card |
| Education, skills | Accent bar, category on the left | Cards |
| Career overview | Optional | Always shown |

- **Header.** Under the page title (name, job): the summary, then one line of figures computed from the jobs you show: whole years covered by the periods of the jobs, an ongoing job running to today ("13 years of experience"; overlapping jobs are counted once, gaps between jobs do not count) and the number of positions (from two). **Only professional jobs count** (see "Type of job"); as soon as one shown job is not professional the header says "8 years of professional experience", then the place and the contact details you chose. The figures are never typed. A résumé with no identity and no summary has no header.
- **A job** reads: title, company and place, period, text, bullets, technologies. The period is written as years and a computed duration ("2018 – 2021", "2 years 6 months"; an ongoing job: "Since 2021" with an "Ongoing" badge in text) or, with the setting **Format of periods** set to "Short dates", as months ("Sep 2018 – Feb 2021", no duration). Each year is a `<time datetime>` with the full month in its title. The duration counts the whole months, the end date included.
- **Type of job.** A job has an optional **Type of job** (under "More options"): "Professional" (the default), "During studies" or "Volunteer or community". Only professional jobs count in the "N years of experience" and "N positions" of the header: the years are the **union** of the periods of the professional jobs: jobs that overlap are counted once, **gaps between jobs do not count** (a job during studies between two professional jobs is a gap), an ongoing professional job runs to today; the positions are the professional jobs only ("5 professional positions"); if no job is professional the header writes neither figure. **This rule applies to every résumé, with no type chosen: a résumé with gaps between its jobs may show fewer years than with 0.3.0.** A job that is not professional stays on the page and in the PDF with a small label in text next to its company ("During studies"; in print "(During studies)"); a professional job carries no label. The order and the periods are unchanged. A job without a type (every job stored before 0.4.0) is professional: nothing is rewritten, and the years in the header may drop because gaps no longer count. Stored as `kind` (`study` or `volunteer`; Professional writes nothing), exported as the last column `kind` of `experience.csv`. The assistant tools `cv_row_add`, `cv_row_update` and `cv_read` accept and return `kind` (`professional`, `study`, `volunteer`; another value is refused with the list). A change of `kind` alone keeps the row shown or hidden as it is, so on a shown row the public figures change at once (the tool answer says so, and the assistant must tell you); any other change by an assistant hides the row again until you show it.
- **Technologies.** An experience row has an optional **Technologies** field (under "More options", for example `Java, Spring Boot`, 200 characters, 15 items at most): chips under the text. Stored as `tech` in the row; the assistant tools write and read it; `experience.csv` has a `technologies` column. In print the label "Technologies:" is written before the list.
- **Skill categories** are the existing **Category** of a skill. With at least one category, the skills without one are listed under "Other", last; with none, the skills are one list.
- **Career overview** (setting, under "More options"): a bar of segments proportional to the duration of each job, from the first year to "Today" when a job is ongoing, otherwise to the year of the last end. It draws the professional jobs only, like the figures of the header (the other jobs stay in the list below). Decoration only (`aria-hidden`, no text of its own, widths written in the stylesheet): everything it shows is also written in the jobs. It needs two dated jobs.
- **Print and PDF** are the same for both looks and one linear column: no timeline, no bar, no cards, the technologies as running text. Reading order: header, jobs (title, company, period, text, bullets, technologies), education, skills, languages.
- The jobs are in an `ol`, chip lists are `ul` with an `aria-label`, headings go h1 (core) > h2 (section) > h3 (item). Existing résumés keep working: every new field is optional, nothing stored is rewritten, and the markup (not the data) changed with this version.

## The public page and the PDF

The page is at `/cv` and shows only the rows you turned on with "Show in the résumé". A list with no shown row is not on the page. The page uses the fonts and colours of the site skin (see "Presentation of the page").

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
- Nothing is mandatory: a résumé without identity has no header.

**Title of the printed document.** When the person gave a name or a job, the page carries `data-cv-print-title="Name, job"` and `scripts/cv.js` sets `document.title` to it on `beforeprint` and puts the previous title back on `afterprint`. Browsers propose the document title as the name of the saved file, so the PDF is named after the person and not after the site. The page itself has no inline script.

## Summary and achievements

**Summary.** The window "My identity" has a third visible field, **Summary** (400 characters at most, one text per language of the site; the other languages are under "More options"). It is written at the top of the header, on the page and in the print view, **without a visible section title**. One text, no line breaks (they become a space). An empty summary writes nothing. A summary may be written without a name. Too long: the error under the field says "Write 400 characters at most. You wrote N." It is public, like the name and the job. **Known limit:** an e-mail address or a phone number typed into the summary is public too: the summary is page text, so the states of the contact details do not protect it, and no check refuses it (the help says "No contact details here"). A visually hidden heading "Summary" (screen readers and résumé parsers, not drawn, not printed) comes before it. It is stored in the identity record (`summary`, per language), is in `identity.csv` (`summary_<lang>` columns, after the profile) and is returned by `cv_read`.

**Achievements as bullets.** In the description of a job or an education, a line that starts with `- ` (a dash and a space) or `•` is a bullet; a run of bullet lines is one `<ul class="cv-bullets">`. Any other line stays a paragraph (blank line = new paragraph, a single line break = `<br>`), and a text with no bullet line is written as paragraphs (a dash in the middle of a line, `-5 %` or `---` are not bullets). A blank line between two bullets keeps one list. Every bullet is escaped text. The print view keeps each bullet whole (`break-inside: avoid`) with a left margin for the dot. The help bubble of the field says "One achievement per line, starting with "- ". Verb, what you did, a number, the period." and the field shows a concrete example.

**PDF style.** "PDF style" (under "More options" of the window "My identity") has two choices. **Plain**: fixed system fonts, black text and one accent colour, one hierarchy (section, job, detail), tags written as running text with commas (`Accessibility (Advanced), Page design`), and does not depend on the skin of your site; it is the start of a new résumé. **Site skin**: the print view of 0.1.0, with the fonts and the accent of the skin. A résumé that already had rows before this version and never chose keeps **Site skin** (the choice is read, never written, until the person saves it); a new résumé records "Plain" when its first row is written, so adding rows never flips it. The screen is not changed by the choice: the commas and parentheses are real characters that the screen hides (`.cv-pr`) and the plain print shows.

**Skill categories.** A skill has an optional **Category** (40 characters, one text per language, under "More options"; stored in the `text` of the row). Skills with a category are written in one block per category, in the order of first appearance (a skill without one is under "Other", last); without any category the skills are one list. In the plain print a block reads `Tools: HTML, CSS`. The assistant tools do not write a category (they keep the one that is there).

**The example** (one click, only on an empty résumé): the first job has three bullets, each with a verb, a figure and a period, the second stays a paragraph, and a summary is written (only if you have none; your name, job and contact details are never touched).

## Status

0.4.0 (adds the type of job; 0.3.0 is published as catalogue 1.125.0).

## Known limits

The 0.3.0 presentations (Timeline, Cards) were designed on three skins (Verre doux, Éditorial papier, Night neon) and are covered by tests; the final captures of the module itself are made on delivery. Before 0.3.0: Chromium, print view A4, 1280 and 390 px, light and dark, six skins.

- **Not checked**: Firefox, Safari, a real printer, and a PDF in English.
- **Plain print and `:has()`**: the rules that keep the PDF independent of the skin use `:has()` (Chrome 105, Firefox 121, Safari 15.4 and later). In an older browser the plain print still has its own fonts and commas, but the page title and the decoration of the skin may show.
- **"Verre doux"**: in the plain print the column keeps a right margin of 24 px (the cause is in the skin, not isolated).
- **Contrast**: the page text is on the skin background (the section panels of 0.2.1 are gone); the contrast is the one of the skin. Not measured again on 0.3.0.
- **Long résumés**: not tried with 15 jobs or more. A job without a date is covered by tests (counted as a position, no years).
- The font of the plain PDF is the system font of the computer that prints.

Files: `text.mjs` (text and date tools) · `sections.mjs` (the five lists) · `data.mjs` (storage, identity card) · `example.mjs` · `admin.mjs` (administration) · `view.mjs` (public page and print sheet) · `scripts/cv.js` (the PDF button and the title of the printed document) · `mcp.mjs` (assistant tools).
