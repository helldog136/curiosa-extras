// T-088 lot T4-2: the workshop files of the shop (those lot T4 moves to shop-custom-items) reach the rest of the shop through ONE hinge only.
//  1. Their imports: the hinge host.mjs (and only its `host`), workshop.lib.mjs, the provider workshop.internal.mjs, one another, node built-ins; one named
//     exception that moves with them in lot T4 (settlement.mjs). workshop.lib.mjs imports node built-ins only. No `wire` is left.
//  2. The copies: every block `// @verbatim <file>` … `// @end` of these files is, piece by piece, a verbatim copy of the shop file it names.
//  3. The quote digest: the copy and net.mjs give the same canonical text and digest on fixed vectors (safe and unsafe integers, text, nesting), and the
//     copy of quoteBody reads a quote as netprice.mjs does (the workshop signs through the shop, which computes the digest again: host signQuote).
//  4. The right of the window « For other shops » (host.mjs OFFER_RIGHT) stays a right of the shop's own manifest, with its defaults (Colette N-T4-1).
// Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const SHOP = new URL("../modules/shop/", import.meta.url);
const src = (f) => fs.readFileSync(new URL(f, SHOP), "utf8");

/** The files lot T4 moves (T-088-T4-conception §1.1), and the tools file of T4-2. */
const WORKSHOP_FILES = Object.freeze(["netcatalog.workshop.mjs", "netorder.workshop.mjs", "netdesign.workshop.mjs", "netorderadmin.workshop.mjs", "designadmin.workshop.mjs", "supplieradmin.mjs", "workshop.internal.mjs", "workshop.lib.mjs"]);
/** What else they may import: the hinge (the contract shop.network) and the internal provider (the switch's side that moves, lot T4). */
const HINGE = "host.mjs", INTERNAL = "workshop.internal.mjs", LIB = "workshop.lib.mjs";
/**
 * The ONE file of the shop a workshop file still imports, and why: it moves WITH the workshop files in lot T4 (decision R-S of the T4 design, accepted by
 * Colette), so it is not a hinge. Its own imports are lot T4's (it reads pairing.mjs, data.mjs, shipping.mjs, netorder.mjs, netcatalog.mjs).
 */
const MOVES_TOO = Object.freeze({ "settlement.mjs": "moves with the workshop files in lot T4 (decision R-S)" });

/** Every import of a source: `import(`./x.mjs${v}`)`, `import x from "y"`, `import("y")`. → [{ spec, file }] (file: the shop file, or null for a package). */
function importsOf(text) {
  const out = [];
  for (const m of text.matchAll(/import\(`\.\/([\w.]+\.mjs)\$\{v\}`\)/g)) out.push({ spec: m[1], file: m[1] });
  for (const m of text.matchAll(/^\s*import\s[^;]*?from\s+"([^"]+)"/gm)) out.push({ spec: m[1], file: m[1].startsWith("./") ? m[1].slice(2) : null });
  for (const m of text.matchAll(/import\("([^"]+)"\)/g)) out.push({ spec: m[1], file: m[1].startsWith("./") ? m[1].slice(2) : null });
  return out;
}
/** How many times a source says `import` as code (a static import, or a dynamic one): the parser above must have read each one. */
const importWords = (text) => text.replace(/^\s*\/\/.*$/gm, "").replace(/^\s*\*.*$/gm, "").split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n").match(/\bimport\b\s*[(`"{\w*]/g)?.length ?? 0;

