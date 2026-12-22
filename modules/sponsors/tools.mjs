// Sponsors: the MCP tools of the premium level. Never a title, a picture or a text of the public page: only the on-screen level of a card.
const v = new URL(import.meta.url).search;
const { fail, cleanHook, cleanCommand, rows, published, isPremium, premiumSplit, knownCard, setPremium } = await import(`./data.mjs${v}`);

export default {
  mcp: {
    async sponsor_premium_list(ctx) {
      const [rowList, pub] = await Promise.all([rows(ctx), published(ctx)]);
      const split = premiumSplit(ctx, rowList, new Set(pub.map((e) => e.id)));
      return pub.map((e) => {
        const row = rowList.find((r) => r.data.entryId === e.id);
        const premium = isPremium(row);
        return { id: e.id, title: e.title, tier: premium ? "premium" : null, hook: premium ? row.data.hook ?? null : null, command: premium ? row.data.command ?? null : null, share: premium ? split[e.id] ?? null : null };
      });
    },
    // Puts a card on or off the premium list and sets its hook, command and share. Same function as the admin switch. Level "publish": it is what the public screen will show.
    async sponsor_premium_set(ctx, a) {
      if (typeof a.premium !== "boolean") throw fail("premium must be true or false");
      const hook = a.hook === undefined ? undefined : cleanHook(a.hook);
      const command = a.command === undefined ? undefined : cleanCommand(a.command);
      if (hook?.error) throw fail("hook is 45 characters at most, on one line");
      if (command?.error) throw fail("command is a word of letters, digits or _, for example !etoile");
      if (a.share !== undefined && (!Number.isInteger(a.share) || a.share < 0 || a.share > 100)) throw fail("share is a whole number from 0 to 100");
      if (!a.premium && (a.hook !== undefined || a.command !== undefined || a.share !== undefined)) throw fail("hook, command and share only apply to a premium sponsor: send premium true with them, or premium false alone to remove the level");
      if (!(await knownCard(ctx, a.id))) throw fail("sponsor card not found: use the id of a published card");
      const { split } = await setPremium(ctx, a.id, a.premium, { hook: hook?.value, command: command?.value, share: a.share });
      const [rowList, pub] = await Promise.all([rows(ctx), published(ctx)]);
      const titles = new Map(pub.map((e) => [e.id, e.title]));
      return { id: a.id, premium: a.premium, share: a.premium ? split[a.id] ?? null : null, published: titles.has(a.id), premiumSponsors: Object.entries(split).map(([id, share]) => ({ id, title: titles.get(id) ?? null, share })), draftPremium: rowList.filter((r) => isPremium(r) && !titles.has(r.data.entryId)).length };
    },
  },
};
