// Who is asking, and what they may do with a card. Every admin action reads the card again and calls these; a hidden button is never the protection.
//
// WHO: the core tells a module WHAT the person may do (`ctx.can`) and, since 0.66.0 (the minimum core of this module), WHO looks at the administration:
// `ctx.viewer` = { id, name } (the account key and display name, never an e-mail). A person owns their cards. Without a viewer nobody is identified and every action is refused.

/** The person behind an admin action or panel, or null when nobody is identified (every action is then refused). */
export function viewerOf(ctx) {
  const v = ctx?.viewer;
  if (!v || typeof v !== "object" || typeof v.id !== "string" || v.id === "" || v.id.length > 100) return null;
  return { id: v.id, name: typeof v.name === "string" ? v.name.trim().slice(0, 80) : "" };
}

/** May this person create cards? ("cards.create".) Returns the person ({ id, name }) or null. */
export function creator(ctx) {
  return ctx.can("cards.create") ? viewerOf(ctx) : null;
}

/** The right words for a refusal, naming who can help (R35). */
export function why(ctx, kind, vars = {}) {
  return ctx.t(`denied.${kind}`, vars);
}

/** Can this person see the card in the list, preview it and delete it? An identified person who owns the card, or who holds `cards.all`. */
export function canSee(ctx, card) {
  const v = viewerOf(ctx);
  if (!v) return false;
  return ctx.can("cards.all") || (ctx.can("cards.create") && card.owner === v.id);
}
export const canDelete = canSee;

/** Can this person change the card (open the studio)? Only the person who owns it: `cards.all` is for seeing and deleting. */
export function canEdit(ctx, card) {
  const who = creator(ctx);
  return !!who && card.owner === who.id;
}

/**
 * True when `id` is still the account of a person of the site. Two answers mean "not known", never "nobody": an empty list (a core without the `core.user` topic) and a full page
 * (the core gives 200 accounts at most and does not page this topic): on a site of 200 people or more a deleted account keeps its studio key until the key ends (30 minutes).
 */
export async function personExists(ctx, id) {
  try {
    const list = await ctx.api.topics.collect("core.user", { limit: 200 });
    if (!Array.isArray(list) || list.length === 0 || list.length >= 200) return true;
    return list.some((p) => p?.id === id);
  } catch {
    return true;
  }
}

/** The display name of an account, for the "Owner" column of a person who sees every card. */
export async function namesById(ctx) {
  try {
    const list = await ctx.api.topics.collect("core.user", { limit: 200 });
    return new Map((Array.isArray(list) ? list : []).filter((p) => typeof p?.id === "string").map((p) => [p.id, String(p.name ?? "").slice(0, 80)]));
  } catch {
    return new Map();
  }
}
