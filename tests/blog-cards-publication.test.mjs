// Carousel cards: an article that is not published gives NO card. Proved on the real core (its database, its blog, its reading API), not on a stand-in:
// a draft, an article published then taken down, a scheduled article and an unknown address all get the same "not found" answer from the page, by its
// address typed by hand as well as through the editor, and the editor of such an article shows no section. A published article gets its cards.
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { coreHelper } from "./helpers/core.mjs";

const { useTestDb } = await coreHelper("db.mjs");
const db = await useTestDb();
const R = await import("@/core/modules/registry");
const { createInstance } = await import("@/core/instanceService");
const { buildContext } = await import("@/core/modules/context");
const { loadEntryPanels } = await import("@/core/modules/entryPanelsLoad");
const fs = await import("node:fs");
const { fileURLToPath } = await import("node:url");
const repoModules = (id) => fileURLToPath(new URL(`../modules/${id}`, import.meta.url));

beforeEach(() => db.reset());
after(() => db.close());

/** Installs a module of this repository without network: its files are copied where the core looks for them, and its row is written. */
async function installFromRepo(id) {
  const dest = R.moduleDir(id);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(repoModules(id), dest, { recursive: true });
  const { version } = JSON.parse(fs.readFileSync(`${repoModules(id)}/module.json`, "utf8"));
  await db.prisma.module.create({ data: { id, source: "git", version } });
  R.forgetModule?.(id);
}

const BODY = "Le matin, la lumière entre par la fenêtre. Camille ouvre son carnet et écrit trois lignes.\n\nLe soir, etoile_nord relit les pages et ajoute une phrase.";
const DAY = 86_400_000;

/** A blog article in French, written straight in the database the way the core writes it. `status`/`publishedAt` say its state. */
async function article(instanceId, slug, { status, publishedAt }) {
  return db.prisma.entry.create({
    data: {
      instanceId, status, publishedAt, sourceLocale: "fr",
      translations: { create: { instanceId, locale: "fr", slug, title: `Article ${slug}`, summary: "Un carnet ouvert le matin.", body: BODY } },
    },
  });
}

async function world() {
  await installFromRepo("blog");
  await installFromRepo("blog-cards");
  const blog = await createInstance(db.prisma, { manifest: (await R.getModule("blog")).manifest, nickname: "blog", names: { fr: "Blog" } });
  const cards = await createInstance(db.prisma, { manifest: (await R.getModule("blog-cards")).manifest, nickname: "cartes", names: { fr: "Cartes" } });
  const now = Date.now();
  const entries = {
    published: await article(blog.id, "publie", { status: "published", publishedAt: new Date(now - DAY) }),
    draft: await article(blog.id, "brouillon", { status: "draft", publishedAt: null }),
    // Taken down: the core sets the status back to "draft" and keeps the date of the first publication (src/core/maintenance/publish.ts, the admin does the same).
    unpublished: await article(blog.id, "depublie", { status: "draft", publishedAt: new Date(now - 2 * DAY) }),
    scheduled: await article(blog.id, "programme", { status: "published", publishedAt: new Date(now + DAY) }),
  };
  const active = (await R.getActiveInstances()).find((a) => a.instance.id === cards.id);
  assert.ok(active?.mod.def.page, "the module of the cards is loaded by the real core");
  const page = async (segments) => active.mod.def.page(await buildContext(active.mod, active.instance, "fr"), { segments });
  return { blog, cards, entries, page };
}

test("a draft, an article taken down, a scheduled article and an unknown address give the same 'not found', by any address", async () => {
  const { blog, page } = await world();
  const answers = [];
  for (const slug of ["brouillon", "depublie", "programme", "nexiste-pas"]) {
    for (const segments of [[slug], [blog.key, slug]]) {
      const r = await page(segments);
      assert.deepEqual(r, { notFound: true }, `${segments.join("/")}: no cards`);
      answers.push(JSON.stringify(r));
    }
  }
  assert.equal(new Set(answers).size, 1, "one answer for all: nothing tells a draft from an address that does not exist");
  for (const segments of [[], ["a", "b", "c"], ["../publie"], ["PUBLIE"]]) assert.deepEqual(await page(segments), { notFound: true }, `${segments.join("/")}`);
});

test("a published article gets its page of cards: no index, its script, its text, and none of the other articles", async () => {
  const { blog, page } = await world();
  for (const segments of [["publie"], [blog.key, "publie"]]) {
    const r = await page(segments);
    assert.equal(r.notFound, undefined);
    assert.equal(r.robots, "noindex");
    assert.deepEqual(r.scripts, ["cards.js", "export.js"]);
    const html = r.blocks[0].html;
    const data = JSON.parse(/data-bc="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
    assert.equal(data.title, "Article publie");
    assert.ok(data.variants[0].cards.some((c) => (c.paragraphs ?? []).join(" ").includes("Camille ouvre son carnet")));
    for (const other of ["brouillon", "depublie", "programme"]) assert.ok(!html.includes(`Article ${other}`), `${other} is never in the page`);
  }
});

test("the editor shows the section only on a published article, with a link to its cards", async () => {
  const { entries } = await world();
  const view = { advanced: false, role: "editor" };
  const panels = async (e) => (await loadEntryPanels(e.id, "fr", "fr", view)).filter((p) => p.panelId === "cards");
  const shown = await panels(entries.published);
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].blocks, [{ type: "links", touch: true, items: [{ label: "Préparer les cartes", href: "/cartes/publie" }] }]);
  for (const name of ["draft", "unpublished", "scheduled"]) assert.deepEqual(await panels(entries[name]), [], `${name}: no section`);
});
