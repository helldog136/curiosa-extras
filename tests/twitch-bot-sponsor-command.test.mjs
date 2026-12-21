// Twitch bot 1.30.0: the topic `sponsor.command` ({ sponsorId, name }). Names are invented ("etoile_nord", "lune_douce").
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { world, entry, S, C, SRC } from "./helpers/botWorld.mjs";

const manifest = JSON.parse(fs.readFileSync(new URL("../modules/twitch-bot/module.json", import.meta.url), "utf8"));
const def = (await import("../modules/twitch-bot/index.mjs")).default;
const read = (ctx, q) => def.exports["sponsor.command"](ctx, q);
const save = async (w, id, patch) => C.saveSourced(w.ctx, "partner", id, patch, { src: await SRC.gather(w.ctx, "emma"), t: w.ctx.t, prefix: "!" });
const two = () => world({ sponsors: [entry("p1", "etoile_nord", "Etoile_nord"), entry("p2", "lune_douce", "Lune_douce")] });

test("manifest : the topic is provided, declared in the exports, and the version is 1.30.0", () => {
  assert.equal(manifest.version, "1.30.0");
  assert.ok(manifest.provides.some((p) => p.topic === "sponsor.command"));
  assert.equal(typeof def.exports["sponsor.command"], "function");
  assert.ok(manifest.permissions.includes("topics"));
});

test("an active command is published as { sponsorId, name } with the prefix; nothing else", async () => {
  const w = two();
  assert.deepEqual(await read(w.ctx), [], "no command saved: no record");
  assert.equal((await save(w, "p1", { enabled: true })).ok, true);
  const out = await read(w.ctx);
  assert.deepEqual(out, [{ sponsorId: "p1", name: "!etoile_nord" }]);
  assert.deepEqual(Object.keys(out[0]).sort(), ["name", "sponsorId"]);
});

test("a command that is off, or whose card is gone, gives no record; turning it back on gives it back", async () => {
  const w = two();
  await save(w, "p1", { enabled: true }); await save(w, "p2", { enabled: true });
  assert.equal((await read(w.ctx)).length, 2);
  await save(w, "p2", { enabled: false });
  assert.deepEqual((await read(w.ctx)).map((r) => r.sponsorId), ["p1"]);
  await save(w, "p2", { enabled: true });
  assert.equal((await read(w.ctx)).length, 2);
  const bare = world({});
  assert.deepEqual(await read(bare.ctx), [], "no sponsors module: nothing");
});

test("the reply text, the aliases and the delays never leave the module", async () => {
  const w = two();
  await save(w, "p1", { enabled: true, text: "SECRET-REPLY-TEXT lune_douce", aliases: ["secret_alias"], cdGlobal: 77 });
  const blob = JSON.stringify(await read(w.ctx));
  for (const leak of ["SECRET-REPLY-TEXT", "secret_alias", "77", "lune_douce", "enabled", "role"]) assert.ok(!blob.includes(leak), leak);
});

test("the limit lowers the count; the custom prefix is the one of the chat", async () => {
  const w = two();
  await save(w, "p1", { enabled: true }); await save(w, "p2", { enabled: true });
  assert.equal((await read(w.ctx, { limit: 1 })).length, 1);
  const p = world({ sponsors: [entry("p1", "etoile_nord", "Etoile_nord")], settings: { prefix: "?" } });
  await save(p, "p1", { enabled: true });
  assert.deepEqual(await read(p.ctx), [{ sponsorId: "p1", name: "?etoile_nord" }]);
});
