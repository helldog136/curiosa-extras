## New module Curriculum vitae 0.1.0 (work in progress) / Nouveau module Curriculum vitae 0.1.0 (en cours)

*EN: Curriculum vitae 0.1.0 (new module, not yet published). For Curiosa 0.53.0 or later; it is released after the core, once its public page and print view are done.*
*FR : Curriculum vitae 0.1.0 (nouveau module, pas encore publié). Pour Curiosa 0.53.0 ou plus ; il sort après le cœur, quand sa page publique et sa vue d'impression seront prêtes.*

### What changes for you / Ce qui change pour vous

- **EN: a résumé that is easy to keep.** Add a job, an education, a skill, a language or a link with two fields; dates, place and description are under "More options". Texts exist in each language of the site. One click adds an example.
- **FR : un CV facile à tenir.** Ajoutez un poste, une formation, une compétence, une langue ou un lien avec deux champs ; les dates, le lieu et la description sont sous « Plus d'options ». Les textes existent dans chaque langue du site. Un clic ajoute un exemple.
- **EN: an AI assistant can fill it in.** Five tools: read the résumé, add, change, move or delete a row. Writing is never granted by default. A row an assistant adds or changes stays hidden until you turn on "Show in the résumé" on its line; contact details never go through the tools.
- **FR : une IA peut le remplir.** Cinq outils : lire le CV, ajouter, modifier, déplacer ou supprimer une ligne. L'écriture n'est jamais accordée d'office. Une ligne ajoutée ou modifiée par une IA reste masquée tant que vous n'activez pas « Afficher dans le CV » sur sa ligne ; aucune coordonnée ne passe par les outils.
- **EN: no public page and no PDF yet.** This version is the editor; the module declares no page until the page exists.
- **FR : pas encore de page publique ni de PDF.** Cette version est l'éditeur ; le module ne déclare aucune page tant qu'elle n'existe pas.

### For developers

- New module `cv` 0.1.0: `module.json` (no `page`, no `basePath` yet), `index.mjs`, `text.mjs`, `sections.mjs`, `data.mjs`, `example.mjs`, `admin.mjs`, `locales/`. Five store collections (`cv_experience`, `cv_education`, `cv_skills`, `cv_languages`, `cv_links`); each row carries its list (`s`) because a store record does not say its collection.
- Admin: `table` with `rowActions` in a dialog, up/down actions (no drag and drop), `period` field with `openEnded` (a start date alone = ongoing), `folded` fields.
- MCP: block `mcp` (5 tools, `right: "open"`, `i18n.fr` descriptions), `mcp.mjs`; the tools reuse `readForm` and `data.mjs`. New data field `shown` (`false` = hidden, absent = shown) and `setShown` admin action behind the row switch (`switch` cell, R37). `contact` filter in `text.mjs` (`hasContact`, `maskContact`). The readable backup has a `shown` column.
- Tests: `tests/cv.test.mjs` (26), helper `tests/helpers/cvKit.mjs`; catalogue index entry added.
