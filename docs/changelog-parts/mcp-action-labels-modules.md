## Assistant actions of 38 modules: a short name for each / Actions de l'assistant de 38 modules : un nom court pour chacune

*For every version of Curiosa: an older core ignores the new key. Modules touched: 37 modules and the Guestbook example, one patch version each.*

### What changes for you
- **The pages of assistant rights name each action of these modules in plain words, in your language**, for example "List the polls" / « Voir les sondages » instead of "polls_list". The long description stays behind the « ? ». A core that does not read the new key shows the action as before.

### For developers
- Every `mcp[]` action of 37 modules and of `examples/guestbook` declares `label`: `{ "en": "…", "fr": "…" }`, 40 characters at most, no colon, no underscore, never the action name itself, unique in its module (199 actions). An action that deletes says so ("Delete…" / « Supprimer… »), an action that publishes too ("Publish…" / « Publier… »). Never sent to the assistant.
- `scripts/i18n-audit.mjs`: verbatim copy of the core's audit again, which now also checks `mcp:<name>.label` in English and French.
- `tests/mcp-labels.test.mjs`: every action of every module and example has a valid label (both languages, the rules above, no code word, unique per module).
- `minCore` unchanged everywhere. No handler changed. Versions: patch for each touched module (`VERSION` constants of `events`, `faq`, `map` and `mascot` follow); `catalogue/index.json` regenerated.
