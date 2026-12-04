// Twitch bot 1.26.0: the chat feed for other modules (topics chat.message, chat.remove, sponsor.promo). No network: the fake world of the bot answers for Twitch and the other modules.
// Names are invented ("etoile_nord", "lune_douce", "Camille").
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { world, chat, entry, es, S, C, SRC, NOW, say, sent, fr, en } from "./helpers/botWorld.mjs";
import { assertConnectionStates } from "./helpers/connectionKit.mjs";

const DIR = new URL("../modules/twitch-bot", import.meta.url).pathname;
const manifest = JSON.parse(fs.readFileSync(`${DIR}/module.json`, "utf8"));
const def = (await import("../modules/twitch-bot/index.mjs")).default;
const F = await import("../modules/twitch-bot/chatfeed.mjs");
const L = await import("../modules/twitch-bot/listen.mjs");
const W = await import("../modules/twitch-bot/webhook.mjs");
const A = await import("../modules/twitch-bot/admin.mjs");
const { settingsOf } = await import("../modules/twitch-bot/settings.mjs");

const ON = { chatShare: true };
const feedWorld = (o = {}) => { const w = world({ ...o, settings: { ...ON, ...o.settings } }); return w; };
const listening = async (o = {}) => { const w = world(o); w.secret = await S.ensureSecret(w.ctx); return w; };
const KEYRE = /^[0-9a-f]{24}$/;
const read = (ctx, topic, q = {}, now = NOW) => F.records(ctx, settingsOf(ctx), topic, q, now);
const msg = (text, over = {}) => ({ ...es.parseChat({ message_id: `m${Math.random().toString(36).slice(2)}`, broadcaster_user_id: "100", chatter_user_id: "98765", chatter_user_login: "Etoile_Nord", chatter_user_name: "Etoile_Nord", message: { text, fragments: [{ type: "text", text }] }, color: "#FF4500", badges: [{ set_id: "subscriber", id: "12", info: "14" }, { set_id: "premium", id: "1", info: "" }] }, NOW), ...over });
const signed = (secret, body, { id = "msg-1", ts = new Date(NOW).toISOString(), type = "notification" } = {}) => ({
  headers: new Headers({ "twitch-eventsub-message-id": id, "twitch-eventsub-message-timestamp": ts, "twitch-eventsub-message-type": type, "twitch-eventsub-message-signature": es.sign(secret, id, ts, body) }), rawBody: body,
});
const post = (secret, body, opts = {}) => { const s = signed(secret, body, opts); return new Request("https://site.example.org/m/bot/webhook", { method: "POST", headers: s.headers, body }); };
const note = (type, event) => JSON.stringify({ subscription: { type, status: "enabled" }, event });

/* ───────────── parseChat ───────────── */

const EVENT = { message_id: "mid-1", broadcaster_user_id: "100", chatter_user_id: "200", chatter_user_login: "Lune_Douce", chatter_user_name: "Lune_Douce", message_type: "text", source_broadcaster_user_id: null,
  message: { text: "Bonjour Camille Kappa", fragments: [{ type: "text", text: "Bonjour Camille " }, { type: "emote", text: "Kappa", emote: { id: "25", emote_set_id: "0", owner_id: "" } }] },
  color: "#1E90FF", badges: [{ set_id: "moderator", id: "1", info: "" }, { set_id: "subscriber", id: "6", info: "6" }] };

test("parseChat : les champs d'avant gardent exactement leur valeur ; la couleur, les morceaux, les badges avec leur id et l'heure s'ajoutent", () => {
  const c = es.parseChat(EVENT, NOW);
  const old = { messageId: c.messageId, broadcasterId: c.broadcasterId, chatterId: c.chatterId, login: c.login, name: c.name, text: c.text, kind: c.kind, foreign: c.foreign, badges: c.badges };
  assert.deepEqual(old, { messageId: "mid-1", broadcasterId: "100", chatterId: "200", login: "lune_douce", name: "Lune_Douce", text: "Bonjour Camille Kappa", kind: "text", foreign: false, badges: ["moderator", "subscriber"] });
  assert.equal(c.color, "#1E90FF"); assert.equal(c.ts, NOW);
  assert.deepEqual(c.badgeIds, [{ set_id: "moderator", id: "1" }, { set_id: "subscriber", id: "6" }]);
  assert.deepEqual(c.fragments, [{ type: "text", text: "Bonjour Camille ", emoteId: "" }, { type: "emote", text: "Kappa", emoteId: "25" }]);
  assert.equal(es.levelOf(c), 2, "le rôle se lit toujours dans `badges`");
  assert.equal(es.parseChat({ ...EVENT, message: { text: "x" } }).fragments.length, 0, "sans morceaux, une liste vide (le partage ne garde rien)");
  assert.equal(es.parseChat({ ...EVENT, source_broadcaster_user_id: "555" }).foreign, true);
  const noTime = es.parseChat(EVENT); assert.ok(Number.isFinite(noTime.ts));
});

test("parseChat : une couleur invalide devient « » ; des morceaux hostiles (HTML, énormes, types inconnus, identifiants piégés) sont bornés et nettoyés", () => {
  for (const bad of ["red", "#12345", "#1234567", "#GGGGGG", "ff0000", 123, null, undefined, { a: 1 }, "#FF00FF; x", "#ff00ff\n"]) assert.equal(es.parseChat({ ...EVENT, color: bad }, NOW).color, "", String(bad));
  assert.equal(es.parseChat({ ...EVENT, color: "#aabbcc" }, NOW).color, "#aabbcc");
  const html = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
  const f = es.parseChat({ ...EVENT, message: { text: html, fragments: [{ type: "text", text: html }] } }, NOW).fragments;
  assert.deepEqual(f, [{ type: "text", text: html, emoteId: "" }], "du texte tel quel : jamais interprété, jamais transformé en autre chose (c'est au lecteur de l'échapper)");
  const huge = es.parseChat({ ...EVENT, message: { text: "a", fragments: [{ type: "text", text: "x".repeat(100_000) }, { type: "text", text: "y" }] } }, NOW).fragments;
  assert.equal(huge.reduce((n, p) => n + p.text.length, 0), 300, "300 caractères en tout");
  const many = es.parseChat({ ...EVENT, message: { text: "a", fragments: Array.from({ length: 400 }, (_, i) => ({ type: "text", text: `${i % 10}` })) } }, NOW).fragments;
  assert.ok(many.length <= 60, `${many.length} morceaux`);
  const kinds = es.parseChat({ ...EVENT, message: { text: "a", fragments: [{ type: "mention", text: "@Camille" }, { type: "cheermote", text: "Cheer100" }, { type: "weird", text: "z" }, { type: "emote", text: "A", emote: { id: "../../x" } }, { type: "emote", text: "B", emote: { id: "x".repeat(200) } }, { type: "emote", text: "C" }, { type: "emote", text: "D", emote: { id: "emotesv2_abc123" } }, null, 5, "x", { type: "text" }, { type: "text", text: 7 }] } }, NOW).fragments;
  assert.deepEqual(kinds.map((p) => p.type), ["text", "text", "text", "text", "text", "text", "emote"], "seuls text et emote existent ; une emote sans identifiant sûr devient du texte");
  assert.deepEqual(kinds.at(-1), { type: "emote", text: "D", emoteId: "emotesv2_abc123" });
  assert.equal(kinds.find((p) => p.text === "z").type, "text");
  const ctl = es.parseChat({ ...EVENT, message: { text: "a", fragments: [{ type: "text", text: "a\u0000b\u0007c‮d⁦e\n" }] } }, NOW).fragments;
  assert.equal(ctl[0].text, "abcde", "caractères de contrôle et marques de sens d'écriture retirés");
  const badges = es.parseChat({ ...EVENT, badges: [...Array.from({ length: 40 }, (_, i) => ({ set_id: `b${i}`, id: "1" })), { set_id: "<x>", id: "1" }, { set_id: "ok", id: "a b" }, null] }, NOW).badgeIds;
  assert.equal(badges.length, 6, "6 badges au plus");
  assert.ok(badges.every((b) => /^[A-Za-z0-9_.:-]+$/.test(b.set_id)), "caractères sûrs seulement");
  assert.equal(es.parseChat({ ...EVENT, badges: "oops" }, NOW).badgeIds.length, 0);
});

