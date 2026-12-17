## Assistant tools of 38 modules: a right and a theme for each

*For every version of Curiosa: an older core ignores the new keys. Modules touched: 37 modules and the Guestbook example, one version each (see "For developers").*

### What changes for you
- **The AI access of a person can now use the tools of these modules, within what that person may do.** Until now, a new AI access that belongs to a person saw the tools of three modules only (Résumé, Discord bot connector, Sponsor ticker). Each tool now says which right of the module the person needs: opening the module for a read, the module's own right for a change (for example "create and edit countdowns").
- **Reads granted at once: plain reads only.** A read of private data about people is never granted by default any more: the address book list and card, the people of a partnership file, the commission requests, the supporters list, the reviews list, the idea box list, the audience journal and the guestbook list. Grant them one by one on the page of the access.
- **If an assistant used one of these nine reads without a tick of its own, tick it again** on the page of that access (Admin > AI assistants). A tick you already gave is kept.
- Changes, deletions and sensitive reads stay off until someone grants them, as before.
- Each module also says its theme (content, audience, live, partners, people, connections). It prepares the rights by theme of a later core; nothing is shown yet.

### For developers
- Every `mcp[]` tool declares `right`: a local right the module already declares, or the implicit `open`. Reads use `open`; changes use the right that guards the same change in the admin (`manage`, `edit`, `events.edit`, `draw.manage`, `rewards.manage`…), or `open` when the module has none. `contact_get_private` uses `email.view`. No right was added to any module.
- Root key `mcpCategory` (one of `content`, `appearance`, `audience`, `live`, `partners`, `shop`, `people`, `connections`, `upkeep`, `other`). People reads also declare `default: false`, `level: "manage"` and `category: "people"`; four writes about people (`partner_link_contact`, `partner_unlink_contact`, `supporters_file_contacts`, `supporters_forget`) declare `category: "people"`. `default` changed from on to off for `contacts_list`, `contact_get`, `partner_get` (was `default: true`), `commissions_list`, `supporters_list`, `testimonials_list`, `idea_box_list`, `audience_journal`, `guestbook_list`.
- `minCore` unchanged everywhere: `right` needs core 0.46.0 to take effect and an older core ignores it, like `mcpCategory`, `level` and `category` (the manifest root and `mcp[]` are not strict). No handler changed.
- `scripts/mcp-rights-snapshot.mjs` prints, for the whole catalogue, the tools that become visible to personal accesses (reads granted by default, reads off by default, writes, destructive) and the defaults turned off. `tests/mcp-rights.test.mjs` checks that every tool declares a right of its module, that `mcpCategory` is valid, and that the closed list of people reads stays off by default.
- Versions: minor for each module that gained rights; patch for `cv` 0.5.1, `discord-connector` 1.1.2 and `sponsor-ticker` 1.8.1 (theme only). `catalogue/index.json` regenerated.
