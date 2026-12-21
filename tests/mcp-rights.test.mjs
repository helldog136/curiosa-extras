// The assistant tools of every module: each one says which right its owner needs (`mcp[].right`, core 0.46.0) and the module says its theme (`mcpCategory`).
// A tool that reads private data about people is never granted by default: declaring `right` makes a tool visible to the AI accesses of a person, so such a read
// must stay off until someone grants it (review T-095, conditions C2 and C5). See scripts/mcp-rights-snapshot.mjs for what changes for existing accesses.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { grantedByDefault, snapshot } from "../scripts/mcp-rights-snapshot.mjs";

/**
 * The core's closed list of people tools (src/core/services/mcp/categories.ts, T-095). Where it is read:
 *   - CURIOSA_CATEGORIES_FILE, when set (an override, e.g. a file taken from a core branch with `git show`);
 *   - otherwise src/core/services/mcp/categories.ts under CURIOSA_DIR (the core the suite runs against, as in CI).
 * MANDATORY comparison. CURIOSA_CORE_CHANNEL (set by .github/workflows/ci.yml from the matrix: "published" or "dev") tells the two CI jobs apart:
 *   - "dev": the file and its list must exist; a missing file or any difference FAILS;
 *   - otherwise (the published core, or a local run): a core without the file is an older core; the test is skipped EXPLICITLY, with a title and a reason that name
 *     that core's version. As soon as the published core has the file, the comparison runs and fails on any difference there too.
 */
const coreDir = process.env.CURIOSA_DIR ?? path.join(root, "..", "Curiosa");
const coreVersion = (() => { try { return JSON.parse(fs.readFileSync(path.join(coreDir, "package.json"), "utf8")).version ?? "unknown"; } catch { return "unknown"; } })();
const categoriesFile = process.env.CURIOSA_CATEGORIES_FILE || path.join(coreDir, "src/core/services/mcp/categories.ts");
const coreChannel = process.env.CURIOSA_CORE_CHANNEL ?? "local";
function corePeopleTools() {
  if (!fs.existsSync(categoriesFile)) return null;
  const block = /PEOPLE_TOOLS: ReadonlySet<string> = new Set\(\[([\s\S]*?)\]\);/.exec(fs.readFileSync(categoriesFile, "utf8"));
  return block ? new Set([...block[1].replace(/\/\/.*$/gm, "").matchAll(/"([a-z0-9_]+)"/g)].map((x) => x[1])) : null;
}
const CORE_PEOPLE = corePeopleTools();
/**
 * Exactly two module tools are ranged in people by their module only, never by the core's list: their names say a platform (Twitch, YouTube) and the core list holds
 * names that are about people whatever the module. Their module puts them in people (category "people", default off), which is what the core reads.
 */
const PEOPLE_BY_MODULE_ONLY = new Set(["twitch_events_list", "youtube_live_journal"]);

/** People tools that the core lists only from the given version: an older core lacks them in its list, the module puts them in people itself (category "people"). */
const PEOPLE_LISTED_SINCE = { contact_ensure_by_account: "0.65.0" };
const versionBefore = (v, min) => { const a = String(v).split(".").map(Number), b = min.split(".").map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) < b[i]; return false; };
const notYetListed = (n) => PEOPLE_LISTED_SINCE[n] !== undefined && versionBefore(coreVersion, PEOPLE_LISTED_SINCE[n]);

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

/** The themes of the assistant rights (T-095 §3.1). */
const CATEGORIES = new Set(["content", "appearance", "audience", "live", "partners", "shop", "people", "connections", "upkeep", "other"]);
/** The levels a tool may declare (T-095 §3.2); a module may only make a tool stricter than computed. */
const LEVELS = ["read", "prepare", "publish", "manage"];

/**
 * Reads that return private data about people: names, notes or e-mail addresses of contacts, partners' people, customers, supporters, reviewers, guestbook authors,
 * pending ideas with their nickname, the moderation journal, the Twitch event journal, the viewers of the Home Assistant and YouTube journals, who suggested a game,
 * the people drawn in a prize draw, the people of the thanks wall, the questions typed by visitors. Confidentiality first: when in doubt, a read about people is in this list. A closed list: a new read of this kind is added here.
 */
const PEOPLE_READS = {
  contacts: ["contacts_list", "contact_get", "contact_get_private"],
  partnerships: ["partner_get"],
  commissions: ["commissions_list"],
  supporters: ["supporters_list"],
  testimonials: ["testimonials_list"],
  "idea-box": ["idea_box_list"],
  audience: ["audience_journal", "draw_status"],
  "home-assistant": ["ha_journal"],
  "youtube-live-actions": ["youtube_live_journal"],
  "game-suggestions": ["game_suggestions_list"],
  "thanks-wall": ["wall_people"],
  faq: ["faq_asked_list"],
  guestbook: ["guestbook_list"],
  "alerts-overlay": ["twitch_events_list"],
};
/** Writes about people outside the address book (linking a contact, filing or forgetting a supporter): in the people theme too, like the core's closed list. */
const PEOPLE_WRITES = {
  partnerships: ["partner_link_contact", "partner_unlink_contact"],
  supporters: ["supporters_file_contacts", "supporters_forget"],
  // The documented write exception of the core's closed list: deleting a review stays in the people theme with the reviews it deletes (its level stays "manage", computed from destructive).
  testimonials: ["testimonials_delete"],
};

