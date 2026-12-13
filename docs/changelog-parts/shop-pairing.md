## Shop 0.5.0: pairing two shops / Boutique 0.5.0 : jumeler deux boutiques

*EN: Shop 0.5.0, still in beta. A new tab "Paired shops": invite a shop or join a workshop, read its conditions before asking, approve a request by typing its control number, suspend or end a pairing.*
*FR : Boutique 0.5.0, toujours en bêta. Un nouvel onglet « Boutiques jumelées » : inviter une boutique ou rejoindre un atelier, lire ses conditions avant de demander, approuver une demande en recopiant son nombre de contrôle, suspendre ou terminer un jumelage.*

### What changes for you / Ce qui change pour vous

- **EN: the update asks for one more permission: keeping a sealed secret.** The shop keeps there what proves to other shops that a message comes from it, readable by nobody, not even in a backup.
- **FR : la mise à jour demande une permission de plus : garder un secret scellé.** La boutique y garde ce qui prouve aux autres boutiques qu'un message vient bien d'elle, lisible par personne, pas même dans une sauvegarde.
- **EN: a new tab "Paired shops" and a dashboard task "Pairings to check", for the people with the right to pair the shop.**
- **FR : un nouvel onglet « Boutiques jumelées » et une tâche du tableau de bord « Jumelages à vérifier », pour les personnes qui ont le droit de jumeler la boutique.**
- **EN: a new right "pair the shop with other shops", for the Administration only by default.**
- **FR : un nouveau droit « jumeler la boutique avec d'autres boutiques », réservé à l'Administration par défaut.**

### For developers

- `shop` 0.4.0 to 0.5.0. Permission `secrets` (`minCore` 0.59.0 already covers 0.48.0). New right `network.pair` (sensitive). New files `pairing.mjs` (invites, commit-then-reveal pairing, approval, suspension, revocation, restore detection, limits), `netroutes.mjs` (routes `net/terms`, `net/pair`, `net/suspend`, `net/revoke`), `netaddr.mjs` (address text and DNS check), `netadmin.mjs` (actions), `pairadmin.mjs` (the tab "Paired shops": blocks only, the dashboard task `pairings`). `net.mjs`: `controlNumber(secret, transcript)` replaces the number made from the two keys; `commitTo`, `pairNonce`, `storeMessageStore`; `claimMessage` takes a `scope`.
- Storage: `pairings`, `invites` (code hash only), `netNonces`, `netMsgIds` (scoped by the sending pairing, expired rows removed on write and by the cleanup task), `config/netKey` (public key only), `config/netClock`.
- New test `tests/shop-pairing.test.mjs`: two and three simulated shops linked by a fake network, a fake name resolver, three mutation checks.
- New test `tests/shop-pairing-admin.test.mjs`: every state of the tab in both languages, the kit's checks on each, the right `network.pair` (owner, Administration, Editorial, a custom role), and no key, nonce, code, route path or customer detail in any block.