test("parseBody : les deux nouveaux types donnent une suppression ({ messageId } ou { login }) ; un type inconnu reste ignoré comme avant", () => {
  const del = es.parseBody("notification", note(es.TYPE_DELETE, { broadcaster_user_id: "100", target_user_id: "98765", target_user_login: "Etoile_Nord", message_id: "mid-9" }), { at: NOW });
  assert.deepEqual(del, { kind: "remove", remove: { messageId: "mid-9", ts: NOW } }, "sans l'identifiant de la personne");
  const clr = es.parseBody("notification", note(es.TYPE_CLEAR, { broadcaster_user_id: "100", target_user_id: "98765", target_user_login: "Etoile_Nord" }), { at: NOW });
  assert.deepEqual(clr, { kind: "remove", remove: { targetId: "98765", ts: NOW } }, "l'identifiant sert à fabriquer la clé, il ne sort jamais");
  assert.deepEqual(es.parseBody("notification", note(es.TYPE_CLEAR_ALL, { broadcaster_user_id: "100" }), { at: NOW }), { kind: "remove", remove: { all: true, ts: NOW } });
  assert.equal(es.parseBody("notification", note(es.TYPE_DELETE, { message_id: "" })).kind, "invalid");
  assert.equal(es.parseBody("notification", note(es.TYPE_CLEAR, {})).kind, "invalid");
  assert.equal(es.parseBody("notification", note("channel.follow", {})).kind, "ignored");
  assert.equal(es.parseBody("notification", note(es.TYPE, EVENT)).kind, "chat");
});

test("abonnements : les mêmes fonctions servent les deux nouveaux types ; sans type, c'est le chat comme avant", () => {
  const ids = { broadcasterId: "100", userId: "100" }, cb = "https://site.example.org/m/bot/webhook";
  assert.equal(es.subscriptionBody({ ...ids, callback: cb, secret: "S" }).type, es.TYPE);
  assert.deepEqual(es.listRequest().query, { type: es.TYPE });
  for (const type of es.FEED_TYPES) {
    const b = es.createRequest({ ...ids, callback: cb, secret: "S", type }).body;
    assert.deepEqual(b, { type, version: "1", condition: { broadcaster_user_id: "100", user_id: "100" }, transport: { method: "webhook", callback: cb, secret: "S" } });
    assert.deepEqual(es.listRequest(type).query, { type });
    const sub = { id: "a", status: "enabled", type, condition: b.condition, transport: { method: "webhook", callback: cb } };
    assert.equal(es.classify({ data: [sub] }, { callback: cb, ...ids, type }).state, "enabled");
    assert.equal(es.classify({ data: [sub] }, { callback: cb, ...ids }).state, "missing", "un abonnement de suppression n'est jamais pris pour celui du chat");
  }
});

/* ───────────── Identité : sans réglage, rien ne change ───────────── */

test("identité : réglages éteints, un message, une suppression et un effacement signés ne laissent rien, ne demandent rien à Twitch ; les commandes répondent comme avant", async () => {
  const { ctx, tw, secret } = await listening();
  const s = settingsOf(ctx);
  assert.deepEqual([s.chatShare, s.sponsorPromo], [false, false]);
  const before = JSON.stringify(await S.readState(ctx));
  const body = note(es.TYPE, { ...EVENT, message: { text: "!jeu", fragments: [{ type: "text", text: "!jeu" }] } });
  const first = await W.handle(post(secret, body, { id: "i1" }), ctx, { now: NOW }); await first.done;
  assert.equal(first.response.status, 204);
  assert.deepEqual(sent(tw), ["On joue à Zelda."]);
  const talk = await W.handle(post(secret, note(es.TYPE, EVENT), { id: "i2" }), ctx, { now: NOW }); await talk.done;
  for (const [id, type, ev] of [["i3", es.TYPE_DELETE, { message_id: "mid-1" }], ["i4", es.TYPE_CLEAR, { target_user_id: "98765" }], ["i5", es.TYPE_CLEAR_ALL, {}]]) {
    const r = await W.handle(post(secret, note(type, ev), { id }), ctx, { now: NOW }); await r.done;
    assert.equal(r.response.status, 204);
  }
  assert.deepEqual(F.counts(ctx), { message: 0, remove: 0, clear: 0, promo: 0 });
  for (const topic of ["chat.message", "chat.remove", "chat.clear", "sponsor.promo"]) assert.deepEqual(await read(ctx, topic), [], topic);
  const calls = tw.calls.length;
  assert.deepEqual(await L.ensureFeedListening(ctx, s), { code: "off" });
  assert.equal(tw.calls.length, calls, "aucune demande à Twitch");
  const after = JSON.parse(JSON.stringify(await S.readState(ctx)));
  delete after.lastMessageAt;
  assert.equal(JSON.stringify(after), before, "l'état gardé n'a pas bougé (hors « dernier message reçu », comme avant)");
  assert.equal(after.feedSub, undefined); assert.equal(after.feedSalt, undefined, "pas de sel fabriqué tant que le partage est éteint");
  assert.ok(!tw.calls.some((c) => c.body && es.FEED_TYPES.includes(c.body.type)));
});

test("identité : la page du bot ne montre aucune carte « Chat pour d'autres modules » tant que le réglage est éteint", async () => {
  const { ctx } = world();
  const conns = (await A.panel(ctx, { query: {} })).filter((b) => b.type === "connection");
  assert.deepEqual(conns.map((c) => c.id), ["chat"]);
});

/* ───────────── Les filtres ───────────── */

test("filtres : jamais une commande (« ! » ou le signe du bot), un bot de la liste (connu ou ajouté), un message du bot lui-même ni celui d'un autre chat", async () => {
  const w = feedWorld({ settings: { prefix: "?", ignoredBots: "robot_gentil" } });
  const { ctx } = w, s = settingsOf(ctx);
  const keep = async (text, over) => F.onChat(ctx, s, msg(text, over), { now: NOW });
  assert.equal(await keep("!planning"), false);
  assert.equal(await keep("?jeu"), false, "le signe réglé du bot");
  assert.equal(await keep("!"), false);
  assert.equal(await keep("coucou", { login: "nightbot" }), false, "bot connu");
  assert.equal(await keep("coucou", { login: "robot_gentil" }), false, "bot ajouté");
  assert.equal(await keep("   "), false);
  S.rememberSent(ctx, "out-1");
  assert.equal(await keep("la voix du bot", { messageId: "out-1" }), false, "un message que le bot a envoyé");
  S.rememberSaid(ctx, "Découvrez Tesla", NOW);
  assert.equal(await keep("Découvrez Tesla"), false, "le même texte juste après un envoi du bot");
  assert.equal(await keep("coucou", { broadcasterId: "999" }), false, "une autre chaîne que la nôtre");
  assert.equal(await keep("salut du chat partagé", { foreign: true }), false, "un message d'une autre chaîne (chat partagé)");
  assert.equal(await keep("salut tout le monde"), true);
  const out = await read(ctx, "chat.message");
  assert.deepEqual(out.map((m) => m.frags), [["t:salut tout le monde"]]);
  assert.equal(await F.onChat(ctx, { ...s, chatShare: false }, msg("x"), { now: NOW }), false, "réglage éteint : rien");
});

