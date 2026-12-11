// File names of the downloads. Pure: the address of an article becomes a safe name, so that nothing an author writes can reach outside the download folder.

/** The longest address kept in a file name. */
export const MAX_ADDRESS_LENGTH = 60;
/** Used when an address has nothing left once cleaned (an address made only of symbols, for example). */
export const FALLBACK_ADDRESS = "article";

const FORMATS = Object.freeze({ jpeg: "jpg", png: "png" });

/** An article address reduced to `[a-z0-9-]`, 60 characters at most, never starting or ending with a dash, never empty. Accents are folded, any other character becomes a dash. */
export function safeAddress(input, max = MAX_ADDRESS_LENGTH) {
  const base = String(input ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const cut = base.slice(0, max).replace(/-+$/g, "");
  return cut || FALLBACK_ADDRESS;
}

/** `<address>-01.jpg` ... `<address>-NN.jpg` (or `.png`). `format` is "jpeg" or "png". The numbers have two digits at least. */
export function cardFileNames(address, count, format = "jpeg") {
  const ext = FORMATS[format];
  if (!ext) throw new RangeError(`unknown format: ${String(format)} (use "jpeg" or "png")`);
  if (!Number.isInteger(count) || count < 0) throw new RangeError("count must be a whole number, zero or more");
  const base = safeAddress(address);
  const width = Math.max(2, String(count).length);
  return Array.from({ length: count }, (_, i) => `${base}-${String(i + 1).padStart(width, "0")}.${ext}`);
}

/** `<address>-instagram-jpeg.zip` or `<address>-instagram-png.zip`. */
export function zipName(address, format = "jpeg") {
  if (!FORMATS[format]) throw new RangeError(`unknown format: ${String(format)} (use "jpeg" or "png")`);
  return `${safeAddress(address)}-instagram-${format}.zip`;
}
