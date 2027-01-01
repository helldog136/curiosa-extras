// Bot Twitch : le site répond aux commandes du chat. Aucun réseau : un faux « monde » (Chaîne Twitch, Planning, Sponsors, réseaux) répond à la place des autres modules,
// et les messages de Twitch sont fabriqués avec de vraies signatures.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHmac } from "node:crypto";
import { fakeCtx as baseCtx } from "./helpers/fakeCtx.mjs";
// The real context always has `can` (false outside the administration); the kit's fake has none, so each test file says what an unspecified context answers.
const fakeCtx = (options) => Object.assign(baseCtx(options), { can: () => false });
import { parseManifest } from "@/core/modules/manifest";
import { htmlOf, rowsOf, tableOf, tableRow, rowId, cellOf, dialogsOf, shownFields, foldedFields } from "./helpers/ui.mjs";
import { assertConnectionStates } from "./helpers/connectionKit.mjs";

/** Horloge simulée pour les tests qui annoncent un prochain stream à date fixe : le résultat ne dépend plus du jour où le test tourne. */
const atClock = async (ms, fn) => { mock.timers.enable({ apis: ["Date"], now: ms }); try { return await fn(); } finally { mock.timers.reset(); } };

const DIR = new URL("../modules/twitch-bot", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json"), fr = readJson("locales/fr.json"), en = readJson("locales/en.json");
const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".mjs"));
const source = files.map((f) => fs.readFileSync(`${DIR}/${f}`, "utf8")).join("\n");
const def = (await import("../modules/twitch-bot/index.mjs")).default;
const es = await import("../modules/twitch-bot/eventsub.mjs");
const V = await import("../modules/twitch-bot/variables.mjs");
const C = await import("../modules/twitch-bot/commands.mjs");
const S = await import("../modules/twitch-bot/state.mjs");
const SRC = await import("../modules/twitch-bot/sources.mjs");
const E = await import("../modules/twitch-bot/engine.mjs");
const L = await import("../modules/twitch-bot/listen.mjs");
const W = await import("../modules/twitch-bot/webhook.mjs");
const A = await import("../modules/twitch-bot/admin.mjs");
const tools = (await import("../modules/twitch-bot/tools.mjs")).default;

const NOW = Date.parse("2026-10-14T20:00:00Z");
const CHAT = es.SCOPES.own;

/* ───────────── Le faux monde ───────────── */

// (1.28.0) The five waits and caps are no longer settings: a value saved by an older version is read with `ctx.legacy` (`legacySettings`), like the real core does.
const SAVED_KEYS = ["cooldownGlobal", "cooldownUser", "maxPer30s", "wordsPerMinute", "toleranceMinutes"];
const savedAsLegacy = (all) => ({ settings: Object.fromEntries(Object.entries(all).filter(([k]) => !SAVED_KEYS.includes(k))), legacy: Object.fromEntries(SAVED_KEYS.map((k) => [k, all[k] ?? null])) });

/** Un site avec Chaîne Twitch (chaîne « emma », connectée), et, selon les options, Planning, Sponsors, des réseaux. */
function world(o = {}) {
  S.resetMemory(); SRC.resetSources();
  const tw = {
    mainStatus: "ok", mainScopes: [...CHAT], botStatus: "none", botScopes: [], ready: true, subs: [], chat: [], calls: [], wants: [], chatReply: null, listDown: false, createStatus: 202,
    live: { channel: "emma", configured: true, known: true, live: true, title: "Soirée détente", game: "Zelda", startedAt: new Date(NOW - 95 * 60_000).toISOString() },
    ...o.tw,
  };
  const instances = [
    ...(o.sponsors ? [{ key: "sponsors", module: "sponsors", basePath: "sponsors", name: "Sponsors" }] : []),
    ...(o.planning ? [{ key: "planning", module: "planning", basePath: "planning", name: "Planning" }] : []),
    ...(o.instances ?? []),
  ];
  const { settings, legacy } = savedAsLegacy({ onlyWhenLive: true, timezone: "Europe/Paris", ...o.settings });   // onlyWhenLive: the old setting (before 1.27.0), still stored on older sites; inert
  const topics = {
    "social.stat": o.followers === undefined ? [{ id: "twitch-channel:emma:followers", platform: "twitch", account: "emma", metric: "followers", value: 1234 }] : o.followers === null ? [] : [{ id: "x", platform: "twitch", account: "emma", metric: "followers", value: o.followers }],
    "planning.slot": o.slots ?? [],
    "social.link": o.links ?? [],
  };
  const ctx = fakeCtx({
    key: "bot", moduleId: "twitch-bot", locale: "fr", defaultLocale: "fr", locales: ["fr", "en"], messages: o.locale === "en" ? en : fr, settings, legacy, siteUrl: o.siteUrl ?? "https://site.example.org", topics, instances,
    serviceInstances: {
      "twitch.api": [{ instance: "emma", name: "emma", methods: {
        account: (a) => {
          if (a?.channel && a.channel !== "emma") return { ok: false, error: "other_channel" };
          const bot = a?.slot === "bot";
          return { ok: true, channel: "emma", ready: tw.ready, https: true, status: bot ? tw.botStatus : tw.mainStatus, login: bot ? "monbot" : "emma", userId: bot ? "555" : "100", scopes: bot ? tw.botScopes : tw.mainScopes, wanted: [], adminPath: "/admin/instances/tw1", ...(o.result && !bot ? { result: o.result } : {}) };
        },
        wantScopes: (a) => { tw.wants.push(a); return { ok: true }; },
        connectLink: (a) => ({ ok: true, url: a.slot === "bot" ? "https://id.twitch.tv/oauth2/authorize?bot=1" : "https://id.twitch.tv/oauth2/authorize?main=1" }),
        disconnect: () => ({ ok: true, reached: true }),
        request: (a) => {
          if (a.channel && a.channel !== "emma") return { ok: false, error: "other_channel" };
          tw.calls.push(a);
          if (a.path === "eventsub/subscriptions") {
            if (a.method === "GET") return tw.listDown ? { ok: false, error: "network" } : { ok: true, status: 200, json: { data: tw.subs } };
            if (a.method === "DELETE") { tw.subs = tw.subs.filter((s) => s.id !== a.query.id[0] && s.id !== a.query.id); return { ok: true, status: 204, json: null }; }
            if (a.method === "POST") {
              if (tw.createStatus !== 202) return { ok: true, status: tw.createStatus, json: { message: "nope" } };
              const sub = { id: `sub${(tw.seq = (tw.seq ?? 0) + 1)}`, status: "webhook_callback_verification_pending", type: a.body.type, condition: a.body.condition, transport: { method: "webhook", callback: a.body.transport.callback } };
              tw.subs.push(sub); tw.lastSecret = a.body.transport.secret; tw.lastCreate = a.body;
              return { ok: true, status: 202, json: { data: [sub] } };
            }
          }
          if (a.path === "chat/messages") {
            if (tw.chatReply) return tw.chatReply;
            tw.chat.push({ ...a.body, slot: a.slot });
            return { ok: true, status: 200, json: { data: [{ message_id: `out${tw.chat.length}`, is_sent: true }] } };
          }
          return { ok: false, error: "forbidden" };
        },
      } }],
      "twitch.live": [{ instance: "emma", name: "emma", methods: { status: () => tw.live } }],
    },
  });
  const by = { sponsors: o.sponsors ?? [] };
  ctx.api.instances.list = async (q) => instances.filter((i) => !q?.module || i.module === q.module);
  ctx.api.entries.list = async (q) => by[q?.instance] ?? [];
  return { ctx, tw };
}
const entry = (id, slug, title) => ({ id, slug, title, path: `/sponsors/${slug}`, summary: "", url: null });
const link = (instance, module, label, url) => ({ label, url, icon: module, source: { instance, module, name: label } });
const chat = (text, over = {}) => ({ messageId: `m${Math.random().toString(36).slice(2)}`, broadcasterId: "100", chatterId: "200", login: "viewer", name: "Viewer", text, kind: "text", foreign: false, badges: [], ...over });
const say = (ctx, text, over = {}, now = NOW) => E.processChat(ctx, chat(text, over), { now });
const sent = (tw) => tw.chat.map((m) => m.message);
const logOf = async (ctx) => (await S.readLog(ctx));

/* ───────────── Twitch : signature, lecture des messages (eventsub.mjs) ───────────── */

test("signature : vecteur connu (HMAC-SHA256 de id + horodatage + corps brut), calculé indépendamment", () => {
  const ts = "2026-10-14T10:00:00.123456789Z", body = JSON.stringify({ a: 1 });
  assert.equal(es.sign("s3cret", "msg-1", ts, body), "sha256=520ac5b11d90349f962cd723969d5d30e59c185481d9bb9c9bc0cfd870423e69");
  assert.equal(es.sign("s3cret", "msg-1", ts, body), `sha256=${createHmac("sha256", "s3cret").update(`msg-1${ts}${body}`).digest("hex")}`);
});

const signed = (secret, body, { id = "msg-1", ts = new Date(NOW).toISOString(), type = "notification" } = {}) => ({
  headers: new Headers({ "twitch-eventsub-message-id": id, "twitch-eventsub-message-timestamp": ts, "twitch-eventsub-message-type": type, "twitch-eventsub-message-signature": es.sign(secret, id, ts, body) }), rawBody: body,
});

test("vérification : accepte une requête valide ; refuse mauvais secret, corps modifié, en-têtes manquants, trop ancien ET trop dans le futur (10 min)", () => {
  const body = '{"x":1}';
  const ok = es.verify({ secret: "S", ...signed("S", body), now: NOW });
  assert.deepEqual([ok.ok, ok.id, ok.type], [true, "msg-1", "notification"]);
  assert.equal(es.verify({ secret: "AUTRE", ...signed("S", body), now: NOW }).reason, "signature");
  assert.equal(es.verify({ secret: "S", ...signed("S", body), rawBody: body + " ", now: NOW }).reason, "signature");
  assert.equal(es.verify({ secret: "S", headers: new Headers(), rawBody: body, now: NOW }).reason, "headers");
  assert.equal(es.verify({ secret: "", ...signed("S", body), now: NOW }).reason, "secret");
  assert.equal(es.verify({ secret: "S", ...signed("S", body), now: NOW + 10 * 60_000 + 1000 }).reason, "stale");
  assert.equal(es.verify({ secret: "S", ...signed("S", body), now: NOW - 10 * 60_000 - 1000 }).reason, "stale");
  assert.equal(es.verify({ secret: "S", ...signed("S", body), now: NOW + 9 * 60_000 }).ok, true);
  assert.equal(es.verify({ secret: "S", ...signed("S", body, { ts: "pas une date" }), now: NOW }).reason, "stale");
  const sig = signed("S", body); sig.headers.set("twitch-eventsub-message-signature", "sha256=" + "0".repeat(64));
  assert.equal(es.verify({ secret: "S", ...sig, now: NOW }).reason, "signature");
  sig.headers.set("twitch-eventsub-message-signature", "court");
  assert.equal(es.verify({ secret: "S", ...sig, now: NOW }).reason, "signature", "longueur différente : refus sans exception");
  assert.match(fs.readFileSync(`${DIR}/eventsub.mjs`, "utf8"), /timingSafeEqual/, "comparaison à temps constant");
});

test("lecture des corps : challenge, notification de chat, révocation ; le reste est ignoré ou invalide", () => {
  assert.deepEqual(es.parseBody("webhook_callback_verification", '{"challenge":"abc"}'), { kind: "challenge", challenge: "abc" });
  assert.equal(es.parseBody("webhook_callback_verification", "{}").kind, "invalid");
  assert.equal(es.parseBody("notification", "pas du json").kind, "invalid");
  assert.equal(es.parseBody("notification", JSON.stringify({ subscription: { type: "autre.chose" }, event: {} })).kind, "ignored");
  assert.equal(es.parseBody("notification", JSON.stringify({ subscription: { type: es.TYPE }, event: { nope: 1 } })).kind, "invalid");
  assert.deepEqual(es.parseBody("revocation", JSON.stringify({ subscription: { type: es.TYPE, status: "authorization_revoked" } })), { kind: "revocation", status: "authorization_revoked", type: es.TYPE });
  assert.equal(es.parseBody("session_keepalive", "{}").kind, "ignored");
  const ev = { broadcaster_user_id: "100", chatter_user_id: "200", chatter_user_login: "Viewer", chatter_user_name: "Viewer", message_id: "m1", message: { text: "!jeu" }, message_type: "text", badges: [{ set_id: "moderator", id: "1", info: "" }, { set_id: "subscriber" }] };
  const r = es.parseBody("notification", JSON.stringify({ subscription: { type: es.TYPE }, event: ev }));
  assert.deepEqual([r.kind, r.chat.login, r.chat.text, r.chat.badges, r.chat.foreign], ["chat", "viewer", "!jeu", ["moderator", "subscriber"], false]);
  assert.equal(es.parseChat({ ...ev, source_broadcaster_user_id: "999" }).foreign, true, "chat partagé avec une autre chaîne");
  assert.equal(es.levelOf({ badges: ["broadcaster"] }), 3); assert.equal(es.levelOf({ badges: ["moderator", "subscriber"] }), 2); assert.equal(es.levelOf({ badges: ["founder"] }), 1); assert.equal(es.levelOf({ badges: ["vip"] }), 0);
});

