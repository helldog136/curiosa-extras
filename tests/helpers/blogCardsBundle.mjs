// Carousel cards: the browser script of the downloads (modules/blog-cards/scripts/export.js) carries a copy of three pure files of the module, so that the
// browser runs the very code the tests prove (the core serves only plain scripts: no import there). This helper writes and reads those copies.
// Rewrite the copies after a change of one of the files: `node tests/helpers/blogCardsBundle.mjs --write`.
import fs from "node:fs";

export const DIR = new URL("../../modules/blog-cards/", import.meta.url);
export const SCRIPT = new URL("scripts/export.js", DIR);
/** The files copied into the script, in this order. */
export const COPIED = Object.freeze(["zip.mjs", "contrast.mjs", "download.mjs"]);

const start = (name) => `// ── copy of ${name}: do not edit here, see tests/helpers/blogCardsBundle.mjs ──\n`;
const end = (name) => `// ── end of the copy of ${name} ──\n`;

/** A file of the module as the browser runs it: the same text, without the word `export` that starts a line. */
export const asBrowserCode = (text) => text.replace(/^export /gm, "");

/** The copy of `name` in `script`, or null when its marks are missing. */
export function copyIn(script, name) {
  const a = script.indexOf(start(name)), b = script.indexOf(end(name));
  return a < 0 || b < a ? null : script.slice(a + start(name).length, b);
}

/** `script` with every copy rewritten from the files of the module. */
export function rewrite(script) {
  let out = script;
  for (const name of COPIED) {
    const a = out.indexOf(start(name)), b = out.indexOf(end(name));
    if (a < 0 || b < a) throw new Error(`marks of ${name} missing in scripts/export.js`);
    out = out.slice(0, a + start(name).length) + asBrowserCode(fs.readFileSync(new URL(name, DIR), "utf8")) + out.slice(b);
  }
  return out;
}

if (process.argv[1] && new URL(import.meta.url).pathname === fs.realpathSync(process.argv[1]) && process.argv.includes("--write")) {
  fs.writeFileSync(SCRIPT, rewrite(fs.readFileSync(SCRIPT, "utf8")));
  console.log("scripts/export.js rewritten");
}
