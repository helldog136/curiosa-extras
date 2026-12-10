// Carousel cards: file names of the downloads.
import test from "node:test";
import assert from "node:assert/strict";
import { safeAddress, cardFileNames, zipName, MAX_ADDRESS_LENGTH } from "../modules/blog-cards/names.mjs";

test("an address is reduced to lower case letters, digits and dashes", () => {
  assert.equal(safeAddress("Les-étoiles du Nord"), "les-etoiles-du-nord");
  assert.equal(safeAddress("etoile_nord"), "etoile-nord");
  assert.equal(safeAddress("  --Camille & Lune 🌙--  "), "camille-lune");
  assert.equal(safeAddress("blog/2026/ma-page?x=1#y"), "blog-2026-ma-page-x-1-y");
});

test("dangerous names cannot leave the folder", () => {
  for (const bad of ["../../etc/passwd", "..\\..\\secret", "/absolute/path", "C:\\Windows\\x", "a\0b", "..", ".", "%2e%2e%2f"]) {
    const a = safeAddress(bad);
    assert.match(a, /^[a-z0-9]+(-[a-z0-9]+)*$/, bad);
    assert.ok(!a.includes(".") && !a.includes("/") && !a.includes("\\"), bad);
    for (const f of cardFileNames(bad, 2, "png")) assert.match(f, /^[a-z0-9-]+-0[12]\.png$/);
    assert.match(zipName(bad), /^[a-z0-9-]+-instagram-jpeg\.zip$/);
  }
  assert.equal(safeAddress("../../etc/passwd"), "etc-passwd");
});

test("nothing left once cleaned: a fixed word, never an empty name", () => {
  for (const v of ["", "   ", "🌙🌙", "...", null, undefined]) assert.equal(safeAddress(v), "article");
});

test("60 characters at most, never ending with a dash", () => {
  const long = safeAddress("a".repeat(100));
  assert.equal(long.length, MAX_ADDRESS_LENGTH);
  const dashed = safeAddress(`${"a".repeat(59)} ${"b".repeat(20)}`);
  assert.equal(dashed, "a".repeat(59));
  assert.ok(!safeAddress("mot ".repeat(30)).endsWith("-"));
  assert.ok(safeAddress("mot ".repeat(30)).length <= 60);
  assert.equal(safeAddress("abcdef", 3), "abc");
});

test("card files: numbered from 01, jpg for JPEG and png for PNG", () => {
  assert.deepEqual(cardFileNames("etoile-nord", 3, "jpeg"), ["etoile-nord-01.jpg", "etoile-nord-02.jpg", "etoile-nord-03.jpg"]);
  assert.deepEqual(cardFileNames("Etoile Nord", 2, "png"), ["etoile-nord-01.png", "etoile-nord-02.png"]);
  assert.deepEqual(cardFileNames("x", 0), []);
  const ten = cardFileNames("x", 10);
  assert.equal(ten[0], "x-01.jpg");
  assert.equal(ten[9], "x-10.jpg");
  assert.equal(cardFileNames("x", 100)[0], "x-001.jpg", "the numbers keep the same width");
  assert.equal(new Set(cardFileNames("x", 8)).size, 8);
  assert.throws(() => cardFileNames("x", 2, "gif"), RangeError);
  assert.throws(() => cardFileNames("x", -1), RangeError);
  assert.throws(() => cardFileNames("x", 1.5), RangeError);
});

test("zip names say the format", () => {
  assert.equal(zipName("etoile-nord", "jpeg"), "etoile-nord-instagram-jpeg.zip");
  assert.equal(zipName("etoile-nord", "png"), "etoile-nord-instagram-png.zip");
  assert.equal(zipName("Lune douce"), "lune-douce-instagram-jpeg.zip");
  assert.throws(() => zipName("x", "webp"), RangeError);
});
