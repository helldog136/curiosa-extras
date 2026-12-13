## Shop 0.5.0: pairing two shops, server side / Boutique 0.5.0 : jumeler deux boutiques, côté serveur

*EN: Shop 0.5.0, still in beta. Nothing changes on screen yet: the pairing of two shops works on the server and in the tests; its screens come in a later release.*
*FR : Boutique 0.5.0, toujours en bêta. Rien ne change encore à l'écran : le jumelage de deux boutiques marche côté serveur et dans les tests ; ses écrans arrivent plus tard.*

### What changes for you / Ce qui change pour vous

- **EN: the update asks for one more permission: keeping a sealed secret.** The shop keeps there what proves to other shops that a message comes from it, readable by nobody, not even in a backup.
- **FR : la mise à jour demande une permission de plus : garder un secret scellé.** La boutique y garde ce qui prouve aux autres boutiques qu'un message vient bien d'elle, lisible par personne, pas même dans une sauvegarde.
- **EN: a new right "pair the shop with other shops", for the Administration only by default.**
- **FR : un nouveau droit « jumeler la boutique avec d'autres boutiques », réservé à l'Administration par défaut.**

### For developers

- `shop` 0.4.0 to 0.5.0. Permission `secrets` (`minCore` 0.59.0 already covers 0.48.0). New right `network.pair` (sensitive). New files `pairing.mjs` (invites, commit-then-reveal pairing, approval, suspension, revocation, restore detection, limits), `netroutes.mjs` (routes `net/terms`, `net/pair`, `net/suspend`, `net/revoke`), `netaddr.mjs` (address text and DNS check), `netadmin.mjs` (actions, no screen). `net.mjs`: `controlNumber(secret, transcript)` replaces the number made from the two keys; `commitTo`, `pairNonce`, `storeMessageStore`; `claimMessage` takes a `scope`.
- Storage: `pairings`, `invites` (code hash only), `netNonces`, `netMsgIds` (scoped by the sending pairing, expired rows removed on write and by the cleanup task), `config/netKey` (public key only), `config/netClock`.
- New test `tests/shop-pairing.test.mjs`: two and three simulated shops linked by a fake network, a fake name resolver, three mutation checks.
