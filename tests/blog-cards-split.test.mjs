// Carousel cards: the text splitter. Every article here is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { splitArticle, splitSentences, cutLong, cleanInline, parseBlocks, truncateAtWord, countWords, countChars, endingFor, LIMITS } from "../modules/blog-cards/split.mjs";

const words = (n, w = "word") => Array.from({ length: n }, (_, i) => `${w}${i}`).join(" ");
/** A sentence of n words that starts with a capital letter, so that the splitter sees where it begins. */
const sentence = (n, w) => `${words(n, w).replace(/^./, (c) => c.toUpperCase())}.`;
const content = (r) => r.cards.filter((c) => c.kind !== "cover" && c.kind !== "cta");
const cardText = (c) => [c.heading, ...(c.paragraphs ?? []), ...(c.items ?? []), c.text].filter(Boolean).join(" ");
const codes = (r) => r.warnings.map((w) => w.code);

test("a very short text is one centred card between the cover and the closing card", () => {
  const r = splitArticle({ title: "Etoile nord", summary: "", body: "Camille aime le ciel.", lang: "en" });
  assert.deepEqual(r.cards.map((c) => c.kind), ["cover", "text", "cta"]);
  assert.deepEqual(r.cards[1].paragraphs, ["Camille aime le ciel."]);
  assert.deepEqual(r.warnings, []);
});

test("an empty article: only the cover and the closing card, and a warning", () => {
  for (const body of ["", null, undefined, "   \n\n  ", "```\ncode only\n```\n\n![image](a.png)"]) {
    const r = splitArticle({ title: "Lune douce", body });
    assert.deepEqual(r.cards.map((c) => c.kind), ["cover", "cta"]);
    assert.deepEqual(codes(r), ["no-text"]);
  }
  assert.deepEqual(splitArticle().cards.map((c) => c.kind), ["cover", "cta"]);
  assert.deepEqual(codes(splitArticle()), ["title-missing", "no-text"]);
});

test("the closing card can be left out", () => {
  const r = splitArticle({ title: "T", body: "Un texte.", cta: false });
  assert.deepEqual(r.cards.map((c) => c.kind), ["cover", "text"]);
});

test("an article without an image: the cover says so (the page draws a text panel)", () => {
  assert.equal(splitArticle({ title: "T", body: "x" }).cards[0].image, null);
  assert.equal(splitArticle({ title: "T", body: "x", cover: "/uploads/a.jpg" }).cards[0].image, "/uploads/a.jpg");
});

test("the summary opens the first content card, and is not repeated when the body starts with it", () => {
  const a = splitArticle({ title: "T", summary: "Le résumé de Camille.", body: "Le corps." });
  assert.deepEqual(a.cards[1].paragraphs, ["Le résumé de Camille.", "Le corps."]);
  const b = splitArticle({ title: "T", summary: "Le résumé.", body: "Le résumé.\n\nLe corps." });
  assert.deepEqual(b.cards[1].paragraphs, ["Le résumé.", "Le corps."]);
});

test("a card holds at most 45 words, 280 characters and 2 paragraphs", () => {
  const body = Array.from({ length: 12 }, (_, i) => `${sentence(14, `p${i}x`)} ${sentence(9, `q${i}y`)}`).join("\n\n");
  const r = splitArticle({ title: "T", body });
  assert.ok(content(r).length >= 2);
  for (const c of content(r)) {
    assert.ok(countWords(cardText(c)) <= LIMITS.maxWords, `words: ${cardText(c)}`);
    assert.ok(countChars(cardText(c)) <= LIMITS.maxChars, "characters");
    assert.ok((c.paragraphs ?? []).length <= LIMITS.maxParagraphs);
  }
});

test("a sentence of 60 words is cut at a comma, a semicolon or a dash, else at a word, and nothing is lost", () => {
  const long = `${words(20, "a")}, ${words(15, "b")}; ${words(25, "c")}.`; // 60 words
  assert.equal(countWords(long), 60);
  const pieces = cutLong(long);
  assert.ok(pieces.length >= 2);
  for (const p of pieces) assert.ok(countWords(p) <= 45);
  assert.equal(pieces.join(" ").replace(/[;,]/g, ""), long.replace(/[;,]/g, ""));
  assert.ok(pieces[0].endsWith(";") || pieces[0].endsWith(","), "cut at the strongest mark");
  const plain = words(60, "w");
  assert.deepEqual(cutLong(plain).map(countWords), [45, 15]);
  const dashed = `${words(30, "d")} — ${words(30, "e")}`;
  const cut = cutLong(dashed);
  assert.equal(cut.length, 2);
  assert.ok(!cut.join(" ").includes("—"), "the dash is where the cut is");
  const r = splitArticle({ title: "T", body: long });
  assert.equal(content(r).length, 2);
});

