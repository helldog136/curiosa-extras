// Admin buttons offered to assistants (`assistantActions`, the core's bridge, T-095). Each module opts in ONE action at a time; this test holds the closed list of the
// approved opt-ins and checks every entry against the core's own rules (src/core/modules/assistantActions.ts, manifest.ts) and against the module's code:
//   - the manifest is valid for the core, and the code matches it (the action exists, a plain function without `right`, `{ right, run }` with that right otherwise);
//   - every destructive action asks the owner each time (`request: true`): `destructive` alone never makes a call wait (note N-467-2 of the core review);
//   - no field carries a file, a secret or a split (N-467-3), and a row switch is bridged as the switch posts it (`enabled` "1" or "0", never "on");
//   - labels: English and French, 40 characters, no colon, no underscore, never the action name, unique in the module (with its `mcp` tools);
//   - the module needs the core that carries the bridge (`minCore`).
// An older core (no assistantActions.ts) outside the dev job: the core checks are skipped EXPLICITLY, with a reason that names that core.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const coreDir = process.env.CURIOSA_DIR ?? path.join(root, "..", "Curiosa");
const coreVersion = (() => { try { return JSON.parse(fs.readFileSync(path.join(coreDir, "package.json"), "utf8")).version ?? "unknown"; } catch { return "unknown"; } })();
const coreChannel = process.env.CURIOSA_CORE_CHANNEL ?? "local";
const hasBridge = fs.existsSync(path.join(coreDir, "src/core/modules/assistantActions.ts"));
const olderCore = !hasBridge && coreChannel !== "dev";
const skipCore = olderCore ? `SKIPPED: core ${coreVersion} (${coreChannel}) has no src/core/modules/assistantActions.ts: it predates the bridge of admin buttons (T-095)` : false;

/** The core version that carries the bridge. PROVISIONAL: the release of the core fixes it. */
const BRIDGE_CORE = "0.63.0";

/**
 * The approved opt-ins, closed: module → admin action → tool name. A new opt-in is added here after its review (fields, hidden values, destructive, request).
 * Not offered on purpose: twitch-events saveReaction / testReaction (files), renewDock (secret address), test / testReward / replay / createReward (other tools do it);
 * streamerbot pair / unpair / eventOn / eventOff (account and secret address), allowAdd / test (to review); chat-overlay newAddress (secret address).
 */
const APPROVED = {
  "twitch-events": { setEnabled: "alert_type_switch", check: "listening_check", setRewardOn: "reward_alert_switch", forgetReward: "reward_reaction_remove", remove: "journal_line_remove" },
  streamerbot: { stop: "emergency_stop", start: "streamerbot_resume", allowRemove: "allowed_action_remove", clearLog: "log_clear" },
  "chat-overlay": { setPublic: "phone_page_switch" },
};
/** Row switches of the admin pages post `{ id, enabled: "1" | "0" }` (AdminBlocks.tsx, RowSwitch): the bridged field must post the same values. */
const ROW_SWITCHES = new Set(["twitch-events/setEnabled", "twitch-events/setRewardOn", "chat-overlay/setPublic"]);
const AREAS = new Set(["live", "connections", "upkeep"]);
const FORBIDDEN_KINDS = new Set(["file", "audio", "image", "gallery", "shares", "secret"]);

const manifests = Object.fromEntries(fs.readdirSync(path.join(root, "modules")).sort()
  .filter((id) => fs.existsSync(path.join(root, "modules", id, "module.json")))
  .map((id) => [id, JSON.parse(fs.readFileSync(path.join(root, "modules", id, "module.json"), "utf8"))]));
const semver = (v) => String(v).split(".").map(Number);
const atLeast = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return true; };