test("filtres : avec un compte bot séparé, ce que dit ce compte n'est pas partagé ; avec le compte de la chaîne, ce que la personne tape elle-même l'est", async () => {
  const bot = feedWorld({ settings: { replyAs: "bot" }, tw: { botStatus: "ok", botScopes: [...es.SCOPES.bot] } });
  assert.equal(await F.onChat(bot.ctx, settingsOf(bot.ctx), msg("je suis le bot", { chatterId: "555", broadcasterId: "100" }), { now: NOW }), false);
  assert.equal(await F.onChat(bot.ctx, settingsOf(bot.ctx), msg("je suis une personne", { chatterId: "300" }), { now: NOW }), true);
  const own = feedWorld();
  assert.equal(await F.onChat(own.ctx, settingsOf(own.ctx), msg("la chaîne parle", { chatterId: "100" }), { now: NOW }), true);
});

/* ───────────── Le tampon ───────────── */

test("tampon : 100 messages au plus, 5 minutes au plus, du plus ancien au plus récent ; `from` (inclus) et `limit` ; rien en base ni dans le journal", async () => {
  const { ctx } = feedWorld(), s = settingsOf(ctx);
  for (let i = 0; i < 130; i++) await F.onChat(ctx, s, msg(`m${i}`, { messageId: `id${i}`, ts: NOW + i * 1000 }), { now: NOW + i * 1000 });
  const all = await read(ctx, "chat.message", { limit: 200 });
  assert.equal(all.length, 100);
  assert.equal(all[0].id, "id30"); assert.equal(all.at(-1).id, "id129");
  assert.ok(all.every((m, i) => i === 0 || m.ts >= all[i - 1].ts), "chronologique");
  assert.equal((await read(ctx, "chat.message", { limit: 5 })).map((m) => m.id).join(), "id125,id126,id127,id128,id129", "les plus récents, dans l'ordre");
  assert.deepEqual((await read(ctx, "chat.message", { from: new Date(NOW + 127_000) })).map((m) => m.id), ["id127", "id128", "id129"], "le début est inclus");
  assert.equal((await read(ctx, "chat.message", { from: "2099-01-01T00:00:00Z" })).length, 0);
  assert.equal((await read(ctx, "chat.message", { from: "pas une date", limit: 200 })).length, 100, "une date illisible : tout");
  const some = F.records(ctx, s, "chat.message", { limit: 200 }, NOW + 129_000 + 4 * 60_000);
  assert.ok(some.length > 0 && some.length < 100, `${some.length} messages encore frais`);
  assert.equal(F.records(ctx, s, "chat.message", { limit: 200 }, NOW + 129_000 + 5 * 60_000 + 1).length, 0);
  const stored = JSON.stringify(await ctx.api.store.list("botState", { limit: 5 }));
  assert.ok(!stored.includes("id129") && !stored.includes("m129"), "rien du chat dans le stockage");
  assert.equal((await S.readLog(ctx)).length, 0, "rien dans le journal");
});

test("tampon : les suppressions sont aussi bornées (100, 5 minutes), les effacements (20), une promotion de partenaire (50) ; le réglage éteint ne sert rien", async () => {
  const { ctx } = feedWorld({ settings: { sponsorPromo: true } }), s = settingsOf(ctx);
  for (let i = 0; i < 130; i++) await F.onRemove(ctx, s, { messageId: `x${i}`, ts: NOW + i }, { now: NOW + i });
  assert.equal((await read(ctx, "chat.remove", { limit: 200 })).length, 100);
  for (let i = 0; i < 30; i++) await F.onRemove(ctx, s, { all: true, ts: NOW + i }, { now: NOW + i });
  assert.equal((await read(ctx, "chat.clear", { limit: 200 })).length, 20);
  for (let i = 0; i < 70; i++) F.onPartnerPromo(ctx, s, `p${i}`, { now: NOW + i });
  assert.equal((await read(ctx, "sponsor.promo", { limit: 200 })).length, 50);
  assert.equal(F.records(ctx, s, "chat.remove", { limit: 200 }, NOW + 6 * 60_000).length, 0);
  for (const t of ["chat.remove", "chat.clear"]) assert.equal(F.records(ctx, { ...s, chatShare: false }, t, {}, NOW).length, 0);
  assert.equal(F.records(ctx, { ...s, sponsorPromo: false }, "sponsor.promo", {}, NOW).length, 0);
  assert.equal(F.records(ctx, s, "autre.sujet", {}, NOW).length, 0);
});

/* ───────────── chat.remove ───────────── */

test("chat.remove et chat.clear : par id, le message quitte le tampon ; par clé, tous les messages de la personne ; un effacement vide le tampon", async () => {
  const { ctx } = feedWorld(), s = settingsOf(ctx);
  await F.onChat(ctx, s, msg("un", { messageId: "a1", chatterId: "111" }), { now: NOW });
  await F.onChat(ctx, s, msg("deux", { messageId: "a2", chatterId: "222" }), { now: NOW + 1 });
  await F.onChat(ctx, s, msg("trois", { messageId: "a3", chatterId: "111" }), { now: NOW + 2 });
  const [m1, , m3] = await read(ctx, "chat.message");
  assert.equal(m1.key, m3.key, "la même personne a la même clé"); assert.match(m1.key, KEYRE);
  await F.onRemove(ctx, s, { messageId: "a2", ts: NOW + 3 }, { now: NOW + 3 });
  assert.deepEqual((await read(ctx, "chat.message")).map((m) => m.id), ["a1", "a3"]);
  assert.deepEqual(await read(ctx, "chat.remove"), [{ id: "a2", key: "", ts: new Date(NOW + 3).toISOString() }]);
  await F.onRemove(ctx, s, { targetId: "111", ts: NOW + 4 }, { now: NOW + 4 });
  assert.deepEqual(await read(ctx, "chat.message"), []);
  assert.deepEqual((await read(ctx, "chat.remove")).at(-1), { id: "", key: m1.key, ts: new Date(NOW + 4).toISOString() }, "la clé publiée est celle des messages, jamais l'identifiant");
  await F.onChat(ctx, s, msg("quatre", { messageId: "a4" }), { now: NOW + 5 });
  await F.onRemove(ctx, s, { all: true, ts: NOW + 6 }, { now: NOW + 6 });
  assert.deepEqual(await read(ctx, "chat.message"), []);
  assert.deepEqual(await read(ctx, "chat.clear"), [{ ts: new Date(NOW + 6).toISOString() }]);
  assert.equal(await F.onRemove(ctx, s, {}, { now: NOW }), false);
  assert.equal(await F.onRemove(ctx, { ...s, chatShare: false }, { messageId: "z" }, { now: NOW }), false);
});

