## Curriculum vitae 0.2.0 / Curriculum vitae 0.2.0

*EN: Curriculum vitae 0.2.0 (published module, update). For Curiosa 0.53.0 or later. A résumé that is already filled in keeps its look; the new things are options or start with a new résumé.*
*FR : Curriculum vitae 0.2.0 (module publié, mise à jour). Pour Curiosa 0.53.0 ou plus. Un CV déjà rempli garde son aspect ; les nouveautés sont des options ou commencent avec un CV neuf.*

### What changes for you / Ce qui change pour vous

- **EN: your name and your job are on the résumé.** Write your name, your job and a place; they make the title of the page and of the PDF ("Name, job"), which is also the name your browser proposes when you save the PDF. **FR : votre nom et votre métier sont sur le CV.** Écrivez votre nom, votre métier et un lieu ; ils font le titre de la page et du PDF (« Nom, métier »), qui est aussi le nom que votre navigateur propose à l'enregistrement.
- **EN: you choose where each contact detail shows.** E-mail, phone and online profile are hidden at the start; for each one, choose the page and the PDF, or the page only. **FR : vous choisissez où s'affiche chaque coordonnée.** Courriel, téléphone et profil en ligne sont masqués au départ ; pour chacun, choisissez la page et le PDF, ou la page seulement.
- **EN: a short summary and achievements as bullets.** A summary of 400 characters under the title; in a description, a line that starts with "- " is a bullet. The example shows how to write one. **FR : un court résumé et des réalisations en puces.** Un résumé de 400 caractères sous le titre ; dans une description, une ligne qui commence par « - » devient une puce. L'exemple montre comment en écrire une.
- **EN: a plain PDF that does not depend on the skin of your site.** A new résumé starts with the plain look: fixed system fonts, black and one accent colour, skills and languages written with commas. "Site skin" (in "My identity", "More options") keeps the look of your site; a résumé that was already filled in keeps it without you doing anything. **FR : un PDF sobre qui ne dépend pas du skin de votre site.** Un CV neuf démarre avec l'aspect sobre : polices du système, noir et une couleur d'accent, compétences et langues écrites avec des virgules. « Skin du site » (dans « Mon identité », « Plus d'options ») garde l'aspect de votre site ; un CV déjà rempli le garde sans rien faire.
- **EN: skills by category.** An optional "Category" per skill ("Tools", "Practices"): one block per category on the page and one line per category in the plain PDF. **FR : des compétences par catégorie.** Une « Catégorie » facultative par compétence (« Outils », « Pratiques ») : un bloc par catégorie sur la page et une ligne par catégorie dans le PDF sobre.
- **EN: the column follows a centred title.** When the skin of your site centres the title of the page, the résumé and its button are centred too. **FR : la colonne suit un titre centré.** Quand le skin de votre site centre le titre de la page, le CV et son bouton sont centrés aussi.

### For developers

- New collection `cv_identity` (one sheet: name, headline per language, summary per language, place, e-mail, phone, profile with their state, `printStyle`); `identity.csv` in the readable backup. Contact details are never read or written by the assistant tools; `cv_read` masks any e-mail or phone found in a text.
- `data-cv-print-title` and `scripts/cv.js` (document title while printing; `data-cv-axis` when the page title is centred); `data-print="sober"` and its stylesheet only when the plain print is in force; `printStyle` unset = "site" for a résumé that has rows, "sober" for an empty one (`ensurePrintStyle` records it before the first row of a new résumé: editor, example or assistant).
- Skills: `section.group`, the category lives in `tr[lang].text` (40 characters); plain print writes `.cv-pr` and the commas as real characters that the screen hides.
- Known limits (Chromium only, six skins of the catalogue): not checked in Firefox, Safari, on a real printer or in an English PDF; the plain print needs `:has()` (Chrome 105, Firefox 121, Safari 15.4); "Verre doux" keeps 24 px of right margin in the plain print; "Globe-trotter" dark is at 4.54:1 on screen. See the README of the module.
- Tests: `tests/cv.test.mjs` (73), golden pages of 0.1.0 (`tests/fixtures/cv/page-0.1.0.*.json`) compared minus the axis lines.

## Curriculum vitae 0.2.1 / Curriculum vitae 0.2.1

- **EN: the text no longer touches the edge of a panel.** Each section has its own space inside (32 px, 16 px on a phone), a visible panel and lines that are not too long; with a centred page title the identity line and the summary are centred too. The PDF is unchanged. **FR : le texte ne touche plus le bord d'un panneau.** Chaque section a son espace intérieur (32 px, 16 px sur téléphone), un panneau visible et des lignes pas trop longues ; avec un titre de page centré, la ligne d'identité et le résumé sont centrés aussi. Le PDF ne change pas.
