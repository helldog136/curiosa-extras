## Curriculum vitae 0.3.0 / Curriculum vitae 0.3.0

*EN: Curriculum vitae 0.3.0 (published module, update). For Curiosa 0.53.0 or later. Existing résumés switch to the new automatic order, as wanted by the owner; choose "Manual" to keep a hand-made order.*
*FR : Curriculum vitae 0.3.0 (module publié, mise à jour). Pour Curiosa 0.53.0 ou plus. Les CV existants passent au nouvel ordre automatique, voulu par la personne propriétaire ; choisissez « Manuel » pour garder un ordre fait à la main.*

### What changes for you / Ce qui change pour vous

- **EN: experience and education sort themselves, newest first.** Ongoing rows come first, then the latest end date; rows without dates come last. This applies to the page, the PDF and the administration list. **Every existing résumé switches to this order** when the module is updated. **FR : l'expérience et la formation se classent toutes seules, de la plus récente à la plus ancienne.** Les lignes en cours viennent d'abord, puis la fin la plus récente ; les lignes sans dates viennent en dernier. Cela vaut pour la page, le PDF et la liste d'administration. **Tous les CV existants passent à cet ordre** à la mise à jour du module.
- **EN: a new setting "Order of experience and education".** "By date" (the default) or "Manual". In "Manual" the order is the one you set with "Move up" and "Move down", as before; nothing you stored is changed, so switching back gives your order back. **FR : un nouveau réglage « Ordre de l'expérience et de la formation ».** « Par date » (le défaut) ou « Manuel ». En « Manuel », l'ordre est celui que vous réglez avec « Monter » et « Descendre », comme avant ; rien de ce que vous avez enregistré ne change, donc revenir en arrière rend votre ordre.
- **EN: "Move up" and "Move down" only exist in "Manual".** Skills, languages and links always keep their own order and their buttons. **FR : « Monter » et « Descendre » n'existent qu'en « Manuel ».** Les compétences, les langues et les liens gardent toujours leur ordre et leurs boutons.

### For developers

- `compareByDate`, `orderRows`, `orderModeOf`, `byDate` and `loadOrdered` in `modules/cv/data.mjs`. `loadRows` still returns the position order (add, move and renumber work on it); the editor table, the public page (so the PDF) and `cv_read` use `loadOrdered`. The readable backup keeps the position order.
- The setting `order` (`select`, `display: "segmented"`, default `date`); an unknown value behaves as `date`.
- `cv_row_move` is refused for experience and education in "By date" mode (message to the assistant); the `up` and `down` actions answer `errMoveByDate`.
- Tests: `tests/cv-sort.test.mjs` (12); two tests of `tests/cv.test.mjs` now run in "Manual".
