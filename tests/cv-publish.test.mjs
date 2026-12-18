// Curriculum vitae 0.5.0: `cv_row_publish` shows one row for an assistant that was granted it; the answers of the writing tools propose it as the next step.
// What is core side (the "ask me first" request) cannot be tested here: see the last test, which pins what the module declares instead.
import test from "node:test";
import assert from "node:assert/strict";
import { mcpCtx, tool, ALL, rows, def, manifest, data } from "./helpers/cvKit.mjs";

const NOW = new Date("2026-12-06T00:00:00Z");
const header = async (ctx) => { const h = (await def.page(ctx, { segments: [] })).blocks[0].html; return ((h.slice(h.indexOf("</style>")).match(/<ul class="cv-facts">[\s\S]*?<\/ul>/) ?? [""])[0]).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"); };
const shownOf = (ctx, id) => rows(ctx, "cv_experience").find((r) => r.id === id).shown !== false;
const refused = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });

async function withJobs() {
  const ctx = mcpCtx(); ctx.now = NOW;
  await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), place: "Lyon", printStyle: "site" });   // a header only exists with an identity
  const kept = await tool(ctx, "cv_row_add", { section: "experience", title: "Conception", org: "Atelier Exemple", period: "2020-01-01/2021-12-31" }, ALL);
  await tool(ctx, "cv_row_publish", { id: kept.id }, ALL);
  const added = await tool(ctx, "cv_row_add", { section: "experience", title: "Direction", org: "Atelier Lune", period: "2016-01-01/2018-12-31" }, ALL);
  return { ctx, kept, added };
}

test("a row published by the tool becomes visible and the header figures are recomputed; the answer says so", async () => {
  const { ctx, added } = await withJobs();
  assert.equal(shownOf(ctx, added.id), false);
  const before = await header(ctx);
  assert.match(before, /\|2\| ans/, "only the shown job counts");
  const r = await tool(ctx, "cv_row_publish", { id: added.id }, ALL);
  assert.deepEqual([r.id, r.list, r.shown, r.changed], [added.id, "experience", true, true]);
  assert.match(r.note, /figures in the header \(years of experience, positions\) are recomputed/);
  assert.equal(shownOf(ctx, added.id), true);
  const after = await header(ctx);
  assert.match(after, /\|5\| ans/, "2016-2018 + 2020-2021 = 5 years");
  assert.notEqual(before, after);
  // Only the visibility changed: the texts are the ones written.
  const row = rows(ctx, "cv_experience").find((x) => x.id === added.id);
  assert.deepEqual([row.tr.fr.title, row.org], ["Direction", "Atelier Lune"]);
});

test("each call writes one journal line with the id and the list, no text; the answer and the descriptions say the tool also shows a row the person hid", async () => {
  const { ctx, added, kept } = await withJobs();
  const lines = []; ctx.api.log = { write: (l) => { lines.push(l); return true; } };
  const r = await tool(ctx, "cv_row_publish", { id: added.id }, ALL);
  await tool(ctx, "cv_row_publish", { id: kept.id }, ALL);
  assert.deepEqual(lines, [{ action: "row.published", data: { id: added.id, list: "experience", changed: true } }, { action: "row.published", data: { id: kept.id, list: "experience", changed: false } }]);
  assert.doesNotMatch(JSON.stringify(lines), /Direction|Atelier/);
  assert.match(r.note, /also shows a row the person may have hidden on purpose/);
  const ev = manifest.logEvents.find((e) => e.key === "row.published");
  assert.ok(ev.label.fr && ev.label.en && ev.fields.map((f) => f.key).join() === "id,list,changed");
  assert.match(manifest.mcp.find((t) => t.name === "cv_row_publish").description, /at once, even when the access is set to "Ask me first".*also shows a row you hid yourself/);
  assert.match(manifest.i18n.fr["mcp.cv_row_publish"], /aussitôt, même quand l'accès est réglé sur « Demandez-moi d'abord ».*masquée vous-même/);
});

