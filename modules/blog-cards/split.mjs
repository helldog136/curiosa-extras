// Splits the text of an article into the cards of a carousel. Pure: no dependency, no page, no canvas; the next steps measure the real text and draw it.
//
// splitArticle({ title, summary, body, cover, lang, cta }) -> { cards, warnings }
//   cards:    a cover card, up to 6 content cards, and a closing card:
//               { kind: "cover", title, image }                              image: the address of the article image, or null (the page then draws a text panel)
//               { kind: "text", paragraphs: [string] }
//               { kind: "heading-text", heading, paragraphs: [string] }       a heading always opens its card and is never alone on it
//               { kind: "list", items: [string], heading? }                    a list stays whole when it fits, else it is cut between items
//               { kind: "quote", text, author, heading? }                      author: string or null; kept on every piece of a long quote
//               { kind: "cta" }                                                the closing card, left out with `cta: false`
//             The 6th content card carries `ending` ("… read more on the site" in the language of the article) when the article was longer.
//   warnings: [{ code, ... }]. Codes only, never interface text: "title-missing", "title-truncated", "no-text", "content-truncated" ({ dropped }),
//             "heading-dropped" ({ heading }), "heading-truncated", "item-truncated".
//
// The text is read as Markdown, as plain text: images, tables, code and rules are ignored, links keep their words, bold and italic marks are removed.
// A card holds 45 words, 280 characters and 2 paragraphs at most (one word longer than the line stays whole; the page wraps it).
// A list or a quote has its own card. A sentence is cut only at the end of a sentence; one longer than a card is cut at a ";", a dash or a comma, else at a word.

export const LIMITS = Object.freeze({ maxWords: 45, minWords: 15, wordStep: 5, maxChars: 280, maxParagraphs: 2, maxContentCards: 6, titleMaxChars: 160, headingMaxChars: 120, itemMaxChars: 160, itemMaxWords: 25 });

const ENDINGS = Object.freeze({ en: "… read more on the site", fr: "… la suite sur le site" });
/** The ending of the last card when the article is longer than the cards, in the given language (English for a language this file does not know). */
export const endingFor = (lang) => ENDINGS[String(lang ?? "").slice(0, 2).toLowerCase()] ?? ENDINGS.en;

// Words before a full stop that do not end a sentence. Compared in lower case, without the full stop.
const ABBREVIATIONS = new Set([
  "m", "mm", "mme", "mmes", "mlle", "mlles", "dr", "pr", "prof", "st", "ste", "vs", "etc", "cf", "env", "approx", "apr", "resp", "tél", "bd", "cie", "fig", "vol", "pp", "éd", "n°",
  "mr", "mrs", "ms", "jr", "sr", "inc", "ltd",
]);

const WS = "[ \\t\\n]"; // plain white space only: a no-break space keeps two words together
const RE_WS_RUN = /[ \t\n]+/g;
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

// What a script or a style says is never text of the article: the tag and everything inside it go.
const RE_CODE_TAGS = /<(script|style|template|noscript)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;
const dropCode = (s) => s.replace(RE_CODE_TAGS, " ");

/** Number of words: pieces of text between spaces. */
export const countWords = (text) => (text.trim() ? text.trim().split(RE_WS_RUN).length : 0);
/** Number of characters as a person counts them (an emoji is one). */
export const countChars = (text) => [...text].length;

/** Plain text of one line of Markdown: links keep their words, images and tags go, bold, italic, strike and code marks go. */
export function cleanInline(input) {
  let s = dropCode(String(input ?? "")).replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, (_, c) => `\uE000${c.charCodeAt(0)};`); // escaped marks are text: put aside, restored at the end
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/!\[[^\]]*\]\[[^\]]*\]/g, "");
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  s = s.replace(/<(?:https?:\/\/|mailto:)[^>]*>/gi, "").replace(/<\/?[a-z][^>]*>/gi, "");
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, "$1").replace(/\*(?=\S)([^*]*?\S)\*/g, "$1").replace(/~~(?=\S)(.*?\S)~~/g, "$1");
  s = s.replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.*?\S)__(?![\p{L}\p{N}_])/gu, "$1$2").replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.*?\S)_(?![\p{L}\p{N}_])/gu, "$1$2");
  s = s.replace(/\uE000(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  s = s.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39);/g, (e) => ENTITIES[e]);
  return s.replace(RE_WS_RUN, " ").trim();
}

