## Testimonials 1.7.1: deleting a review sits with the reviews / Témoignages 1.7.1 : la suppression d'un avis reste avec les avis

*EN: no visible change on your site. Nothing to do.*
*FR : aucun changement visible sur votre site. Rien à faire.*

### For developers

- `testimonials_delete` now declares `category: "people"`, the same area as `testimonials_list` (the core's closed list of people tools holds it as a documented write exception). Its level, right and `default: false` are unchanged. An older core ignores the key. `tests/mcp-rights.test.mjs` lists it in `PEOPLE_WRITES`. Version 1.7.0 -> 1.7.1; `catalogue/index.json` regenerated.
