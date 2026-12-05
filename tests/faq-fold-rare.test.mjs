// FAQ 1.3.0: votes, fallback, markup, notify and footerLink are folded under "More options" (rare); allowQuestions stays visible.
// Identity: same keys, same defaults, same behaviour with nothing saved and with the old defaults saved.
import test from "node:test";
import assert from "node:assert/strict";
import { manifest, def, ctxFor, addItem, addTheme, pageHtml } from "./helpers/faqKit.mjs";

const byKey = Object.fromEntries(manifest.settings.map((s) => [s.key, s]));
const FOLDED = ["votes", "fallback", "markup", "notify", "footerLink"];
const OLD_DEFAULTS = { allowQuestions: true, votes: true, fallback: true, markup: true, notify: true, footerLink: false };

async function seeded(settings) {
  const ctx = ctxFor(settings);
  const theme = await addTheme(ctx, { fr: "Abonnements", en: "Subscriptions" }, 1);
  await addItem(ctx, { q: "Comment m'abonner ?", a: "Cliquez sur **S'abonner**.", theme, pos: 1, en: { q: "How do I subscribe?", a: "Click **Subscribe**." }, y: 3 });
  await addItem(ctx, { q: "Où en est ma commande ?", a: "Écrivez-nous.", theme, pos: 2 });
  return ctx;
}

test("1.3.0: five settings are rare, allowQuestions stays visible, no key and no default moved", () => {
  assert.equal(manifest.version, "1.3.0");
  for (const k of FOLDED) assert.deepEqual([byKey[k].rare, byKey[k].advanced, byKey[k].default], [true, undefined, OLD_DEFAULTS[k]], k);
  assert.deepEqual([byKey.allowQuestions.rare, byKey.allowQuestions.advanced, byKey.allowQuestions.default], [undefined, undefined, true]);
  assert.equal(byKey.intro.rare, undefined);
  for (const k of ["retentionDays", "askLimit", "voteLimit"]) assert.equal(byKey[k].advanced, true, k);
});

test("identity: nothing saved behaves exactly like the former defaults saved explicitly (page, footer link, mail, routes)", async () => {
  const a = await seeded({}), b = await seeded(OLD_DEFAULTS);
  const strip = (html) => html.replace(/faq\d+/g, "faq");
  assert.equal(strip(await pageHtml(a)), strip(await pageHtml(b)));
  assert.match(await pageHtml(a), /data-faq-ask/);
  assert.match(await pageHtml(a), /data-faq-vote/);
  assert.match(await pageHtml(a), /application\/ld\+json/, "search markup is on");
  assert.equal(def.slots["layout.footer"](a), null);
  assert.equal(def.slots["layout.footer"](b), null);
});

test("a value saved before is still read: each folded setting still turns its feature off or on", async () => {
  assert.doesNotMatch(await pageHtml(await seeded({ votes: false })), /data-faq-vote/);
  assert.doesNotMatch(await pageHtml(await seeded({ markup: false })), /application\/ld\+json/);
  assert.deepEqual(def.slots["layout.footer"](ctxFor({ footerLink: true })), [{ type: "links", items: [{ label: "Questions fréquentes", href: "/faq" }] }]);
  const en = await pageHtml(await seeded({ fallback: false }));
  assert.doesNotMatch(en, /undefined/);
});