test("only the approved admin actions are offered to assistants, each one under its tool name", () => {
  const opted = Object.entries(manifests).filter(([, m]) => m.assistantActions !== undefined).map(([id]) => id).sort();
  assert.deepEqual(opted, Object.keys(APPROVED).sort(), "a module that opts in is reviewed and added to APPROVED first");
  for (const [id, want] of Object.entries(APPROVED)) {
    assert.deepEqual(Object.fromEntries(manifests[id].assistantActions.map((a) => [a.action, a.name])), want, id);
  }
});

test("every opt-in is honest: a deletion asks each time, the area and the fields are the ones a person can bridge", () => {
  for (const id of Object.keys(APPROVED)) {
    const m = manifests[id];
    assert.ok(atLeast(m.minCore, BRIDGE_CORE), `${id}: minCore ${m.minCore} is older than the core that carries the bridge (${BRIDGE_CORE})`);
    for (const a of m.assistantActions) {
      const where = `${id}.${a.name}`;
      assert.equal(typeof a.destructive, "boolean", where); assert.equal(typeof a.request, "boolean", where);
      if (a.destructive) assert.equal(a.request, true, `${where}: a destructive action waits for the owner's approval of each call`);
      assert.ok(AREAS.has(a.category), `${where}: area "${a.category}"`);
      assert.equal(a.level, undefined, `${where}: the level is the computed one`);
      assert.ok(a.description.length >= 40 && !/\b(api|json|webhook|token|oauth|eventsub)\b/i.test(a.description), `${where}: a plain description`);
      for (const f of a.fields ?? []) assert.ok(!FORBIDDEN_KINDS.has(f.kind ?? "text"), `${where}: field ${f.name} of kind ${f.kind}`);
      if (ROW_SWITCHES.has(`${id}/${a.action}`)) {
        const f = a.fields.find((x) => x.name === "enabled");
        assert.ok(f && f.required === true && ["segmented", "select"].includes(f.kind), `${where}: "enabled" is a required choice`);
        assert.deepEqual(f.options.map((o) => o.value).sort(), ["0", "1"], `${where}: "enabled" posts "1" or "0" as the row switch does (a switch field would post "on")`);
      }
    }
    // a right is the one the module declares (or none: a plain function, the administrators)
    const rights = new Set((m.rights ?? []).map((r) => r.id));
    for (const a of m.assistantActions) if (a.right !== undefined) assert.ok(rights.has(a.right), `${id}.${a.name}: right ${a.right}`);
  }
});

test("labels: English and French, short, plain, never the action name, unique in the module with its other tools", () => {
  for (const id of Object.keys(APPROVED)) {
    const m = manifests[id];
    const seen = { en: new Map(), fr: new Map() };
    for (const t of [...(m.mcp ?? []), ...m.assistantActions]) {
      for (const lang of ["en", "fr"]) {
        const s = t.label?.[lang];
        assert.equal(typeof s, "string", `${id}.${t.name}: label.${lang}`);
        assert.ok(s.trim().length >= 3 && s.length <= 40, `${id}.${t.name}: "${s}" is 3 to 40 characters`);
        assert.ok(!s.includes(":") && !s.includes("_"), `${id}.${t.name}: "${s}" has no colon nor underscore`);
        assert.notEqual(s.trim().toLowerCase(), t.name.toLowerCase());
        assert.ok(!seen[lang].has(s.toLowerCase()), `${id}: "${s}" is the label of ${seen[lang].get(s.toLowerCase())} too`);
        seen[lang].set(s.toLowerCase(), t.name);
      }
    }
  }
});

