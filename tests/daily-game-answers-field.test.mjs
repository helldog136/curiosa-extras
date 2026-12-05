// Daily game 1.3.0: the old per-answer form fields (a1_fr, a2_fr…) are no longer read; answers come from one field, one per line. gameType stays declared, advanced.
import test from "node:test";
import assert from "node:assert/strict";
import { manifest, G, D, ctxFor } from "./helpers/dailyGameKit.mjs";

const quiz = G.gameType("quiz");
const form = (values, state = "published") => quiz.fromForm(ctxFor(), { correct: "2", q_fr: "Quelle couleur ?", ...values }, { locales: ["fr"], state });

test("1.3.0: gameType keeps its key, its single option and its default, and stays advanced", () => {
  assert.equal(manifest.version, "1.3.0");
  const s = manifest.settings.find((x) => x.key === "gameType");
  assert.deepEqual([s.default, s.advanced, s.options.map((o) => o.value)], ["quiz", true, ["quiz"]]);
  assert.equal(D.typeOf(ctxFor()).id, "quiz");
  assert.equal(D.typeOf(ctxFor({ gameType: "quiz" })).id, "quiz");
});

test("identity: the answers field gives the same question as before (order, trimming, blank lines, limits, correct answer)", () => {
  const r = form({ answers_fr: "Le vert\n  Le violet \n\nL'orange" });
  assert.equal(r.errors, undefined);
  assert.deepEqual([r.d.tr.fr.q, r.d.tr.fr.a, r.d.correct], ["Quelle couleur ?", ["Le vert", "Le violet", "L'orange"], 1]);
  assert.equal(form({ answers_fr: `${"y".repeat(900)}\nLe violet` }).d.tr.fr.a[0].length, 120);
});

test("the same errors, under the same field: too few, same answer twice, too many, wrong count between languages", () => {
  assert.match(form({ answers_fr: "" }).errors.answers_fr, /Il faut au moins deux réponses en français/);
  assert.match(form({ answers_fr: "Le vert\nle vert" }).errors.answers_fr, /même que la réponse 1/);
  assert.ok(form({ answers_fr: "a\nb\nc\nd\ne" }).errors.answers_fr);
  const two = quiz.fromForm(ctxFor(), { correct: "1", q_fr: "Q", answers_fr: "a\nb\nc", q_en: "Q", answers_en: "a\nb" }, { locales: ["fr", "en"], state: "published" });
  assert.match(two.errors.answers_en, /En anglais, il y a 2 réponses mais 3 en français/);
});

test("the former fields a1_fr, a2_fr… are gone: they are ignored, nothing is half-read", () => {
  const r = form({ a1_fr: "Le vert", a2_fr: "Le violet" });
  assert.match(r.errors.answers_fr, /Il faut au moins deux réponses/);
  assert.equal(r.d, undefined);
  const draft = form({ a1_fr: "Le vert", a2_fr: "Le violet" }, "draft");
  assert.deepEqual(draft.d.tr.fr.a, [], "a draft keeps no answer from the old fields");
});

test("a question saved before is read unchanged (stored data never used the form keys)", () => {
  const item = D.toItem({ id: "x", createdAt: 1, data: { type: "quiz", status: "published", d: { tr: { fr: { q: "Q", a: ["a", "b", "c"] } }, correct: 2 } } });
  assert.deepEqual([item.d.tr.fr.a, item.d.correct, G.gameType("quiz").complete(item.d)], [["a", "b", "c"], 2, true]);
});
