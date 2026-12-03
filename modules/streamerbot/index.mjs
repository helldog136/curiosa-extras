// Streamer.bot: a module of Curiosa that links Streamer.bot (stream automation software, mostly on Windows) to the site, in both directions.
//   Streamer.bot → site: a secret address Streamer.bot calls (Fetch URL in GET, or C# in POST) to say the scene, the game or a named event; published as topics.
//   Site → Streamer.bot: Streamer.bot fetches, with the C# code copied from the page and a timer, the actions to run, and runs each one BY ITS NAME.
// Nothing is opened on the streamer's computer, the site never sends code, only names from the allow list. Same safety model as the Home Assistant connector.
const v = new URL(import.meta.url).search; // the module version is passed on to neighbour files (otherwise an update would keep the old code in cache)
const B = await import(`./bridge.mjs${v}`);
const H = await import(`./http.mjs${v}`);
const admin = await import(`./admin.mjs${v}`);

export default {
  routes: {
    pair: (request, ctx) => H.pair(request, ctx),
    pull: (request, ctx) => H.pull(request, ctx),
    ack: (request, ctx) => H.ack(request, ctx),
    "event/:slug": (request, ctx) => H.eventBySecret(request, ctx),
  },

  services: {
    "streamerbot.bridge": {
      enqueue: async (ctx, args) => {
        const r = await B.enqueue(ctx, args, { test: args?.test === true });
        if (r.ok) return { ok: true, id: r.id };
        return { ok: false, reason: r.reason === "rate" ? "busy" : r.reason };
      },
      status: (ctx) => B.status(ctx),
      stop: (ctx, args) => B.stop(ctx, args),
      start: (ctx, args) => B.start(ctx, args),
    },
  },

  exports: {
    "streamerbot.result": async (ctx, opts) => B.resultItems(ctx, opts?.limit ?? 50),
    "streamerbot.state": async (ctx) => [await B.stateItem(ctx)],
    "streamerbot.signal": async (ctx, opts) => B.signalItems(ctx, opts?.limit ?? 20),
  },

  adminBadge: admin.badge,
  adminPanel: admin.panel,
  adminActions: admin.actions,
};
