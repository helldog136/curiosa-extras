// A core from 0.69.0 writes the base of the `--ov-*` tokens in one CSS layer (`@layer ov-base{<selector>{...}}`) through `ctx.overlay.tokens()`; an older core does not.
// The tests that pin the hash of a page compare it WITHOUT that layer, so that they say the same on every core.
export const withoutBase = (text) => String(text).replace(/@layer ov-base\{[^{}]*\{[^{}]*\}\}(?:\\n|\n)?/g, "");
