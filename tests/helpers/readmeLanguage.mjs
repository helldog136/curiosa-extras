// Which language(s) a module README is written in, for tests/module-readme-fr.test.mjs.
// The core reads ONE file, README.md, and shows it as the "Presentation" of the module sheet (and its first sentence as the visible summary).
// It has no per-language file (no README.fr.md): the French admin shows what README.md says. So the French must be IN README.md.

// Common function words only (no word that is also common in the other language). Counting them is enough to tell a paragraph of French from one of English.
const FRENCH = new Set("le la les des une un est pour vous votre vos dans avec sur qui que au aux du de et en ou sont ne pas ce cette ces il elle se sa son ses nous aussi plus mais donc comme".split(" "));
const ENGLISH = new Set("the and is for with your of to in that this are it be as by not or from at an you can its when then which has have will only each".split(" "));

/** The prose of a Markdown text, as blocks (separated by blank lines): code, inline code, links' addresses, comments and tables' rule lines left out. */
export function proseBlocks(markdown) {
  const text = String(markdown ?? "").replace(/\r\n?/g, "\n")
    .replace(/```[\s\S]*?(?:```|$)/g, "\n\n").replace(/~~~[\s\S]*?(?:~~~|$)/g, "\n\n")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/\]\([^)\n]*\)/g, "] ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, " ");
  return text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
}

const wordsOf = (s) => s.toLowerCase().match(/\p{L}+/gu) ?? [];

/** { words, fr, en, french } for one block: `french` when it is clearly written in French (3 function words at least, 18 % of its words, more than English ones). */
export function classifyBlock(block) {
  const w = wordsOf(block);
  let fr = 0, en = 0;
  for (const x of w) { if (FRENCH.has(x)) fr++; if (ENGLISH.has(x)) en++; }
  return { words: w.length, fr, en, french: fr >= 3 && fr / Math.max(1, w.length) >= 0.18 && fr > en };
}

/** The share (0 to 1) of the words of the README that sit in blocks written in French. A README all in French is 1; one all in English is near 0; both languages in turn is about a half. */
export function frenchShare(markdown) {
  let all = 0, french = 0;
  for (const b of proseBlocks(markdown)) {
    const c = classifyBlock(b);
    all += c.words;
    if (c.french) french += c.words;
  }
  return { words: all, french, share: all ? french / all : 0 };
}

/** The share of the words that sit in blocks written in English (the same rule, the other list). */
export function englishShare(markdown) {
  let all = 0, english = 0;
  for (const b of proseBlocks(markdown)) {
    const w = wordsOf(b);
    let fr = 0, en = 0;
    for (const x of w) { if (FRENCH.has(x)) fr++; if (ENGLISH.has(x)) en++; }
    all += w.length;
    if (en >= 3 && en / Math.max(1, w.length) >= 0.18 && en > fr) english += w.length;
  }
  return { words: all, english, share: all ? english / all : 0 };
}

/** Under this share of French the presentation counts as "not in French" (a French README is 1, both languages about 0.5, an English one with a quoted sentence under 0.1). */
export const FRENCH_MIN_SHARE = 0.3;
