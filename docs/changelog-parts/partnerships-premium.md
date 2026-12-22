## Partnerships 2.8.0: premium partners / Partenariats 2.8.0 : les partenaires premium

*EN: one module changes, Partnerships 2.8.0 (Curiosa 0.63.0 or later). Nothing is shown on your site yet: this release only prepares the list of premium partners.*
*FR : un module change, Partenariats 2.8.0 (Curiosa 0.63.0 ou plus). Rien n'est encore montré sur votre site : cette version prépare seulement la liste des partenaires premium.*

### What changes for you / Ce qui change pour vous

- **EN: a "Premium" switch on each partner line.** Premium partners come first in the list, and a "Premium" filter keeps only them. Only the Administration can change it; the Editors see a written "Premium" pill.
- **FR : un interrupteur « Premium » sur chaque ligne de partenaire.** Les partenaires premium passent en tête de liste, et un filtre « Premium » ne garde qu'eux. Seule l'Administration peut le changer ; la Rédaction voit une pastille « Premium » écrite.
- **EN: a new window "On screen" in the line menu (⋯).** Write a tagline (45 characters at most) and, if you want, a chat command (empty: the bot's own). With two premium partners or more, the same window sets the share of each one.
- **FR : une nouvelle fenêtre « À l'écran » dans le menu de la ligne (⋯).** Écrivez une accroche (45 caractères au plus) et, si vous voulez, une commande de chat (vide : celle du bot). À partir de deux partenaires premium, la même fenêtre règle la part de chacun.
- **EN: the shares of the premium partners always add up to 100 %.** A new premium partner takes an equal part and the others give in proportion; one that leaves gives its part back. 0 % keeps a partner premium without showing it. A partner that is not premium has no share.
- **FR : les parts des partenaires premium font toujours 100 %.** Un nouveau premium prend une part égale et les autres cèdent au prorata ; celui qui part rend sa part. 0 % garde un partenaire premium sans le montrer. Un partenaire qui n'est pas premium n'a pas de part.
- **EN: new right "choose the premium partners and their on-screen text"** (Administration yes, Editors no), and a new assistant tool "Set a premium partner" (level publish), **not granted by default**. The assistant list of partners can be filtered on premium partners.
- **FR : nouveau droit « choisir les partenaires premium et leur affichage »** (Administration oui, Rédaction non), et un nouvel outil de l'assistant « Régler un partenaire premium » (niveau publication), **non accordé d'office**. La liste des partenaires de l'assistant peut se limiter aux partenaires premium.

### For developers

- `partnerships` 2.7.2 → 2.8.0, `minCore` unchanged (0.63.0), `dataVersion` unchanged: `tier` (`"premium"` or absent; later tiers add values, no migration), `hook`, `command` and `share` are optional fields of a partner file. `partner_update`, `partner_create` and the CSV import never write them.
- The `partnership.partner` topic adds `tier`, `hook`, `command` and `share` for a premium partner only (never `benefits`, `brief`, the journal or anything else).
- Table: the order is premium first, then the usual one; the Premium column is a `{ switch }` cell whose `text` feeds the "Premium" filter. The core table has no sort key yet: a click on the column header does not sort.
- Tests: `tests/partnerships-premium.test.mjs` (new); version assertions updated.
