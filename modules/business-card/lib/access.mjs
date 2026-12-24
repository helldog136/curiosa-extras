// Who is asking, and what they may do with a card. Every admin action reads the card again and calls these; a hidden button is never the protection.
//
// WHO: the core tells a module WHAT the person may do (`ctx.can`) and, since 0.66.0, WHO looks at the administration: `ctx.viewer` = { id, name } (the account key and
// display name, never an e-mail), `null` outside an administration context. A known person owns their cards. The "shared" way below (cards of "site", only for a person with
// `cards.all`) stays for a context that names nobody, so that the module never invents an owner.

/** The person behind an admin action or panel, or null when the context names nobody. */
export function viewerOf(ctx) {
  const v = ctx?.viewer;
  if (!v || typeof v !== "object" || typeof v.id !== "string" || v.id === "" || v.id.length > 100) return null;
  return { id: v.id, name: typeof v.name === "string" ? v.name.trim().slice(0, 80) : "" };
}

export const SHARED = "site";

/**
 * Who acts, for creating and changing cards: { id, name, shared } or null.
 * A known person owns their cards. When the core cannot say who, only a person with `cards.all` acts, for the shared "site".
 */
export function actor(ctx) {
  const v = viewerOf(ctx);
  if (v) return { ...v, shared: false };
  return ctx.can("cards.all") ? { id: SHARED, name: "", shared: true } : null;
}

/** May this person create cards? ("cards.create"; in the shared way also needs `actor`.) Returns the actor or null. */
export function creator(ctx) {
  if (!ctx.can("cards.create")) return null;
  return actor(ctx);
}

/** The right words for a refusal, naming who can help (R35). */
export function why(ctx, kind, vars = {}) {
  return ctx.t(`denied.${kind}`, vars);
}

/** Can this person see the card in the list, preview it and delete it? Owner of the card, or `cards.all`. */
export function canSee(ctx, card) {
  if (ctx.can("cards.all")) return true;
  const v = viewerOf(ctx);
  return !!v && ctx.can("cards.create") && card.owner === v.id;
}
export const canDelete = canSee;

/** Can this person change the card (open the studio)? Only the person who owns it: `cards.all` is for seeing and deleting. */
export function canEdit(ctx, card) {
  if (!ctx.can("cards.create")) return false;
  const who = actor(ctx);
  return !!who && card.owner === who.id;
}

/** True when `id` is still the account of a person of the site. An older core (no `core.user` topic) answers an empty list: then nothing is known and nothing is refused. */
export async function personExists(ctx, id) {
  if (id === SHARED) return true;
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
