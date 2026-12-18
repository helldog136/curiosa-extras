## 35 modules require Curiosa 0.63.0 / 35 modules demandent Curiosa 0.63.0

*Requires Curiosa 0.63.0. Modules touched: 34 modules and the Guestbook example, one patch version each.*

### What changes for you
- **These modules now install and update only on Curiosa 0.63.0 or later.** Their assistant actions declare the right a person needs; Curiosa 0.63.0 holds every new action until you click "Grant the new actions" in AI assistants. On an older Curiosa (0.62.0 for example), the module keeps its installed version: in Modules › Updates its line has no update button and says "This module needs Curiosa 0.63.0 or later. Update the site first (Admin → Updates).", and "Update all" leaves it out; in the catalogue it shows "Needs Curiosa 0.63.0 or later (you have 0.62.0)" and cannot be installed. Update Curiosa first, then the modules.

### For developers
- `minCore` raised to `"0.63.0"` for every manifest whose `mcp[]` tools gained a `right` in the rights and themes change (190 rights): `alerts-overlay`, `audience`, `commissions`, `community-stats`, `contacts`, `content-planner`, `countdown`, `daily-game`, `directory`, `events`, `faq`, `gallery`, `game-covers`, `game-suggestions`, `home-assistant`, `idea-box`, `legal-pages`, `map`, `mascot`, `partnerships`, `planning`, `platform-links`, `polls`, `stream-goals`, `stream-story`, `supporters`, `testimonials`, `thanks-wall`, `twitch-bot`, `twitch-channel`, `twitch-connector`, `twitch-raid`, `videos`, `youtube-live-actions` and `examples/guestbook`. Without it, a core from 0.46.0 to 0.62.0 would open these actions without the owner's agreement, and the first start of 0.63.0 would then put them in the site's baseline.
- Not raised: `cv`, `discord-connector` and `sponsor-ticker` (their rights predate the change; only a theme and labels were added, and a new theme waits for the agreement on 0.63.0). `twitch-events`, `streamerbot`, `chat-overlay` and `calendar-manual` already require 0.63.0.
- No handler changed. Versions: patch for each touched module; `VERSION` constants of `events`, `faq`, `map` and `mascot` follow; `catalogue/index.json` regenerated (`requires.core` 0.63.0). Tests: version and `minCore` pins moved.