test("not granted, or an unknown row: nothing changes", async () => {
  const { ctx, added } = await withJobs();
  const stored = JSON.stringify(rows(ctx, "cv_experience"));
  await refused(tool(ctx, "cv_row_publish", { id: added.id }, ["cv_row_add", "cv_row_update"]), /unknown tool/);
  await refused(tool(ctx, "cv_row_publish", { id: added.id }, []), /unknown tool/);
  await refused(tool(ctx, "cv_row_publish", { id: "inconnu" }, ALL), /No row has this id/);
  await refused(tool(ctx, "cv_row_publish", {}, ALL), /missing id/);
  assert.equal(JSON.stringify(rows(ctx, "cv_experience")), stored, "the store is byte for byte the same");
  assert.equal(shownOf(ctx, added.id), false);
});

test("a row already shown is left as it is; another list (a skill) is published too, without a header sentence", async () => {
  const { ctx, kept } = await withJobs();
  const again = await tool(ctx, "cv_row_publish", { id: kept.id }, ALL);
  assert.deepEqual([again.shown, again.changed], [true, false]);
  const skill = await tool(ctx, "cv_row_add", { section: "skills", title: "Accessibilité" }, ALL);
  const r = await tool(ctx, "cv_row_publish", { id: skill.id }, ALL);
  assert.deepEqual([r.list, r.shown, r.changed], ["skills", true, true]);
  assert.doesNotMatch(r.note, /header/);
  assert.notEqual(rows(ctx, "cv_skills")[0].shown, false);
});

test("an update of the title or the place hides the row again and proposes cv_row_publish, with the header figures", async () => {
  const { ctx, kept } = await withJobs();
  for (const change of [{ title: "Conception senior" }, { place: "Lyon" }, { locale: "en", title: "Design" }]) {
    await tool(ctx, "cv_row_publish", { id: kept.id }, ALL);
    assert.equal(shownOf(ctx, kept.id), true);
    const r = await tool(ctx, "cv_row_update", { id: kept.id, ...change }, ALL);
    assert.equal(r.shown, false);
    assert.equal(r.next, "cv_row_publish");
    assert.match(r.note, /publish it with cv_row_publish/);
    assert.match(r.note, /figures in the header, years of experience and positions, are recomputed when a job is shown/);
    assert.equal(shownOf(ctx, kept.id), false, JSON.stringify(change));
  }
  // The same flow end to end: one call shows the updated row again.
  assert.equal((await tool(ctx, "cv_row_publish", { id: kept.id }, ALL)).changed, true);
  assert.match((await tool(ctx, "cv_row_add", { section: "links", title: "Site", url: "https://www.example.org" }, ALL)).note, /cv_row_publish/);
});

test("schemas: kind and tech are in cv_row_add and cv_row_update; descriptions mention publishing; the new tool has only an id", () => {
  for (const n of ["cv_row_add", "cv_row_update"]) {
    const p = manifest.mcp.find((t) => t.name === n).input.properties;
    assert.deepEqual(p.kind.enum, ["professional", "study", "volunteer"], n);
    assert.equal(p.tech.type, "string", n);
    assert.match(manifest.mcp.find((t) => t.name === n).description, /cv_row_publish/);
    assert.match(manifest.i18n.fr[`mcp.${n}`], /cv_row_publish/);
  }
  const pub = manifest.mcp.find((t) => t.name === "cv_row_publish");
  assert.deepEqual([Object.keys(pub.input.properties), pub.input.required], [["id"], ["id"]]);
  assert.deepEqual([pub.right, pub.readOnly, pub.default, pub.destructive], ["open", undefined, undefined, true], "never granted by default; marked destructive because the core requires it of a tool that publishes (module:check, mcp.safety), which also keeps it out of every starting profile");
  assert.match(pub.description, /recomputed/);
  assert.match(manifest.i18n.fr["mcp.cv_row_publish"], /recalculés/);
  assert.equal(manifest.version, "0.5.2");
});

test("what the manifest says about approval: no key the core would not know (core side: the request flow is not reachable from a module)", () => {
  const allowed = new Set(["name", "description", "readOnly", "default", "destructive", "uploads", "right", "input", "label"]); // label: the short name people read (core after 0.62.0; an older core ignores it)
  for (const t of manifest.mcp) for (const k of Object.keys(t)) assert.ok(allowed.has(k), `${t.name}: key "${k}" is not in the manifest schema of the core`);
  assert.deepEqual(Object.keys(def.mcp).sort(), manifest.mcp.map((t) => t.name).sort());
});