test("clé de la personne : salée par site, la même d'un message à l'autre, différente d'un site à l'autre, impossible à retrouver depuis l'identifiant", async () => {
  const a = feedWorld();
  const ka = await F.keyOf(a.ctx, "98765"), ka2 = await F.keyOf(a.ctx, "98765");
  const saltA = (await S.readState(a.ctx)).feedSalt;
  const b = feedWorld();   // another site: its own memory and its own state
  const kb = await F.keyOf(b.ctx, "98765");
  assert.equal(ka, ka2); assert.match(ka, KEYRE);
  assert.notEqual(ka, kb, "un autre sel, une autre clé");
  assert.ok(!ka.includes("98765"));
  const sha = (await import("node:crypto")).createHash("sha256").update("98765").digest("hex").slice(0, 24);
  assert.notEqual(ka, sha, "pas un simple hachage de l'identifiant");
  assert.ok(saltA.length >= 32); assert.notEqual(saltA, (await S.readState(b.ctx)).feedSalt);
});

/* ───────────── Ce qui sort ───────────── */

test("sortie : exactement les champs du contrat, jamais un identifiant interne, un jeton ou le texte d'une commande", async () => {
  const { ctx } = feedWorld({ sponsors: [entry("p1", "tesla", "Tesla")] });
  const s = settingsOf(ctx);
  await F.onChat(ctx, s, msg("Salut Kappa", { messageId: "pub-1", chatterId: "98765", broadcasterId: "100", fragments: [{ type: "text", text: "Salut ", emoteId: "" }, { type: "emote", text: "Kappa", emoteId: "25" }] }), { now: NOW });
  await F.onRemove(ctx, s, { messageId: "pub-0", ts: NOW }, { now: NOW });
  await F.onRemove(ctx, s, { targetId: "98765", ts: NOW }, { now: NOW });
  await F.onRemove(ctx, s, { all: true, ts: NOW }, { now: NOW });
  const [m] = await F.records(ctx, s, "chat.message", {}, NOW);
  assert.equal(m, undefined, "l'effacement a vidé le tampon");
  await F.onChat(ctx, s, msg("Salut Kappa", { messageId: "pub-2", chatterId: "98765", fragments: [{ type: "text", text: "Salut ", emoteId: "" }, { type: "emote", text: "Kappa", emoteId: "25" }] }), { now: NOW + 1 });
  const [n] = await read(ctx, "chat.message", {}, NOW + 1);
  assert.deepEqual(Object.keys(n).sort(), ["badges", "color", "display", "frags", "id", "key", "login", "ts"]);
  assert.deepEqual(n.badges, ["subscriber", "premium"]);
  assert.equal(n.color, "#FF4500"); assert.equal(n.display, "Etoile_Nord"); assert.equal(n.login, "etoile_nord");
  assert.match(n.key, KEYRE);
  assert.deepEqual(n.frags, ["t:Salut ", "e:25:Kappa"]);
  assert.deepEqual(F.decodeFrags(n.frags), [{ t: "text", v: "Salut " }, { t: "emote", id: "25", name: "Kappa" }]);
  assert.equal(n.ts, new Date(NOW).toISOString(), "l'heure de réception");
  const none = await F.onChat(ctx, s, msg("sans couleur", { color: "", messageId: "pub-3" }), { now: NOW + 2 });
  assert.equal(none, true);
  assert.equal((await read(ctx, "chat.message", {}, NOW + 2)).at(-1).color, "", "pas de couleur : chaîne vide, le champ reste");
  const everything = JSON.stringify([await read(ctx, "chat.message", {}, NOW + 2), await read(ctx, "chat.remove", {}, NOW + 2), await read(ctx, "chat.clear", {}, NOW + 2)]);
  for (const forbidden of ["98765", "chatterId", "broadcasterId", "chatter_user", "broadcaster_user", "target", "secret", "token", "access", "badgeIds", "foreign", "salt"]) assert.ok(!everything.includes(forbidden), `la sortie contient « ${forbidden} »`);
  const walk = (x, path = "") => { if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) walk(v, `${path}.${k}`); else assert.ok(["string", "number", "boolean"].includes(typeof x), `${path} : ${typeof x}`); };
  walk(await read(ctx, "chat.message", {}, NOW + 2)); walk(await read(ctx, "chat.remove", {}, NOW + 2));
  const long = es.parseChat({ ...EVENT, chatter_user_name: "N".repeat(60), message: { text: "a", fragments: [{ type: "text", text: "z".repeat(1000) }] } }, NOW);
  await F.onChat(ctx, s, { ...long, messageId: "pub-4" }, { now: NOW + 3 });
  const last = (await read(ctx, "chat.message", {}, NOW + 3)).at(-1);
  assert.equal(last.display.length, 40); assert.equal(F.decodeFrags(last.frags).map((f) => f.v ?? f.name).join("").length, 300);
});

/* ───────────── La porte d'entrée : réception signée ───────────── */

test("webhook : message, suppression, effacement d'une personne et du chat signés arrivent dans le tampon quand le réglage est allumé ; un mauvais secret est refusé ; un même identifiant n'est compté qu'une fois", async () => {
  const { ctx, secret } = await listening({ settings: ON });
  const msgBody = note(es.TYPE, { ...EVENT, chatter_user_id: "98765", message_id: "w1", message: { text: "Bonjour Camille", fragments: [{ type: "text", text: "Bonjour Camille" }] } });
  const a = await W.handle(post(secret, msgBody, { id: "e1" }), ctx, { now: NOW }); await a.done;
  assert.equal(a.response.status, 204);
  const dup = await W.handle(post(secret, msgBody, { id: "e1" }), ctx, { now: NOW }); await dup.done;
  assert.equal((await W.handle(post("mauvais", msgBody, { id: "e2" }), ctx, { now: NOW })).response.status, 403);
  let out = await read(ctx, "chat.message");
  assert.deepEqual(out.map((m) => [m.id, m.login, m.ts]), [["w1", "lune_douce", new Date(NOW).toISOString()]]);
  const key = out[0].key;
  const b = await W.handle(post(secret, note(es.TYPE_DELETE, { broadcaster_user_id: "100", target_user_id: "98765", target_user_login: "lune_douce", message_id: "w1" }), { id: "e3" }), ctx, { now: NOW + 5 }); await b.done;
  assert.equal(b.response.status, 204);
  assert.deepEqual(await read(ctx, "chat.message"), []);
  assert.deepEqual(await read(ctx, "chat.remove"), [{ id: "w1", key: "", ts: new Date(NOW + 5).toISOString() }]);
  const c = await W.handle(post(secret, note(es.TYPE_CLEAR, { broadcaster_user_id: "100", target_user_id: "98765", target_user_login: "Lune_Douce" }), { id: "e4" }), ctx, { now: NOW + 6 }); await c.done;
  assert.deepEqual((await read(ctx, "chat.remove")).at(-1), { id: "", key, ts: new Date(NOW + 6).toISOString() }, "la même clé que les messages de cette personne");
  const again = await W.handle(post(secret, note(es.TYPE_CLEAR, { target_user_id: "x" }), { id: "e4" }), ctx, { now: NOW + 7 }); await again.done;
  assert.equal((await read(ctx, "chat.remove")).length, 2, "même identifiant : une seule fois");
  const all = await W.handle(post(secret, note(es.TYPE_CLEAR_ALL, { broadcaster_user_id: "100" }), { id: "e7" }), ctx, { now: NOW + 8 }); await all.done;
  assert.deepEqual(await read(ctx, "chat.clear"), [{ ts: new Date(NOW + 8).toISOString() }]);
  assert.equal((await W.handle(post(secret, note(es.TYPE_DELETE, { message_id: "" }), { id: "e5" }), ctx, { now: NOW })).response.status, 400);
  assert.equal((await W.handle(post(secret, note(es.TYPE_DELETE, { message_id: "q" }), { id: "e6", ts: new Date(NOW - 11 * 60_000).toISOString() }), ctx, { now: NOW })).response.status, 403);
});

