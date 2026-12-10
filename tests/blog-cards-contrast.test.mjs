// Carousel cards: colour contrast (WCAG 2).
import test from "node:test";
import assert from "node:assert/strict";
import { parseColor, contrastRatio, luminance, readableText, isReadable, flatten, MIN_CONTRAST } from "../modules/blog-cards/contrast.mjs";

const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test("colours: hex short and long, rgb with commas or spaces, alpha, percentages", () => {
  assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColor("#0A1B2C"), { r: 10, g: 27, b: 44, a: 1 });
  assert.deepEqual(parseColor("#f008"), { r: 255, g: 0, b: 0, a: 136 / 255 });
  assert.deepEqual(parseColor("#11223380"), { r: 17, g: 34, b: 51, a: 128 / 255 });
  assert.deepEqual(parseColor("rgb(1, 2, 3)"), { r: 1, g: 2, b: 3, a: 1 });
  assert.deepEqual(parseColor("rgba(1 2 3 / 0.5)"), { r: 1, g: 2, b: 3, a: 0.5 });
  assert.deepEqual(parseColor("rgb(100%, 0%, 50%)"), { r: 255, g: 0, b: 128, a: 1 });
  assert.deepEqual(parseColor("rgb(300, -4, 3)"), { r: 255, g: 0, b: 3, a: 1 });
  for (const bad of ["", "red", "#12", "#12345", "rgb(1,2)", "hsl(0,0%,0%)", null, 12]) assert.equal(parseColor(bad), null, String(bad));
});

test("known pairs: black on white 21, same colour 1, WCAG reference values", () => {
  near(contrastRatio("#000000", "#ffffff"), 21);
  near(contrastRatio("#ffffff", "#000000"), 21);
  near(contrastRatio("#777777", "#777777"), 1);
  near(contrastRatio("#767676", "#ffffff"), 4.54);   // the grey that just passes on white
  near(contrastRatio("#777777", "#ffffff"), 4.48);   // one step lighter just fails
  near(contrastRatio("#0000ff", "#ffffff"), 8.59);
  near(contrastRatio("rgb(255, 0, 0)", "#fff"), 4.0);
  near(contrastRatio("#ff0", "#000"), 19.56);
  near(luminance({ r: 0, g: 0, b: 0 }), 0, 0.00001);
  near(luminance({ r: 255, g: 255, b: 255 }), 1, 0.00001);
});

test("transparency: a see-through text is mixed with its background, a see-through background with white", () => {
  assert.deepEqual(flatten({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255 }), { r: 128, g: 128, b: 128, a: 1 });
  near(contrastRatio("rgba(0,0,0,0.5)", "#ffffff"), contrastRatio("#808080", "#ffffff"));
  near(contrastRatio("#000", "rgba(255,255,255,0.7)"), 21);
  near(contrastRatio("#000000", "rgba(0,0,0,0)"), 21);
});

test("a colour that cannot be read throws, so that it never passes as readable", () => {
  assert.throws(() => contrastRatio("nope", "#fff"), TypeError);
  assert.throws(() => contrastRatio("#000", undefined), TypeError);
  assert.throws(() => readableText("blue-ish"), TypeError);
});

test("readableText picks light or dark and says whether it reaches 4.5", () => {
  assert.deepEqual(readableText("#000000"), { color: "#ffffff", ratio: 21, ok: true });
  const onWhite = readableText("#ffffff");
  assert.equal(onWhite.color, "#111111");
  assert.ok(onWhite.ok && onWhite.ratio > 15);
  assert.equal(readableText("#1a1a40").color, "#ffffff");
  assert.equal(readableText("#f5e6c8").color, "#111111");
  const mid = readableText("#808080");
  assert.ok(mid.ratio >= MIN_CONTRAST === mid.ok);
  const fails = readableText("#808080", { light: "#999999", dark: "#777777" });
  assert.equal(fails.ok, false, "a middle grey with weak candidates: still answers, but says it is not enough");
  assert.ok(fails.ratio < MIN_CONTRAST);
  assert.equal(readableText("#808080", { min: 3 }).ok, true);
  assert.equal(readableText("#ffffff", { dark: "#000" }).color, "#000");
});

test("every colour of a small palette gets a readable text", () => {
  for (const bg of ["#b04420", "#eadfc8", "#0d0221", "#ff2a6d", "#3366ff", "#dfe95a", "#f0b13c", "#6a6a6a", "#c0c0c0"]) {
    const t = readableText(bg);
    assert.ok(t.ok, `${bg}: ${t.ratio.toFixed(2)}`);
    assert.equal(isReadable(t.color, bg), true);
  }
  assert.equal(isReadable("#777777", "#ffffff"), false);
  assert.equal(isReadable("#767676", "#ffffff"), true);
  assert.equal(isReadable("#777777", "#ffffff", 4), true);
});