test("the core accepts every manifest and serves each opt-in: same rules, and the code matches what the manifest says", { skip: skipCore }, async () => {
  assert.ok(hasBridge, `core ${coreVersion} (${coreChannel}): no src/core/modules/assistantActions.ts`);
  const { parseManifest } = await import("@/core/modules/manifest");
  const { bridgeDeclIssues, bridgedDecl, bridgeMatchesCode, bridgeInput, REFUSED_FIELD_KINDS } = await import("@/core/modules/assistantActions");
  const { actionRight } = await import("@/core/auth/rights");
  const { toolLabelProblem } = await import("@/core/services/mcp/toolLabels");
  for (const id of Object.keys(APPROVED)) {
    const m = manifests[id];
    const r = parseManifest(m);
    assert.ok(r.ok, `${id}: ${r.ok ? "" : r.error}`);
    const code = (await import(`../modules/${id}/${m.main}`)).default;
    for (const a of m.assistantActions) {
      assert.deepEqual(bridgeDeclIssues(a), [], `${id}.${a.name}`);
      for (const f of a.fields ?? []) assert.ok(!REFUSED_FIELD_KINDS.includes(f.kind ?? "text"), `${id}.${a.name}.${f.name}`);
      for (const lang of ["en", "fr"]) assert.equal(toolLabelProblem(a.label[lang], a.name), null, `${id}.${a.name} label.${lang}`);
      const decl = bridgedDecl(a);
      assert.deepEqual([decl.readOnly, decl.default], [false, false], `${id}.${a.name}: never read-only, never on by default`);
      assert.ok(bridgeMatchesCode(id, decl, code.adminActions, actionRight), `${id}.${a.name}: adminActions.${a.action} must exist with ${a.right ? `the right ${a.right}` : "no right (a plain function)"}`);
      const input = bridgeInput(a.fields);
      for (const f of a.fields ?? []) if (f.required) assert.ok(input.required?.includes(f.name), `${id}.${a.name}: ${f.name} is required`);
    }
  }
});

test("twitch-events: once retired (the alerts overlay took it over), no admin action runs, so an assistant cannot restart the listening", async () => {
  const { fakeCtx } = await import("./helpers/fakeCtx.mjs");
  const dir = path.join(root, "modules/twitch-events");
  const en = JSON.parse(fs.readFileSync(path.join(dir, "locales/en.json"), "utf8"));
  const st = await import("../modules/twitch-events/state.mjs");
  const mod = (await import("../modules/twitch-events/index.mjs")).default;
  const ctx = fakeCtx({ key: "twitch-events", moduleId: "twitch-events", messages: en, locale: "en", settings: {} });
  await st.updateState(ctx, (d) => { d.retired = { by: "alerts-overlay", at: Date.now() }; d.enabled = { raid: true }; });
  const before = JSON.stringify(await st.readState(ctx));
  for (const [action, values] of [["check", {}], ["setEnabled", { id: "cheer", enabled: "1" }], ["setRewardOn", { id: "*", enabled: "0" }], ["forgetReward", { id: "abcdefgh-1234" }], ["remove", { id: "x" }], ["retry", { id: "raid" }]]) {
    assert.deepEqual(await mod.adminActions[action](ctx, values), { error: en.moved_banner }, action);
  }
  assert.equal(JSON.stringify(await st.readState(ctx)), before, "nothing changed");
});

test("a bridged row switch reaches the module as the switch does: the values built by the core turn the chat page for phones on, then off", { skip: skipCore }, async () => {
  const { bridgeValues } = await import("@/core/modules/assistantActions");
  const { fakeCtx } = await import("./helpers/fakeCtx.mjs");
  const S = await import("../modules/chat-overlay/state.mjs");
  const mod = (await import("../modules/chat-overlay/index.mjs")).default;
  const m = manifests["chat-overlay"], en = JSON.parse(fs.readFileSync(path.join(root, "modules/chat-overlay/locales/en.json"), "utf8"));
  const a = m.assistantActions.find((x) => x.action === "setPublic");
  const ctx = fakeCtx({ key: "chat-bridge", moduleId: "chat-overlay", messages: en, locale: "en", permissions: m.permissions, siteUrl: "https://atelier.example" });
  for (const [enabled, shown] of [["1", true], ["0", false]]) {
    const values = bridgeValues(a.fields, { enabled });
    assert.deepEqual(values, { enabled });
    assert.ok((await mod.adminActions.setPublic(ctx, values)).ok);
    assert.equal((await S.config(ctx, { fresh: true })).public, shown, `enabled ${enabled}`);
  }
});