/** Cuts a text at a word so that it fits `maxChars` and `maxWords`, and ends it with "…". Returns `{ text, cut }`. */
export function truncateAtWord(text, { maxChars, maxWords = Infinity }) {
  const words = text.split(RE_WS_RUN).filter(Boolean);
  if (words.length <= maxWords && countChars(text) <= maxChars) return { text, cut: false };
  let out = "";
  for (const w of words.slice(0, maxWords)) {
    const next = out ? `${out} ${w}` : w;
    if (countChars(next) + 1 > maxChars) break;
    out = next;
  }
  if (!out) out = [...words[0]].slice(0, Math.max(1, maxChars - 1)).join("");
  return { text: `${out.replace(/[\s,;:—–-]+$/u, "")}…`, cut: true };
}

/* ───────────── sentences ───────────── */

const isAbbreviation = (token) => {
  const t = token.toLowerCase().replace(/^[("'«“\[]+/u, "");
  return ABBREVIATIONS.has(t) || /^\p{L}$/u.test(t) || /^(?:\p{L}\.)+\p{L}$/u.test(t);
};

/** The sentences of a paragraph. A sentence ends at ". ! ? …" followed by a space and a capital letter, a digit or an opening quote; abbreviations and decimals do not end it. */
export function splitSentences(text) {
  const out = [];
  const re = new RegExp(`([.!?…]+)((?:[ \u00a0\u202f]?[»”’)\\]]|["'])*)(?=${WS}+(?:\\p{Lu}|\\d|[«“"'¿¡(\\[]|\\p{Extended_Pictographic}))`, "gu");
  let start = 0, m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    if (m[1] === ".") {
      const before = text.slice(start, m.index);
      const token = before.slice(before.search(/[^ \t\n]*$/));
      if (isAbbreviation(token)) continue;
    }
    out.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/** Cuts a sentence longer than a card into pieces that fit: at a ";" or a dash, else a comma or a colon, else at a word. */
export function cutLong(sentence, { maxWords = LIMITS.maxWords, maxChars = LIMITS.maxChars } = {}) {
  const fits = (words) => words.length <= maxWords && countChars(words.join(" ")) <= maxChars;
  let words = sentence.split(RE_WS_RUN).filter(Boolean);
  if (fits(words)) return [sentence];
  const pieces = [];
  while (!fits(words)) {
    let limit = 0;
    while (limit < words.length - 1 && limit < maxWords && countChars(words.slice(0, limit + 1).join(" ")) <= maxChars) limit++;
    limit = Math.max(1, limit);
    const floor = Math.max(1, Math.ceil(limit * 0.4));
    let best = null; // { at, rank, drop }
    for (let k = floor; k <= limit; k++) {
      const w = words[k - 1];
      let rank = 0, at = k, drop = 0;
      if (/;$/.test(w)) rank = 2;
      else if (/[,:]$/.test(w)) rank = 1;
      else if (k < words.length && /^[—–]$/.test(words[k])) { rank = 2; drop = 1; }
      if (rank && (!best || rank > best.rank || (rank === best.rank && at > best.at))) best = { at, rank, drop };
    }
    const at = best ? best.at : limit;
    pieces.push(words.slice(0, at).join(" "));
    words = words.slice(at + (best?.drop ?? 0));
    if (!words.length) break;
  }
  if (words.length) pieces.push(words.join(" "));
  return pieces;
}

const unitsOf = (text, limits) => splitSentences(text).flatMap((s) => cutLong(s, limits));

/* ───────────── Markdown blocks ───────────── */

const RE_FENCE = /^\s{0,3}(```|~~~)/;
const RE_HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const RE_RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const RE_SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const RE_ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const RE_QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const RE_IMAGE_LINE = /^\s*!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])\s*$/;
const RE_REF_DEF = /^\s{0,3}\[[^\]]+\]:\s*\S+/;
const RE_TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$|^\s*\|\s*:?-{1,}:?\s*\|?\s*$/;
const RE_AUTHOR = /^\s*(?:—|–|--)\s*(\S.*)$/;

/** Reads Markdown into blocks: { type: "heading"|"paragraph"|"list"|"quote", ... }. Code, tables, images, rules and HTML comments are left out. */
export function parseBlocks(markdown) {
  const lines = dropCode(String(markdown ?? "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "")).split("\n");
  const blocks = [];
  let para = [], list = null, quote = null, fence = null;
  const closePara = () => { if (para.length) { const t = cleanInline(para.join(" ")); if (t) blocks.push({ type: "paragraph", text: t }); para = []; } };
  const closeList = () => { if (list) { const items = list.map((i) => cleanInline(i.replace(/^\[[ xX]\][ \t]+/, ""))).filter(Boolean); if (items.length) blocks.push({ type: "list", items }); list = null; } };
  const closeQuote = () => {
    if (!quote) return;
    const paras = [[]];
    for (const l of quote) { if (l.trim()) paras[paras.length - 1].push(l); else if (paras[paras.length - 1].length) paras.push([]); }
    while (paras.length && !paras[paras.length - 1].length) paras.pop();
    let author = null;
    const last = paras[paras.length - 1];
    const m = last && last.length ? RE_AUTHOR.exec(last[last.length - 1]) : null;
    if (m) { author = cleanInline(m[1]) || null; last.pop(); }
    const text = cleanInline(paras.map((p) => p.join(" ")).join(" "));
    if (text) blocks.push({ type: "quote", text, author });
    quote = null;
  };
  const closeAll = () => { closePara(); closeList(); closeQuote(); };
  let code = false; // inside an indented code block
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) { if (line.trim().startsWith(fence)) fence = null; continue; }
    const f = RE_FENCE.exec(line);
    if (f) { closeAll(); fence = f[1]; continue; }
    if (!line.trim()) {
      code = false;
      closePara(); closeQuote();
      if (list) { const next = lines.slice(i + 1).find((l) => l.trim()); if (!next || !RE_ITEM.test(next)) closeList(); }
      continue;
    }
    if (code) continue;
    if (!para.length && !list && !quote && /^(?: {4}|\t)/.test(line)) { code = true; continue; }
    if (para.length && RE_SETEXT.test(line) && !RE_ITEM.test(line)) { const t = cleanInline(para.join(" ")); para = []; if (t) blocks.push({ type: "heading", text: t }); continue; }
    if (RE_RULE.test(line)) { closeAll(); continue; }
    const h = RE_HEADING.exec(line);
    if (h) { closeAll(); const t = cleanInline(h[2]); if (t) blocks.push({ type: "heading", text: t }); continue; }
    if (line.includes("|") && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) { closeAll(); while (i + 1 < lines.length && lines[i + 1].trim()) i++; continue; }
    const q = RE_QUOTE.exec(line);
    if (q) { closePara(); closeList(); (quote ??= []).push(q[1].replace(/^ {0,3}>[ \t]?/, "")); continue; }
    if (quote) closeQuote();
    if (RE_IMAGE_LINE.test(line) || RE_REF_DEF.test(line)) { closePara(); continue; }
    const it = RE_ITEM.exec(line);
    if (it) { closePara(); (list ??= []).push(it[2]); continue; }
    if (list && /^\s+\S/.test(line)) { list[list.length - 1] += ` ${line.trim()}`; continue; }
    if (list) closeList();
    para.push(line.trim());
  }
  closeAll();
  return blocks;
}

/* ───────────── filling the cards ───────────── */

/** Cuts a title that is too long for the opening card. */
function openingTitle(title, warnings) {
  const t = cleanInline(title);
  if (!t) { warnings.push({ code: "title-missing" }); return ""; }
  const r = truncateAtWord(t, { maxChars: LIMITS.titleMaxChars });
  if (r.cut) warnings.push({ code: "title-truncated", max: LIMITS.titleMaxChars });
  return r.text;
}

function fillCards(blocks, warnings, limits) {
  const { maxWords, maxChars, maxParagraphs } = limits;
  const cards = [];
  let cur = null, heading = null;
  const cost = (c, text) => ({ words: c.words + countWords(text), chars: c.chars + countChars(text) + (c.words ? 1 : 0) });
  const fits = (c, text) => { const n = cost(c, text); return n.words <= maxWords && n.chars <= maxChars; };
  const open = () => {
    cur = { heading, paras: [], words: 0, chars: 0 };
    if (heading) { cur.words = countWords(heading); cur.chars = countChars(heading); }
    heading = null;
  };
  const flush = () => {
    if (cur?.paras.length) {
      const paragraphs = cur.paras.map((p) => p.join(" "));
      cards.push(cur.heading ? { kind: "heading-text", heading: cur.heading, paragraphs } : { kind: "text", paragraphs });
    }
    cur = null;
  };
  const dropHeading = () => { if (heading) { warnings.push({ code: "heading-dropped", heading }); heading = null; } };
  const cutHeading = (text) => {
    const r = truncateAtWord(text, { maxChars: LIMITS.headingMaxChars });
    if (r.cut) warnings.push({ code: "heading-truncated" });
    return r.text;
  };
  /** Greedy packing of short texts (items of a list, pieces of a quote) in groups that fit a card; the heading only goes with the first group. */
  const pack = (texts) => {
    const groups = [];
    let g = null;
    for (const t of texts) {
      const w = countWords(t), c = countChars(t) + 1;
      if (g && (g.words + w > maxWords || g.chars + c > maxChars)) { groups.push(g); g = null; }
      if (!g) { const h = groups.length ? null : heading; g = { texts: [], words: h ? countWords(h) : 0, chars: h ? countChars(h) : 0 }; }
      g.texts.push(t); g.words += w; g.chars += c;
    }
    if (g) groups.push(g);
    return groups.map((x) => x.texts);
  };
  for (const b of blocks) {
    if (b.type === "heading") { flush(); dropHeading(); heading = cutHeading(b.text); continue; }
    if (b.type === "paragraph") {
      let startsParagraph = true;
      for (const u of unitsOf(b.text, limits)) {
        if (!cur) open();
        const newParagraph = startsParagraph || !cur.paras.length;
        const room = newParagraph ? cur.paras.length < maxParagraphs && fits(cur, u) : fits(cur, u);
        if (!room && cur.paras.length) { flush(); open(); }
        if (newParagraph || !cur.paras.length) cur.paras.push([]);
        cur.paras[cur.paras.length - 1].push(u);
        Object.assign(cur, cost(cur, u));
        startsParagraph = false;
      }
      continue;
    }
    flush();
    if (b.type === "list") {
      const items = b.items.map((it) => {
        const r = truncateAtWord(it, { maxChars: LIMITS.itemMaxChars, maxWords: LIMITS.itemMaxWords });
        if (r.cut) warnings.push({ code: "item-truncated" });
        return r.text;
      });
      const h = heading;
      pack(items).forEach((chunk, i) => cards.push(i === 0 && h ? { kind: "list", heading: h, items: chunk } : { kind: "list", items: chunk }));
      heading = null;
    } else if (b.type === "quote") {
      const h = heading;
      pack(unitsOf(b.text, limits)).forEach((chunk, i) => {
        const card = { kind: "quote", text: chunk.join(" "), author: b.author };
        cards.push(i === 0 && h ? { ...card, heading: h } : card);
      });
      heading = null;
    }
  }
  flush();
  dropHeading();
  return cards;
}

/**
 * The cards of an article. `title` and `summary` are text, `body` is Markdown, `cover` the address of the article image or nothing, `lang` the language of the article ("en", "fr"),
 * `cta` (true by default) adds the closing card. `maxWords` (15 to 45, 45 by default) lowers the ceiling of a card when the drawn text does not fit:
 * the characters follow in the same proportion. See the top of this file for the cards and the warning codes.
 */
export function splitArticle({ title = "", summary = "", body = "", cover = null, lang = "en", cta = true, maxWords = LIMITS.maxWords } = {}) {
  const warnings = [];
  const words = Math.max(LIMITS.minWords, Math.min(LIMITS.maxWords, Math.trunc(Number(maxWords)) || LIMITS.maxWords));
  const limits = { maxWords: words, maxChars: Math.round((LIMITS.maxChars * words) / LIMITS.maxWords), maxParagraphs: LIMITS.maxParagraphs };
  const cards = [{ kind: "cover", title: openingTitle(title, warnings), image: cover || null }];
  const blocks = parseBlocks(body);
  const lead = cleanInline(summary);
  if (lead) {
    const first = blocks[0];
    if (first?.type === "paragraph" && first.text === lead) blocks.shift();
    blocks.unshift({ type: "paragraph", text: lead });
  }
  let content = fillCards(blocks, warnings, limits);
  if (!content.length) warnings.push({ code: "no-text" });
  if (content.length > LIMITS.maxContentCards) {
    warnings.push({ code: "content-truncated", dropped: content.length - LIMITS.maxContentCards });
    content = content.slice(0, LIMITS.maxContentCards);
    content[content.length - 1] = { ...content[content.length - 1], ending: endingFor(lang) };
  }
  cards.push(...content);
  if (cta) cards.push({ kind: "cta" });
  return { cards, warnings };
}
