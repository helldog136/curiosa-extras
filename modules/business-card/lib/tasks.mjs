// The daily clean-up: studio keys and tickets that expired, cards whose owner is no longer an account of the site (with their pictures), and the counters.
import { sweepExpired, listCards, removeCard, recount } from "./data.mjs";
import { SHARED } from "./access.mjs";

export async function dailyTask(ctx) {
  const swept = await sweepExpired(ctx);
  let orphans = 0;
  // The accounts come from the topic `core.user`. An empty answer means "this core does not know the topic" (never "nobody"), and a full page may be cut:
  // in both cases nothing is removed.
  let accounts = [];
  try { accounts = await ctx.api.topics.collect("core.user", { limit: 200 }); } catch { accounts = []; }
  if (Array.isArray(accounts) && accounts.length > 0 && accounts.length < 200) {
    const ids = new Set(accounts.map((a) => a?.id).filter((x) => typeof x === "string"));
    for (const { card } of await listCards(ctx)) {
      if (card.owner !== SHARED && !ids.has(card.owner) && (await removeCard(ctx, card.slug)).ok) orphans++;
    }
  }
  const counters = await recount(ctx);
  return { swept, orphans, counters };
}
