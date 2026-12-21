## Partnerships 2.8.1: the name and logo of a premium partner are protected / Partenariats 2.8.1 : le nom et le logo d'un partenaire premium sont protégés

*EN: one module changes, Partnerships 2.8.1 (Curiosa 0.63.0 or later). Nothing changes for a partner that is not premium.*
*FR : un module change, Partenariats 2.8.1 (Curiosa 0.63.0 ou plus). Rien ne change pour un partenaire qui n'est pas premium.*

### What changes for you / Ce qui change pour vous

- **EN: the name and the logo of a premium partner need the right "choose the premium partners and their on-screen text".** They go to your stream, so the Editors can no longer change them; an error under the field says who can help. The rest of the file (status, chances, notes…) stays open to the Editors.
- **FR : le nom et le logo d'un partenaire premium demandent le droit « choisir les partenaires premium et leur affichage ».** Ils vont à votre stream, donc la Rédaction ne peut plus les changer ; une erreur sous le champ dit qui peut aider. Le reste de la fiche (statut, chances, notes…) reste ouvert à la Rédaction.
- **EN: the assistant tool "Change a partnership file" refuses the name and the logo of a premium partner** and writes nothing; the rest of the file can still be changed. The CSV import never fills the logo of a premium partner.
- **FR : l'outil de l'assistant « Modifier un dossier de partenariat » refuse le nom et le logo d'un partenaire premium** et n'écrit rien ; le reste de la fiche reste modifiable. L'import CSV ne remplit jamais le logo d'un partenaire premium.

### For developers

- `partnerships` 2.8.0 → 2.8.1, no manifest change other than the version; one new text key `premiumFieldDenied` (EN and FR).
- `premiumLocked(row, next)` in `data.mjs`: the protected fields (`brand`, `logo`) that a save would change on a premium file. `savePartner` answers `errors` per field without `ctx.can("premium.edit")`; `partner_update` always refuses (`ctx.can` is false in the MCP). A creation is never premium.
- Tests: `tests/partnerships-premium-rights.test.mjs` (new); version assertions updated.
