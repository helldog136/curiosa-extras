## Sponsor ticker 1.9.1: the logo of a premium partner is shown whole on the plate

*The logo of a premium partner is now always shown whole on the plate of the "Premium partners" element, whatever its shape. Nothing else changes. Needs Curiosa 0.57.0 (unchanged).*

### What changes for you

- **The logo of a premium partner fits the plate whole, whatever its shape.** It was allowed 72 units of height while the plate leaves 70 once its padding is taken out, so a tall logo could run into the padding or past the edge of the plate. It is now scaled down to the room the plate leaves it, never cut, never stretched, never enlarged, and the padding of the plate is kept around it. The name written out when the image fails to load, the tagline, the command, the pace, the movement and the size of the frame are unchanged.

### For developers

- `premium.mjs`: `.pm-page` has a definite height (`height:100%`), and `.pm-logo` is bounded by `max-height:min(100%, 72 units)` instead of a fixed 72 units. No new setting, no migration.
- Tests: `tests/sponsor-ticker-premium-logo-fit.test.mjs` (the rules read from the page itself, which also run in the CI; and, in Chromium, seven shapes: 1:1, 4:1, 1:3, 1:10, 8×8 px, a two-line text logo and a transparent one, each measured inside the room of the panel, with a skin that adds padding, and with the slide arrival).
