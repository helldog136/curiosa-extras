// Shop: small documents changed by compare-and-set, so that several servers on the same data never lose a change (core 0.62.0: `addIfAbsent`, `getWithVersion`, `updateIf`).
//
// `prepare` (optional) reads something else once the document is read, and hands it to `edit` as second argument.
// `edit` answers { value, result } (write `value`, answer `result`) or { result } (write nothing). It is pure and runs again after every conflict: it must not touch the store.
// The document is created from `seed()` the first time it is needed (`seed` may read the store, it runs outside the compare-and-set).
const TRIES = 400;
const wait = (i) => new Promise((r) => setTimeout(r, Math.floor(Math.random() * Math.min(2 ** Math.min(i, 6), 40))));

/** Read one document by its name: { value, version } or null. */
export async function ledgerRead(ctx, collection, name) {
  const cur = await ctx.api.store.getWithVersion(collection, name);
  return cur ? { value: cur.value, version: cur.version } : null;
}

/** Change the document `name` of `collection` atomically. Returns what `edit` answered. Throws "busy" after many conflicts in a row (never silently loses the change). */
export async function ledgerEdit(ctx, collection, name, seed, edit, { prepare = null } = {}) {
  const st = ctx.api.store;
  for (let i = 0; i < TRIES; i++) {
    let cur = await st.getWithVersion(collection, name);
    if (!cur) {
      await st.addIfAbsent(collection, name, await seed());   // false when another process created it first: fine
      cur = await st.getWithVersion(collection, name);
      if (!cur) continue;
    }
    const extra = prepare ? await prepare() : undefined;     // read AFTER the version above: a change made in between moves the version and the write below fails
    const out = edit(structuredClone(cur.value), extra);
    if (out.value === undefined) return out.result;
    const res = await st.updateIf(collection, name, cur.version, out.value);
    if (res.ok) return out.result;
    await wait(i);                                         // conflict (someone wrote first) or not-found (removed meanwhile): read again
  }
  throw new Error("ledger busy");
}

/** Claim a name once: true for exactly one caller. A claim past its time (`expiresAt` in the document) is taken over by compare-and-set, so a single caller wins that too. */
export async function claimName(ctx, collection, name, value, { now = Date.now() } = {}) {
  const st = ctx.api.store;
  if (await st.addIfAbsent(collection, name, value)) return { won: true };
  for (let i = 0; i < TRIES; i++) {
    const cur = await st.getWithVersion(collection, name);
    if (!cur) { if (await st.addIfAbsent(collection, name, value)) return { won: true }; continue; }
    if (!(Number(cur.value?.expiresAt) < now)) return { won: false, value: cur.value };
    const res = await st.updateIf(collection, name, cur.version, value);
    if (res.ok) return { won: true };
    await wait(i);
  }
  throw new Error("ledger busy");
}