test("T4-2: the workshop files import only the hinge host.mjs, workshop.lib.mjs, the internal provider, one another and node built-ins", () => {
  const allowed = new Set([...WORKSHOP_FILES, HINGE, INTERNAL, LIB]);
  for (const f of WORKSHOP_FILES) {
    const text = src(f);
    const list = importsOf(text);
    assert.equal(list.length, importWords(text), `${f}: every import is one the test reads`);
    for (const { spec, file } of list) {
      if (file === null) { assert.match(spec, /^node:/, `${f}: a package import must be a node built-in (${spec})`); continue; }
      assert.ok(allowed.has(file) || Object.hasOwn(MOVES_TOO, file), `${f} imports ${file}: a workshop file reaches the shop through host.mjs only`);
    }
    assert.ok(!/export function wire\b|\bwire\(/.test(text), `${f}: no wiring left`);
  }
  // the tools file: node built-ins only (lot T4 copies it whole)
  assert.deepEqual(importsOf(src(LIB)).map((x) => x.spec), ["node:crypto"]);
  // the exception is used where it is said, and only there
  const users = WORKSHOP_FILES.filter((f) => importsOf(src(f)).some((x) => x.file === "settlement.mjs"));
  assert.deepEqual(users, ["netorder.workshop.mjs", "netorderadmin.workshop.mjs"]);
});

test("T4-2: of the hinge, a workshop file reads `host` only (never pairingView, kindOf or another name of host.mjs)", () => {
  for (const f of WORKSHOP_FILES) {
    const text = src(f);
    for (const m of text.matchAll(/import\(`\.\/host\.mjs\$\{v\}`\)\)?(\.\w+)?/g)) assert.equal(m[1], ".host", `${f}: ${m[0]}`);
  }
});

test("T4-2: no file of the shop that stays gives names to a workshop file any more (the wiring of T1 is gone)", () => {
  for (const f of fs.readdirSync(SHOP).filter((x) => x.endsWith(".mjs"))) {
    const text = src(f);
    for (const w of ["netcatalog", "netorder", "netdesign", "netorderadmin", "designadmin"]) {
      if (f === `${w}.mjs`) assert.ok(!/\bW\.wire\(/.test(text), `${f} still wires ${w}.workshop.mjs`);
    }
  }
});

// ── 2. The copies ────────────────────────────────────────────────────────────────────────────────────────────
/** The blocks `// @verbatim <file>` … `// @end` of a source. → [{ from, pieces }] (a piece: lines between two empty lines). */
function verbatimBlocks(text) {
  const out = [];
  for (const m of text.matchAll(/^\/\/ @verbatim (\S+)\n([\s\S]*?)^\/\/ @end$/gm)) {
    const pieces = m[2].split(/\n\s*\n/).map((p) => p.replace(/\n+$/, "")).filter((p) => p.trim());
    out.push({ from: m[1], pieces });
  }
  return out;
}
/** A copy may drop or keep `export ` at the start of a line; nothing else may differ. */
const plain = (s) => s.replace(/^export /gm, "");

test("T4-2: every block marked « verbatim » is a verbatim copy of the shop file it names, piece by piece", () => {
  let n = 0;
  for (const f of WORKSHOP_FILES) {
    const text = src(f);
    const marks = (text.match(/^\/\/ @verbatim /gm) ?? []).length;
    const blocks = verbatimBlocks(text);
    assert.equal(blocks.length, marks, `${f}: every block is closed by // @end`);
    for (const { from, pieces } of blocks) {
      assert.ok(!WORKSHOP_FILES.includes(from), `${f}: a copy of a file of the shop that stays, never of a workshop file (${from})`);
      const original = plain(src(from));
      for (const p of pieces) { n++; assert.ok(original.includes(plain(p)), `${f}: this piece is not in ${from} as it is:\n${p.slice(0, 300)}`); }
    }
  }
  assert.ok(n >= 60, `the copies are read (${n} pieces)`);
});

test("T4-2: the copied names behave as the originals (the exported ones, on sample inputs)", async () => {
  const W = await import("../modules/shop/workshop.lib.mjs");
  const L = await import("../modules/shop/lib.mjs");
  const Net = await import("../modules/shop/net.mjs");
  const C = await import("../modules/shop/custom.mjs");
  const S = await import("../modules/shop/supplier.mjs");
  for (const [name, orig] of [["clean", L], ["idOk", L], ["esc", L], ["clipText", L], ["sameHash", L], ["hashToken", L], ["canonicalJson", Net], ["digestOf", Net], ["gate", Net], ["cleanText", C], ["optionOf", C], ["lengthOf", C], ["lineOf", C], ["keyText", C], ["termsOf", S], ["normaliseTerms", S], ["normaliseZone", S], ["supplierOf", S], ["zoneText", S]]) {
    assert.equal(String(W[name]), String(orig[name]), `${name}: the same text as the original`);
  }
  assert.deepEqual([W.LIMITS, W.DAY, W.HOUR, W.MIN, W.DEFAULT_LABEL, W.WINDOW_MS, W.DELAY, W.DEFAULT_TERMS, W.SETTLEMENT_MODES, W.VAT_STATUSES], [L.LIMITS, L.DAY, L.HOUR, L.MIN, L.DEFAULT_LABEL, Net.WINDOW_MS, S.DELAY, S.DEFAULT_TERMS, S.SETTLEMENT_MODES, S.VAT_STATUSES]);
  // ONE list of locks per process: a lock taken through the copy holds the shop's lib.mjs too
  const order = [];
  let open;
  const first = W.withLock("t42|same", () => new Promise((r) => { open = r; order.push("copy"); }));
  const second = L.withLock("t42|same", async () => { order.push("lib"); });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(order, ["copy"], "the shop's lock waits for the copy's");
  open();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["copy", "lib"]);
});

