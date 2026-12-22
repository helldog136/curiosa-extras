// Bot Twitch — module de Curiosa : le site répond aux commandes (!planning, !jeu…) tapées dans le chat Twitch de la chaîne.
//
// Ce que fait ce module, et rien d'autre : écouter le chat (Twitch appelle une adresse du site à chaque message, il n'y a pas de connexion permanente), décider si une commande doit
// répondre (délais, rôles, direct en cours, arrêt d'urgence) et répondre. Ce qui appartient aux autres reste chez eux et se lit au moment de répondre :
//   - les jetons Twitch : le Connecteur Twitch (service `twitch.api`, qui fait les appels sans jamais rendre un jeton) ;
//   - la chaîne, le direct et les followers : Ma Chaîne Twitch (`twitch.live`, `social.stat`) ; le réglage « Chaîne Twitch » est un choix parmi elles (voir channel.mjs) ; le prochain stream : Planning (`planning.slot`) ;
//   - les fiches des partenaires : Sponsors (la commande de chaque partenaire se règle dans sa fiche : voir entry.mjs) ; les adresses des réseaux : les modules de réseaux (`social.link`).
// Seuls Ma Chaîne Twitch et le Connecteur Twitch sont indispensables ; Planning, Sponsors et les réseaux sont facultatifs : sans eux, la fonction correspondante est simplement absente et la page le dit.
// Les détails de Twitch (signature, abonnement, format des messages) sont tous dans eventsub.mjs.
const v = new URL(import.meta.url).search; // la version du module se propage aux fichiers voisins (sinon l'ancien code resterait en cache après une mise à jour)
const webhook = await import(`./webhook.mjs${v}`);
const admin = await import(`./admin.mjs${v}`);
const entry = await import(`./entry.mjs${v}`);
const { default: tools } = await import(`./tools.mjs${v}`);
const { ensureListening, ensureRedeemListening, ensureFeedListening, diagnose, diagnoseFast, twitch } = await import(`./listen.mjs${v}`);
const { processTimers } = await import(`./timers.mjs${v}`);
const { reconcile } = await import(`./redeem.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);
const sponsorCommand = await import(`./sponsorCommand.mjs${v}`);
const { tidy, migrateConfig } = await import(`./commands.mjs${v}`);
const es = await import(`./eventsub.mjs${v}`);
const sources = await import(`./sources.mjs${v}`);
const st = await import(`./state.mjs${v}`);
const channel = await import(`./channel.mjs${v}`);
const actions = await import(`./actions.mjs${v}`);
const rewards = await import(`./rewards.mjs${v}`);
const kit = await import(`./adminkit.mjs${v}`);
const placeLinks = await import(`./placeLinks.mjs${v}`);
const { migrateTimers } = await import(`./timersMigrate.mjs${v}`);
const remote = await import(`./remote.mjs${v}`);
const collab = await import(`./collab.mjs${v}`);
const rewardsService = await import(`./rewardsService.mjs${v}`);
const feed = await import(`./chatfeed.mjs${v}`);

export default {
  routes: {
    // L'adresse que Twitch appelle : /m/<clé>/webhook. Publique par nature ; seule une requête signée avec notre secret est acceptée.
    webhook: async (request, ctx) => (await webhook.handle(request, ctx)).response,
    // Le petit script de la page d'administration (recherche en direct, interrupteurs, formulaires rangés) : du code du module, jamais de donnée ; sans lui la page reste complète.
    kit: () => kit.serveKit(),
  },

  tasks: {
    // Twitch coupe un abonnement dont le site n'a pas répondu assez de fois : on vérifie qu'il existe et fonctionne, et on le recrée sinon.
    listen: { everyMinutes: 10, run: async (ctx) => { await ensureListening(ctx, settingsOf(ctx)); await ensureRedeemListening(ctx, settingsOf(ctx)).catch(() => {}); await ensureFeedListening(ctx, settingsOf(ctx)).catch(() => {}); } },
    // Every minute, three small jobs that avoid waiting for an event from Twitch: (1) the readings from other modules stay warm (the first command of a quiet chat finds them ready);
    // (2) a repeat that asks for chat lines, already counted, goes out at its time and not at the next message; (3) the results from the home and the redemptions that wait are read again.
    // Each one is isolated from the others, and none writes into the chat when nothing is due.
    tick: {
      everyMinutes: 1,
      run: async (ctx) => {
        const s = settingsOf(ctx);
        const d = await diagnoseFast(ctx, s).catch(() => null);
        const work = [sources.warm(ctx, d?.channel ?? null), collab.current(ctx).catch(() => {})];   // (4) the collaboration mode ends by itself when its time has come
        if (d?.code === "ready") work.push(processTimers(ctx, null, { tick: true }).catch(() => {}));
        if ((await st.readState(ctx).catch(() => ({}))).rewardsOn === true) work.push(reconcile(ctx, { force: true }).catch(() => {}));
        await Promise.all(work);
      },
    },
    // Une fiche de partenaire supprimée, un réseau retiré : la commande est en pause, puis disparaît après deux semaines.
    tidy: {
      everyMinutes: 60,
      run: async (ctx) => {
        const [p, n] = await Promise.all([sources.partners(ctx), sources.networks(ctx)]);
        await tidy(ctx, { partners: p.ok ? new Set(p.items.map((x) => x.id)) : null, networks: n.ok ? new Set(n.items.map((x) => x.key)) : null });
      },
    },
  },

  async adminBadge(ctx) { const c = (await st.readState(ctx)).sub?.code; return c && !["listening", "pending"].includes(c) ? 1 : 0; },
  // On a place page shared with other modules the core reads each module's own namespace only, and does not rewrite the links inside html blocks: see placeLinks.mjs.
  adminPanel: async (ctx, o) => placeLinks.scopeHtmlLinks(await admin.panel(ctx, { ...o, query: placeLinks.unscopeQuery(o?.query, ctx.instance?.key) }), ctx.instance?.key),
  adminActions: admin.actions,
  // The NAMES of the home actions, for the Home Assistant connector (which does not own the rewards): [{ key, label }], 50 at most, label ≤ 60 characters, no secret.
  exports: {
    "home.actions": async (ctx) => actions.catalog(ctx, settingsOf(ctx), ctx.t, (await rewards.list(ctx)).map((r) => r.action)),
    // (1.25.0) The NAMES of the Streamer.bot actions of the rewards, for the Streamer.bot connector's allow list: [{ name }], 50 at most, no key, no secret.
    "streamerbot.actions": async (ctx) => actions.streamerbotCatalog(ctx, settingsOf(ctx)),
    // (1.26.0) The chat for other modules (a chat overlay), read from a small memory of the last minutes: empty while the setting is off. See chatfeed.mjs for the exact records.
    "chat.message": (ctx, q) => feed.records(ctx, settingsOf(ctx), "chat.message", q),
    "chat.remove": (ctx, q) => feed.records(ctx, settingsOf(ctx), "chat.remove", q),
    "chat.clear": (ctx, q) => feed.records(ctx, settingsOf(ctx), "chat.clear", q),
    // (1.26.1) The state of the sharing in one record (the same as the card of the admin page), for the chat overlay: worked out when read, never kept.
    "chat.status": (ctx) => feed.statusRecords(ctx, settingsOf(ctx)),
    // (1.26.0) A partner's command was posted in the chat (for the sponsors overlay); empty while the setting "sponsorPromo" is off.
    "sponsor.promo": (ctx, q) => feed.records(ctx, settingsOf(ctx), "sponsor.promo", q),
    // (1.30.0) The public name of the chat command of each sponsor card whose command is active: [{ sponsorId, name }] (see sponsorCommand.mjs). Never the reply text or a setting.
    "sponsor.command": (ctx, q) => sponsorCommand.records(ctx, q),
  },
  // La commande d'un partenaire se règle dans SA fiche (section ajoutée à l'éditeur d'entrée de Sponsors par le cœur, seulement si le bot est installé).
  entryPanels: { "chat-command": entry.default },
  mcp: tools,

  // The panel of the remote control (phone and OBS dock) of Audience, when it is installed: pause the bot, add a command. Audience checks its secret address before it calls us (see remote.mjs).
  services: {
    "audience.remote": { describe: (ctx) => remote.describe(ctx), press: (ctx, a) => remote.press(ctx, a) },
    // (1.22.0) Twitch activity creates a channel point reward for a reaction ("Add a reward"), through this module's own path (see rewardsService.mjs)
    "twitch.rewards": { status: (ctx) => rewardsService.status(ctx), create: (ctx, a) => rewardsService.create(ctx, a) },
  },

  // Données 2 : la chaîne tapée à la main (un pseudo) est notée, avec l'instance de Ma Chaîne Twitch qui l'a, pour le réglage devenu un choix (voir channel.mjs).
  // Données 3 : l'ancien réglage « Autres actions » et les actions déjà portées par des récompenses deviennent des actions nommées (le mot est le nom) ; rien ne change pour les récompenses.
  migrations: {
    2: async (ctx) => { await channel.rememberTypedChannel(ctx); },
    // Données 4 : le document de configuration gagne la liste `timers` (vide). Additif : rien d'existant ne bouge ; rejouable sans effet.
    4: async (ctx) => { await migrateConfig(ctx); },
    // Données 5 : l'ancien brouillon d'import (`botImport`) n'a plus de raison d'être (l'import a été retiré) : s'il en reste un, il est effacé. Aucune commande ni aucun timer n'est touché ; rejouable sans effet.
    5: async (ctx) => { for (const r of await ctx.api.store.list("botImport", { limit: 10 }).catch(() => [])) await ctx.api.store.remove(r.id).catch(() => {}); },
    // Données 6 : les anciens timers (titre + message) deviennent des commandes qui se répètent (voir timersMigrate.mjs). Additif : l'ancienne liste reste, inerte et marquée ; rejouable sans effet.
    6: async (ctx) => { await migrateTimers(ctx); },
    3: async (ctx) => { await actions.migrate(ctx, settingsOf(ctx), (await rewards.list(ctx)).map((r) => r.action)); },
  },

  hooks: {
    async onInstanceCreate(ctx) { try { await diagnose(ctx, settingsOf(ctx)); } catch { /* la page le dira */ } },
    // Instance supprimée : on retire notre abonnement chez Twitch et nos demandes d'autorisation (le cœur efface le reste).
    async onInstanceDelete(ctx) {
      try {
        const s = settingsOf(ctx);
        const d = await diagnose(ctx, { ...s, replyAs: s.replyAs }, { declare: false });
        const callback = `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}${es.webhookPath(ctx.instance.key)}`;
        if (d.main?.channel && d.main.userId) {
          const list = await twitch(ctx, d.main.channel, es.listRequest());
          const ours = list.ok ? (list.json?.data ?? []).filter((x) => x.transport?.callback === callback) : [];
          for (const x of ours) await twitch(ctx, d.main.channel, es.deleteRequest(x.id));
          const more = await twitch(ctx, d.main.channel, es.redeemListRequest());   // l'abonnement aux échanges de points aussi
          for (const x of more.ok ? (more.json?.data ?? []).filter((y) => y.transport?.callback === callback) : []) await twitch(ctx, d.main.channel, es.deleteRequest(x.id));
          if (s.chatShare || (await st.readState(ctx).catch(() => ({}))).feedSub?.code) for (const type of es.FEED_TYPES) {   // (1.26.0) the three chat feed subscriptions, only when they could exist
            const feedList = await twitch(ctx, d.main.channel, es.listRequest(type));
            for (const x of feedList.ok ? (feedList.json?.data ?? []).filter((y) => y.transport?.callback === callback) : []) await twitch(ctx, d.main.channel, es.deleteRequest(x.id));
          }
          for (const slot of ["main", "bot"]) await ctx.api.services.callAll("twitch.api", "wantScopes", { channel: d.main.channel, consumer: ctx.instance.key, slot, scopes: [] });
        }
      } catch { /* au pire, Twitch coupera l'abonnement tout seul */ }
    },
  },
};