test("a sentence is never cut inside when it fits, and cuts follow the ends of sentences", () => {
  const body = `${sentence(20, "a")} ${sentence(20, "b")} ${sentence(20, "c")}`;
  const r = splitArticle({ title: "T", body });
  assert.deepEqual(content(r).map((c) => c.paragraphs[0].split(". ").length), [2, 1]);
  for (const c of content(r)) assert.ok(/\.$/.test(c.paragraphs.at(-1)));
});

test("abbreviations do not end a sentence: M., Mme, Dr, etc., e.g.", () => {
  assert.deepEqual(splitSentences("M. Lune est là. Mme Douce aussi."), ["M. Lune est là.", "Mme Douce aussi."]);
  assert.deepEqual(splitSentences("Dr. Nord arrive. Il apporte des pommes, des poires, etc. Camille rit."), ["Dr. Nord arrive.", "Il apporte des pommes, des poires, etc. Camille rit."]);
  assert.deepEqual(splitSentences("Use a tool, e.g. A hammer. Then stop."), ["Use a tool, e.g. A hammer.", "Then stop."]);
  assert.deepEqual(splitSentences("J. Lune and U.S. Camille met. They left."), ["J. Lune and U.S. Camille met.", "They left."]);
});

test("decimals and numbers do not end a sentence; a real end does", () => {
  assert.deepEqual(splitSentences("Pi vaut 3.14 environ. Le prix est 2,50 € ici."), ["Pi vaut 3.14 environ.", "Le prix est 2,50 € ici."]);
  assert.deepEqual(splitSentences("Version 2.0 est sortie. Elle a 3 ans. 4 amis sont venus."), ["Version 2.0 est sortie.", "Elle a 3 ans.", "4 amis sont venus."]);
  assert.deepEqual(splitSentences("Quoi ? Vraiment ! Oui… Peut-être."), ["Quoi ?", "Vraiment !", "Oui…", "Peut-être."]);
  assert.deepEqual(splitSentences("Il dit « Viens. » Elle vient."), ["Il dit « Viens. »", "Elle vient."]);
});

test("accents and emoji: counted as characters a person sees", () => {
  assert.equal(countChars("été 🌙✨"), 6);
  const r = splitArticle({ title: "Été à l'étoile 🌙", body: "Élodie dit « ça va ». Étoile ✨ répond. Ça roule." });
  assert.equal(r.cards[0].title, "Été à l'étoile 🌙");
  assert.equal(content(r).length, 1);
  assert.ok(cardText(content(r)[0]).includes("✨"));
  const long = `${"🌙".repeat(300)}`;
  assert.ok(splitArticle({ title: "T", body: long }).cards.length >= 3, "a very long word alone is kept whole, not lost");
});

test("a heading opens a card and is never the last line", () => {
  const r = splitArticle({ title: "T", body: "Intro courte.\n\n# Premier\n\nTexte un.\n\n## Second\n\nTexte deux." });
  assert.deepEqual(content(r).map((c) => c.kind), ["text", "heading-text", "heading-text"]);
  assert.equal(content(r)[1].heading, "Premier");
  assert.equal(content(r)[2].heading, "Second");
  for (const c of content(r)) assert.ok(!c.heading || (c.paragraphs ?? c.items ?? [c.text]).length > 0);
});

test("a heading without a body is dropped with a warning, at the end and between headings", () => {
  const end = splitArticle({ title: "T", body: "Du texte.\n\n# Titre seul" });
  assert.deepEqual(content(end).map(cardText), ["Du texte."]);
  assert.deepEqual(end.warnings, [{ code: "heading-dropped", heading: "Titre seul" }]);
  const two = splitArticle({ title: "T", body: "# Un\n\n# Deux\n\nCorps." });
  assert.equal(content(two)[0].heading, "Deux");
  assert.deepEqual(codes(two), ["heading-dropped"]);
  const only = splitArticle({ title: "T", body: "# Seulement un titre" });
  assert.deepEqual(only.cards.map((c) => c.kind), ["cover", "cta"]);
  assert.deepEqual(codes(only), ["heading-dropped", "no-text"]);
});

test("a heading stays with its text even when the text fills the card; setext headings work too", () => {
  const r = splitArticle({ title: "T", body: `# Titre\n\n${words(44)}. Fin.\n\n${words(10)}.` });
  assert.equal(content(r)[0].heading, "Titre");
  assert.ok(content(r)[0].paragraphs.length >= 1);
  const s = splitArticle({ title: "T", body: "Sous-titre\n=====\n\nCorps." });
  assert.equal(content(s)[0].heading, "Sous-titre");
  const longHeading = splitArticle({ title: "T", body: `# ${words(60, "h")}\n\nCorps.` });
  assert.ok(countChars(content(longHeading)[0].heading) <= LIMITS.headingMaxChars);
  assert.deepEqual(codes(longHeading), ["heading-truncated"]);
});

