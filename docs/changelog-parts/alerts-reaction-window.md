## Alerts overlay 1.25.0: a sound in the reaction window, copy a reaction, a sound delay / Overlay alertes 1.25.0 : un son dans la fenêtre de réaction, copier une réaction, un décalage du son

*EN: module touched: Alerts overlay 1.25.0. Needs Curiosa 0.63.0. Nothing to set up: every reaction you already have stays as it is.*
*FR : module touché : Overlay alertes 1.25.0. Demande Curiosa 0.63.0. Rien à régler : les réactions que vous avez déjà restent telles quelles.*

### What changes for you / Ce qui change pour vous

- **EN: a sound goes into the gallery of a reaction.** Drop it like a picture or a GIF; one sound at most. The field "Your own sound" is gone.
- **FR : un son se dépose dans la galerie d'une réaction.** Déposez-le comme une image ou un GIF ; un son au plus. Le champ « Votre propre son » a disparu.
- **EN: the title of a reward window says its price** (“Hydrate” · 500 pts), and "Smallest reward cost shown" appears only in the window of the other rewards.
- **FR : le titre de la fenêtre d'une récompense dit son prix** (« Hydrate » · 500 pts), et « Coût minimum affiché » n'apparaît que dans la fenêtre des autres récompenses.
- **EN: "Copy a reaction" in the ⋯ menu of each reward.** One field, "Copy from". Pictures, sounds, order, sentence and placed texts are copied; the minimum, the switch and the voice of the reward stay. A box to tick says what is replaced when the reward already has its own reaction. The source is not touched.
- **FR : « Copier une réaction » dans le menu ⋯ de chaque récompense.** Un seul champ, « Copier depuis ». Les images, les sons, l'ordre, la phrase et les textes placés sont copiés ; le minimum, l'interrupteur et la voix de la récompense restent. Une case à cocher dit ce qui est remplacé quand la récompense a déjà sa réaction. La source n'est pas touchée.
- **EN: a new option "Sound delay" under "More options"** (0 to 10 seconds, empty = at once). The sound starts that long after the card appears; the voice is not delayed.
- **FR : une nouvelle option « Décalage du son » sous « Plus d'options »** (0 à 10 secondes, vide = tout de suite). Le son part ce temps après l'apparition de la carte ; la voix n'est pas décalée.
- **EN: the label of the sentence says what it is for.** With files, a reaction shows the media alone on the overlay: the sentence then serves the voice and the placed text.
- **FR : le libellé de la phrase dit à quoi elle sert.** Avec des fichiers, une réaction montre le média seul sur l'overlay : la phrase sert alors à la voix et au texte placé.

### For developers
- `reaction_get` and `reaction_set` of the assistant carry `audioDelaySeconds` (one optional property, added last). `audioDelay` is stored only above 0: an old reaction is byte for byte the same.
- The window is split in a type window and a reward window over shared fields (no change of behaviour).