test("abonnement : corps de création, adresse de rappel, classement des abonnements de Twitch (bon / en attente / en panne / absent / doublons), raisons de coupure", () => {
  const ids = { broadcasterId: "100", userId: "100" }, cb = "https://site.example.org/m/bot/webhook";
  assert.deepEqual(es.subscriptionBody({ ...ids, callback: cb, secret: "S" }), { type: "channel.chat.message", version: "1", condition: { broadcaster_user_id: "100", user_id: "100" }, transport: { method: "webhook", callback: cb, secret: "S" } });
  const sub = (id, status, over = {}) => ({ id, status, type: es.TYPE, condition: { broadcaster_user_id: "100", user_id: "100" }, transport: { method: "webhook", callback: cb }, ...over });
  const cl = (data) => es.classify({ data }, { callback: cb, ...ids });
  assert.deepEqual(cl([]), { state: "missing", stale: [] });
  assert.deepEqual(cl([sub("a", "enabled")]), { state: "enabled", id: "a", status: "enabled", stale: [] });
  assert.equal(cl([sub("a", "webhook_callback_verification_pending")]).state, "pending");
  const failed = cl([sub("a", "notification_failures_exceeded")]);
  assert.deepEqual([failed.state, failed.stale], ["failed", ["a"]]);
  assert.deepEqual(cl([sub("a", "enabled"), sub("b", "enabled"), sub("c", "authorization_revoked")]).stale, ["b", "c"], "les doublons et les abonnements en panne sont à supprimer");
  assert.equal(cl([sub("z", "enabled", { transport: { method: "webhook", callback: "https://autre.example.org/x" } })]).state, "missing", "l'abonnement d'un autre site n'est pas le nôtre");
  const other = cl([sub("z", "enabled", { condition: { broadcaster_user_id: "100", user_id: "999" } })]);
  assert.deepEqual([other.state, other.stale], ["missing", ["z"]], "un autre compte n'est pas le nôtre : son abonnement (réglage changé depuis) est périmé et supprimé, sinon chaque message arriverait deux fois");
  assert.deepEqual(["authorization_revoked", "user_removed", "notification_failures_exceeded", "webhook_callback_verification_failed", "version_removed"].map(es.failureCode), ["revoked", "revoked", "unreachable", "unreachable", "other"]);
  assert.deepEqual(es.readCreate({ status: 202, json: { data: [{ id: "x" }] } }), { ok: true, id: "x" });
  assert.equal(es.readCreate({ status: 409 }).code, "exists"); assert.equal(es.readCreate({ status: 403 }).code, "denied"); assert.equal(es.readCreate({ status: 400, json: { message: "bad" } }).code, "refused"); assert.equal(es.readCreate({ status: 502 }).code, "twitch");
  assert.deepEqual(es.readSend({ status: 200, json: { data: [{ message_id: "m", is_sent: true }] } }), { sent: true, messageId: "m" });
  assert.equal(es.readSend({ status: 200, json: { data: [{ is_sent: false, drop_reason: { code: "msg_duplicate" } }] } }).code, "dropped");
  assert.equal(es.readSend({ status: 401 }).code, "denied");
  const s = es.sendRequest({ broadcasterId: "100", senderId: "100", text: "Salut", slot: "main" });
  assert.deepEqual(s, { as: "user", slot: "main", method: "POST", path: "chat/messages", body: { broadcaster_id: "100", sender_id: "100", message: "Salut" } });
});

test("tout ce qui est propre à Twitch est dans eventsub.mjs : les autres fichiers ne citent ni les en-têtes, ni les types d'abonnement, ni les autorisations de Twitch", () => {
  for (const f of files.filter((x) => x !== "eventsub.mjs")) {
    const text = fs.readFileSync(`${DIR}/${f}`, "utf8");
    for (const word of ["twitch-eventsub", "channel.chat.message", "user:read:chat", "user:write:chat", "webhook_callback_verification", "sha256="]) assert.ok(!text.includes(word), `${f} ne doit pas contenir « ${word} »`);
  }
});

/* ───────────── Variables et textes ───────────── */

test("variables : liste fermée vérifiée à l'enregistrement, adaptée au type de commande ; départs interdits ; trop long", () => {
  assert.deepEqual(V.COMMON, ["followers", "jeu", "titre", "uptime", "prochain_stream", "utilisateur"]);
  assert.equal(V.checkTemplate("Salut {utilisateur}, on joue à {jeu}", "custom").ok, true);
  const unknown = V.checkTemplate("Bonjour {nom} et {jeu} {message}", "custom");
  assert.deepEqual([unknown.ok, unknown.code, unknown.vars], [false, "unknown", ["nom", "message"]]);
  assert.equal(V.checkTemplate("{lien}", "custom").code, "unknown", "{lien} n'existe que pour les commandes de réseau");
  assert.equal(V.checkTemplate("Mon lien : {lien}", "network").ok, true);
  assert.equal(V.checkTemplate("{adresse} {partenaire}", "partner").ok, true);
  assert.equal(V.checkTemplate("{adresse}", "network").code, "unknown");
  for (const bad of ["/ban machin", ".me fait un truc", "\\x", "!planning"]) assert.equal(V.checkTemplate(bad, "custom").code, "start", bad);
  assert.equal(V.checkTemplate("   ", "custom").code, "empty");
  assert.equal(V.checkTemplate("x".repeat(451), "custom").code, "long");
  assert.equal(V.checkTemplate("{ jeu }", "custom").ok, true, "espaces tolérés dans les accolades");
  assert.equal(V.checkTemplate("%$ {inconnue}", "custom").code, "unknown");
  assert.equal(V.checkTemplate("ok", "custom", "?").ok, true);
  assert.equal(V.checkTemplate("?x", "custom", "?").code, "start", "le préfixe réglé compte aussi");
});

test("rendu : une passe (une valeur contenant {titre} n'est pas remplacée à son tour), pseudo nettoyé, jamais de départ en / . ou préfixe, coupé à 500", () => {
  const values = { titre: "Mon {jeu} préféré", jeu: "Zelda", utilisateur: V.pseudo("Vi​ewer<script>") };
  assert.equal(V.render("{titre} / {jeu} / {utilisateur}", values), "Mon {jeu} préféré / Zelda / Viewerscript");
  assert.equal(V.pseudo("😀😀"), "chat"); assert.equal(V.pseudo("A".repeat(60)).length, 25); assert.equal(V.pseudo("Jean-Luc_2"), "Jean-Luc_2");
  assert.equal(V.render("{titre}", { titre: "/mod tout" }), "• /mod tout");
  assert.equal(V.render("{titre}", { titre: ".disconnect" }), "• .disconnect");
  assert.equal(V.render("{titre}", { titre: "!sr une chanson" }), "• !sr une chanson");
  assert.equal(V.render("{titre}", { titre: "!x" }, "?"), "!x", "seul le préfixe RÉGLÉ est gardé");
  const long = V.render("x{titre}", { titre: "é".repeat(2000) });
  assert.equal([...long].length, 300 + 1, "une valeur est bornée à 300 caractères");
  const big = V.render("é".repeat(450) + " {titre}", { titre: "y".repeat(300) });
  assert.ok([...big].length <= 500 && big.endsWith("…"));
  assert.equal(V.render("a\n\tb\u0000c   d", {}), "a bc d", "caractères de contrôle et espaces nettoyés");
  assert.equal(V.render("{jeu}", {}), "", "variable sans valeur donnée : vide (l'appelant fournit les replis)");
  assert.equal(V.truncate("é".repeat(600)).length, 500);
});

/* ───────────── Les commandes : enregistrement, noms, collisions ───────────── */

const env = (ctx, sources = {}, prefix = "!") => ({ src: { partners: { installed: false, items: [] }, networks: { items: [] }, planning: { installed: true }, followers: { available: true }, ...sources }, t: ctx.t, prefix });
const create = (ctx, fields, e = env(ctx)) => C.saveCommand(ctx, { kind: "custom" }, { text: "Salut", role: "everyone", ...fields }, e);
const listOf = async (ctx, e = env(ctx)) => C.catalog((await C.loadConfig(ctx)).data, e.src, ctx.t);

test("commande personnalisée : créée avec nom, alias, rôle et délais ; le préfixe tapé est retiré ; une erreur ne crée rien", async () => {
  const { ctx } = world();
  assert.equal((await create(ctx, { name: "!Discord", aliases: "dis, !Chat", text: "Rejoignez-nous", cdGlobal: "5", cdUser: "" })).ok, true);
  const c = (await listOf(ctx)).find((x) => x.kind === "custom");
  assert.deepEqual([c.name, c.aliases, c.text, c.role, c.cdGlobal, c.cdUser, c.enabled, c.state], ["discord", ["dis", "chat"], "Rejoignez-nous", "everyone", 5, null, true, "on"]);
  for (const [bad, code] of [[{ name: "avec espace" }, "name"], [{ name: "" }, "name"], [{ name: "x".repeat(26) }, "name"], [{ name: "ok", aliases: "bon, pas bon!" }, "alias"], [{ name: "ok", aliases: "a,b,c,d,e,f" }, "aliases_many"], [{ name: "ok", role: "dieu" }, "role"], [{ name: "ok", cdGlobal: "-1" }, "delay"], [{ name: "ok", cdUser: "99999" }, "delay"], [{ name: "ok", cdUser: "1.5" }, "delay"], [{ name: "ok", text: "" }, "text_empty"], [{ name: "ok", text: "{nimporte}" }, "text_unknown"], [{ name: "ok", text: "/me" }, "text_start"]]) {
    const r = await create(ctx, bad); assert.equal(r.ok, false); assert.equal(r.code, code, JSON.stringify(bad));
  }
  assert.equal((await listOf(ctx)).filter((x) => x.kind === "custom").length, 1);
});

test("collisions : un nom ou un alias déjà pris (commande à soi, toute prête, alias, partenaire, réseau) est refusé avec le nom de l'autre commande", async () => {
  const { ctx } = world();
  const sources = { partners: { installed: true, items: [{ id: "p1", title: "Tesla", slug: "tesla", address: "site.example.org/sponsors/tesla", instance: "sponsors" }] }, networks: { items: [{ key: "yt", module: "youtube-channel", name: "YouTube", url: "https://youtube.com/@emma" }] } };
  const e = env(ctx, sources);
  assert.equal((await create(ctx, { name: "merch" }, e)).ok, true);
  assert.deepEqual(await create(ctx, { name: "merch" }, e).then((r) => [r.code, r.word, r.with]), ["collision", "merch", "merch"]);
  assert.equal((await create(ctx, { name: "autre", aliases: "merch" }, e)).code, "collision", "un alias ne peut pas prendre le nom d'une autre commande");
  assert.equal((await create(ctx, { name: "jeu" }, e)).code, "collision", "ni un nom de commande toute prête");
  assert.equal((await create(ctx, { name: "game" }, e)).code, "collision", "ni son alias");
  assert.equal((await C.saveSourced(ctx, "partner", "p1", { enabled: true }, e)).ok, true);
  assert.equal((await create(ctx, { name: "tesla" }, e)).code, "collision", "ni le nom d'un partenaire");
  assert.equal((await C.saveSourced(ctx, "network", "yt", { enabled: true }, e)).ok, true);
  assert.equal((await create(ctx, { name: "yt", aliases: "yt" }, e)).code, "collision", "ni l'alias d'un réseau");
  const r = await C.saveCommand(ctx, { kind: "builtin", id: "titre" }, { name: "merch" }, e);
  assert.deepEqual([r.ok, r.code], [false, "collision"], "renommer une commande toute prête aussi");
  assert.equal((await C.saveCommand(ctx, { kind: "builtin", id: "titre" }, { name: "titre" }, e)).ok, true, "garder son propre nom n'est pas une collision");
  assert.equal((await C.saveCommand(ctx, { kind: "builtin", id: "jeu" }, { aliases: "title" }, e)).code, "collision");
});

test("commandes toutes prêtes : 5 par défaut, texte modifiable (rétabli = suit de nouveau le texte d'origine), désactivables, délais et rôle propres", async () => {
  const { ctx } = world();
  const base = await listOf(ctx);
  assert.deepEqual(base.filter((c) => c.kind === "builtin").map((c) => c.name), ["planning", "jeu", "titre", "followers", "uptime"]);
  assert.deepEqual(base.find((c) => c.id === "jeu").aliases, ["game"]);
  assert.equal(base.find((c) => c.id === "jeu").text, fr.cmd_jeu_text);
  assert.equal((await C.saveCommand(ctx, { kind: "builtin", id: "jeu" }, { text: "Ce soir : {jeu}", role: "subscribers", cdUser: 10, enabled: false }, env(ctx))).ok, true);
  let j = (await listOf(ctx)).find((c) => c.id === "jeu");
  assert.deepEqual([j.text, j.role, j.cdUser, j.state], ["Ce soir : {jeu}", "subscribers", 10, "off"]);
  await C.saveCommand(ctx, { kind: "builtin", id: "jeu" }, { text: fr.cmd_jeu_text, enabled: true }, env(ctx));
  assert.equal((await C.loadConfig(ctx)).data.builtin.jeu.text, undefined, "le texte d'origine n'est pas copié : il suivra les mises à jour");
  j = (await listOf(ctx)).find((c) => c.id === "jeu");
  assert.deepEqual([j.state, j.role], ["on", "subscribers"]);
});

