## Sponsor ticker 1.10.1 and Sponsors 1.4.1: a sponsor with a chat command and no tagline shows its command / Sponsor ticker 1.10.1 et Sponsors 1.4.1 : un sponsor avec une commande de chat et sans accroche montre sa commande

*EN: In the "Premium partners" frame, a sponsor that has a chat command but no tagline now goes from its logo to its command, instead of staying on its logo for ever. Nothing else changes. Sponsor ticker needs Curiosa 0.57.0 and Sponsors 0.63.0 (both unchanged).*
*FR : dans le cadre « Partenaires premium », un sponsor qui a une commande de chat mais pas d'accroche passe maintenant de son logo à sa commande, au lieu de rester sur son logo. Rien d'autre ne change. Sponsor ticker demande Curiosa 0.57.0 et Sponsors 0.63.0 (inchangés).*

### What changes for you / Ce qui change pour vous

- **EN: the command shows without a tagline.** A premium sponsor with a chat command (typed on its page, or the command of the Twitch bot) and no tagline used to show its logo only. It now shows its logo, then its command. A sponsor with neither a tagline nor a command still shows its logo alone. **FR : la commande s'affiche sans accroche.** Un sponsor premium avec une commande de chat (écrite sur sa fiche, ou commande du bot Twitch) et sans accroche ne montrait que son logo. Il montre maintenant son logo, puis sa commande. Un sponsor sans accroche ni commande montre toujours son logo seul.
- **EN: the element option "Logo alone without a tagline" is removed.** It was on by default and hid the command page of a sponsor without a tagline; a value stored by an element that already uses it is ignored. **FR : l'option d'élément « Logo seul sans accroche » est retirée.** Elle était activée par défaut et cachait la page de commande d'un sponsor sans accroche ; une valeur déjà enregistrée par un élément qui l'utilise est ignorée.
- **EN: the help of the tagline field says what an empty tagline does** ("Empty: no page."). **FR : l'aide du champ d'accroche dit ce que fait une accroche vide** (« Vide : pas de page. »).

### For developers

- `premium.mjs`: `pagesOf(item)` adds the command page when the item has a command, whatever its tagline (it was `pagesOf(item, logoOnly)`); the option `logoOnly` is gone from `module.json`, `premiumOptions`, the page configuration and `premium_carousel_read`. The page copies `pagesOf` as text, so the page and the tool answer the same.
- Tests: `tests/sponsor-ticker-premium.test.mjs` (a sponsor with a command and no tagline: logo then command, in the tool and in the page's own copy; the removed option is ignored). No `minCore` change, no new permission, no new setting.
