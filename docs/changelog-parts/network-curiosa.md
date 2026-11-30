## New network module Curiosa 1.0.0 / Nouveau module de réseau Curiosa 1.0.0

*EN: Curiosa 1.0.0 (new module). Needs the Curiosa core version that draws its icon (see below).*
*FR : Curiosa 1.0.0 (nouveau module). Demande la version du cœur Curiosa qui dessine son icône (voir plus bas).*

### What changes for you / Ce qui change pour vous

- **EN: a "Curiosa" network, to point to another Curiosa site.** Paste the address of the site, for example `https://mysite.example`, and a "Curiosa · mysite.example" button appears in the header, with the C of the Curiosa logo.
- **FR : un réseau « Curiosa », pour indiquer un autre site Curiosa.** Collez l'adresse du site, par exemple `https://monsite.example`, et un bouton « Curiosa · monsite.example » apparaît dans l'en-tête, avec le C du logo Curiosa.
- **EN: only the full address of a site is accepted** (https, no page, no account name).
- **FR : seule l'adresse complète d'un site est acceptée** (https, sans page ni nom de compte).

### For developers

- New module `curiosa` 1.0.0, generated like the other network modules: one entry in `scripts/social-networks.mjs` (`template: null`, `hosts: null`, one shape that reads the host name; `icon: "curiosa"`), `node scripts/gen-social.mjs`, showcase entry, catalogue index.
- The table now accepts three optional fields per network: `minCore` (this network's own minimum core version, default `0.6.0`), `describe` and `readme` (texts for a network whose address is not a profile).
- `minCore` is the core version that contains the `curiosa` icon (`resolveIcon`, core PR #371): an older core would show the word "curiosa" instead of the C.
- Known limit: the paste box of the Social page recognises any bare `https://site.example` address as a "Curiosa" button when nothing more specific matches, because the module cannot tell whether a site runs Curiosa.
- Tests: `tests/social-curiosa.test.mjs` (new); counts updated in `social-generated`, `social-block`, `content` and `places`.
