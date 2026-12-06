## Curriculum vitae 0.5.0 / Curriculum vitae 0.5.0

*EN: Curriculum vitae 0.5.0 (published module, update). For Curiosa 0.53.0 or later. Nothing stored is rewritten and nothing changes on the page until an assistant is granted the new tool.*
*FR : Curriculum vitae 0.5.0 (module publié, mise à jour). Pour Curiosa 0.53.0 ou plus. Rien de ce qui est enregistré n'est réécrit et rien ne change sur la page tant qu'un assistant n'a pas reçu le nouvel outil.*

### What changes for you / Ce qui change pour vous

- **EN: a new tool for the AI assistant, `cv_row_publish`, shows a row you have read.** Until now every row written by an assistant stayed hidden until you opened the administration and turned its switch on; now you can let the assistant do it. It is never granted by default: you tick it for an access, one by one, and that choice is the approval (see "For developers" for the limit). **FR : un nouvel outil pour l'assistant IA, `cv_row_publish`, affiche une ligne que vous avez relue.** Jusqu'ici toute ligne écrite par un assistant restait masquée tant que vous n'ouvriez pas l'administration pour activer son interrupteur ; vous pouvez maintenant laisser l'assistant le faire. Il n'est jamais accordé d'office : vous le cochez pour un accès, un par un, et ce choix vaut approbation (voir « For developers » pour la limite).
- **EN: a row changed by an assistant is still hidden again, and the answer now says what to do next:** publish it once you have read it, and the figures in the header (years of experience, positions) are recomputed when a job is shown. This covers a new title or place as well as any text. **FR : une ligne modifiée par un assistant redevient masquée, et la réponse dit maintenant quoi faire ensuite :** la publier une fois relue ; les chiffres de l'en-tête (années d'expérience, postes) sont recalculés quand un poste est affiché. Cela vaut aussi pour un nouvel intitulé ou un nouveau lieu.

### For developers

- `mcp.mjs`: `cv_row_publish` (`id` only) calls `setShown` of `data.mjs`; declared `destructive: true` (the core's check `mcp.safety` requires it of a tool named publish; it also keeps the tool out of every starting profile); unknown id refused; a shown row answers `changed: false`. The header figures are computed at each view from the shown rows, so nothing is stored or recomputed by the tool. `cv_row_add` and `cv_row_update` answers carry the next step (`next: "cv_row_publish"` on update).
- Approval is core side and not reachable from a module: the "ask me first" request (`request: true`, `defineLevel3`) exists for `<instance>__publish` of the content engine and for core tools; the module manifest has no key for it (core 0.58.0). With "ask me first", `cv_row_publish` acts at once when it is granted. A manifest key to flag a module tool as a request would be a core change.
- `kind` and `tech` were already in the tool schemas (since 0.4.0); the descriptions now mention publishing. Tests: `tests/cv-publish.test.mjs`.
