// Find the code of one module file by its NAME, not by one file path. A file `<base>.mjs` may keep part of its code in a
// companion file `<base>.workshop.mjs` (the workshop side of the shop network). Tests that read the source, or that load a
// copy with one line changed (mutation checks), use these helpers so that they follow a function wherever it lives in
// the pair. Without a companion file, every helper behaves exactly as reading and copying `<base>.mjs` alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** The companion suffix: `<base>.workshop.mjs`. */
export const WORKSHOP = ".workshop";

const dirPath = (dir) => (dir instanceof URL ? fileURLToPath(dir) : String(dir));
const stemOf = (file) => file.replace(/\.mjs$/, "");

/** The companion file name of `<base>.mjs`: `<base>.workshop.mjs`. */
export const companionOf = (file) => `${stemOf(file)}${WORKSHOP}.mjs`;

/** The files of one module file, by name: `<base>.mjs`, then `<base>.workshop.mjs` when it exists (looked up now, on disk). */
export function moduleFiles(dir, file) {
  const companion = companionOf(file);
  return fs.existsSync(path.join(dirPath(dir), companion)) ? [file, companion] : [file];
}

/** The same for a list of file names, in order: each name followed by its companion when it exists. */
export const withCompanions = (dir, files) => files.flatMap((f) => moduleFiles(dir, f));

/** The sources of a file and its companion, by file name (insertion order: the file first). */
export function moduleSources(dir, file) {
  return Object.fromEntries(moduleFiles(dir, file).map((f) => [f, fs.readFileSync(path.join(dirPath(dir), f), "utf8")]));
}

/**
 * The name of the ONE file of the pair that contains `text`. When no file does, the main file is returned, so the caller's own
 * check (« the mutation applies ») fails as before. When both do, this throws: a mutation must never land silently in one copy only.
 */
export function holderOf(sources, file, text) {
  const holders = Object.keys(sources).filter((f) => sources[f].includes(text));
  if (holders.length > 1) throw new Error(`mutation target found in ${holders.join(" and ")}: it must be in exactly one file (${text.slice(0, 60)})`);
  return holders[0] ?? file;
}

// A name may hold dots (`workshop.lib.mjs`, T-088 T4-2): the shortest name first, then its `.workshop` part when there is one.
const IMPORT = /import\(`\.\/([\w.]+?)(\.workshop)?\.mjs\$\{v\}`\)/g;

/**
 * Point every `import(`./x.mjs${v}`)` and `import(`./x.workshop.mjs${v}`)` of `src` at the file in `here` by absolute address,
 * except the names in `local` (a file name such as "netorder.workshop.mjs" → the absolute path of a copy).
 */
export function absImports(src, here, local = {}) {
  return src.replace(IMPORT, (_m, f, w = "") => {
    const name = `${f}${w}.mjs`;
    const target = local[name] ?? path.join(dirPath(here), name);
    return `import(${JSON.stringify(pathToFileURL(target).href)})`;
  });
}

/**
 * Write a copy of a file and of its companion (when `sources` has one) into `out`: the file as `outName`, the companion next to it
 * as `<outName stem>.workshop.mjs`. The copy of the file imports the COPY of its companion; every other import points at `here`.
 * `edit(src, name)` runs on each source before the imports are rewritten (for a test that points one import elsewhere).
 * Returns the absolute path of the copy of the file.
 */
export function writeCopies(sources, file, here, out, { outName = file, edit = (s) => s } = {}) {
  const main = path.join(out, outName);
  const companion = companionOf(file);
  const local = {};
  if (companion in sources) {
    const copy = path.join(out, companionOf(outName));
    local[companion] = copy;
    fs.writeFileSync(copy, absImports(edit(sources[companion], companion), here));
  }
  fs.writeFileSync(main, absImports(edit(sources[file], file), here, local));
  return main;
}
