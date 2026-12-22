// Sponsors — module communautaire de Curiosa.
//
// Un module « à contenu » : l'éditeur, les pages publiques, les langues et les liens /go/… viennent
// du cœur (voir module.json). Ce code ajoute seulement trois choses :
//   1. la MENTION DE PARTENARIAT, affichée sur chaque page de sponsor et au-dessus de la liste ;
//   2. le sujet « sponsor.card » qui nourrit les overlays sponsors (aucun overlay n'est connu d'ici) ;
//   3. la résolution du champ « Partenaire » : une référence vers une fiche du module Partenariats,
//      dont on reprend le logo quand le sponsor n'a pas d'image.
const v = new URL(import.meta.url).search; // the module version propagates to the neighbouring files (otherwise the old code would stay cached after an update)
const { rows, published, isPremium, premiumSplit, takeOver, takenCards } = await import(`./data.mjs${v}`);
const { default: admin } = await import(`./admin.mjs${v}`);
const { default: tools } = await import(`./tools.mjs${v}`);

const disclosure = (ctx) => ctx.setting("disclosure") || ctx.t("disclosure");

// Une seule ligne : un réglage multiligne ne doit pas sortir de la citation ni ouvrir un titre ou une liste.
const notice = (ctx) => [{ type: "markdown", text: `> ℹ️ ${String(disclosure(ctx)).replace(/\s*[\r\n]+\s*/g, " ").trim()}` }];

// Les overlays affichent et encodent ces adresses : seules http(s) et les chemins du site passent.
const safeLink = (v) => (typeof v === "string" && /^(https?:\/\/|\/(?!\/))/i.test(v.trim()) ? v.trim() : undefined);

export default {
  slots: {
    // N'ajoute la mention que sur les pages de SES propres entrées (une instance de sponsors par liste).
    "page.top": (ctx) => (ctx.page?.key === ctx.instance.key ? notice(ctx) : null),
    "entry.top": (ctx) => (ctx.page?.key === ctx.instance.key ? notice(ctx) : null),
  },

  exports: {
    async "sponsor.card"(ctx, { limit }) {
      const [entries, partners, cards] = await Promise.all([
        ctx.api.entries.list({ limit }),
        // Peut échouer ou être vide (module Partenariats absent) : un sponsor reste affichable sans partenaire.
        ctx.api.topics.collect("partnership.partner", { limit: 200 }).catch(() => []),
        rows(ctx),
      ]);
      // (1.4.0) `tier`, `hook`, `command` and `share` for a PREMIUM card only; a card that is not premium is exactly what it was.
      // The split is read on ALL the published cards, never on the slice a caller asked for; with no premium card there is nothing to read.
      const split = cards.some(isPremium) ? premiumSplit(ctx, cards, new Set((await published(ctx)).map((e) => e.id))) : {};
      const taken = await takenCards(ctx);   // the cards a premium partner was taken over onto: an overlay stops reading that partner file once its card stands for it
      const site = ctx.api.siteUrl;
      return entries.map((e) => {
        const partner = partners.find((p) => p.id === e.fields.partner);
        const card = cards.find((r) => r.data.entryId === e.id);
        return {
          id: e.id,
          name: e.title,
          text: e.summary || undefined,
          url: safeLink(e.url) ?? `${site}${e.path}`,
          page: `${site}${e.path}`, // the page of THIS site that presents the sponsor (what a QR code must lead to)
          code: e.code ?? undefined,
          logo: safeLink(e.cover) ?? safeLink(partner?.logo),
          publishedAt: e.publishedAt ? e.publishedAt.toISOString() : undefined,
          tags: e.tags,
          // (1.3.0) The id of the linked partner card (module Partnerships), when there is one: lets an overlay look the partner up. Absent otherwise.
          ...(typeof e.fields.partner === "string" && e.fields.partner ? { partner: e.fields.partner } : {}),
          ...(taken.has(e.id) ? { taken: true } : {}),
          ...(isPremium(card) ? { tier: "premium", hook: card.data.hook || undefined, command: card.data.command || undefined, share: split[e.id] } : {}),
        };
      });
    },
  },

  // (1.4.0) Background: takes the premium partners of the Partnerships module over onto their sponsor card (once per partner, nothing overwritten), then gives back
  // the share of a card that was unpublished or removed. Idempotent: the server may restart or miss a pass.
  tasks: {
    "premium-sync": { everyMinutes: 5, run: async (ctx) => { await takeOver(ctx); } },
  },

  ...admin, // adminPanel, adminActions, entryPanels
  ...tools, // mcp
};