test("webhook : une commande tapée dans le chat répond comme avant ET n'est jamais partagée ; le message d'une personne l'est", async () => {
  const { ctx, tw, secret } = await listening({ settings: ON });
  const cmd = await W.handle(post(secret, note(es.TYPE, { ...EVENT, message_id: "c1", message: { text: "!jeu", fragments: [{ type: "text", text: "!jeu" }] } }), { id: "k1" }), ctx, { now: NOW }); await cmd.done;
  assert.deepEqual(sent(tw), ["On joue à Zelda."]);
  assert.deepEqual(await read(ctx, "chat.message"), []);
  const hi = await W.handle(post(secret, note(es.TYPE, { ...EVENT, message_id: "c2" }), { id: "k2" }), ctx, { now: NOW + 10 }); await hi.done;
  assert.equal((await read(ctx, "chat.message")).length, 1);
});

/* ───────────── T-041 : la promotion d'un partenaire ───────────── */

test("sponsor.promo : une commande de partenaire vraiment postée publie { sponsorId, ts } ; refusée, ou réglage éteint, rien", async () => {
  const on = world({ sponsors: [entry("p1", "tesla", "Tesla")], settings: { sponsorPromo: true } });
  const e = { src: await SRC.gather(on.ctx, "emma"), t: on.ctx.t, prefix: "!" };
  assert.equal((await C.saveSourced(on.ctx, "partner", "p1", { enabled: true }, e)).ok, true);
  await say(on.ctx, "!tesla");
  assert.deepEqual(sent(on.tw), ["Découvrez mon parrainage Tesla : site.example.org/sponsors/tesla"]);
  assert.deepEqual(await read(on.ctx, "sponsor.promo"), [{ sponsorId: "p1", ts: new Date(NOW).toISOString() }]);
  await say(on.ctx, "!tesla", { chatterId: "2" }, NOW + 1000);   // l'attente de la commande la refuse : rien de plus
  assert.equal((await read(on.ctx, "sponsor.promo")).length, 1);
  await say(on.ctx, "!jeu", { chatterId: "3" }, NOW + 2000);
  assert.equal((await read(on.ctx, "sponsor.promo")).length, 1, "une commande qui n'est pas celle d'un partenaire ne publie rien");
  const off = world({ sponsors: [entry("p1", "tesla", "Tesla")] });
  assert.equal((await C.saveSourced(off.ctx, "partner", "p1", { enabled: true }, { src: await SRC.gather(off.ctx, "emma"), t: off.ctx.t, prefix: "!" })).ok, true);
  await say(off.ctx, "!tesla");
  assert.equal(sent(off.tw).length, 1);
  assert.deepEqual(await read(off.ctx, "sponsor.promo"), []);
  assert.deepEqual(F.counts(off.ctx), { message: 0, remove: 0, clear: 0, promo: 0 });
  const muted = world({ sponsors: [entry("p1", "tesla", "Tesla")], settings: { sponsorPromo: true } });
  await C.saveSourced(muted.ctx, "partner", "p1", { enabled: true }, { src: await SRC.gather(muted.ctx, "emma"), t: muted.ctx.t, prefix: "!" });
  await S.setMuted(muted.ctx, true);
  await say(muted.ctx, "!tesla");
  assert.deepEqual(await read(muted.ctx, "sponsor.promo"), [], "arrêt d'urgence : rien n'a été posté, rien n'est signalé");
});

/* ───────────── Les abonnements ───────────── */

const feedCalls = (tw, method) => tw.calls.filter((c) => c.path === "eventsub/subscriptions" && c.method === method && es.FEED_TYPES.includes(c.body?.type ?? c.query?.type));

test("abonnements : allumé, les trois types sont créés (même adresse, même secret) ; vérifiés, ils deviennent « listening » ; rien n'est recréé quand ils existent", async () => {
  const { ctx, tw } = feedWorld(), s = settingsOf(ctx);
  assert.deepEqual(await L.ensureFeedListening(ctx, s), { code: "pending" });
  const made = tw.calls.filter((c) => c.method === "POST");
  assert.deepEqual(made.map((c) => c.body.type).sort(), [...es.FEED_TYPES].sort());
  assert.equal(made.length, 3);
  assert.ok(made.every((c) => c.body.transport.callback === "https://site.example.org/m/bot/webhook" && c.body.transport.secret === tw.lastSecret && c.body.version === "1" && c.body.condition.broadcaster_user_id === "100"));
  assert.equal((await S.readState(ctx)).feedSub.code, "pending");
  for (const x of tw.subs) x.status = "enabled";
  assert.deepEqual(await L.ensureFeedListening(ctx, s), { code: "listening" });
  const n = tw.calls.filter((c) => c.method === "POST").length;
  assert.deepEqual(await L.ensureFeedListening(ctx, s), { code: "listening" });
  assert.equal(tw.calls.filter((c) => c.method === "POST").length, n, "pas de doublon");
  assert.equal((await S.readState(ctx)).feedSub.code, "listening");
  assert.equal(tw.subs.filter((x) => x.type === es.TYPE).length, 0, "l'abonnement du chat n'est ni créé ni touché par celui-ci");
});

test("abonnements : refus de Twitch → need_scope ; Twitch muet → twitch_down ; chat pas prêt → need_chat ; éteint après avoir été allumé, les deux sont retirés", async () => {
  const denied = feedWorld({ tw: { createStatus: 403 } });
  assert.equal((await L.ensureFeedListening(denied.ctx, settingsOf(denied.ctx))).code, "need_scope");
  const refused = feedWorld({ tw: { createStatus: 400 } });
  assert.equal((await L.ensureFeedListening(refused.ctx, settingsOf(refused.ctx))).code, "refused");
  const down = feedWorld({ tw: { listDown: true } });
  assert.equal((await L.ensureFeedListening(down.ctx, settingsOf(down.ctx))).code, "twitch_down");
  const notReady = feedWorld({ tw: { mainStatus: "none" } });
  assert.equal((await L.ensureFeedListening(notReady.ctx, settingsOf(notReady.ctx))).code, "need_chat");
  assert.equal(notReady.tw.calls.filter((c) => c.method === "POST").length, 0);
  const { ctx, tw } = feedWorld();
  await L.ensureFeedListening(ctx, settingsOf(ctx));
  for (const x of tw.subs) x.status = "enabled";
  assert.equal(tw.subs.length, 3);
  const real = ctx.setting;
  ctx.setting = (k) => (k === "chatShare" ? false : real(k));
  assert.deepEqual(await L.ensureFeedListening(ctx, settingsOf(ctx)), { code: "off" });
  assert.equal(tw.subs.length, 0, "les trois abonnements sont retirés");
  assert.equal((await S.readState(ctx)).feedSub.code, "off");
  const calls = tw.calls.length;
  await L.ensureFeedListening(ctx, settingsOf(ctx));
  assert.equal(tw.calls.length, calls, "puis plus rien à faire");
});

test("abonnements : la tâche des 10 minutes les vérifie ; retirer l'instance retire aussi les deux abonnements", async () => {
  const { ctx, tw } = feedWorld();
  await def.tasks.listen.run(ctx);
  assert.ok(es.FEED_TYPES.every((t) => tw.subs.some((x) => x.type === t)));
  await def.hooks.onInstanceDelete(ctx);
  assert.equal(tw.subs.filter((x) => es.FEED_TYPES.includes(x.type)).length, 0);
});

/* ───────────── La page : l'état en mots simples (R33) ───────────── */