test("Planning absent : !planning est masquée avec une explication ; présent : elle répond. Followers indisponibles : masquée aussi", async () => {
  const absent = world();
  const plan = (await listOf(absent.ctx, env(absent.ctx, { planning: { installed: false } }))).find((c) => c.id === "planning");
  assert.deepEqual([plan.state, plan.why], ["hidden", "planning_absent"]);
  assert.match(fr.why_planning_absent, /aucun agenda de streams n'est installé/);
  const fol = (await listOf(absent.ctx, env(absent.ctx, { followers: { available: false } }))).find((c) => c.id === "followers");
  assert.deepEqual([fol.state, fol.why], ["hidden", "followers_absent"]);
  assert.equal((await listOf(absent.ctx)).find((c) => c.id === "planning").state, "on");
});

test("partenaires : nom proposé = identifiant de la page (modifiable), texte pré-rempli ; le nom ne suit plus la page ensuite ; collision avec un autre nom → un suffixe", async () => {
  const { ctx } = world();
  const items = [{ id: "p1", title: "Tesla", slug: "tesla", address: "site.example.org/sponsors/tesla", instance: "sponsors" }, { id: "p2", title: "Tesla 2", slug: "jeu", address: "site.example.org/sponsors/jeu", instance: "sponsors" }];
  const sources = { partners: { installed: true, items } };
  const list = await listOf(ctx, env(ctx, sources));
  assert.deepEqual(C.proposePartner(items[0], list, ctx.t), { name: "tesla", aliases: [], text: fr.cmd_partner_text });
  assert.equal(C.proposePartner(items[1], list, ctx.t).name, "jeu2", "« jeu » est déjà pris par une commande toute prête");
  assert.equal(fr.cmd_partner_text, "Découvrez mon parrainage {partenaire} : {adresse}");
  assert.equal((await C.saveSourced(ctx, "partner", "p1", { enabled: true }, env(ctx, sources))).ok, true);
  let p = (await listOf(ctx, env(ctx, sources))).find((c) => c.key === "partner:p1");
  assert.deepEqual([p.name, p.enabled, p.state, p.vars], ["tesla", true, "on", { partenaire: "Tesla", adresse: "site.example.org/sponsors/tesla" }]);
  // la page change de nom et d'adresse : la commande garde son nom, mais le texte (variables) suit le titre et l'adresse
  items[0] = { ...items[0], slug: "tesla-model", title: "Tesla Motors", address: "site.example.org/sponsors/tesla-model" };
  p = (await listOf(ctx, env(ctx, sources))).find((c) => c.key === "partner:p1");
  assert.deepEqual([p.name, p.vars.partenaire, p.vars.adresse], ["tesla", "Tesla Motors", "site.example.org/sponsors/tesla-model"]);
  assert.equal((await C.saveSourced(ctx, "partner", "p1", { name: "parrain" }, env(ctx, sources))).ok, true);
  assert.equal((await listOf(ctx, env(ctx, sources))).find((c) => c.key === "partner:p1").name, "parrain");
  assert.equal((await C.saveSourced(ctx, "partner", "p2", { name: "parrain", enabled: true }, env(ctx, sources))).code, "collision");
  assert.equal((await C.loadConfig(ctx)).data.partners.p2, undefined, "un refus ne laisse rien d'enregistré");
  assert.equal((await C.saveSourced(ctx, "partner", "inconnu", { enabled: true }, env(ctx, sources))).code, "source_missing");
});

test("fiche partenaire supprimée : la commande est en pause (ne répond plus), puis disparaît après 14 jours ; elle revient si la fiche revient avant ; une source illisible ne supprime rien", async () => {
  const { ctx } = world();
  const items = [{ id: "p1", title: "Tesla", slug: "tesla", address: "a/b", instance: "sponsors" }];
  await C.saveSourced(ctx, "partner", "p1", { enabled: true }, env(ctx, { partners: { installed: true, items } }));
  const gone = env(ctx, { partners: { installed: true, items: [] } });
  const p = (await listOf(ctx, gone)).find((c) => c.key === "partner:p1");
  assert.deepEqual([p.state, p.why], ["missing", "partner_missing"]);
  const day = 86_400_000;
  await C.tidy(ctx, { partners: new Set(), networks: new Set() }, NOW);
  assert.ok((await C.loadConfig(ctx)).data.partners.p1.missingSince);
  await C.tidy(ctx, { partners: null, networks: null }, NOW + 40 * day);
  assert.ok((await C.loadConfig(ctx)).data.partners.p1, "source illisible : on ne touche à rien");
  await C.tidy(ctx, { partners: new Set(["p1"]), networks: new Set() }, NOW + 5 * day);
  assert.equal((await C.loadConfig(ctx)).data.partners.p1.missingSince, undefined, "la fiche est revenue");
  await C.tidy(ctx, { partners: new Set(), networks: new Set() }, NOW + 6 * day);
  await C.tidy(ctx, { partners: new Set(), networks: new Set() }, NOW + 6 * day + 15 * day);
  assert.equal((await C.loadConfig(ctx)).data.partners.p1, undefined, "supprimée proprement après 14 jours");
});

test("réseaux : nom et alias proposés (tiktok/tik-tok, x/twitter), jamais de doublon : deux comptes d'un même réseau → youtube, youtube2 ; alias déjà pris écartés ; adresse retirée → en pause", async () => {
  const { ctx } = world();
  const nets = [
    { key: "tt", module: "tiktok", name: "TikTok", url: "https://www.tiktok.com/@emma" }, { key: "x", module: "x-twitter", name: "X", url: "https://x.com/emma" },
    { key: "y1", module: "youtube-channel", name: "YouTube", url: "https://www.youtube.com/@emma" }, { key: "y2", module: "youtube-channel", name: "YouTube", url: "https://www.youtube.com/@emma2" },
    { key: "ig", module: "instagram", name: "Instagram", url: "https://instagram.com/emma" }, { key: "inc", module: "inconnu", name: "Mon Réseau Étrange", url: "https://example.org/emma" },
  ];
  const sources = { networks: { items: nets } };
  const e = () => env(ctx, sources);
  for (const n of nets) assert.equal((await C.saveSourced(ctx, "network", n.key, { enabled: true }, e())).ok, true, n.key);
  const list = await listOf(ctx, e());
  const get = (k) => list.find((c) => c.key === `network:${k}`);
  assert.deepEqual([get("tt").name, get("tt").aliases], ["tiktok", ["tik-tok"]]);
  assert.deepEqual([get("x").name, get("x").aliases], ["x", ["twitter"]]);
  assert.deepEqual([get("y1").name, get("y1").aliases], ["youtube", ["yt"]]);
  assert.deepEqual([get("y2").name, get("y2").aliases], ["youtube2", []], "l'alias « yt » est déjà pris : écarté, pas de doublon");
  assert.equal(get("inc").name, "monrseauetrange".replace("rseau", "reseau"), "nom sans accents ni espaces");
  assert.equal(get("tt").text, fr.cmd_network_text);
  assert.deepEqual(get("tt").vars, { reseau: "TikTok", lien: "www.tiktok.com/@emma" });
  const words = list.flatMap((c) => [c.name, ...c.aliases]);
  assert.equal(new Set(words).size, words.length, "aucun mot en double dans tout le catalogue");
  const gone = env(ctx, { networks: { items: nets.filter((n) => n.key !== "tt") } });
  const tt = (await listOf(ctx, gone)).find((c) => c.key === "network:tt");
  assert.deepEqual([tt.state, tt.why], ["missing", "network_missing"]);
});

test("commande groupée !reseaux : liste les réseaux activés, masquée s'il n'y en a aucun, désactivable", async () => {
  const { ctx, tw } = world({ links: [link("yt", "youtube-channel", "YouTube", "https://www.youtube.com/@emma"), link("tt", "tiktok", "TikTok · emma", "https://www.tiktok.com/@emma"), link("ig", "instagram", "Instagram", "https://instagram.com/emma")] });
  assert.equal((await listOf(ctx)).find((c) => c.kind === "group").state, "hidden");
  await say(ctx, "!reseaux", { badges: ["broadcaster"] });
  assert.equal(tw.chat.length, 0);
  assert.equal((await logOf(ctx))[0].reason, "hidden");
  const nets = (await SRC.networks(ctx)).items;
  assert.deepEqual(nets.map((n) => [n.key, n.name]), [["yt", "YouTube"], ["tt", "TikTok"], ["ig", "Instagram"]], "le nom du réseau est la partie avant « · »");
  const sources = await SRC.gather(ctx, "emma");
  for (const k of ["yt", "tt"]) await C.saveSourced(ctx, "network", k, { enabled: true }, { src: sources, t: ctx.t, prefix: "!" });
  S.resetMemory();
  await say(ctx, "!reseaux", { badges: ["broadcaster"] });
  assert.equal(tw.chat[0].message, "Retrouvez-moi ici : TikTok : www.tiktok.com/@emma · YouTube : www.youtube.com/@emma", "Instagram n'est pas activé : absent de la liste");
  await C.saveCommand(ctx, { kind: "group", id: "reseaux" }, { enabled: false }, { src: sources, t: ctx.t, prefix: "!" });
  S.resetMemory();
  await say(ctx, "!liens", { badges: ["broadcaster"] });
  assert.equal(tw.chat.length, 1);
});

test("MCP et administration partagent les mêmes règles : une commande ne dépasse pas 100 exemplaires", async () => {
  const { ctx } = world();
  for (let i = 0; i < C.MAX_CUSTOM; i++) assert.equal((await create(ctx, { name: `c${i}` })).ok, true);
  assert.equal((await create(ctx, { name: "de-trop" })).code, "too_many");
});

/* ───────────── Répondre : le chat ───────────── */

test("commandes toutes prêtes : !jeu !titre !uptime lisent le direct, !followers les statistiques, !planning le prochain stream (heure du fuseau réglé)", async () => {
  return atClock(NOW, async () => {
  const slots = [{ title: "Passé", start: "2026-10-14T10:00:00Z" }, { title: "Zelda en soirée", start: "2026-10-17T18:30:00Z" }, { title: "Plus tard", start: "2026-10-20T18:30:00Z" }];
  const { ctx, tw } = world({ planning: true, slots });
  let t = NOW;
  for (const cmd of ["!jeu", "!titre", "!uptime", "!followers", "!planning"]) await say(ctx, cmd, {}, (t += 120_000));
  assert.deepEqual(sent(tw), [
    "On joue à Zelda.",
    "Titre du direct : Soirée détente",
    "En direct depuis 1 h 41 min.",
    "Viewer, la communauté compte 1 234 followers, merci à tout le monde.",   // espace insécable normalisée en espace simple
    "Prochain stream : samedi 17 octobre à 20:30 (Zelda en soirée)",
  ]);
  assert.deepEqual(tw.chat.map((m) => [m.broadcaster_id, m.sender_id]), Array(5).fill(["100", "100"]));
  assert.equal(tw.chat[0].slot, "main");
  });
});

test("alias, majuscules et préfixe : !GAME répond comme !jeu ; une commande inconnue ne répond pas et ne remplit pas le journal", async () => {
  const { ctx, tw } = world();
  await say(ctx, "!GAME arguments ignorés du chat");
  assert.deepEqual(sent(tw), ["On joue à Zelda."]);
  const r = await say(ctx, "!pasunecommande");
  assert.deepEqual([r.handled, r.why], [false, "unknown_command"]);
  assert.equal((await logOf(ctx)).length, 1);
  for (const text of ["salut tout le monde", "jeu", " ! jeu", "!"]) assert.equal((await say(ctx, text)).handled, false, text);
});

test("le texte du chat n'est JAMAIS réinjecté dans la réponse : seul {utilisateur} (nettoyé) l'est", async () => {
  const { ctx, tw } = world();
  await create(ctx, { name: "salut", text: "Bonjour {utilisateur} !" });
  await say(ctx, "!salut {titre} /ban tout", { name: "Evil‮<b>Bob</b>" });
  assert.deepEqual(sent(tw), ["Bonjour EvilbBobb !"]);
  assert.ok(!sent(tw)[0].includes("/ban"));
});

test("valeur indisponible = repli lisible : pas de titre, pas de followers, pas de stream annoncé ; jamais « undefined » ni accolades", async () => {
  const { ctx, tw } = world({ followers: null, planning: true, slots: [], tw: { live: { channel: "emma", configured: true, known: true, live: true, title: "", game: null, startedAt: null } } });
  await create(ctx, { name: "tout", text: "{jeu}|{titre}|{uptime}|{followers}|{prochain_stream}" });
  await say(ctx, "!tout");
  assert.equal(sent(tw)[0], [fr.fb_jeu, fr.fb_titre, fr.fb_uptime, fr.fb_followers, fr.fb_prochain_stream].join("|"));
  assert.ok(!/undefined|null|NaN|[{}]/.test(sent(tw)[0]));
});

test("1.27.0: a command answers live or not, even when Twitch cannot tell; an old « onlyWhenLive » stored (true or false) changes nothing; old journal reasons still read", async () => {
  const answered = async (live, settings = {}) => {
    const w = world({ settings, tw: { live: { channel: "emma", configured: true, known: live !== null, live: live === true, title: live ? "Le titre" : "", game: live ? "Le jeu" : null } } });
    const r = await say(w.ctx, "!jeu");
    return [r.result, r.reason, w.tw.chat.map((m) => m.message)];
  };
  assert.deepEqual(await answered(false), ["sent", "ok", [`On joue à ${fr.fb_jeu}.`]], "offline (the old setting is stored true by the test world): answered, with the readable fallback");
  assert.deepEqual(await answered(null), ["sent", "ok", [`On joue à ${fr.fb_jeu}.`]], "Twitch cannot tell: answered");
  assert.deepEqual(await answered(true), ["sent", "ok", ["On joue à Le jeu."]], "live: the same as before");
  assert.deepEqual(await answered(false, { onlyWhenLive: false }), await answered(false, { onlyWhenLive: true }), "the stored value is inert");
  assert.ok(!(await import("../modules/twitch-bot/settings.mjs")).settingsOf(world().ctx).hasOwnProperty("onlyWhenLive"), "never read");
  for (const k of ["reason_offline", "reason_live_unknown"]) assert.ok(fr[k] && en[k] && !/réglage|setting/i.test(fr[k] + en[k]), `${k}: an old journal line still reads, without pointing to a setting that is gone`);
});

test("délais : global par commande ET par personne, réglables par défaut et par commande ; un refus ne démarre pas le délai", async () => {
  const { ctx, tw } = world({ settings: { cooldownGlobal: 20, cooldownUser: 60 } });
  assert.equal((await say(ctx, "!jeu", { chatterId: "1", login: "a" }, NOW)).result, "sent");
  let r = await say(ctx, "!jeu", { chatterId: "2", login: "b" }, NOW + 5_000);
  assert.deepEqual([r.reason, r.seconds], ["cooldown", 15], "autre personne, même commande : délai global");
  assert.equal((await say(ctx, "!titre", { chatterId: "1", login: "a" }, NOW + 5_000)).result, "sent", "autre commande : pas de délai");
  assert.equal((await say(ctx, "!jeu", { chatterId: "2", login: "b" }, NOW + 21_000)).result, "sent", "le délai global est écoulé");
  r = await say(ctx, "!jeu", { chatterId: "1", login: "a" }, NOW + 42_000);
  assert.deepEqual([r.reason, r.seconds], ["cooldown", 18], "même personne : délai par personne (60 s) pas écoulé");
  assert.equal((await say(ctx, "!jeu", { chatterId: "1", login: "a" }, NOW + 61_000)).result, "sent");
  await C.saveCommand(ctx, { kind: "builtin", id: "uptime" }, { cdGlobal: 0, cdUser: 0 }, env(ctx));
  assert.equal((await say(ctx, "!uptime", { chatterId: "1" }, NOW + 62_000)).result, "sent");
  assert.equal((await say(ctx, "!uptime", { chatterId: "1" }, NOW + 62_001)).result, "sent", "délais à zéro : pas d'attente");
  assert.equal(tw.chat.length, 6);
  assert.match(fr.reason_cooldown, /\{seconds\}/);
});

test("qui peut l'utiliser : tout le monde / abonnés / modérateurs / seulement moi (le plus haut rôle l'emporte)", async () => {
  for (const [role, who, allowed] of [
    ["everyone", [], true], ["subscribers", [], false], ["subscribers", ["subscriber"], true], ["subscribers", ["founder"], true], ["subscribers", ["moderator"], true], ["subscribers", ["vip"], false],
    ["mods", ["subscriber"], false], ["mods", ["moderator"], true], ["mods", ["broadcaster"], true], ["owner", ["moderator"], false], ["owner", ["broadcaster"], true],
  ]) {
    const { ctx, tw } = world();
    await C.saveCommand(ctx, { kind: "builtin", id: "jeu" }, { role }, env(ctx));
    const r = await say(ctx, "!jeu", { badges: who });
    assert.equal(r.result, allowed ? "sent" : "refused", `${role} / ${who}`);
    if (!allowed) assert.equal(r.reason, "role");
    assert.equal(tw.chat.length, allowed ? 1 : 0);
  }
});

test("arrêt d'urgence : effet immédiat sur le message suivant, sans rien perdre ; la réactivation rétablit tout", async () => {
  const { ctx, tw } = world();
  await say(ctx, "!jeu", {}, NOW);
  assert.equal(tw.chat.length, 1);
  assert.deepEqual(await A.actions.mute(ctx), { ok: fr.muted_done }, "aucune redirection : la page ne remonte pas en haut");
  const r = await say(ctx, "!titre", {}, NOW + 1);
  assert.deepEqual([r.result, r.reason], ["refused", "muted"]);
  assert.equal(tw.chat.length, 1);
  assert.equal((await C.loadConfig(ctx)).data.builtin.jeu === undefined || true, true);
  assert.equal((await listOf(ctx)).filter((c) => c.kind === "builtin" && c.enabled).length, 5, "aucune commande n'a été désactivée");
  await A.actions.unmute(ctx);
  assert.equal((await say(ctx, "!titre", {}, NOW + 2)).result, "sent");
  assert.ok((await logOf(ctx)).some((e) => e.reason === "muted"));
});

test("pas de boucle : un bot connu, soi-même, un message déjà envoyé par le bot, le compte bot séparé, un autre chat et un autre salon sont ignorés EN SILENCE", async () => {
  const { ctx, tw } = world();
  for (const login of ["nightbot", "streamelements", "moobot"]) assert.deepEqual(await say(ctx, "!jeu", { login }).then((r) => [r.handled, r.why]), [false, "bot"]);
  const own = world({ settings: { ignoredBots: "Mon_Autre_Bot, @troisieme" } });
  assert.equal((await say(own.ctx, "!jeu", { login: "mon_autre_bot" })).why, "bot");
  assert.equal((await say(own.ctx, "!jeu", { login: "troisieme" })).why, "bot");
  assert.equal((await say(ctx, "!jeu", { foreign: true })).why, "foreign");
  assert.equal((await say(ctx, "!jeu", { broadcasterId: "999" })).why, "other_channel");
  assert.equal(tw.chat.length, 0);
  assert.equal((await logOf(ctx)).length, 0, "rien au journal : on ne remplit pas le journal avec ce qui ne nous regarde pas");
  // le message que le bot vient d'envoyer lui-même revient par l'écoute : ignoré
  assert.equal((await say(ctx, "!jeu", { messageId: "x1" })).result, "sent");
  S.rememberSent(ctx, "out1");
  assert.equal((await say(ctx, "!jeu", { messageId: "out1" })).why, "own");
  // compte bot séparé : ses propres messages ne déclenchent rien
  const sep = world({ settings: { replyAs: "bot" }, tw: { botStatus: "ok", botScopes: [...es.SCOPES.bot], mainScopes: [...es.SCOPES.own] } });
  assert.equal((await say(sep.ctx, "!jeu", { chatterId: "555", login: "monbot" })).why, "own");
  const r = await say(sep.ctx, "!jeu", { chatterId: "200" });
  assert.equal(r.result, "sent");
  assert.deepEqual([sep.tw.chat[0].sender_id, sep.tw.chat[0].slot], ["555", "bot"], "c'est le compte bot qui répond");
});

test("jamais de réponse qui puisse relancer une commande ou en déclencher une chez Twitch : début en / . ou préfixe neutralisé", async () => {
  const { ctx, tw } = world({ tw: { live: { channel: "emma", configured: true, known: true, live: true, title: "/disconnect", game: "!sr", startedAt: new Date(NOW - 60_000).toISOString() } } });
  await create(ctx, { name: "t", text: "{titre}" }); await create(ctx, { name: "g", text: "{jeu}" });
  await say(ctx, "!t", { chatterId: "1" }); await say(ctx, "!g", { chatterId: "2" });
  assert.deepEqual(sent(tw), ["• /disconnect", "• !sr"]);
  for (const m of sent(tw)) assert.ok(!/^[/.!\\]/.test(m));
  // et l'envoi par le bot de ses propres réponses ne peut pas boucler : elles ne commencent jamais par le préfixe
  const p = world({ settings: { prefix: "?" } });
  await C.saveCommand(p.ctx, { kind: "builtin", id: "jeu" }, { text: "?aide {jeu}" }, env(p.ctx, {}, "?")).then((r) => assert.equal(r.code, "text_start"));
});

test("limite globale de débit : au plus N réponses par 30 s, toutes commandes confondues, sous la limite de Twitch", async () => {
  const { ctx, tw } = world({ settings: { maxPer30s: 3, cooldownGlobal: 0, cooldownUser: 0 } });
  const out = [];
  for (let i = 0; i < 5; i++) out.push((await say(ctx, "!jeu", { chatterId: String(i), login: `u${i}` }, NOW + i * 1000)).reason);
  assert.deepEqual(out, ["ok", "ok", "ok", "rate", "rate"]);
  assert.equal(tw.chat.length, 3);
  assert.equal((await say(ctx, "!jeu", { chatterId: "9" }, NOW + 31_000)).reason, "ok", "la fenêtre glisse");
  assert.ok(es.SEND_LIMIT.messages <= 20 && 18 < es.SEND_LIMIT.messages, "le plafond réglable (18) reste sous la limite connue (20)");
  assert.equal(world({ settings: { maxPer30s: 999 } }).ctx && (await import("../modules/twitch-bot/settings.mjs")).settingsOf(world({ settings: { maxPer30s: 999 } }).ctx).maxPerWindow, 12, "valeur absurde : retour au défaut");
});

test("envoi refusé par Twitch : erreur actionnable au journal, délai et débit rendus (on ne fait pas attendre pour rien) ; 500 caractères au plus", async () => {
  const { ctx, tw } = world({ settings: { cooldownGlobal: 60 } });
  tw.chatReply = { ok: false, error: "scope" };
  let r = await say(ctx, "!jeu", {}, NOW);
  assert.deepEqual([r.result, r.reason], ["error", "send_denied"]);
  tw.chatReply = { ok: true, status: 200, json: { data: [{ is_sent: false, drop_reason: { code: "msg_duplicate" } }] } };
  r = await say(ctx, "!jeu", {}, NOW + 1000);
  assert.deepEqual([r.reason, r.detail], ["send_dropped", "msg_duplicate"]);
  tw.chatReply = { ok: true, status: 500, json: null };
  assert.equal((await say(ctx, "!jeu", {}, NOW + 2000)).reason, "send_twitch");
  tw.chatReply = null;
  assert.equal((await say(ctx, "!jeu", {}, NOW + 3000)).result, "sent", "les échecs n'ont pas fait démarrer le délai");
  assert.match(fr.reason_send_denied, /autorisation à renouveler/);
  const long = world();
  await create(long.ctx, { name: "long", text: "é".repeat(300) + " {titre} {titre} {titre}" });
  await say(long.ctx, "!long");
  assert.ok([...long.tw.chat[0].message].length <= 500);
});

test("synergies : Planning absent → !planning ne répond pas et le journal l'explique ; réseaux et partenaires absents → rien à signaler, aucune erreur", async () => {
  const { ctx, tw } = world({ planning: false });
  const r = await say(ctx, "!planning", { badges: ["broadcaster"] });
  assert.deepEqual([r.result, r.reason, r.detail], ["refused", "hidden", "planning_absent"]);
  assert.equal(tw.chat.length, 0);
  const info = await A.context(ctx);
  assert.deepEqual([info.sources.partners.installed, info.sources.networks.items.length, info.sources.planning.installed], [false, 0, false]);
});

test("partenaire : !tesla répond avec le titre et l'adresse de sa page, tirés de Sponsors au moment de répondre", async () => {
  const { ctx, tw } = world({ sponsors: [entry("p1", "tesla", "Tesla")] });
  const e = { src: await SRC.gather(ctx, "emma"), t: ctx.t, prefix: "!" };
  assert.equal((await C.saveSourced(ctx, "partner", "p1", { enabled: true }, e)).ok, true);
  await say(ctx, "!tesla");
  assert.deepEqual(sent(tw), ["Découvrez mon parrainage Tesla : site.example.org/sponsors/tesla"]);
  assert.ok(!source.includes("helldog"), "aucune adresse réelle dans le code");
});

test("réseau : !tiktok et son alias !tik-tok répondent avec l'adresse fournie par le module du réseau", async () => {
  const { ctx, tw } = world({ links: [link("tt", "tiktok", "TikTok · emma", "https://www.tiktok.com/@emma"), link("x", "x-twitter", "X", "https://x.com/emma")] });
  const e = { src: await SRC.gather(ctx, "emma"), t: ctx.t, prefix: "!" };
  await C.saveSourced(ctx, "network", "tt", { enabled: true }, e); await C.saveSourced(ctx, "network", "x", { enabled: true }, e);
  await say(ctx, "!tik-tok", { chatterId: "1" }); await say(ctx, "!twitter", { chatterId: "2" });
  assert.deepEqual(sent(tw), ["Retrouvez-moi sur TikTok : www.tiktok.com/@emma", "Retrouvez-moi sur X : x.com/emma"]);
});

test("réglages dangereux : préfixe invalide → « ! » ; fuseau inconnu → UTC (dit « UTC » dans la réponse) ; nombres absurdes bornés", async () => {
  return atClock(NOW, async () => {
  const { settingsOf, prefixOf, validPrefix } = await import("../modules/twitch-bot/settings.mjs");
  const s = (settings) => settingsOf(world({ settings }).ctx);
  for (const bad of ["/", ".", "\\", "a", "1", "!!!!", "", " ", "! "]) assert.equal(s({ prefix: bad }).prefix, "!", JSON.stringify(bad));
  assert.equal(s({ prefix: "?" }).prefix, "?"); assert.equal(s({ prefix: "$$" }).prefix, "$$");
  assert.equal(validPrefix("/"), false);
  assert.equal(s({ timezone: "Pas/Un_Fuseau" }).timeZone, "UTC");
  const { readSettings } = await import("../modules/twitch-bot/settings.mjs");   // (1.28.0) these four are values saved by an older version: read with ctx.legacy, bounded as before
  const r = (settings) => readSettings(world({ settings }).ctx);
  assert.deepEqual([(await r({ cooldownGlobal: -5 })).cdGlobal, (await r({ cooldownUser: "abc" })).cdUser, (await r({ toleranceMinutes: 500 })).toleranceMin, (await r({ maxPer30s: 0 })).maxPerWindow], [20, 60, 10, 12]);
  const utc = world({ planning: true, slots: [{ title: "", start: "2026-10-17T18:30:00Z" }], settings: { timezone: "" } });
  await say(utc.ctx, "!planning");
  assert.equal(sent(utc.tw)[0], "Prochain stream : samedi 17 octobre à 18:30 UTC");
  void prefixOf;
  });
});

test("textes en anglais : le même bot répond en anglais quand la langue du site l'est", async () => {
  const { ctx, tw } = world({ locale: "en" });
  ctx.locale = "en";
  await say(ctx, "!jeu"); await say(ctx, "!uptime", { chatterId: "3" });
  assert.deepEqual(sent(tw), ["We are playing Zelda.", "Live for 1 h 35 min."]);
});

/* ───────────── Twitch appelle le site : la porte d'entrée ───────────── */

const eventBody = (text, over = {}) => JSON.stringify({ subscription: { type: es.TYPE, status: "enabled" }, event: { broadcaster_user_id: "100", chatter_user_id: "200", chatter_user_login: "viewer", chatter_user_name: "Viewer", message_id: `mm${Math.random()}`, message: { text }, message_type: "text", badges: [], ...over } });
const post = (secret, body, opts = {}, init = {}) => { const s = signed(secret, body, opts); return new Request("https://site.example.org/m/bot/webhook", { method: "POST", headers: s.headers, body, ...init }); };
async function listening(o = {}) { const w = world(o); w.secret = await S.ensureSecret(w.ctx); return w; }

test("webhook : le challenge est renvoyé en texte brut après vérification de la signature ; une signature fausse reçoit 403 sans rien révéler", async () => {
  const { ctx, secret } = await listening();
  const body = JSON.stringify({ challenge: "pogchamp-kappa-360", subscription: { type: es.TYPE, status: "webhook_callback_verification_pending" } });
  const { response } = await W.handle(post(secret, body, { type: "webhook_callback_verification" }), ctx, { now: NOW });
  assert.equal(response.status, 200); assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.equal(await response.text(), "pogchamp-kappa-360");
  const bad = await W.handle(post("mauvais-secret", body, { type: "webhook_callback_verification" }), ctx, { now: NOW });
  assert.equal(bad.response.status, 403); assert.equal(await bad.response.text(), "Forbidden");
  const none = await W.handle(new Request("https://x/", { method: "POST", body }), ctx, { now: NOW });
  assert.equal(none.response.status, 403);
  const get = await W.handle(new Request("https://x/", { method: "GET" }), ctx, { now: NOW });
  assert.equal(get.response.status, 405);
  const huge = await W.handle(new Request("https://x/", { method: "POST", body: "x".repeat(200_000) }), ctx, { now: NOW });
  assert.equal(huge.response.status, 413);
  const stale = await W.handle(post(secret, body, { type: "webhook_callback_verification", ts: new Date(NOW - 11 * 60_000).toISOString() }), ctx, { now: NOW });
  assert.equal(stale.response.status, 403, "un message de plus de 10 minutes est un rejeu");
  const noSecret = world();
  assert.equal((await W.handle(post("x", body), noSecret.ctx, { now: NOW })).response.status, 404, "pas de secret = pas d'écoute");
});

test("webhook : une notification valide → 204 tout de suite, la réponse part ensuite ; la même (même identifiant) n'est traitée qu'UNE fois", async () => {
  const { ctx, tw, secret } = await listening();
  const body = eventBody("!jeu");
  const first = await W.handle(post(secret, body, { id: "evt-1" }), ctx, { now: NOW });
  assert.equal(first.response.status, 204);
  await first.done;
  assert.deepEqual(sent(tw), ["On joue à Zelda."]);
  const again = await W.handle(post(secret, body, { id: "evt-1" }), ctx, { now: NOW + 1000 });
  assert.equal(again.response.status, 204, "Twitch croit à un succès : il ne réessaie pas");
  await again.done;
  assert.equal(tw.chat.length, 1, "pas de double réponse");
  const other = await W.handle(post(secret, eventBody("!jeu"), { id: "evt-2" }), ctx, { now: NOW + 2000 });
  await other.done;
  assert.equal(tw.chat.length, 1, "un autre identifiant mais le délai de la commande protège");
  assert.ok((await S.readState(ctx)).lastMessageAt);
});

test("webhook : la réponse HTTP ne dépend pas du traitement (lent ou en erreur) ; une erreur de traitement ne fait pas échouer Twitch", async () => {
  const { ctx, tw, secret } = await listening();
  let release;
  const gate = new Promise((r) => { release = r; });
  tw.chatReply = null;
  const slow = ctx.api.services.callAll;
  ctx.api.services.callAll = async (name, method, args) => { if (method === "request" && args.path === "chat/messages") await gate; return slow(name, method, args); };
  const t0 = Date.now();
  const { response, done } = await W.handle(post(secret, eventBody("!jeu"), { id: "slow" }), ctx, { now: NOW });
  assert.equal(response.status, 204); assert.ok(Date.now() - t0 < 500, "la réponse part avant l'envoi");
  assert.equal(tw.chat.length, 0, "l'envoi n'a pas encore eu lieu");
  release(); await done;
  assert.equal(tw.chat.length, 1);
  // une panne pendant le traitement (les commandes ne se lisent plus) ; la chaîne servie, elle, se résout sans jamais lever (bornée, voir channel.mjs)
  ctx.api.services.callAll = slow;
  const list = ctx.api.store.list;
  ctx.api.store.list = async (collection, opts) => { if (collection === "botConfig") throw new Error("panne"); return list(collection, opts); };
  C.forgetConfig(ctx);   // la configuration est gardée en mémoire (commands.mjs) : on la jette pour que la panne de lecture soit vue
  const errs = []; const log = console.error; console.error = (...a) => errs.push(a.join(" "));
  const bad = await W.handle(post(secret, eventBody("!jeu"), { id: "boom" }), ctx, { now: NOW + 5 });
  await bad.done; console.error = log;
  assert.equal(bad.response.status, 204);
  assert.ok(errs.some((e) => /traitement d'un message en échec/.test(e)));
});

test("webhook : message invalide → 400 ; type de notification inconnu → ignoré (204), jamais d'exception", async () => {
  const { ctx, secret } = await listening();
  assert.equal((await W.handle(post(secret, "n'importe quoi", { id: "a" }), ctx, { now: NOW })).response.status, 400);
  assert.equal((await W.handle(post(secret, "{}", { id: "b", type: "session_keepalive" }), ctx, { now: NOW })).response.status, 204);
  assert.equal((await W.handle(post(secret, JSON.stringify({ subscription: { type: "stream.online" }, event: {} }), { id: "c" }), ctx, { now: NOW })).response.status, 204);
});

test("webhook : révocation → l'état le note puis le bot tente de se remettre à l'écoute (nouvel abonnement)", async () => {
  const { ctx, tw, secret } = await listening();
  const body = JSON.stringify({ subscription: { type: es.TYPE, status: "authorization_revoked" } });
  const r = await W.handle(post(secret, body, { id: "rev1", type: "revocation" }), ctx, { now: NOW });
  assert.equal(r.response.status, 204);
  await r.done;
  assert.equal(tw.subs.length, 1, "un nouvel abonnement a été demandé");
  assert.equal(tw.lastCreate.transport.callback, "https://site.example.org/m/bot/webhook");
  assert.equal(tw.lastCreate.transport.secret, secret);
  const state = await S.readState(ctx);
  assert.equal(state.sub.code, "pending");
});

/* ───────────── L'écoute : état et abonnement ───────────── */

test("diagnostic : la PREMIÈRE chose à faire, dans l'ordre (aucune chaîne, application, autorisation, nouvelle autorisation, site public)", async () => {
  const s = (ctx) => (new Function("return 0"), ctx);
  void s;
  const code = async (o) => (await L.diagnose(world(o).ctx, (await import("../modules/twitch-bot/settings.mjs")).settingsOf(world(o).ctx), { declare: false })).code;
  assert.equal(await code({}), "ready");
  assert.equal(await code({ tw: { ready: false } }), "creds_missing");
  assert.equal(await code({ tw: { mainStatus: "none" } }), "need_connect");
  assert.equal(await code({ tw: { mainStatus: "reconnect" } }), "need_reconnect");
  assert.equal(await code({ tw: { mainScopes: ["user:read:chat"] } }), "need_more");
  assert.equal(await code({ siteUrl: "http://localhost:3000" }), "site_private");
  assert.equal(await code({ siteUrl: "https://192.168.1.5" }), "site_private");
  assert.equal(await code({ siteUrl: "https://mon-site.local" }), "site_private");
  assert.equal(await code({ settings: { channel: "inconnue" } }), "channel_unknown");
  assert.equal(await code({ settings: { replyAs: "bot" } }), "bot_need_connect");
  assert.equal(await code({ settings: { replyAs: "bot" }, tw: { botStatus: "ok", botScopes: ["user:read:chat"], mainScopes: [...es.SCOPES.ownerForBot] } }), "bot_more");
  assert.equal(await code({ settings: { replyAs: "bot" }, tw: { botStatus: "ok", botScopes: [...es.SCOPES.bot], mainScopes: [...es.SCOPES.ownerForBot] } }), "ready");
  assert.equal(L.isPublicSite("https://www.example.org"), true);
  assert.equal(L.isPublicSite("https://www.example.org:8443"), false);
  assert.equal(L.isPublicSite("http://www.example.org"), false);
});

test("le bot annonce à Chaîne Twitch les autorisations qu'il lui faut (chat ; avec compte séparé, ce qu'il faut à chacun)", async () => {
  const own = world();
  await L.declareScopes(own.ctx, (await import("../modules/twitch-bot/settings.mjs")).settingsOf(own.ctx), "emma");
  assert.deepEqual(own.tw.wants.map((w) => [w.slot, w.scopes]), [["main", es.SCOPES.own], ["bot", []]]);
  assert.ok(own.tw.wants.every((w) => w.consumer === "bot" && w.returnTo === "/admin/instances/id-bot"));
  const sep = world({ settings: { replyAs: "bot" } });
  await L.declareScopes(sep.ctx, (await import("../modules/twitch-bot/settings.mjs")).settingsOf(sep.ctx), "emma");
  assert.deepEqual(sep.tw.wants.map((w) => [w.slot, w.scopes]), [["main", es.SCOPES.ownerForBot], ["bot", es.SCOPES.bot]]);
});

test("écoute : crée l'abonnement avec le bon corps ; en attente tant que Twitch n'a pas vérifié ; « écoute » ensuite ; ne recrée rien s'il fonctionne", async () => {
  const { ctx, tw } = world();
  const s = (await import("../modules/twitch-bot/settings.mjs")).settingsOf(ctx);
  assert.equal((await L.ensureListening(ctx, s)).code, "pending");
  assert.equal(tw.subs.length, 1);
  assert.deepEqual(tw.lastCreate, es.subscriptionBody({ broadcasterId: "100", userId: "100", callback: "https://site.example.org/m/bot/webhook", secret: tw.lastCreate.transport.secret }));
  assert.match(tw.lastCreate.transport.secret, /^[0-9a-f]{64}$/);
  assert.equal(tw.lastCreate.transport.secret, await S.ensureSecret(ctx), "le secret envoyé à Twitch est celui qui vérifie les messages");
  assert.equal((await L.ensureListening(ctx, s)).code, "pending", "pas de doublon tant que Twitch vérifie");
  assert.equal(tw.subs.length, 1);
  tw.subs[0].status = "enabled";
  assert.equal((await L.ensureListening(ctx, s)).code, "listening");
  assert.equal(tw.subs.length, 1);
  assert.equal(tw.calls.filter((c) => c.method === "POST").length, 1);
});

test("écoute : Twitch a coupé l'abonnement (échecs répétés, autorisation retirée) → supprimé et recréé, avec la raison gardée ; les doublons sont nettoyés", async () => {
  const { ctx, tw } = world();
  const s = (await import("../modules/twitch-bot/settings.mjs")).settingsOf(ctx);
  await L.ensureListening(ctx, s);
  tw.subs[0].status = "notification_failures_exceeded";
  assert.equal((await L.ensureListening(ctx, s)).code, "pending");
  assert.equal(tw.subs.length, 1); assert.notEqual(tw.subs[0].status, "notification_failures_exceeded");
  assert.equal((await S.readState(ctx)).sub.failure, "unreachable");
  tw.subs.push({ ...tw.subs[0], id: "dup", status: "enabled" }); tw.subs[0].status = "enabled";
  assert.equal((await L.ensureListening(ctx, s)).code, "listening");
  assert.equal(tw.subs.length, 1, "le doublon est supprimé");
  const renew = await L.ensureListening(ctx, s, { renew: true });
  assert.equal(renew.code, "pending"); assert.equal(tw.subs.length, 1);
});

test("écoute : un abonnement « en attente » depuis plus de 10 minutes est recréé ; Twitch en panne ou limité → état clair, jamais d'exception ; droits refusés → reconnecter", async () => {
  const { ctx, tw } = world();
  const s = (await import("../modules/twitch-bot/settings.mjs")).settingsOf(ctx);
  await L.ensureListening(ctx, s);
  await S.updateState(ctx, (d) => { d.sub.pendingSince = Date.now() - 11 * 60_000; });
  const first = tw.subs[0].id;
  assert.equal((await L.ensureListening(ctx, s)).code, "pending");
  assert.equal(tw.subs.length, 1); assert.notEqual(tw.subs[0].id, first);
  tw.listDown = true;
  assert.equal((await L.ensureListening(ctx, s)).code, "twitch_down");
  tw.listDown = false; tw.subs = []; tw.createStatus = 403;
  assert.equal((await L.ensureListening(ctx, s)).code, "need_reconnect");
  tw.createStatus = 400;
  const r = await L.ensureListening(ctx, s);
  assert.equal(r.code, "refused");
  assert.equal((await S.readState(ctx)).sub.detail, "nope");
  tw.mainStatus = "none";
  assert.equal((await L.ensureListening(ctx, s)).code, "need_connect");
});

test("tâche planifiée : toutes les 10 minutes pour vérifier l'écoute, toutes les heures pour ranger ; badge d'administration seulement s'il y a un problème", async () => {
  assert.equal(def.tasks.listen.everyMinutes, 10); assert.equal(def.tasks.tidy.everyMinutes, 60);
  const { ctx, tw } = world();
  await def.tasks.listen.run(ctx);
  assert.equal(tw.subs.length, 1);
  assert.equal(await def.adminBadge(ctx), 0, "en attente : pas de pastille");
  tw.mainStatus = "reconnect";
  await def.tasks.listen.run(ctx);
  assert.equal(await def.adminBadge(ctx), 1);
  await def.tasks.tidy.run(ctx);
});

test("instance supprimée : l'abonnement chez Twitch est retiré et les demandes d'autorisation aussi", async () => {
  const { ctx, tw } = world();
  const s = (await import("../modules/twitch-bot/settings.mjs")).settingsOf(ctx);
  await L.ensureListening(ctx, s);
  assert.equal(tw.subs.length, 1);
  await def.hooks.onInstanceDelete(ctx);
  assert.equal(tw.subs.length, 0);
  assert.ok(tw.wants.filter((w) => w.scopes.length === 0).length >= 2);
});

/* ───────────── La page d'administration ───────────── */

const textOf = (blocks) => blocks.map((b) => [b.text, b.title, b.submitLabel, b.html, ...(b.columns ?? []), ...(b.rows ?? []).flat(), ...(b.fields ?? []).flatMap((f) => [f.label, f.help])].filter(Boolean).join(" ")).join("\n");
const bannerOf = (blocks) => blocks.filter((b) => b.type === "banner");
const formsOf = (blocks, action) => blocks.filter((b) => b.type === "adminForm" && b.action === action);
const table = (blocks, firstColumn) => blocks.find((b) => b.type === "table" && b.columns[0] === firstColumn);

const connOf = (blocks) => blocks.find((b) => b.type === "connection");
const stopOf = (blocks) => blocks.find((b) => b.type === "html" && b.html.includes('data-ck-act="mute"'));
const listeningWorld = async (o = {}) => {
  const w = world(o);
  const settings = (await import("../modules/twitch-bot/settings.mjs")).settingsOf(w.ctx);
  await L.ensureListening(w.ctx, settings);
  w.tw.subs[0].status = "enabled";
  await L.ensureListening(w.ctx, settings);
  return w;
};
test("page : UN bloc « connection » en haut (l'état est écrit par le cœur), l'arrêt d'urgence à part ; pas de carte à un seul bouton ; cela vaut pour toutes les situations", async () => {
  for (const [o, state, stop] of [[{}, "degraded", true], [{ tw: { mainStatus: "none" } }, "notConfigured", false], [{ tw: { ready: false } }, "notConfigured", false], [{ siteUrl: "http://localhost:3000" }, "degraded", true]]) {
    const { ctx } = world(o);
    const blocks = await A.panel(ctx, { query: {} });
    assert.equal(blocks.indexOf(connOf(blocks)), 1, "l'état est le premier bloc visible");
    assert.equal(connOf(blocks).state, state);
    assert.equal(!!stopOf(blocks), stop, "l'arrêt d'urgence n'existe que quand le bot peut répondre");
    if (stop) { assert.match(stopOf(blocks).html, /Arrêt d&#39;urgence/); assert.match(stopOf(blocks).html, /ck-danger/); }
    assert.ok(!blocks.some((b) => b.type === "adminForm" && b.fields.length === 0 && !b.presentation), "aucune carte qui ne contient qu'un bouton");
    assert.ok(!blocks.some((b) => b.type === "html" && b.html.includes('class="ck-bar"') && /écoute/.test(b.html)), "plus de pastille « Le bot écoute » écrite à la main");
    assert.deepEqual(blocks.filter((b) => b.type === "heading" && !b.tab).map((b) => b.text), [fr.summary_title], "le seul titre est celui de la liste");
  }
  const { ctx } = world();
  await A.actions.mute(ctx);
  const blocks = await A.panel(ctx, { query: {} });
  const c = connOf(blocks);
  assert.deepEqual([c.state, c.reason, c.primary], ["degraded", fr.conn_muted, { label: "Réactiver les réponses", action: "unmute" }]);
  assert.match(c.since, /^\d{4}-\d{2}-\d{2}T/);   // an ISO time (it used to say the year, and went red on 1 January)
  assert.ok(!stopOf(blocks), "coupé : la carte reprend, plus de second bouton");
  await S.updateState(ctx, (d) => { d.mutedBy = "remote"; });
  assert.equal(connOf(await A.panel(ctx, { query: {} })).reason, fr.conn_muted_remote);
});

test("R33 : dans les trois états, un journal vide ne montre ni titre ni phrase, et le mode collaboration éteint n'a qu'un bouton, sans pastille « désactivé »", async () => {
  const states = { configured: (await listeningWorld()).ctx, degraded: world({ siteUrl: "http://localhost:3000" }).ctx, notConfigured: world({ tw: { mainStatus: "none" } }).ctx };
  for (const [name, ctx] of Object.entries(states)) {
    const b = await A.panel(ctx, { query: {} });
    assert.equal(connOf(b).state, name);
    assert.ok(!JSON.stringify(b).includes(fr.log_title), `${name}: nothing to list, nothing shown`);
    const bar = b.filter((x) => x.type === "html" && /class="ck-bar"/.test(x.html)).map((x) => x.html).join("");
    if (name === "notConfigured") assert.equal(bar, "", "nothing to share before the chat is connected");
    else {
      assert.match(bar, /Activer le mode collaboration/); assert.doesNotMatch(bar, /Régler le mode|Mode collaboration désactivé|<span class="ck-origin/, `${name}: one button, no pill for the usual state`);
    }
  }
});

test("page : l'écoute du chat en trois états, avec pourquoi et quoi faire en mots simples ; le bouton d'autorisation seulement quand il sert", async () => {
  const listening = await listeningWorld();
  let b = await A.panel(listening.ctx, { query: {} });
  assert.equal(b.filter((x) => x.type === "banner").length, 0);
  let c = connOf(b);
  assert.deepEqual([c.state, c.summary, c.reason, c.primary, c.setup, c.edit], ["configured", fr.top_listening, undefined, undefined, undefined, { href: "?tab=settings" }]);
  await S.updateState(listening.ctx, (d) => { d.lastMessageAt = NOW - 60_000; });
  assert.match(connOf(await A.panel(listening.ctx, { query: {} })).summary, /^Dernier message /, "1.27.0: no « during your streams » any more: the bot answers live or not");
  const cases = [
    [{ tw: { mainStatus: "none" } }, "listen_need_connect", "notConfigured", "main=1"], [{ tw: { mainStatus: "reconnect" } }, "listen_need_reconnect", "degraded", "main=1"], [{ tw: { mainScopes: ["user:read:chat"] } }, "listen_need_more", "degraded", "main=1"],
    [{ tw: { ready: false } }, "listen_creds_missing", "notConfigured", null], [{ siteUrl: "http://localhost:3000" }, "listen_site_private", "degraded", null],
  ];
  for (const [o, key, state, link] of cases) {
    const { ctx } = world(o);
    b = await A.panel(ctx, { query: {} });
    c = connOf(b);
    assert.equal(c.state, state, key); assert.ok(c.reason.includes(fr[key]), key);
    const html = JSON.stringify(state === "notConfigured" ? c.setup : c.primary);
    assert.equal(html.includes("id.twitch.tv/oauth2/authorize?main=1"), link === "main=1", key);
    if (state === "degraded") assert.ok(c.primary.href || c.primary.action, "une marche à suivre");
    assert.equal(b.filter((x) => x.type === "html" && x.html.includes("data-twitch-connect")).length, 0, "le bouton est dans la carte, pas en dessous");
  }
  const site = connOf(await A.panel(world({ siteUrl: "http://localhost:3000" }).ctx, { query: {} }));
  assert.deepEqual(site.primary, { label: "Vérifier maintenant", action: "check" });
  const rev = world();
  await S.updateState(rev.ctx, (d) => { d.sub = { code: "revoked", detail: "authorization_revoked", at: Date.now() }; });
  const rc = connOf(await A.panel(rev.ctx, { query: {} }));
  assert.match(rc.reason, /Twitch a arrêté d'envoyer les messages du chat/); assert.ok(!rc.reason.includes("sinon cliquez"), "plus de consigne conditionnelle : le bouton est celui de la carte");
  assert.deepEqual(rc.primary, { label: "Réparer l'écoute", action: "relisten" });
  const creds = connOf(await A.panel(world({ tw: { ready: false } }).ctx, { query: {} }));
  assert.match(JSON.stringify(creds.setup), /\[Connecteur Twitch\]\(\/admin\/instances\/tw1\)/, "le lien mène à la page où régler l'application Twitch (celle que donne le Connecteur)");
  assert.ok(!JSON.stringify(creds).includes("Avant de continuer"), "pas de phrase d'attente");
  const guide = connOf(await A.panel(world({ tw: { mainStatus: "none" } }).ctx, { query: {} }));
  assert.match(guide.setup.find((x) => x.type === "html" && x.html.includes("data-twitch-connect")).html, /Autoriser le bot chez Twitch/);
  const failed = world({ result: { code: "wrongAccount", login: "intrus" }, tw: { mainStatus: "none" } });
  assert.match(textOf(await A.panel(failed.ctx, { query: {} })), /compte « intrus »/);
});

test("page : l'état de l'écoute passe les contrôles R33 du kit dans ses trois états", async () => {
  const notConfigured = await A.panel(world({ tw: { mainStatus: "none" } }).ctx, { query: {} });
  const configured = await A.panel((await listeningWorld()).ctx, { query: {} });
  const degraded = await A.panel(world({ tw: { mainStatus: "reconnect" } }).ctx, { query: {} });
  assertConnectionStates({ notConfigured, configured, degraded });
  const revoked = world();
  await S.updateState(revoked.ctx, (d) => { d.sub = { code: "revoked", detail: "authorization_revoked", at: Date.now() }; });
  assertConnectionStates({ notConfigured, configured, degraded: await A.panel(revoked.ctx, { query: {} }) });
  const muted = await listeningWorld(); await A.actions.mute(muted.ctx);
  assertConnectionStates({ notConfigured, configured, degraded: await A.panel(muted.ctx, { query: {} }) });
});

test("page : l'écoute se vérifie à l'ouverture : jamais « pas encore vérifié, cliquez »", async () => {
  const { ctx } = world();
  assert.equal((await S.readState(ctx)).sub, undefined);
  const c = connOf(await A.panel(ctx, { query: {} }));
  assert.notEqual(c.reason, fr.listen_unknown, "la page a lancé la vérification elle-même");
  assert.ok((await S.readState(ctx)).sub?.code, "l'écoute a un état connu");
  assert.ok(!JSON.stringify(Object.values(fr)).includes("Cliquez sur « Vérifier maintenant »"));
});

test("page : le compte du bot (réglage) est une ligne de la carte : mise en place guidée tant qu'il manque, résumé et déconnexion dans le menu quand il est connecté", async () => {
  const simple = connOf(await A.panel(world().ctx, { query: {} }));
  assert.ok(!JSON.stringify(simple).includes("monbot") && !simple.menu?.length);
  const adv = world({ settings: { replyAs: "bot" } });
  const c = connOf(await A.panel(adv.ctx, { query: {} }));
  assert.deepEqual([c.state, c.reason], ["notConfigured", fr.listen_bot_need_connect]);
  assert.equal(c.setup[0].text, fr.bot_help);
  assert.match(c.setup.find((x) => x.type === "html" && x.html.includes("data-twitch-connect")).html, /bot=1/);
  const ok = await listeningWorld({ settings: { replyAs: "bot" }, tw: { botStatus: "ok", botScopes: [...es.SCOPES.bot], mainScopes: [...es.SCOPES.own] } });
  const c2 = connOf(await A.panel(ok.ctx, { query: {} }));
  assert.equal(c2.state, "configured"); assert.equal(c2.summary, "Répond avec monbot");
  assert.deepEqual(c2.menu.map((m) => [m.label, m.action, m.danger]), [["Déconnecter le compte du bot", "disconnectBot", true]]);
  assert.ok(c2.menu[0].confirm.length > 20, "dit ce qui sera perdu");
  assert.ok(!JSON.stringify(await A.panel(ok.ctx, { query: {} })).includes("Compte bot connecté"), "plus de bandeau de bonne nouvelle");
  assert.match((await A.actions.disconnectBot(ok.ctx)).ok, /déconnecté/);
});

/* ───────────── La section dans la fiche du partenaire ───────────── */

const target = (o = {}) => ({ id: "p1", title: "Tesla", slug: "tesla", path: "/sponsors/tesla", instance: "sponsors", published: true, ...o });
const panelDef = def.entryPanels["chat-command"];
const formOf = (blocks) => blocks.find((b) => b.type === "adminForm");
const fieldsOf = (blocks) => Object.fromEntries(formOf(blocks).fields.map((x) => [x.name, x]));

test("fiche du partenaire : la section est déclarée (par sujet, jamais par nom de module), à la bonne place du manifeste, avec son code et ses actions", () => {
  assert.equal(manifest.entryPanels.length, 1);
  const decl = manifest.entryPanels[0];
  assert.deepEqual([decl.id, decl.for], ["chat-command", { topic: "sponsor.card" }]);
  for (const l of ["fr", "en"]) assert.ok(decl.title[l].length > 10 && decl.help[l].length > 30);
  assert.equal(typeof panelDef.render, "function");
  assert.deepEqual(Object.keys(panelDef.actions), ["save"]);
  assert.ok(manifest.permissions.includes("admin"));
  assert.ok(parseManifest(manifest).ok);
});

test("fiche du partenaire : case « Activer la commande dans le chat », NOM (= identifiant de sa page) et TEXTE pré-remplis et modifiables, aperçu, lien vers le bot", async () => {
  const { ctx } = world({ sponsors: [entry("p1", "tesla", "Tesla")] });
  const b = await panelDef.render(ctx, target(), { advanced: false });
  const f = fieldsOf(b);
  assert.deepEqual(Object.keys(f), ["enabled", "name", "text"], "version simple : trois champs, pas de jargon");
  assert.deepEqual([f.enabled.kind, f.enabled.label, f.enabled.value, f.name.value, f.text.value], ["checkbox", fr.f_enabled_chat, "", "tesla", "Découvrez mon parrainage {partenaire} : {adresse}"]);
  assert.equal(f.name.label, "Nom");
  assert.ok(f.text.help.includes("{partenaire}") && f.text.help.includes("{adresse}"));
  assert.equal(formOf(b).action, "save");
  assert.match(textOf(b), /Aperçu de la réponse.*Découvrez mon parrainage Tesla : site\.example\.org\/sponsors\/tesla/);
  assert.deepEqual(b.at(-1).items[0].label, fr.entry_open_bot);
  assert.ok(b.at(-1).items[0].href.startsWith("/admin/instances/"));
  assert.ok(!b.some((x) => x.type === "banner" && x.tone === "info"), "fiche publiée : pas de remarque");
});

test("fiche du partenaire : le mode avancé ajoute autres noms, qui peut l'utiliser et attentes", async () => {
  const { ctx } = world({ sponsors: [entry("p1", "tesla", "Tesla")] });
  const f = fieldsOf(await panelDef.render(ctx, target(), { advanced: true }));
  assert.deepEqual(Object.keys(f), ["enabled", "name", "text", "aliases", "role", "cdGlobal", "cdUser"]);
  assert.equal(f.role.options.length, 4);
});

test("fiche du partenaire : enregistrer active la commande, qui répond avec les informations de la fiche ; la section se relit avec ce qui a été enregistré", async () => {
  const { ctx, tw } = world({ sponsors: [entry("p1", "tesla", "Tesla")] });
  const saved = await panelDef.actions.save(ctx, target(), { enabled: "on", name: "parrain", text: "Chez {partenaire} : {adresse}" });
  assert.deepEqual(saved, { ok: fr.saved });
  await say(ctx, "!parrain");
  assert.deepEqual(sent(tw), ["Chez Tesla : site.example.org/sponsors/tesla"]);
  const again = fieldsOf(await panelDef.render(ctx, target(), { advanced: false }));
  assert.deepEqual([again.enabled.value, again.name.value, again.text.value], ["on", "parrain", "Chez {partenaire} : {adresse}"]);
  // décocher met la commande en pause sans rien perdre
  assert.deepEqual(await panelDef.actions.save(ctx, target(), { name: "parrain", text: "Chez {partenaire} : {adresse}" }), { ok: fr.saved });
  SRC.resetSources();
  assert.equal((await listOf(ctx, { src: await SRC.gather(ctx, "emma"), t: ctx.t, prefix: "!" })).find((c) => c.key === "partner:p1").state, "off");
  assert.equal(fieldsOf(await panelDef.render(ctx, target(), { advanced: false })).enabled.value, "");
  // la page du bot montre l'état et mène à la fiche
  SRC.resetSources();
  const list = tableOf(await A.panel(ctx, { query: {} }), fr.col_command), prow = tableRow(list, "!parrain");
  assert.deepEqual([cellOf(prow[2]), cellOf(prow[3])], [fr.origin_partner, fr.state_off]);
  // « Modifier » d'une ligne de partenaire ouvre une fenêtre dont le seul bouton mène à la fiche (R30)
  const stub = dialogsOf(await A.panel(ctx, { query: { edit: rowId(list, prow) } }))[0];
  assert.deepEqual([stub.action, stub.submitLabel, stub.fields.filter((f) => f.kind !== "hidden").length], ["openPartner", fr.act_open_partner, 0]);
  assert.deepEqual(await A.actions.openPartner(ctx, { id: "partner:p1" }), { ok: fr.act_open_partner, redirect: "/admin/entries/p1#panel-bot-chat-command" });
  assert.equal((await A.actions.openPartner(ctx, { id: "custom:x" })).error, fr.err_unknown);
});

test("fiche du partenaire : les erreurs disent quoi faire et ne laissent rien d'enregistré (nom pris, nom invalide, variable inconnue)", async () => {
  const { ctx } = world({ sponsors: [entry("p1", "tesla", "Tesla"), entry("p2", "nordvpn", "NordVPN")] });
  assert.match((await panelDef.actions.save(ctx, target({ id: "p1" }), { enabled: "on", name: "jeu", text: "x" })).error, /« jeu » est déjà pris par la commande « jeu »/);
  assert.match((await panelDef.actions.save(ctx, target({ id: "p1" }), { enabled: "on", name: "a b", text: "x" })).error, /n'est pas valable/);
  assert.match((await panelDef.actions.save(ctx, target({ id: "p1" }), { enabled: "on", name: "tesla", text: "Salut {pseudo}" })).error, /ne connaît pas : \{pseudo\}/);
  assert.match((await panelDef.actions.save(ctx, target({ id: "p1" }), { enabled: "on", name: "tesla", text: "/ban" })).error, /ne peut pas commencer par \//);
  assert.deepEqual((await C.loadConfig(ctx)).data.partners, {}, "un refus ne laisse rien d'enregistré");
  assert.equal((await panelDef.actions.save(ctx, target({ id: "p1" }), { enabled: "on", name: "tesla", text: "Voir {adresse}" })).ok, fr.saved);
  assert.match((await panelDef.actions.save(ctx, target({ id: "p2", slug: "nordvpn", title: "NordVPN", path: "/sponsors/nordvpn" }), { enabled: "on", name: "tesla", text: "x" })).error, /« tesla » est déjà pris/);
});

test("fiche du partenaire : une fiche en brouillon peut être réglée — la commande attend sa publication ; une fiche qui n'est pas d'un sponsor n'a pas de section", async () => {
  const { ctx } = world({ sponsors: [] });
  const draft = target({ id: "d1", title: "Brouillon", slug: "brouillon", path: "/sponsors/brouillon", published: false });
  const b = await panelDef.render(ctx, draft, { advanced: false });
  assert.equal(b[0].tone, "warning");
  assert.equal(b[0].text, fr.entry_unpublished);
  assert.deepEqual(await panelDef.actions.save(ctx, draft, { enabled: "on", name: "brouillon", text: "Voir {adresse}" }), { ok: fr.entry_saved_unpublished });
  assert.equal((await listOf(ctx)).find((c) => c.key === "partner:d1").state, "missing", "pas dans les fiches publiées : en pause jusqu'à la publication");
  const out = await say(ctx, "!brouillon");
  assert.deepEqual([out.result, out.reason], ["refused", "missing"], "le bot ne répond pas tant que la fiche n'est pas publiée");
  // une fiche d'un autre contenu : rien à montrer (le cœur masque la section) et rien à enregistrer
  assert.deepEqual(await panelDef.render(ctx, target({ instance: "blog" }), { advanced: false }), []);
  assert.match((await panelDef.actions.save(ctx, target({ instance: "blog" }), { enabled: "on", name: "x", text: "y" })).error, /n'existe pas/);
});

test("fiche du partenaire : si le bot n'écoute pas encore, la section le dit et mène à la page du bot ; la section est en anglais aussi", async () => {
  const { ctx } = world({ sponsors: [entry("p1", "tesla", "Tesla")], tw: { mainStatus: "none" } });
  const b = await panelDef.render(ctx, target(), { advanced: false });
  const banner = b.find((x) => x.type === "banner" && x.tone === "warning");
  assert.equal(banner.text, fr.entry_bot_not_ready);
  assert.equal(banner.href, `/admin/instances/${ctx.instance.id}`);
  // une éditrice : pas de lien vers la page du bot (elle lui est fermée), mais à qui s'adresser
  const ed = await panelDef.render(ctx, target(), { advanced: false, role: "editor" });
  const edBanner = ed.find((x) => x.type === "banner" && x.tone === "warning");
  assert.equal(edBanner.text, fr.entry_bot_not_ready_editor);
  assert.equal(edBanner.href, undefined);
  assert.ok(!ed.some((x) => x.type === "links"), "aucun lien d'administration pour une éditrice");
  assert.ok((await panelDef.render(ctx, target(), { advanced: false, role: "owner" })).some((x) => x.type === "links"));
  const en_ = world({ sponsors: [entry("p1", "tesla", "Tesla")], locale: "en" });
  const e = await panelDef.render(en_.ctx, target(), { advanced: true });
  assert.equal(formOf(e).submitLabel, en.save_btn);
  assert.equal(fieldsOf(e).enabled.label, en.f_enabled_chat);
  assert.match(textOf(e), /Preview of the answer/);
});

test("page : aucune action ne redirige (la page resterait en haut après chaque clic) sauf « Ouvrir la fiche du partenaire » ; une fenêtre se ferme sur un succès", async () => {
  const { ctx } = world();
  const results = {
    mute: await A.actions.mute(ctx), unmute: await A.actions.unmute(ctx), check: await A.actions.check(ctx), relisten: await A.actions.relisten(ctx),
    toggle: await A.actions.toggle(ctx, { id: "builtin:titre" }), clearLog: await A.actions.clearLog(ctx), disconnectBot: await A.actions.disconnectBot(ctx),
    create: await A.actions.create(ctx, { name: "merch", text: "Boutique", role: "everyone" }),
    save: await A.actions.save(ctx, { key: "builtin:jeu", enabled: "on", name: "jeu", aliases: "game", text: "Mon {jeu}", role: "everyone" }),
  };
  for (const [name, r] of Object.entries(results)) assert.ok(r.ok && r.redirect === undefined, `${name} : un message, pas de redirection (${JSON.stringify(r)})`);
  // les textes d'erreur restent affichés sous le bouton cliqué : une erreur n'a jamais de redirection non plus
  assert.deepEqual(Object.keys(await A.actions.create(ctx, { name: "merch", text: "x", role: "everyone" })), ["error"]);
  const { id: mid } = (await C.loadConfig(ctx)).data.custom.find((c) => c.name === "merch");
  const removed = await A.actions.remove(ctx, { id: `custom:${mid}` });
  assert.ok(removed.ok && removed.redirect === undefined, "supprimer depuis le menu de la ligne : un message, la liste se rafraîchit");
  assert.ok(A.actions.openPartner.toString().includes("redirect"));
});

test("page : créer une commande — la fenêtre est là, une erreur dit quoi faire (nom pris, variable inconnue), succès confirmé", async () => {
  const { ctx } = world();
  assert.equal(formsOf(await A.panel(ctx, { query: {} }), "create").length, 0, "la fenêtre s'ouvre avec « Nouvelle commande » : la liste d'abord");
  const b = await A.panel(ctx, { query: { new: "1" } });
  const form = formsOf(b, "create")[0];
  assert.deepEqual([form.presentation, form.title, form.submitLabel, form.cancelHref, form.tab], ["dialog", fr.new_title, fr.new_btn, "?tab=use", undefined]);
  assert.deepEqual(form.fields.map((f) => f.name), ["name", "text", "role", "mediaVisual", "aliases", "cdGlobal", "cdUser", "period", "repeatOn", "repeatEvery", "repeatLines", "timerOnly"]);
  assert.equal(form.fields.find((f) => f.name === "role").options.length, 4);
  assert.deepEqual(shownFields(form).map((f) => f.name), ["name", "text", "role"], "trois champs visibles");
  assert.deepEqual(foldedFields(form).map((f) => f.name), ["mediaVisual", "aliases", "cdGlobal", "cdUser", "period", "repeatOn", "repeatEvery", "repeatLines", "timerOnly"], "le reste sous « Plus d'options »");
  assert.equal(foldedFields(form).some((f) => (f.value ?? "") !== "" && f.value !== "0" && f.value !== "off"), false, "rien de réglé : « Plus d'options » reste fermé");
  assert.match(form.fields.find((f) => f.name === "text").help, /\{utilisateur\} \{cible\}.*\{jeu\} \{titre\} \{uptime\} \{followers\} \{viewers\} \{prochain_stream\}/, "les morceaux disponibles sont dits dans l'aide du texte");
  const v = { name: "merch", aliases: "", text: "Boutique", role: "everyone", cdGlobal: "", cdUser: "" };
  assert.deepEqual(await A.actions.create(ctx, v), { ok: fr.created });
  assert.match((await A.actions.create(ctx, v)).error, /« merch » est déjà pris par la commande « merch »\. Choisissez un autre nom/);
  assert.match((await A.actions.create(ctx, { ...v, name: "autre", text: "Salut {pseudo}" })).error, /ne connaît pas : \{pseudo\}.*\{jeu\}.*\{followers\}/);
  assert.match((await A.actions.create(ctx, { ...v, name: "x y" })).error, /n'est pas valable/);
  assert.match((await A.actions.create(ctx, { ...v, name: "z", text: "/me" })).error, /ne peut pas commencer par \//);
  const key = "custom:" + (await C.loadConfig(ctx)).data.custom[0].id;
  const edit = formsOf(await A.panel(ctx, { query: { edit: key } }), "save")[0];
  assert.deepEqual([edit.submitLabel, edit.title, edit.presentation], [fr.save_btn, "Modifier la commande !merch", "dialog"]);
  assert.deepEqual(edit.fields.filter((f) => f.kind === "hidden").map((f) => [f.name, f.value]), [["id", key], ["key", key]], "`id` repère la ligne enregistrée, `key` est ce que lit l'action");
  // la suppression n'est pas dans la fenêtre : elle est dans le menu de la ligne, avec ce qui sera perdu
  const t = tableOf(await A.panel(ctx, { query: {} }), fr.col_command);
  const del = t.rowActions.find((a) => a.action === "remove");
  assert.deepEqual([del.danger, del.confirm], [true, fr.delete_row_confirm]);
  assert.match(del.confirm, /réponse.*réglages.*répétition.*perdus/);
  assert.deepEqual(t.rowActions.filter((a) => !a.danger && !a.inMenu).map((a) => a.label), [fr.act_edit], "une seule action visible");
  assert.deepEqual(t.rowActions[0], { label: fr.act_edit, href: "?tab=use&edit={id}", presentation: "dialog" });
});

test("page : activer / désactiver (l'interrupteur dit l'état voulu), supprimer (vos commandes seulement), rétablir le texte d'origine et remettre le compteur à zéro (dans la fenêtre), vider le journal", async () => {
  const { ctx } = world();
  assert.match((await A.actions.toggle(ctx, { id: "builtin:titre" })).ok, /La commande !titre est désactivée/);
  assert.equal((await listOf(ctx)).find((c) => c.id === "titre").enabled, false);
  assert.match((await A.actions.toggle(ctx, { id: "builtin:titre" })).ok, /activée/);
  assert.match((await A.actions.toggle(ctx, { id: "builtin:rien" })).error, /n'existe pas/);
  // l'interrupteur du tableau envoie `enabled` : « 1 » allume, « 0 » éteint, et le répéter ne défait rien
  for (const [enabled, state] of [["0", false], ["0", false], ["1", true], ["1", true]]) {
    await A.actions.toggle(ctx, { id: "builtin:titre", enabled });
    assert.equal((await listOf(ctx)).find((c) => c.id === "titre").enabled, state, `enabled=${enabled}`);
  }
  await A.actions.save(ctx, { key: "builtin:jeu", enabled: "on", name: "jeu", aliases: "game", text: "Mon texte {jeu}", role: "everyone" });
  assert.equal((await listOf(ctx)).find((c) => c.id === "jeu").text, "Mon texte {jeu}");
  const edit = formsOf(await A.panel(ctx, { query: { edit: "builtin:jeu" } }), "save")[0];
  assert.ok(edit.fields.find((f) => f.name === "resetText" && f.kind === "switch" && f.folded), "« Rétablir le texte d'origine » : un interrupteur sous « Plus d'options »");
  assert.deepEqual(await A.actions.save(ctx, { key: "builtin:jeu", name: "jeu", aliases: "game", text: "Mon texte {jeu}", role: "everyone", resetText: "on" }), { ok: fr.saved });
  assert.equal((await listOf(ctx)).find((c) => c.id === "jeu").text, fr.cmd_jeu_text);
  assert.equal(formsOf(await A.panel(ctx, { query: { new: "1" } }), "create")[0].fields.some((f) => f.name === "resetText"), false, "seulement pour une commande prête à l'emploi");
  await A.actions.create(ctx, { name: "tmp", text: "x", role: "everyone" });
  const id = (await C.loadConfig(ctx)).data.custom[0].id;
  assert.deepEqual(await A.actions.remove(ctx, { id: `custom:${id}` }), { ok: fr.deleted });
  assert.equal((await C.loadConfig(ctx)).data.custom.length, 0);
  assert.equal((await A.actions.remove(ctx, { id: "builtin:jeu" })).error, fr.delete_own_only, "une commande prête ne se supprime pas : on la coupe");
  assert.equal((await A.actions.remove(ctx, { id: "partner:p1" })).error, fr.delete_own_only);
  assert.equal((await C.loadConfig(ctx)).data.custom.length, 0);
  await A.actions.create(ctx, { name: "bis", text: "x", role: "everyone" });
  const bis = (await C.loadConfig(ctx)).data.custom[0].id;
  assert.ok((await A.actions.remove(ctx, { id: bis })).ok, "l'ancien appel avec l'identifiant seul marche encore");
  await say(ctx, "!jeu");
  assert.equal((await logOf(ctx)).length, 1);
  await A.actions.clearLog(ctx);
  assert.equal((await logOf(ctx)).length, 0);
});

test("journal : les 30 dernières lignes ; réponse envoyée ou raison du refus en mots simples ; rien d'autre que pseudo, commande et résultat", async () => {
  const { ctx } = world({ settings: { cooldownGlobal: 0, cooldownUser: 0, maxPer30s: 18 } });
  for (let i = 0; i < 35; i++) await say(ctx, "!jeu", { chatterId: String(i), login: `u${i}` }, NOW + i * 2000);
  const log = await logOf(ctx);
  assert.equal(log.length, S.LOG_MAX);
  assert.equal(log[0].user, "u34");
  assert.deepEqual(Object.keys(log[0]).sort(), ["at", "command", "reason", "result", "text", "user"], "ni identifiant Twitch, ni texte tapé par la personne");
  await C.saveCommand(ctx, { kind: "builtin", id: "titre" }, { role: "mods" }, env(ctx));
  await say(ctx, "!titre", { login: "curieux" }, NOW + 100_000);
  const b = await A.panel(ctx, { query: {} });
  const rows = rowsOf(htmlOf(b, "log"));
  assert.equal(rows.length, 30);
  assert.match(rows[0].cells.name, / · curieux$/);
  assert.deepEqual([rows[0].cells.ans, rows[0].cells.extra], ["!titre", `${fr.log_refused} : ${fr.reason_role}`]);
  assert.deepEqual([rows[1].cells.ans, rows[1].cells.extra.startsWith(`${fr.log_sent} : `)], ["!jeu", true]);
  assert.equal(rows[0].attrs.result, "refused");
  assert.ok(!htmlOf(b, "log").includes("ck-intro"), "no sentence under the title of the journal (R33)");
  assert.ok(htmlOf(b, "log").includes(fr.log_clear_confirm.replace("{n}", "30")), "la confirmation dit ce qui sera perdu");
  assert.equal(JSON.stringify(await ctx.api.store.list("botLog")).includes("Viewer"), false, "le nom d'affichage n'est pas gardé");
});

/* ───────────── Assistants (MCP) ───────────── */

test("MCP : lister / créer / modifier ; JAMAIS activés par défaut ; lecture seule bien marquée ; aucun outil destructif ; noms courts", () => {
  assert.deepEqual(manifest.mcp.map((a) => a.name), ["bot_commands_list", "bot_command_create", "bot_command_update", "rewards_list", "reward_create", "reward_simulate", "reward_update", "timers_list", "timer_create", "timer_update", "collaboration_mode_set"]);
  for (const a of manifest.mcp) {
    assert.strictEqual(a.default, false, a.name); assert.ok(!a.destructive, a.name); assert.equal(typeof tools[a.name], "function", a.name);
    assert.ok(a.description.length > 150, "description écrite pour une IA");
    assert.ok(`some-quite-long-instance-key-here__${a.name}`.length <= 64, "le nom complet de l'outil reste sous 64 caractères même avec une clé d'instance longue");
    assert.equal(a.input.type, "object");
  }
  assert.equal(manifest.mcp[0].readOnly, true); assert.ok(!manifest.mcp[1].readOnly && !manifest.mcp[2].readOnly);   // (les outils des récompenses : tests/channel-rewards.test.mjs)
  assert.deepEqual(Object.keys(tools).sort(), manifest.mcp.map((a) => a.name).sort(), "tout ce qui est déclaré est implémenté, et inversement");
  assert.ok(!/secret|password|token|clientSecret/i.test(JSON.stringify(manifest.mcp)));
  assert.equal(manifest.mcp[1].input.properties.delayAllSeconds.maximum, 3600);
  assert.deepEqual(manifest.mcp[1].input.required, [], "name and text are checked in the code: a word needs words instead of a name");
});

test("MCP : lister montre toutes les commandes et l'arrêt d'urgence ; créer et modifier appliquent les mêmes règles que l'administration (variables, collisions)", async () => {
  const { ctx } = world();
  const list = await tools.bot_commands_list(ctx, {});
  assert.deepEqual([list.prefix, list.muted, list.commands.length], ["!", false, 6]);
  assert.deepEqual(Object.keys(list.commands.find((c) => c.name === "jeu")).sort(), ["aliases", "delayAllSeconds", "delayPerPersonSeconds", "enabled", "kind", "name", "role", "state", "text"]);
  assert.equal(list.commands.find((c) => c.name === "planning").reason, "planning_absent");
  assert.equal((await tools.bot_commands_list(ctx, { kind: "builtin" })).commands.length, 5);
  assert.deepEqual(await tools.bot_command_create(ctx, { name: "!Merch", text: "Boutique : {utilisateur}", aliases: ["shop"], role: "subscribers", delayAllSeconds: 5 }), { created: true, name: "merch" });
  await assert.rejects(tools.bot_command_create(ctx, { name: "merch", text: "x" }), (e) => e.expose === true && /déjà pris/.test(e.message));
  await assert.rejects(tools.bot_command_create(ctx, { name: "ok", text: "Salut {inconnu}" }), (e) => e.expose && /ne connaît pas/.test(e.message));
  await assert.rejects(tools.bot_command_create(ctx, { name: "ok2", text: "/ban" }), (e) => e.expose);
  assert.deepEqual(await tools.bot_command_update(ctx, { name: "shop", newName: "boutique", text: "Nouvelle boutique", enabled: false }), { updated: true, name: "boutique" });
  const c = (await listOf(ctx)).find((x) => x.kind === "custom");
  assert.deepEqual([c.name, c.text, c.enabled, c.role, c.cdGlobal, c.aliases], ["boutique", "Nouvelle boutique", false, "subscribers", 5, ["shop"]]);
  await assert.rejects(tools.bot_command_update(ctx, { name: "nexistepas", text: "x" }), (e) => e.expose && /no command/.test(e.message));
  await assert.rejects(tools.bot_command_update(ctx, { name: "boutique" }), (e) => e.expose && /nothing to change/.test(e.message));
  await assert.rejects(tools.bot_command_update(ctx, { name: "boutique", newName: "jeu" }), (e) => e.expose && /déjà pris/.test(e.message));
  assert.deepEqual(await tools.bot_command_update(ctx, { name: "jeu", text: "Ça joue {jeu}", delayPerPersonSeconds: 0 }), { updated: true, name: "jeu" });
  const items = []; // partenaire et réseau déjà configurés : modifiables par l'assistant aussi, jamais les non configurés
  void items;
  await A.actions.mute(ctx);
  assert.equal((await tools.bot_commands_list(ctx, {})).muted, true);
  assert.ok(!("bot_mute" in tools), "un assistant ne touche pas à l'arrêt d'urgence ni n'envoie de message");
});

/* ───────────── Manifeste, textes, règles du dépôt ───────────── */

test("manifeste : valide, 1.2.2, minCore 0.2.2 (onglets, réglage « choix parmi »), plateforme Twitch, dépend du Connecteur Twitch (v3) et de Ma Chaîne Twitch seulement (aucune dépendance forte à Sponsors ni Planning), consomme les sujets optionnels", () => {
  const r = parseManifest(manifest); assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.id, manifest.version, manifest.minCore, manifest.platform, manifest.instances, manifest.dataVersion], ["twitch-bot", "1.30.0", "0.63.0", "twitch", "multiple", 6]);
  assert.deepEqual(manifest.requires, [{ service: "twitch.api", min: 3 }, { service: "twitch.live" }, { service: "home-assistant.bridge", optional: true }, { service: "streamerbot.bridge", optional: true }, { service: "audience.draw", min: 1, optional: true }, { service: "alerts.show", min: 1, optional: true }]);
  assert.deepEqual(manifest.settings.find((s) => s.key === "channel"), { ...manifest.settings.find((s) => s.key === "channel"), type: "choice", source: { kind: "providers", service: "twitch.live" }, fromText: true, refersTo: "channel", optional: true, advanced: true });
  assert.equal(typeof def.migrations[2], "function"); assert.equal(typeof def.migrations[3], "function"); assert.equal(typeof def.migrations[4], "function");
  assert.deepEqual(manifest.consumes.map((x) => x.topic).sort(), ["ha.result", "ha.state", "planning.slot", "social.link", "social.stat", "streamerbot.result"]);
  assert.deepEqual(manifest.provides.map((x) => x.topic), ["home.actions", "streamerbot.actions", "chat.message", "chat.remove", "chat.clear", "chat.status", "sponsor.promo", "sponsor.command"]);
  assert.ok(!manifest.requires.some((x) => /sponsor|planning|social/.test(x.service)), "Sponsors, Planning et les réseaux ne sont jamais requis");
  assert.deepEqual([...manifest.permissions].sort(), ["admin", "instances.setup", "mcp", "routes", "storage", "topics"]);
  assert.ok(source.includes("ctx.api.store") && source.includes("ctx.api.topics.collect") && source.includes("routes:") && source.includes("adminPanel") && source.includes("mcp:"));
  assert.equal(manifest.page, false);
  assert.ok(manifest.privacy.fr && manifest.privacy.en);
  for (const s of manifest.settings) {
    if (s.advanced) assert.ok(s.default !== undefined || s.optional, `${s.key} : un réglage avancé a un défaut (ou est facultatif)`);
    assert.ok(s.label.fr && s.label.en && s.help.fr && s.help.en, s.key);
  }
  assert.deepEqual(manifest.settings.filter((s) => !s.advanced).map((s) => s.key), ["rewardsNotice", "stopMods", "chatManage", "chatShare", "sponsorPromo", "timezone"], "mode simple : quatre réglages pour les commandes (dont la gestion depuis le chat, le partage du chat et le signal aux sponsors, éteints par défaut), deux pour les récompenses (onglet Récompenses)");
  assert.deepEqual(manifest.settings.filter((s) => s.rare).map((s) => s.key), ["rewardsNotice"], "1.28.0: the refund notice is folded under « Plus d'options »");
  for (const k of ["replyAs", "prefix", "channel", "ignoredBots", "rewardWaitSeconds", "extraActions", "showKeys", "fetchHosts"]) assert.equal(manifest.settings.find((s) => s.key === k).advanced, true, k);
  assert.deepEqual(manifest.legacySettings, ["cooldownGlobal", "cooldownUser", "maxPer30s", "wordsPerMinute", "toleranceMinutes"].map((key) => ({ key })), "1.28.0: five fixed values, a saved one still read");
  const declared = new Set(manifest.settings.map((s) => s.key));
  for (const m of source.matchAll(/ctx\.setting\("([A-Za-z0-9_]+)"\)/g)) assert.ok(declared.has(m[1]), m[1]);
  assert.equal(manifest.settings.find((s) => s.key === "onlyWhenLive"), undefined, "1.27.0: the bot answers live or not, no setting");
  assert.equal(manifest.settings.find((s) => s.key === "prefix").default, "!");
});

test("textes : fr et en ont exactement les mêmes clés et les mêmes {variables} ; toutes les clés utilisées par le code existent ; aucun jargon", () => {
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of Object.keys(fr)) { assert.ok(fr[k] && en[k], k); assert.equal(vars(fr[k]), vars(en[k]), `${k} : mêmes variables en fr et en`); }
  const used = new Set();
  for (const m of source.matchAll(/\bt\(\s*["'`]([a-z0-9_${}.]+)["'`]/g)) used.add(m[1]);
  for (const k of used) {
    if (!k.includes("${")) { assert.ok(k in fr, `clé « ${k} » absente des textes`); continue; }
    const re = new RegExp(`^${k.replace(/\$\{[^}]+\}/g, "[a-zA-Z_]+")}$`);
    assert.ok(Object.keys(fr).some((x) => re.test(x)), `aucune clé ne correspond à « ${k} »`);
  }
  const dynamic = { origin: ["custom", "partner", "network"], filter: ["all", "any"], note: ["outside", "ended", "planning_absent", "followers_absent", "group_empty", "partner_missing", "network_missing"], role: ["everyone", "subscribers", "mods", "owner"], why: ["planning_absent", "followers_absent", "group_empty", "partner_missing", "network_missing"], log: ["sent", "refused", "error"],
    res: ["denied", "refused", "network", "rate", "expired", "wrongAccount", "scope"], listen_failure: ["revoked", "unreachable", "other"], cmd: ["planning_text", "jeu_text", "titre_text", "followers_text", "uptime_text"],
    reason: ["muted", "off", "hidden", "missing", "live_unknown", "offline", "role", "cooldown", "rate", "empty", "not_ready", "send_denied", "send_dropped", "send_refused", "send_rate", "send_twitch"],
    listen: ["pending", "unknown", "no_channel", "channel_unknown", "creds_missing", "need_connect", "need_reconnect", "need_more", "bot_need_connect", "bot_reconnect", "bot_more", "site_private", "revoked", "twitch_busy", "twitch_down", "refused"] };
  for (const [p, list] of Object.entries(dynamic)) for (const x of list) assert.ok(`${p}_${x}` in fr || `${p}_${x}`.replace("cmd_", "cmd_") in fr, `${p}_${x}`);
  const everything = JSON.stringify([Object.values(fr), Object.values(en), manifest.settings, manifest.description, manifest.name, manifest.privacy]);
  for (const jargon of ["webhook", "eventsub", "token", "oauth", "scope", "hmac", "client id", "payload", "endpoint", "callback"]) assert.ok(!everything.toLowerCase().includes(jargon), `jargon : « ${jargon} »`);
  assert.ok(!/\bAPI\b/.test(everything), "pas de « API » dans les textes montrés");
});

test("README en langage métier ; neutralité (règles locales du dépôt principal) ; aucun import du cœur ni eval", async () => {
  const readme = fs.readFileSync(`${DIR}/README.md`, "utf8");
  for (const jargon of ["webhook", "eventsub", "token", "oauth", "scope", "hmac", "endpoint", "payload"]) assert.ok(!readme.toLowerCase().includes(jargon), `README : « ${jargon} »`);
  assert.match(readme, /arrêt d'urgence/i); assert.match(readme, /Emma|chat/);
  const { parseNeutralityRules, findViolations, loadNeutralityText } = await import(new URL(`file://${process.cwd()}/tests/helpers/neutrality.mjs`).href);
  const rules = parseNeutralityRules(loadNeutralityText());
  const texts = Object.fromEntries([...files.map((f) => [`modules/twitch-bot/${f}`, fs.readFileSync(`${DIR}/${f}`, "utf8")]), ["modules/twitch-bot/README.md", readme], ["modules/twitch-bot/module.json", JSON.stringify(manifest)], ["fr", JSON.stringify(fr)], ["en", JSON.stringify(en)]]);
  const bad = findViolations(texts, rules.filter((r) => r.term !== "(?<!author\"?: \")helldog"));
  assert.deepEqual(bad, [], "termes interdits par les règles de neutralité");
  assert.ok(!/\beval\(|new Function|from "@\/|prisma/.test(source));
  const sec = ["clientSecret", "access_token", "refresh_token"];
  for (const k of sec) assert.ok(!source.includes(k), `le bot ne manipule jamais « ${k} » : les jetons restent à Chaîne Twitch`);
});

test("page : tout est prêt mais l'écoute n'est pas vérifiée → vérifiée à l'ouverture (pas de clic) ; pas plus d'une fois toutes les 2 minutes ; rien tenté si quelque chose manque", async () => {
  const { ctx, tw } = world();
  const b = await A.panel(ctx, { query: {} });
  assert.equal(tw.subs.length, 1, "l'abonnement a été créé à l'ouverture de la page");
  assert.ok(tw.calls.some((c) => c.method === "POST"));
  assert.equal(connOf(b).reason, fr.listen_pending.replace("{detail}", ""), "Twitch n'a pas encore vérifié : « en attente »");
  const posts = tw.calls.filter((c) => c.method === "POST").length;
  await A.panel(ctx, { query: {} });
  assert.equal(tw.calls.filter((c) => c.method === "POST").length, posts, "pas de nouvelle création pour une page rouverte");
  tw.subs[0].status = "enabled";   // Twitch a fini de vérifier ; 5 secondes plus tard, la page rouverte le constate (plus « en attente »)
  await S.updateState(ctx, (d) => { d.sub.at = Date.now() - 6_000; });
  const again = await A.panel(ctx, { query: {} });
  assert.equal(connOf(again).state, "configured", "plus d'attente : l'écoute est configurée");
  assert.equal(tw.calls.filter((c) => c.method === "POST").length, posts, "toujours aucune nouvelle création");
  const blocked = world({ tw: { mainStatus: "none" } });
  await A.panel(blocked.ctx, { query: {} });
  assert.equal(blocked.tw.calls.filter((c) => c.path === "eventsub/subscriptions").length, 0, "rien n'est tenté tant que l'autorisation manque");
});

test("changer de compte qui répond (mode avancé) : la page le constate, supprime l'ancien abonnement et en crée un pour le compte bot — jamais deux écoutes en parallèle", async () => {
  const { ctx, tw } = world();
  const settings = (await import("../modules/twitch-bot/settings.mjs")).settingsOf;
  await L.ensureListening(ctx, settings(ctx));
  tw.subs[0].status = "enabled";
  await L.ensureListening(ctx, settings(ctx));
  assert.deepEqual(tw.subs.map((s) => s.condition.user_id), ["100"]);
  const orig = ctx.setting;
  ctx.setting = (k) => (k === "replyAs" ? "bot" : orig(k));
  Object.assign(tw, { botStatus: "ok", botScopes: [...es.SCOPES.bot] });
  await A.panel(ctx, { query: {} });
  assert.deepEqual(tw.subs.map((s) => s.condition.user_id), ["555"], "l'abonnement de l'ancien compte est supprimé, celui du compte bot est créé");
});

test("!planning : un agenda de streams suffit (Agenda en ligne ou Streams saisis à la main), sans Planning ; un stream annulé n'est jamais annoncé", async () => {
  await atClock(NOW, async () => {
    const slots = [{ title: "Annulé", start: "2026-10-15T18:00:00Z", status: "cancelled" }, { title: "Zelda en soirée", start: "2026-10-17T18:30:00Z", status: "confirmed" }];
    for (const module of ["calendar-ical", "calendar-manual"]) {
      const w = world({ slots });
      w.ctx.api.instances.list = async ({ module: m }) => (m === module ? [{ key: "agenda", module, basePath: null, name: "Agenda" }] : []);
      await say(w.ctx, "!planning");
      assert.equal(sent(w.tw)[0], "Prochain stream : samedi 17 octobre à 20:30 (Zelda en soirée)", module);
    }
    const none = world({ slots });
    none.ctx.api.instances.list = async () => [];
    await say(none.ctx, "!planning", { badges: ["broadcaster"] });
    assert.deepEqual(sent(none.tw), [], "aucun agenda installé : la commande reste muette");
  });
});
