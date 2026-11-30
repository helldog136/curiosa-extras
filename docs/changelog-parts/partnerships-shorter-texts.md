## Partnerships 2.6.1: shorter texts on the page / Partenariats 2.6.1 : des textes plus courts sur la page

*EN: Partnerships 2.6.1. Nothing to set up: only the texts on the page are shorter.*
*FR : Partenariats 2.6.1. Rien à régler : seuls les textes de la page sont plus courts.*

### What changes for you / Ce qui change pour vous

- **EN: the page no longer repeats what you already know.** The sentence "Private follow-up of the brands you approach" above the list is gone, and the empty list just says "No partner.".
- **FR : la page ne répète plus ce que vous savez déjà.** La phrase « Suivi privé des marques que vous démarchez » au-dessus de la liste a disparu, et la liste vide dit simplement « Aucun partenaire. ».
- **EN: the import is one block.** The explanation of the columns sits under the "CSV" field, with an example (`brand,status,url`), instead of in a paragraph below the form.
- **FR : l'import tient en un bloc.** L'explication des colonnes est sous le champ « CSV », avec un exemple (`brand,status,url`), au lieu d'un paragraphe sous le formulaire.
- **EN: two help texts are shorter** (import and adding a contact). Their meaning is unchanged.
- **FR : deux aides sont plus courtes** (import et ajout d'un contact). Leur sens ne change pas.

### For developers

- `partnerships` 2.6.0 to 2.6.1: texts and the import form only (`help` and `example` on the `csv` field, `importExample` key in EN and FR). No data, setting or permission change. Tests: `tests/partnerships.test.mjs` updated.