const connOf = (blocks, id) => blocks.find((b) => b.type === "connection" && b.id === id);
async function listeningFeed(o = {}) {
  const w = feedWorld(o), s = settingsOf(w.ctx);
  await L.ensureListening(w.ctx, s); w.tw.subs[0].status = "enabled"; await L.ensureListening(w.ctx, s);
  await L.ensureFeedListening(w.ctx, s); for (const x of w.tw.subs) x.status = "enabled"; await L.ensureFeedListening(w.ctx, s);
  return w;
}

test("page : la carte du partage est Configuré / Dégradé / Non configuré, avec la raison et la marche à suivre ; elle passe les contrôles R33 du kit", async () => {
  const ok = await listeningFeed();
  const configuredPage = await A.panel(ok.ctx, { query: {} });
  const configured = connOf(configuredPage, "share");
  assert.equal(configured.state, "configured"); assert.equal(configured.title, "Chat pour d'autres modules");
  assert.equal(configured.reason, undefined); assert.deepEqual(configured.edit, { href: "?tab=settings" });
  const bad = await listeningFeed({ tw: {} });
  await S.updateState(bad.ctx, (d) => { d.feedSub = { code: "need_scope", at: Date.now() }; });
  const degradedPage = await A.panel(bad.ctx, { query: {} });
  const degraded = connOf(degradedPage, "share");
  assert.equal(degraded.state, "degraded");
  assert.match(degraded.reason, /Twitch a refusé : autorisez de nouveau/);
  assert.ok(degraded.primary.href || degraded.primary.action, "une marche à suivre");
  const busy = await listeningFeed();
  await S.updateState(busy.ctx, (d) => { d.feedSub = { code: "twitch_down", at: Date.now() }; });
  const dp = connOf(await A.panel(busy.ctx, { query: {} }), "share");
  assert.deepEqual(dp.primary, { label: "Vérifier maintenant", action: "checkShare" });
  assert.match(dp.reason, /Twitch ne répond pas/);
  const notConfiguredPage = await A.panel(feedWorld({ tw: { mainStatus: "none" } }).ctx, { query: {} });
  const nc = connOf(notConfiguredPage, "share");
  assert.equal(nc.state, "notConfigured"); assert.match(nc.reason, /Le chat n'est pas encore connecté/); assert.match(JSON.stringify(nc.setup), /Connectez-le dans la carte ci-dessus/);
  const shareOnly = (blocks) => blocks.filter((b) => b.type !== "connection" || b.id === "share");   // the kit compares neighbouring cards; the chat card has its own test in twitch-bot.test.mjs
  assertConnectionStates({ notConfigured: shareOnly(notConfiguredPage), configured: shareOnly(configuredPage), degraded: shareOnly(degradedPage) });
  // aucun doublon, aucune phrase « tout va bien » : la carte configurée n'a qu'une ligne
  assert.ok(!JSON.stringify(configured).includes("tout va bien"));
  assert.deepEqual(configuredPage.filter((b) => b.type === "connection").map((b) => b.id), ["chat", "share"]);
});

test("page : la vérification à l'ouverture crée les abonnements ; l'action « checkShare » les revérifie ; en anglais, les mêmes états", async () => {
  const w = feedWorld(); const s = settingsOf(w.ctx);
  await L.ensureListening(w.ctx, s); w.tw.subs[0].status = "enabled"; await L.ensureListening(w.ctx, s);
  const page = await A.panel(w.ctx, { query: {} });
  assert.ok(w.tw.subs.some((x) => x.type === es.TYPE_DELETE), "créés à l'ouverture");
  assert.ok(["configured", "degraded"].includes(connOf(page, "share").state));
  for (const x of w.tw.subs) x.status = "enabled";
  assert.match((await A.actions.checkShare(w.ctx)).ok, /Le chat est partagé avec vos modules/);
  assert.equal(connOf(await A.panel(w.ctx, { query: {} }), "share").state, "configured");
  const e = feedWorld({ locale: "en" }); e.ctx.locale = "en";
  await S.updateState(e.ctx, (d) => { d.feedSub = { code: "need_scope", at: Date.now() }; });
  const ec = connOf(await A.panel(e.ctx, { query: {} }), "share");
  assert.equal(ec.title, "Chat for other modules"); assert.match(ec.reason, /Twitch refused/);
});

/* ───────────── Manifeste, textes ───────────── */

test("manifeste : version 1.26.1, sujets fournis, deux réglages éteints par défaut, au plus 7 réglages simples, pas de nouvelle autorisation, FR/EN à parité", () => {
  assert.equal(manifest.version, "1.26.2");
  assert.equal(manifest.minCore, "0.36.0");
  const provided = manifest.provides.map((p) => p.topic);
  for (const t of ["chat.message", "chat.remove", "chat.clear", "chat.status", "sponsor.promo", "home.actions", "streamerbot.actions"]) assert.ok(provided.includes(t), t);
  for (const t of manifest.provides) assert.ok(t.label.en && t.label.fr && t.label.en !== t.label.fr, t.topic);
  for (const t of ["chat.message", "chat.remove", "chat.clear", "chat.status", "sponsor.promo"]) assert.equal(typeof def.exports[t], "function", t);
  for (const key of ["chatShare", "sponsorPromo"]) {
    const s = manifest.settings.find((x) => x.key === key);
    assert.equal(s.type, "boolean"); assert.equal(s.default, false); assert.ok(!s.advanced);
    for (const l of ["en", "fr"]) { assert.ok(s.label[l].length <= 60, `${key} ${l} : ${s.label[l].length}`); assert.ok(s.help[l].length <= 60, `${key} aide ${l} : ${s.help[l].length}`); assert.ok(!/[!:]$|MAJUSC|Veuillez/.test(s.label[l])); }
  }
  assert.equal(manifest.settings.find((x) => x.key === "chatShare").label.fr, "Rendre le chat disponible pour d'autres modules");
  const per = {};
  for (const s of manifest.settings) if (!s.advanced) per[s.tab ?? "settings"] = (per[s.tab ?? "settings"] ?? 0) + 1;
  for (const [tab, n] of Object.entries(per)) assert.ok(n <= 7, `${tab} : ${n}`);
  assert.deepEqual(manifest.permissions, ["routes", "storage", "admin", "topics", "mcp", "instances.setup"], "aucune permission de plus");
  assert.match(manifest.privacy.en, /5 minutes/); assert.match(manifest.privacy.fr, /5 minutes/);
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of Object.keys(fr).filter((x) => x.startsWith("share_"))) {
    assert.equal(vars(fr[k]), vars(en[k]), k);
    for (const text of [fr[k], en[k]]) assert.ok(!/!|Veuillez|\b[A-Z]{4,}\b/.test(text) && text.split(/[.:;]/).every((p) => p.trim().split(/\s+/).length <= 20), `${k} : ton`);
    assert.ok(!/\b(clé|jeton|token|webhook|EventSub|API|JSON|identifiant)\b/i.test(fr[k] + en[k]), `${k} : jargon`);
  }
});

test("le module ne dit rien de Twitch hors eventsub.mjs : les nouveaux fichiers et le tampon ne citent ni type d'abonnement ni autorisation", () => {
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".mjs") && x !== "eventsub.mjs")) {
    const text = fs.readFileSync(`${DIR}/${f}`, "utf8");
    for (const word of ["channel.chat.", "user:read:chat", "twitch-eventsub", "sha256="]) assert.ok(!text.includes(word), `${f} : « ${word} »`);
  }
});

