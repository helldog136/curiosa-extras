## Shop 0.4.0: a workshop mode, first part / Boutique 0.4.0 : un mode atelier, première partie

*EN: Shop 0.4.0, still in beta. Nothing changes until you turn the workshop on, and nothing is shared with other sites yet.*
*FR : Boutique 0.4.0, toujours en bêta. Rien ne change tant que vous n'activez pas l'atelier, et rien n'est encore partagé avec d'autres sites.*

### What changes for you / Ce qui change pour vous

- **EN: a new tab "Workshop" to say that your shop makes products for other shops, and on what terms (making time, returns, who pays for a return, what you state about VAT).** Only people with the new right can see it; the Administration has it by default.
- **FR : un nouvel onglet « Atelier » pour dire que votre boutique fabrique pour d'autres boutiques, et à quelles conditions (délai, retours, qui paie un retour, TVA facturée ou non).** Seules les personnes qui ont le nouveau droit le voient ; l'Administration l'a par défaut.
- **EN: on each product, "For other shops" in the line menu: offer the product, add its template image and its print zone, and fill a short product sheet.**
- **FR : sur chaque produit, « Pour d'autres boutiques » dans le menu de la ligne : proposer le produit, ajouter son image de gabarit et sa zone d'impression, remplir une courte fiche produit.**

### For developers

- `shop` 0.3.2 to 0.4.0. New right `supplier.manage` (Administration yes, Editorial no, sensitive), new tab `workshop`, new files `supplier.mjs` (pure rules and storage) and `supplieradmin.mjs` (screens and the two actions `saveWorkshop`, `saveSupplierProduct`). New test `tests/shop-supplier.test.mjs`.
- Storage: documents `config/supplier` and `config/supplierTerms` (`schema: 1`, `version` up by one only when an answer changed), and `products[].supplier` (`offered`, `templateUrl`, `zone`, `gpsr`). A product save keeps `supplier`.
- No route, no tool for an assistant, no public page and no export reads any of it; a test checks it.
