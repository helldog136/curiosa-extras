# Shop glossary (words of the optional directory)

This repository has no interface glossary of its own: the one the rules (R12) point to is the core's (`docs/TRANSLATING.md`, `GLOSSARY.md` in `helldog136/Curiosa`).
Until its rows are copied there, the words below are the ones the shop may show **once a directory is configured**. A word is added here before any visible text uses it
(the test `tests/shop-fees-sentinel.test.mjs` fails if a shop text uses one of them without its row). Same table format as the core's.

| English | Français | Meaning |
|---|---|---|
| directory | annuaire | a service, run by Curiosa, where workshops and shops that sell can list themselves and be introduced to each other; optional: a shop with no directory configured shows nothing of it |
| introduction | mise en relation | the signed statement of the directory that two shops were introduced to each other; a pairing that comes from one is « introduced », a pairing made by a direct link is not |
| Curiosa share | part Curiosa | what a workshop owes the directory for the lucrative use of an introduced pairing (its shipped orders), shown only to the workshop and to the shop that sells, never to a customer; the rule is written by the directory and read by the shop, never fixed in the shop's code |

A customer of a shop never sees any of these words, nor the share, nor how it is worked out.
