// (1.30.0) The topic `sponsor.command`: the PUBLIC name of the chat command of a sponsor card, for the sponsors overlay ("!etoile_nord").
// One flat record per sponsor card whose partner command is active right now: `{ sponsorId, name }`. Nothing else leaves this module: never the reply text, the aliases,
// the cooldowns, the role or any setting. A command that is off, paused (outside its period, card gone) or absent gives no record. Worked out when read, never kept.
const v = new URL(import.meta.url).search; // the module version travels to the neighbouring files (otherwise the old code would stay cached after an update)
const { loadConfigCached, catalog } = await import(`./commands.mjs${v}`);
const SRC = await import(`./sources.mjs${v}`);
const { settingsOf, prefixOf } = await import(`./settings.mjs${v}`);

const NAME_MAX = 40;
const clean = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\s]+/g, "").slice(0, NAME_MAX);

/** `[{ sponsorId, name }]`, at most 200, in the order of the sponsor cards. `query.limit` lowers the count. */
export async function records(ctx, query = {}, now = Date.now()) {
  const n = Math.min(200, Math.max(1, Math.trunc(Number(query?.limit)) || 200));
  const [{ data: cfg }, sources] = await Promise.all([loadConfigCached(ctx), SRC.gather(ctx, null, ["partners"])]);
  const prefix = prefixOf(ctx);
  const out = [];
  for (const c of catalog(cfg, sources, ctx.t, { now, timeZone: settingsOf(ctx).timeZone })) {
    if (c.kind !== "partner" || c.state !== "on") continue;
    const name = clean(c.name);
    if (name) out.push({ sponsorId: String(c.id), name: `${prefix}${name}`.slice(0, NAME_MAX) });
    if (out.length >= n) break;
  }
  return out;
}
