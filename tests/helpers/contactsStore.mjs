// Stockage en mémoire FIDÈLE au contrat 5 du cœur 0.2.0 (ctx.api.store) : `key`, `page` (curseur « date|id », ordre asc/desc, filtre par clé),
// `getByKey` (le plus ancien), `listByKey`, `addMany` (même date pour toute la tranche, ids croissants), `generation`, `count`, `list`.
// Le faux contexte du kit (fakeCtx) n'a pas encore `key` ni `generation` : les tests de Contacts 2.0 le remplacent par celui-ci (`ctx.api.store = memStore()`).
//
// Pannes pour les tests « trou noir » : `store.faults.hang.add("page")` (la méthode ne répond jamais), `store.faults.throw.add("update")`.
// `store.bumpGeneration()` simule une restauration de sauvegarde. `store.dump(collection)` lit tout pour les assertions.
//
// Écritures conditionnelles (cœur 0.62.0) : `addIfAbsent`, `getWithVersion`, `updateIf`, même contrat que le cœur (version 1 à la création, +1 à chaque écriture ;
// un `update` simple fait aussi avancer la version). Ces documents sont des lignes ordinaires de la collection (visibles par `page`, `count`).
// Option `commitDelay` : nombre de tours de file de micro-tâches entre l'horodatage d'un `add` et le moment où la ligne devient visible (0 : aucun). Elle reproduit le défaut
// mesuré sur le vrai stockage (une ligne est datée AVANT d'être validée : deux lectures « ajouter puis relire » simultanées peuvent se manquer).
export function memStore({ start = Date.parse("2026-01-01T00:00:00Z"), commitDelay = 0 } = {}) {
  const rows = new Map(); // id → { id, collection, createdAt (ms), data (texte JSON), key, name?, version? }
  const named = new Map(); // collection \0 nom → id de ligne (documents créés par addIfAbsent)
  let seq = 0, clock = start, generation = 0;
  const faults = { hang: new Set(), throw: new Set(), countdown: new Map() };
  const nextId = () => `r${String(++seq).padStart(7, "0")}`;
  const tick = () => (clock += 1);
  const view = (r) => ({ id: r.id, createdAt: new Date(r.createdAt), data: JSON.parse(r.data), key: r.key });
  const cleanKey = (k) => { if (k === undefined || k === null || k === "") return null; if (typeof k !== "string" || k.length > 200) throw new Error("store: bad key"); return k; };
  const enc = (r) => Buffer.from(`${new Date(r.createdAt).toISOString()}|${r.id}`).toString("base64url");
  const dec = (c) => { try { const s = Buffer.from(c, "base64url").toString("utf8"); const i = s.indexOf("|"); const t = Date.parse(s.slice(0, i)); return i > 0 && !Number.isNaN(t) ? { t, id: s.slice(i + 1) } : null; } catch { return null; } };
  const cmp = (a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const guard = (name, fn) => async (...args) => {
    if (faults.hang.has(name)) return new Promise(() => {});
    if (faults.throw.has(name)) throw new Error(`fault injected in store.${name}`);
    const n = faults.countdown.get(name);
    if (n !== undefined) { if (n <= 0) throw new Error(`fault injected in store.${name} (countdown)`); faults.countdown.set(name, n - 1); }
    return fn(...args);
  };
  // Index de test (pour rester rapide à 100 000 lignes) : lignes triées par collection, ids par (collection, clé).
  const sorted = new Map(); // collection → lignes triées (null = à retrier)
  const byKey = new Map();  // collection \0 clé → Set d'ids
  const kk = (c, k) => `${c}\u0000${k}`;
  const touch = (c) => sorted.set(c, null);
  const keyAdd = (r) => { if (r.key === null) return; const k = kk(r.collection, r.key); if (!byKey.has(k)) byKey.set(k, new Set()); byKey.get(k).add(r.id); };
  const keyDel = (r) => { if (r.key === null) return; byKey.get(kk(r.collection, r.key))?.delete(r.id); };
  const sortedOf = (c) => { let l = sorted.get(c); if (!l) { l = [...rows.values()].filter((r) => r.collection === c).sort(cmp); sorted.set(c, l); } return l; };
  function page(collection, o = {}) {
    const limit = Math.min(Math.max(Math.floor(Number(o.limit) || 100), 1), 1000);
    const asc = o.order === "asc";
    let c = null;
    if (o.cursor) { c = dec(o.cursor); if (!c) return { items: [], next: null }; }
    let all = o.key === undefined ? sortedOf(collection) : [...(byKey.get(kk(collection, o.key)) ?? [])].map((id) => rows.get(id)).sort(cmp);
    if (!asc) all = [...all].reverse();
    let from = 0;
    if (c) { from = all.findIndex((r) => (asc ? cmp(r, { createdAt: c.t, id: c.id }) > 0 : cmp(r, { createdAt: c.t, id: c.id }) < 0)); if (from < 0) return { items: [], next: null }; }
    const items = all.slice(from, from + limit);
    return { items: items.map(view), next: all.length > from + limit ? enc(items[items.length - 1]) : null };
  }
  const store = {
    add: guard("add", async (collection, data, opts) => {
      const id = nextId(); const r = { id, collection, createdAt: tick(), data: JSON.stringify(data), key: cleanKey(opts?.key) };
      const turns = typeof commitDelay === "function" ? commitDelay() : commitDelay;
      for (let i = 0; i < turns; i++) await Promise.resolve();
      rows.set(id, r); keyAdd(r); touch(collection); return id;
    }),
    addIfAbsent: guard("addIfAbsent", async (collection, name, value) => {
      if (typeof collection !== "string" || !collection || collection.length > 200 || typeof name !== "string" || !name || name.length > 200) throw new TypeError("store: bad name");
      if (value === null || typeof value !== "object" || Array.isArray(value) || "__casVersion" in value) throw new TypeError("store: bad value");
      const slot = `${collection}\u0000${name}`;
      if (named.has(slot)) return false;                     // synchronous check and write: atomic, like the core's single statement
      const id = nextId(); const r = { id, collection, createdAt: tick(), data: JSON.stringify(value), key: null, name, version: 1 };
      rows.set(id, r); named.set(slot, id); touch(collection); return true;
    }),
    getWithVersion: guard("getWithVersion", async (collection, name) => { const id = named.get(`${collection}\u0000${name}`); const r = id && rows.get(id); return r ? { id: name, createdAt: new Date(r.createdAt), value: JSON.parse(r.data), version: r.version } : null; }),
    updateIf: guard("updateIf", async (collection, name, expected, value) => {
      const id = named.get(`${collection}\u0000${name}`); const r = id && rows.get(id);
      if (!r) return { ok: false, reason: "not-found" };
      if (r.version !== expected) return { ok: false, reason: "conflict", version: r.version };
      r.data = JSON.stringify(value); r.version += 1; return { ok: true, version: r.version };
    }),
    get: guard("get", async (id) => { const r = rows.get(id); return r ? view(r) : null; }),
    update: guard("update", async (id, data, opts) => {
      const r = rows.get(id);
      if (!r) return false;
      r.data = JSON.stringify(data);
      if (r.version) r.version += 1;
      if (opts && "key" in opts && opts.key !== undefined) { const k = cleanKey(opts.key); keyDel(r); r.key = k; keyAdd(r); }
      return true;
    }),
    list: guard("list", async (collection, o) => page(collection, { limit: Math.min(o?.limit ?? 100, 10_000) }).items),
    page: guard("page", async (collection, o) => page(collection, o)),
    getByKey: guard("getByKey", async (collection, key) => page(collection, { key, order: "asc", limit: 1 }).items[0] ?? null),
    listByKey: guard("listByKey", async (collection, key, o) => page(collection, { ...o, key })),
    addMany: guard("addMany", async (collection, list) => {
      if (!Array.isArray(list) || list.length > 5000) throw new Error("store: addMany");
      const at = tick();
      const prepared = list.map((r) => ({ id: nextId(), collection, createdAt: at, data: JSON.stringify(r.data), key: cleanKey(r.key) }));
      for (const p of prepared) { rows.set(p.id, p); keyAdd(p); }
      touch(collection);
      return prepared.map((p) => p.id);
    }),
    generation: guard("generation", async () => generation),
    remove: guard("remove", async (id) => { const r = rows.get(id); if (r) { keyDel(r); rows.delete(id); if (r.name) named.delete(`${r.collection}\u0000${r.name}`); touch(r.collection); } }),
    count: guard("count", async (collection) => sortedOf(collection).length),
  };
  return Object.assign(store, {
    faults,
    bumpGeneration: () => { generation++; },
    /** Remplace tout le contenu (restauration simulée) : [{ collection, data, key?, createdAt? }]. Incrémente la génération. */
    restore(list) { rows.clear(); named.clear(); sorted.clear(); byKey.clear(); for (const r of list) { const id = r.id ?? nextId(); const row = { id, collection: r.collection, createdAt: r.createdAt ?? tick(), data: typeof r.data === "string" ? r.data : JSON.stringify(r.data), key: r.key ?? null, ...(r.name ? { name: r.name, version: r.version ?? 1 } : {}) }; rows.set(id, row); keyAdd(row); if (row.name) named.set(`${row.collection}\u0000${row.name}`, id); } generation++; },
    dump: (collection) => [...rows.values()].filter((r) => !collection || r.collection === collection).sort(cmp).map((r) => ({ ...view(r), collection: r.collection, ...(r.name ? { name: r.name, version: r.version } : {}) })),
    /** Ajoute des lignes « anciennes » (données d'une version précédente) sans passer par l'API : [{ collection, data, key? }]. */
    seed(list) { const ids = []; for (const r of list) { const id = nextId(); const row = { id, collection: r.collection, createdAt: tick(), data: JSON.stringify(r.data), key: r.key ?? null }; rows.set(id, row); keyAdd(row); touch(r.collection); ids.push(id); } return ids; },
    snapshot: () => [...rows.values()].map((r) => ({ ...r })),
  });
}
