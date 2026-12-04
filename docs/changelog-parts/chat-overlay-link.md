## On-screen chat 1.1.0: the look is in the link, one link per scene / Affichage du chat 1.1.0 : l'apparence est dans le lien, un lien par scène

*EN: On-screen chat 1.1.0. For Curiosa 0.48.0 or later. The feed, the removals, the filters, the safety, the state of the chat source and the phone page switch do not change.*
*FR : Affichage du chat 1.1.0. Pour Curiosa 0.48.0 ou plus. Le flux, les retraits, les filtres, la sécurité, l'état de la source du chat et l'interrupteur de la page pour téléphone ne changent pas.*

### What changes for you / Ce qui change pour vous

- **EN: the page of the module is a link generator.** Choose the look, copy one link into OBS, set the size in OBS. Nothing is saved: a second scene with another look (light, newest at the top; dark, newest at the bottom) is a second link of the same source. Four starting points fill the options in one click; the preview has its own size and background, never in the link.
- **FR : la page du module est un générateur de lien.** Choisissez l'apparence, copiez un lien dans OBS, réglez la taille dans OBS. Rien n'est enregistré : une seconde scène avec une autre apparence (claire, nouveaux en haut ; sombre, nouveaux en bas) est un second lien de la même source. Quatre points de départ remplissent les options en un clic ; l'aperçu a sa propre taille et son propre fond, jamais dans le lien.
- **EN: no more « OBS source size » nor width and height to copy.** The chat follows the size of the source, live, and two sources of different sizes with the same link each draw their own size.
- **FR : plus de « Taille de la source OBS » ni de largeur et hauteur à copier.** Le chat suit la taille de la source, en direct, et deux sources de tailles différentes avec le même lien dessinent chacune la leur.
- **EN: if you used 1.0: the 11 saved settings are gone; the look is now in the link.** The saved look is not taken over: copy the new link. An old address still works, with the default look: display time 1 minute, number of messages from its old size (column 10, banner 3, full screen 12).
- **FR : si vous utilisiez 1.0 : les 11 réglages enregistrés disparaissent ; l'apparence est maintenant dans le lien.** L'apparence enregistrée n'est pas reprise : copiez le nouveau lien. Une ancienne adresse marche encore, avec l'apparence par défaut : durée 1 minute, nombre de messages selon l'ancienne taille (colonne 10, bandeau 3, plein écran 12).
- **EN: the address of the phone page takes the same arguments** (never the secret, nor colour, background and shadow: they follow the phone).
- **FR : l'adresse de la page pour téléphone prend les mêmes arguments** (ni le secret, ni la couleur, le fond et l'ombre : ils suivent le téléphone).

### For developers

- The 11 settings of `module.json` are gone (the module has none); the place `obs.chat` stays. `engine.mjs`: `ARGS` (closed list, 6 characters at most), `readArgs`, `argsQuery`, `lookOf(values)`, `lookWarnings`; `PRESETS` and `FREE_BOUNDS` are gone. `admin.mjs`: `generatorOf`, `obsLink`, `STARTS`; the generator is HTML with one GET form (`form=` attributes), no script; `dimsOf` and the `freeSize` action are gone. Addresses of 1.0 (`size`, `w`, `h`): without `n`, `size` gives the number of messages of 1.0 (`OLD_SIZE_LINES`, `lookOfAddress`); `w`, `h` are not read. Default display time: 60 s, as in 1.0.
- Tests: `tests/chat-overlay.test.mjs` (closed list, hostile arguments never written back, link round trip, hand-edited link, secret only in the shown link) and `tests/chat-overlay-browser.test.mjs` (one link resized live 400×900 → 1920×300 → 1920×1080 → 390×844, two sources of different sizes, arguments on the page).