test("lecture par le module : `exports` rend les mêmes enregistrements à l'heure réelle, et `from` (une date) ne rend que le récent", async () => {
  const { ctx, secret } = await listening({ settings: ON });
  const t0 = Date.now();
  const mk = (id, text) => note(es.TYPE, { ...EVENT, message_id: id, message: { text, fragments: [{ type: "text", text }] } });
  for (const [i, id] of ["r1", "r2"].entries()) { const r = await W.handle(post(secret, mk(id, `salut ${id}`), { id: `rt${i}`, ts: new Date(t0 + i).toISOString() }), ctx, { now: t0 + i }); await r.done; }
  const all = await def.exports["chat.message"](ctx, { limit: 50 });
  assert.deepEqual(all.map((m) => m.id), ["r1", "r2"]);
  assert.deepEqual((await def.exports["chat.message"](ctx, { from: new Date(t0 + 1) })).map((m) => m.id), ["r2"]);
  assert.deepEqual(await def.exports["chat.remove"](ctx, {}), []);
  assert.deepEqual(await def.exports["chat.clear"](ctx, {}), []);
  assert.deepEqual(await def.exports["sponsor.promo"](ctx, {}), []);
});

test("page : abonnements en place mais aucun message depuis plus de 10 minutes en direct → Dégradé avec « Vérifier maintenant » ; hors direct ou message récent → Configuré", async () => {
  const w = await listeningFeed();
  await S.updateState(w.ctx, (d) => { d.feedSub = { code: "listening", since: Date.now() - 30 * 60_000, at: Date.now() }; d.lastMessageAt = Date.now() - 20 * 60_000; });
  const c = connOf(await A.panel(w.ctx, { query: {} }), "share");
  assert.equal(c.state, "degraded"); assert.match(c.reason, /Aucun message reçu depuis 10 minutes/);
  assert.deepEqual(c.primary, { label: "Vérifier maintenant", action: "checkShare" });
  await S.updateState(w.ctx, (d) => { d.lastMessageAt = Date.now() - 60_000; });
  assert.equal(connOf(await A.panel(w.ctx, { query: {} }), "share").state, "configured");
  const off = await listeningFeed({ tw: { live: { channel: "emma", configured: true, known: true, live: false } } });
  await S.updateState(off.ctx, (d) => { d.feedSub = { code: "listening", since: Date.now() - 30 * 60_000, at: Date.now() }; d.lastMessageAt = Date.now() - 20 * 60_000; });
  assert.equal(connOf(await A.panel(off.ctx, { query: {} }), "share").state, "configured", "hors direct, le silence est normal");
});

test("frags : « t: » et « e: » se relisent sans perte ; un texte qui contient « e: » ou « : » reste intact ; une emote au nom piégé ne casse rien ; tout est de type simple", async () => {
  const { ctx } = feedWorld(), s = settingsOf(ctx);
  const tricky = ["e:1:Kappa", "t:x", "a:b:c", ":", "e:", "http://exemple.org:80/x"];
  await F.onChat(ctx, s, msg("x", { messageId: "f1", fragments: [{ type: "text", text: tricky.join(" ") }, { type: "emote", text: "Ka:ppa", emoteId: "25" }, { type: "emote", text: "Bad", emoteId: "a:b" }, { type: "text", text: "fin" }] }), { now: NOW });
  const [m] = await read(ctx, "chat.message");
  assert.ok(m.frags.every((f) => typeof f === "string" && /^[te]:/.test(f)));
  assert.deepEqual(m.frags, [`t:${tricky.join(" ")}`, "e:25:Kappa", "t:Bad", "t:fin"], "le nom sans « : » ; un identifiant avec « : » devient du texte");
  assert.deepEqual(F.decodeFrags(m.frags), [{ t: "text", v: tricky.join(" ") }, { t: "emote", id: "25", name: "Kappa" }, { t: "text", v: "Bad" }, { t: "text", v: "fin" }]);
  assert.deepEqual(F.decodeFrags(["t:", "e:7:N", "x:1", "e:nocolon", "e::n", 5, null, "t:<b>x</b>"]), [{ t: "text", v: "" }, { t: "emote", id: "7", name: "N" }, { t: "text", v: "<b>x</b>" }]);
  assert.deepEqual(F.decodeFrags("nope"), []);
  const types = (o) => (Array.isArray(o) ? o.every((x) => typeof x === "string") : ["string", "number", "boolean"].includes(typeof o));
  for (const topic of ["chat.message", "chat.remove", "chat.clear"]) for (const r of await read(ctx, topic)) for (const [k, v] of Object.entries(r)) assert.ok(types(v), `${topic}.${k}`);
  await F.onRemove(ctx, s, { all: true, ts: NOW }, { now: NOW }); await F.onRemove(ctx, s, { messageId: "f1", ts: NOW }, { now: NOW });
  for (const topic of ["chat.remove", "chat.clear"]) for (const r of await read(ctx, topic)) for (const [k, v] of Object.entries(r)) assert.ok(types(v), `${topic}.${k}`);
});

test("éteindre le partage vide le tampon : rallumé, rien ne reparaît ; la déclaration de vie privée dit ce qui est partagé", async () => {
  const { ctx } = feedWorld(), s = settingsOf(ctx), off = { ...s, chatShare: false, sponsorPromo: false };
  await F.onChat(ctx, s, msg("avant"), { now: NOW }); await F.onRemove(ctx, s, { messageId: "z", ts: NOW }, { now: NOW }); F.onPartnerPromo(ctx, { ...s, sponsorPromo: true }, "p1", { now: NOW });
  assert.equal(F.counts(ctx).message, 1);
  assert.deepEqual(F.records(ctx, off, "chat.message", {}, NOW), []);   // a read with the switch off forgets
  assert.deepEqual(F.counts(ctx), { message: 0, remove: 0, clear: 0, promo: 1 });
  assert.deepEqual(F.records(ctx, off, "sponsor.promo", {}, NOW), []);
  assert.equal(F.counts(ctx).promo, 0);
  await F.onChat(ctx, s, msg("pendant"), { now: NOW + 1 });
  await F.onChat(ctx, off, msg("x"), { now: NOW + 2 });   // a message with the switch off forgets too
  assert.equal(F.counts(ctx).message, 0);
  await F.onChat(ctx, s, msg("encore"), { now: NOW + 3 });
  await S.updateState(ctx, (d) => { d.feedSub = { code: "listening", at: NOW }; });
  const real = ctx.setting; ctx.setting = (k) => (k === "chatShare" ? false : real(k));
  await L.ensureFeedListening(ctx, settingsOf(ctx));   // the 10-minute check forgets as well
  ctx.setting = real;
  assert.equal(F.counts(ctx).message, 0);
  assert.deepEqual(await read(ctx, "chat.message", {}, NOW + 4), [], "rallumé : rien ne reparaît");
  for (const l of ["en", "fr"]) { const p = manifest.privacy[l]; assert.ok(p.length <= 500, `${l} : ${p.length}`); assert.match(p, l === "en" ? /display name, text and a code unique to the person/ : /nom affiché, texte et un code propre à la personne/); assert.ok(!/rien gardé/.test(p)); }
  for (const k of ["chatShare", "sponsorPromo"]) for (const l of ["en", "fr"]) assert.ok(!/par défaut|by default|quelques minutes/i.test(manifest.settings.find((x) => x.key === k).help[l]));
  assert.equal(manifest.settings.find((x) => x.key === "sponsorPromo").help.fr, "Envoyé quand la commande d'un partenaire est postée.");
});

/* ───────────── 1.26.1 : le sujet chat.status ───────────── */

const status = async (ctx) => def.exports["chat.status"](ctx, {});
const FLAT = ["ts", "sharing", "state", "reason"];