test("a list that fits stays whole, with its heading", () => {
  const r = splitArticle({ title: "T", body: "# Courses\n\n- pommes\n- poires\n* prunes\n1. kiwis" });
  assert.deepEqual(content(r), [{ kind: "list", heading: "Courses", items: ["pommes", "poires", "prunes", "kiwis"] }]);
});

test("a long list is cut between items, never inside one", () => {
  const items = Array.from({ length: 24 }, (_, i) => `élément ${i} de la liste de Camille avec quelques mots`);
  const r = splitArticle({ title: "T", body: items.map((x) => `- ${x}`).join("\n") });
  const cards = content(r);
  assert.ok(cards.length >= 3 && cards.every((c) => c.kind === "list"));
  assert.deepEqual(cards.flatMap((c) => c.items), items);
  for (const c of cards) { assert.ok(countWords(cardText(c)) <= 45); assert.ok(countChars(cardText(c)) <= 280); }
});

test("a list item that is too long is shortened with a warning", () => {
  const r = splitArticle({ title: "T", body: `- court\n- ${words(80, "x")}` });
  assert.deepEqual(codes(r), ["item-truncated"]);
  assert.ok(content(r)[0].items[1].endsWith("…"));
});

test("a quote keeps its author; a long quote is cut by sentences and keeps the author on every piece", () => {
  const r = splitArticle({ title: "T", body: "> Les étoiles se lèvent tôt.\n>\n> Camille le sait.\n> — Lune douce\n\nAprès." });
  assert.deepEqual(content(r)[0], { kind: "quote", text: "Les étoiles se lèvent tôt. Camille le sait.", author: "Lune douce" });
  assert.equal(content(r)[1].kind, "text");
  const noAuthor = splitArticle({ title: "T", body: "> Seule." });
  assert.equal(content(noAuthor)[0].author, null);
  const long = splitArticle({ title: "T", body: `> ${Array.from({ length: 8 }, (_, i) => sentence(12, `q${i}`)).join(" ")}\n> -- Camille` });
  const quotes = content(long);
  assert.ok(quotes.length >= 2);
  assert.ok(quotes.every((q) => q.kind === "quote" && q.author === "Camille" && countWords(q.text) <= 45));
});

test("images, tables, code, rules and comments are ignored; links keep their words", () => {
  const body = [
    "Texte avant [le lien de Camille](https://example.test/a) et ![dessin](x.png) suite.", "",
    "![seule](y.png)", "",
    "| a | b |", "|---|---|", "| 1 | 2 |", "",
    "```js", "const x = 1;", "```", "",
    "    code indenté", "",
    "---", "",
    "<!-- note cachée -->", "",
    "<https://example.test/auto>", "",
    "Texte **gras**, *italique*, `code` et etoile_nord_2.",
  ].join("\n");
  const r = splitArticle({ title: "T", body });
  assert.deepEqual(content(r).map((c) => c.paragraphs), [["Texte avant le lien de Camille et suite.", "Texte gras, italique, code et etoile_nord_2."]]);
  assert.deepEqual(r.warnings, []);
  assert.equal(cleanInline("[a][ref] et ![b][r] et \\*pas\\* &amp; fin"), "a et et *pas* & fin");
  assert.equal(cleanInline("_ital_ __bold__ a_b_c"), "ital bold a_b_c");
});

test("Markdown blocks: lists after a paragraph line, loose lists, continuation lines, task lists", () => {
  const blocks = parseBlocks("Voici :\n- un\n  suite\n\n- deux\n- [x] trois\n\nFin.");
  assert.deepEqual(blocks, [{ type: "paragraph", text: "Voici :" }, { type: "list", items: ["un suite", "deux", "trois"] }, { type: "paragraph", text: "Fin." }]);
  assert.deepEqual(parseBlocks("a\r\nb\r\n\r\nc"), [{ type: "paragraph", text: "a b" }, { type: "paragraph", text: "c" }]);
});

