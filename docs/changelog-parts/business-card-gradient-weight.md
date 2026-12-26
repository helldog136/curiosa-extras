## Business cards 1.0.1: a card with a gradient background can be saved / Cartes de visite 1.0.1 : la carte avec un fond dégradé peut être enregistrée

*EN: A card with the "Gradient" background can now be saved and published, not only downloaded. Nothing else changes. Needs Curiosa 0.66.0 (unchanged).*
*FR : La carte avec le fond « Dégradé » peut maintenant être enregistrée et publiée, pas seulement téléchargée. Rien d'autre ne change. Demande Curiosa 0.66.0 (inchangé).*

### What changes for you / Ce qui change pour vous

- **EN: a card with the "Gradient" background can now be saved.** Its picture was too heavy and the site refused it. It is now five to seven times lighter and looks the same. Cards already saved do not change. **FR : la carte avec le fond « Dégradé » peut maintenant être enregistrée.** Son image était trop lourde et le site la refusait. Elle est maintenant cinq à sept fois plus légère, avec le même aspect. Les cartes déjà enregistrées ne changent pas.

### For developers

- `scripts/render.js`: the gradient is computed pixel by pixel (`putImageData`) instead of `createLinearGradient`, which the canvas of Chromium dithers: the noise made the PNG 2.1 to 2.8 MB. The result is within 1/255 per channel of the former one. The limit of 1.5 MB and `validatePng` are unchanged. No migration, no new setting.
- Tests: `tests/business-card-weight.test.mjs` draws every background the studio offers, on three sites (light, dark, vivid), with and without the bleed, in a real Chromium, and saves the gradient card for real.