function manifests() {
  const out = [];
  for (const group of ["modules", "examples"]) {
    for (const id of fs.readdirSync(path.join(root, group)).sort()) {
      const file = path.join(root, group, id, "module.json");
      if (fs.existsSync(file)) out.push(JSON.parse(fs.readFileSync(file, "utf8")));
    }
  }
  return out;
}
const withTools = manifests().filter((m) => Array.isArray(m.mcp) && m.mcp.length > 0);

test("every assistant tool declares the right its owner needs, one of the module's own rights (or open / history)", () => {
  assert.ok(withTools.length >= 30, "the catalogue has modules with assistant tools");
  for (const m of withTools) {
    const declared = new Set(["open", "history", ...(m.rights ?? []).map((r) => r.id)]);
    for (const t of m.mcp) {
      assert.equal(typeof t.right, "string", `${m.id}.${t.name} declares no right: it stays hidden from the AI access of a person`);
      assert.ok(declared.has(t.right), `${m.id}.${t.name}: "${t.right}" is not a right of ${m.id}`);
    }
  }
});

test("every module with assistant tools has a valid theme; a tool's own theme and level are valid too", () => {
  for (const m of withTools) {
    assert.ok(CATEGORIES.has(m.mcpCategory), `${m.id}: mcpCategory "${m.mcpCategory}" is not one of ${[...CATEGORIES].join(", ")}`);
    for (const t of m.mcp) {
      if (t.category !== undefined) assert.ok(CATEGORIES.has(t.category), `${m.id}.${t.name}: category "${t.category}"`);
      if (t.level !== undefined) assert.ok(LEVELS.includes(t.level), `${m.id}.${t.name}: level "${t.level}"`);
      // A declared level never makes a tool looser than computed: a destructive tool and a read that is off by default are "manage".
      if (t.destructive || (t.readOnly && t.default === false)) assert.ok(t.level === undefined || t.level === "manage", `${m.id}.${t.name}: level "${t.level}" is below manage`);
    }
  }
  const people = withTools.find((m) => m.id === "contacts");
  assert.equal(people?.mcpCategory, "people", "the address book is in the people theme");
});

test("a read of private data about people is never granted by default, is level manage and in the people theme", () => {
  for (const [id, tools] of Object.entries(PEOPLE_READS)) {
    const m = withTools.find((x) => x.id === id);
    assert.ok(m, `${id} has assistant tools`);
    for (const name of tools) {
      const t = m.mcp.find((x) => x.name === name);
      assert.ok(t, `${id}.${name} exists`);
      assert.equal(t.readOnly, true, `${id}.${name} is a read`);
      assert.equal(t.default, false, `${id}.${name} must declare default: false`);
      assert.equal(grantedByDefault(t), false);
      assert.equal(t.level, "manage", `${id}.${name}`);
      assert.equal(t.category ?? m.mcpCategory, "people", `${id}.${name}`);
    }
  }
  for (const [id, tools] of Object.entries(PEOPLE_WRITES)) {
    const m = withTools.find((x) => x.id === id);
    for (const name of tools) assert.equal(m?.mcp.find((x) => x.name === name)?.category, "people", `${id}.${name}`);
  }
  // Every tool put in the people theme by hand is in a closed list (no silent addition).
  const listed = (id, name) => PEOPLE_READS[id]?.includes(name) || PEOPLE_WRITES[id]?.includes(name);
  for (const m of withTools) for (const t of m.mcp) if (t.category === "people") assert.ok(listed(m.id, t.name), `${m.id}.${t.name} is in the people theme: add it to PEOPLE_READS or PEOPLE_WRITES`);
});

test("the snapshot replays the core default and reports every tool of the catalogue", () => {
  assert.equal(grantedByDefault({ readOnly: true }), true);
  assert.equal(grantedByDefault({ readOnly: true, default: false }), false);
  assert.equal(grantedByDefault({}), false);
  assert.equal(grantedByDefault({ default: true, destructive: true }), false);
  const rows = snapshot("HEAD");
  assert.equal(rows.length, withTools.reduce((n, m) => n + m.mcp.length, 0));
  for (const r of rows) assert.ok(r.rightAfter, `${r.module}.${r.tool} has a right in the snapshot`);
});

// An older core (no categories.ts) outside the dev job: an explicit skip whose reason names that core, never silent.
const olderCore = CORE_PEOPLE === null && coreChannel !== "dev";
test("the people tools of the modules and the core's closed list are the same (T-095 C2)", { skip: olderCore ? `SKIPPED: core ${coreVersion} (${coreChannel}) has no PEOPLE_TOOLS list in ${categoriesFile}; it predates src/core/services/mcp/categories.ts (T-095)` : false }, () => {
  assert.ok(CORE_PEOPLE, `core ${coreVersion} (${coreChannel}): no PEOPLE_TOOLS list in ${categoriesFile}`);
  const core = CORE_PEOPLE;
  const allModuleTools = new Set(withTools.flatMap((m) => m.mcp.map((t) => t.name)));
  const modulePeople = new Set(withTools.flatMap((m) => m.mcp.filter((t) => (t.category ?? m.mcpCategory) === "people").map((t) => t.name)));
  for (const n of PEOPLE_BY_MODULE_ONLY) assert.ok(modulePeople.has(n), `${n} is in people through its module`);
  const missingInCore = [...modulePeople].filter((n) => !core.has(n) && !PEOPLE_BY_MODULE_ONLY.has(n) && !notYetListed(n)).sort();
  const missingInModules = [...core].filter((n) => allModuleTools.has(n) && !modulePeople.has(n)).sort();
  assert.deepEqual({ missingInCore, missingInModules }, { missingInCore: [], missingInModules: [] });
});