test("10 paragraphs: 6 content cards, the last one carries the ending, and a warning counts the rest", () => {
  const body = Array.from({ length: 10 }, (_, i) => `${sentence(40, `p${i}w`)}`).join("\n\n");
  const fr = splitArticle({ title: "T", body, lang: "fr" });
  assert.equal(content(fr).length, 6);
  assert.deepEqual(fr.cards.map((c) => c.kind), ["cover", "text", "text", "text", "text", "text", "text", "cta"]);
  assert.equal(fr.cards.length, 8, "8 cards at most");
  assert.equal(content(fr)[5].ending, "… la suite sur le site");
  assert.ok(content(fr).slice(0, 5).every((c) => c.ending === undefined));
  assert.deepEqual(fr.warnings, [{ code: "content-truncated", dropped: 4 }]);
  assert.equal(content(splitArticle({ title: "T", body, lang: "en" }))[5].ending, "… read more on the site");
  assert.equal(content(splitArticle({ title: "T", body, lang: "fr-BE" }))[5].ending, endingFor("fr"));
  assert.equal(endingFor("de"), endingFor("en"), "a language without a text falls back to English");
  const exact = splitArticle({ title: "T", body: body.split("\n\n").slice(0, 6).join("\n\n") });
  assert.deepEqual(exact.warnings, []);
  assert.equal(content(exact)[5].ending, undefined);
});

test("a title that is too long is cut at a word with an ellipsis and a warning", () => {
  const r = splitArticle({ title: words(60, "titre"), body: "x" });
  assert.ok(countChars(r.cards[0].title) <= LIMITS.titleMaxChars);
  assert.ok(r.cards[0].title.endsWith("…"));
  assert.ok(!r.cards[0].title.slice(0, -1).endsWith(" "));
  assert.deepEqual(r.warnings, [{ code: "title-truncated", max: 160 }]);
  const edge = "a".repeat(159) + " bbb";
  assert.equal(splitArticle({ title: edge, body: "x" }).cards[0].title, `${"a".repeat(159)}…`);
  assert.deepEqual(splitArticle({ title: "Un titre normal", body: "x" }).warnings, []);
  assert.deepEqual(truncateAtWord("court", { maxChars: 10 }), { text: "court", cut: false });
});

test("warnings are codes only, never sentences", () => {
  const r = splitArticle({ title: words(60, "t"), body: "# A\n\n# B\n\n- " + words(80, "x") });
  for (const w of r.warnings) assert.match(w.code, /^[a-z]+(-[a-z]+)*$/);
});

test("the result does not depend on the way the lines end, and is the same every time", () => {
  const body = "Un.\n\nDeux. Trois.";
  assert.deepEqual(splitArticle({ title: "T", body }), splitArticle({ title: "T", body: body.replace(/\n/g, "\r\n") }));
});

test("titles written with a full stop do not end a sentence", () => {
  assert.deepEqual(splitSentences("Je vois Mme. Lune hier. Mlle. Douce aussi."), ["Je vois Mme. Lune hier.", "Mlle. Douce aussi."]);
  assert.deepEqual(splitSentences("Mmes. Lune et Douce sont là. Mlles. aussi."), ["Mmes. Lune et Douce sont là.", "Mlles. aussi."]);
});

test("what a script or a style says is never kept as text", () => {
  assert.equal(cleanInline("Avant <script>alert(1)</script> après <style>p{color:red}</style>fin"), "Avant après fin");
  const blocks = parseBlocks("Un paragraphe.\n\n<script type=\"module\">\nconst x = 1;\nalert(x);\n</script>\n\n<STYLE>\nbody { color: red }\n</STYLE>\n\nLa suite.");
  assert.deepEqual(blocks, [{ type: "paragraph", text: "Un paragraphe." }, { type: "paragraph", text: "La suite." }]);
  assert.equal(cleanInline("Texte <script>jamais fermé"), "Texte");
});

test("a lower ceiling of words keeps every card under it, and the characters follow", () => {
  const body = Array.from({ length: 10 }, (_, i) => `Phrase numéro ${i + 1} écrite par Camille pour remplir une carte du carnet.`).join(" ");
  for (const w of [45, 30, 15]) {
    const { cards } = splitArticle({ title: "Carnet", body, maxWords: w });
    for (const c of cards.filter((x) => x.paragraphs)) {
      assert.ok(countWords(c.paragraphs.join(" ")) <= w, `${w} words`);
      assert.ok(countChars(c.paragraphs.join(" ")) <= Math.round((LIMITS.maxChars * w) / LIMITS.maxWords), `${w}: characters`);
    }
  }
  assert.deepEqual(splitArticle({ title: "T", body: "Un. Deux.", maxWords: 3 }).cards, splitArticle({ title: "T", body: "Un. Deux.", maxWords: LIMITS.minWords }).cards, "never below the floor");
  assert.deepEqual(splitArticle({ title: "T", body: "Un. Deux.", maxWords: "x" }).cards, splitArticle({ title: "T", body: "Un. Deux." }).cards, "a wrong value: the default");
});