// ── 3. The quote digest (Colette, copies (iii)) ──────────────────────────────────────────────────────────────
test("T4-2: the copy and net.mjs give the same canonical text and digest; the copy and netprice.mjs read a quote the same way", async () => {
  const W = await import("../modules/shop/workshop.lib.mjs");
  const Net = await import("../modules/shop/net.mjs");
  const NP = await import("../modules/shop/netprice.mjs");
  const vectors = [
    null, true, false, 0, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, "", "Camille", "e\u0301toile", "lune_douce ✓", [], [1, [2, [3]]],
    { b: 1, a: 2 }, { z: { y: { x: [null, "x"] } } }, { "e\u0301": 1 },
    { quoteId: "QabcdefghijklmnopQ", client: "abcdefghijklmnop", workshop: "qrstuvwxyz234567", productId: "p1", variantId: "v1", unitCents: 1337, currency: "EUR", shipFrom: "BE", shipCents: { home: 500, europe: 1000, world: null }, vatStatus: "charged", termsVersion: 1, issuedAt: 1_772_359_200_000, validUntil: 1_773_568_800_000 },
  ];
  for (const x of vectors) {
    assert.equal(W.canonicalJson(x), Net.canonicalJson(x), JSON.stringify(x));
    if (x !== null && typeof x === "object") assert.equal(W.digestOf(x), Net.digestOf(x), JSON.stringify(x));
  }
  for (const bad of [Number.MAX_SAFE_INTEGER + 1, 1.5, NaN, Infinity, undefined, () => 1, new Date(0), { a: 1n }, { "e\u0301": 1, "\u00e9": 2 }]) {
    let a = null, b = null;
    try { W.canonicalJson(bad); } catch (e) { a = `${e.name}:${e.message}`; }
    try { Net.canonicalJson(bad); } catch (e) { b = `${e.name}:${e.message}`; }
    assert.ok(a && a === b, `the same refusal for ${String(bad)}: ${a} / ${b}`);
  }
  const q = vectors.at(-1);
  for (const v of [q, { ...q, extra: 1 }, { ...q, unitCents: 0 }, { ...q, unitCents: Number.MAX_SAFE_INTEGER }, { ...q, shipFrom: "" }, { ...q, shipFrom: "ZZ" }, { ...q, shipCents: { home: null, europe: null, world: null } }, { ...q, vatStatus: "other" }, { ...q, validUntil: q.issuedAt }, { ...q, client: "short" }]) {
    assert.deepEqual(W.quoteBody(v), NP.quoteBody(v), JSON.stringify(v));
    if (W.quoteBody(v)) assert.equal(W.digestOf(W.quoteBody(v)), Net.digestOf(NP.quoteBody(v)));
  }
});

// ── 4. The right of the window « For other shops » (Colette N-T4-1) ──────────────────────────────────────────
test("T4-2: OFFER_RIGHT is a right of the shop's own manifest, with its defaults (admin on, editor off, sensitive): lot T4 keeps it there", async () => {
  const H = await import("../modules/shop/host.mjs");
  const manifest = JSON.parse(src("module.json"));
  const r = manifest.rights.find((x) => x.id === H.OFFER_RIGHT);
  assert.ok(r, "declared by the shop");
  assert.deepEqual(r.default, { admin: true, editor: false });
  assert.equal(r.sensitive, true);
});