test("chat.status : réglage éteint → un seul enregistrement « off », rien d'autre", async () => {
  const w = world({});
  const r = await status(w.ctx);
  assert.equal(r.length, 1); assert.deepEqual(Object.keys(r[0]), FLAT);
  assert.deepEqual([r[0].sharing, r[0].state, r[0].reason], [false, "off", ""]);
});

test("chat.status : le même état que la carte d'admin (configuré, dégradé de chaque cause, silence en direct, chat non connecté)", async () => {
  const REASON = { need_scope: "permission_missing", refused: "refused", twitch_down: "twitch_down", twitch_busy: "twitch_busy", pending: "waiting_twitch" };
  const cardOf = async (w) => connOf(await A.panel(w.ctx, { query: {} }), "share");
  const same = async (w) => { const c = await cardOf(w), r = (await status(w.ctx))[0]; assert.equal(r.state, { configured: "configured", degraded: "degraded", notConfigured: "not_configured" }[c.state], "carte et sujet disent la même chose"); };
  const ok = await listeningFeed();
  await S.updateState(ok.ctx, (d) => { d.feedSub = { code: "listening", since: Date.now(), at: Date.now() }; });
  let r = (await status(ok.ctx))[0];
  assert.deepEqual([r.sharing, r.state, r.reason], [true, "configured", ""]); await same(ok);
  for (const [code, reason] of Object.entries(REASON)) {
    const w = await listeningFeed();
    await S.updateState(w.ctx, (d) => { d.feedSub = { code, at: Date.now() }; });
    r = (await status(w.ctx))[0];
    assert.deepEqual([r.state, r.reason], ["degraded", reason], code); await same(w);
  }
  const silent = await listeningFeed();
  await S.updateState(silent.ctx, (d) => { d.feedSub = { code: "listening", since: Date.now() - 30 * 60_000, at: Date.now() }; d.lastMessageAt = Date.now() - 20 * 60_000; });
  r = (await status(silent.ctx))[0];
  assert.deepEqual([r.state, r.reason], ["degraded", "no_message"]); await same(silent);
  const nc = feedWorld({ tw: { mainStatus: "none" } });
  r = (await status(nc.ctx))[0];
  assert.deepEqual([r.sharing, r.state, r.reason], [true, "not_configured", "chat_not_connected"], "le chat n'est pas connecté : la carte dit « Non configuré »");
  await same(nc); assert.equal((await cardOf(nc)).state, "notConfigured");
});

test("chat.status : types simples, raison dans la liste fixe, aucun identifiant, rien de gardé", async () => {
  const w = await listeningFeed();
  await S.updateState(w.ctx, (d) => { d.feedSub = { code: "refused", at: Date.now(), detail: "secret-detail-98765" }; });
  const before = JSON.stringify(await S.readState(w.ctx));
  const r = await status(w.ctx);
  const json = JSON.stringify(r);
  assert.ok(!/100|98765|secret|channel|emma|token/i.test(json.replace(/"ts":"[^"]+"/, "")), json);
  assert.deepEqual(r.map((x) => Object.values(x).map((v) => typeof v)), [["string", "boolean", "string", "string"]]);
  assert.ok(!Number.isNaN(Date.parse(r[0].ts)));
  assert.ok(["", ...Object.values(F.REASONS)].includes(r[0].reason));
  assert.equal(JSON.stringify(await S.readState(w.ctx)), before, "calculé à la lecture : l'état stocké ne bouge pas");
  const bad = await listeningFeed();
  await S.updateState(bad.ctx, (d) => { d.feedSub = { code: "weird_code", at: Date.now() }; });
  assert.equal((await status(bad.ctx))[0].reason, "unknown");
});

test("chat.status : identité, les autres sujets et le comportement sans le sujet ne changent pas", async () => {
  const w = feedWorld();
  const names = Object.keys(def.exports);
  assert.deepEqual(names.filter((n) => n !== "chat.status"), ["home.actions", "streamerbot.actions", "chat.message", "chat.remove", "chat.clear", "sponsor.promo"]);
  assert.deepEqual(await def.exports["chat.message"](w.ctx, {}), []);
  assert.deepEqual(F.counts(w.ctx), { message: 0, remove: 0, clear: 0, promo: 0 }, "lire le statut ne crée rien en mémoire");
  await status(w.ctx);
  assert.deepEqual(F.counts(w.ctx), { message: 0, remove: 0, clear: 0, promo: 0 });
});

/* ───────────── 1.26.2 : finding the chat overlay ───────────── */

const HINT = "/admin/extensions/add/details?id=chat-overlay";
const hintsOf = (blocks) => blocks.filter((b) => b.type === "markdown" && String(b.text).includes(HINT));
const withoutHint = (blocks) => blocks.filter((b) => !hintsOf([b]).length);

test("découverte : partage allumé et chat-overlay absent : une seule ligne, avec le lien d'ajout filtré sur le module", async () => {
  const w = await listeningFeed();
  const page = await A.panel(w.ctx, { query: {} });
  assert.equal(hintsOf(page).length, 1);
  assert.equal(hintsOf(page)[0].text, "Affichage du chat · [Ajouter l'overlay du chat](/admin/extensions/add/details?id=chat-overlay)");
  const i = page.findIndex((b) => b.type === "connection" && b.id === "share");
  assert.equal(page[i + 1], hintsOf(page)[0], "juste sous la carte du partage");
});

test("découverte : chat-overlay installé = rien en plus ; l'état de la carte et le reste de la page sont identiques", async () => {
  const off = await listeningFeed(), on = await listeningFeed({ instances: [{ key: "chat", module: "chat-overlay", basePath: "chat", name: "Affichage du chat", adminPath: "/admin/instances/co1" }] });
  const a = await A.panel(off.ctx, { query: {} }), b = await A.panel(on.ctx, { query: {} });
  assert.equal(hintsOf(b).length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(withoutHint(a))), JSON.parse(JSON.stringify(b)));
  assert.equal(connOf(b, "share").state, "configured");
});

test("découverte : partage éteint = aucune ligne, aucune question posée aux instances (comportement d'avant)", async () => {
  const { ctx } = world();
  let asked = 0; const list = ctx.api.instances.list; ctx.api.instances.list = async (q) => { if (q?.module === "chat-overlay") asked++; return list(q); };
  const page = await A.panel(ctx, { query: {} });
  assert.equal(hintsOf(page).length, 0); assert.equal(asked, 0);
});

test("découverte : une erreur de la liste des instances n'affiche rien et ne casse pas la page ; la carte garde son état", async () => {
  const w = await listeningFeed(), list = w.ctx.api.instances.list;
  w.ctx.api.instances.list = async (q) => { if (q?.module === "chat-overlay") throw new Error("down"); return list(q); };
  const page = await A.panel(w.ctx, { query: {} });
  assert.equal(hintsOf(page).length, 0); assert.equal(connOf(page, "share").state, "configured");
});

test("découverte : la ligne est en FR et en EN à parité, dit « module » sans « extension » et ne rassure pas", () => {
  const fr = JSON.parse(fs.readFileSync(`${DIR}/locales/fr.json`, "utf8")).overlay_hint, en = JSON.parse(fs.readFileSync(`${DIR}/locales/en.json`, "utf8")).overlay_hint;
  assert.ok(fr && en && fr.includes("{href}") && en.includes("{href}"));
  for (const text of [fr, en]) assert.ok(!/extension|plugin|add-on|fonctionnalit|feature|!|Veuillez|\bAPI\b|jeton|token/i.test(text), text);
});
