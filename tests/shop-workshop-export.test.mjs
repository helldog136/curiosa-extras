// T-088 lot T3: the CLOSED EXPORT of the workshop's data the shop keeps (modules/shop/workshopdata.mjs), which lot T4b will read to move them to shop-custom-items.
//  1. The lists: the kinds, the fields of each kind, the personal fields apart; a field that is not listed never leaves (an unknown field of a row, a number
//     with decimals, a value of the wrong type).
//  2. On two shops (tests/helpers/netWorld.mjs, the whole path through the screens): each kind exports the workshop's rows only, never the rows of the shop that
//     sells (role client, role shop), with every field the module writes covered by the lists; the personal data under `personal` only.
//  3. Pagination: the pages put together give every row once, in a stable order (130+ rows mixed with rows of the other side); the digest of each page.
//  4. Nothing changes: the store is the same before and after, and no write is called.
//  5. The fixed refusals (kind, cursor, limit), and a store that fails.
//  6. Privacy: a name and an address are in the answer and nowhere else (journal, console); never the key or a secret; no row of another pairing mixed in.
// Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, buy, sync, latest, run, secretsOf, EN, CUSTOMER_SENTINELS } from "./helpers/netWorld.mjs";
import { memStore } from "./helpers/contactsStore.mjs";

const X = await import("../modules/shop/workshopdata.mjs");
const Net = await import("../modules/shop/net.mjs");

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** The paths of a row that a spec (and the personal spec) do not cover: a field the module writes that the lists forgot. */
function uncovered(spec, data, at = "") {
  const out = [];
  for (const [k, x] of Object.entries(data)) {
    const s = spec?.[k];
    if (s === undefined) out.push(`${at}${k}`);
    else if (isObj(s) && isObj(x)) out.push(...uncovered(s, x, `${at}${k}.`));
  }
  return out;
}
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(o[k]) && isObj(v) ? merge(o[k], v) : v; return o; };
/** Every page of one kind, with `limit`: → { items, pages } */
async function all(ctx, kind, limit) {
  const items = [], pages = [];
  let cursor = null;
  for (let i = 0; i < 10_000; i++) {
    const r = await X.exportWorkshopData(ctx, { kind, ...(cursor ? { cursor } : {}), ...(limit === undefined ? {} : { limit }) });
    assert.equal(r.ok, true, JSON.stringify(r));
    pages.push(r);
    items.push(...r.items);
    cursor = r.next;
    if (!cursor) return { items, pages };
  }
  throw new Error("no end");
}
/** Run `fn` with the console caught: → { out, lines } */
async function quiet(fn) {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  try { return { out: await fn(), lines }; } finally { Object.assign(console, keep); }
}

// ── 1. The lists ──────────────────────────────────────────────────────────────────────────────────────────────
test("the closed lists: six kinds, the fields of each, the customer's personal data apart (orders only), all frozen", () => {
  assert.deepEqual([...X.EXPORT_KINDS], ["orders", "designs", "quotes", "settleRefs", "offers", "config"]);
  assert.deepEqual(Object.keys(X.FIELDS), [...X.EXPORT_KINDS]);
  assert.deepEqual(Object.keys(X.PERSONAL), [...X.EXPORT_KINDS]);
  assert.deepEqual(X.PERSONAL_FIELDS, { orders: ["delivery.name", "delivery.address", "delivery.country", "custom.label", "custom.text", "tracking"], designs: [], quotes: [], settleRefs: [], offers: [], config: [] });
  // a personal field is never also an ordinary one
  for (const k of X.EXPORT_KINDS) for (const name of Object.keys(X.PERSONAL[k])) assert.ok(!Object.hasOwn(X.FIELDS[k], name), `${k}.${name}`);
  // nothing that is the network identity, a key or a secret is listed
  const names = JSON.stringify(Object.values(X.FIELDS)) + JSON.stringify(Object.values(X.PERSONAL));   // the fields, not the kind names
  for (const bad of ["privateKey", "peerKey", "publicKey", "peerUrl", "peerId", "codeSeal", "secret", "sig", "nonce", "quotes", "tokenHash"]) assert.ok(!names.includes(`"${bad}"`), bad);
  assert.ok(Object.isFrozen(X.FIELDS) && Object.isFrozen(X.FIELDS.orders) && Object.isFrozen(X.FIELDS.orders.settlement.events) && Object.isFrozen(X.PERSONAL_FIELDS.orders) && Object.isFrozen(X.EXPORT_KINDS));
  assert.deepEqual([X.LIMIT_DEFAULT, X.LIMIT_MAX], [50, 100]);
});

test("pick: the listed fields only; an unknown field, a nested unknown field, a number with decimals or a value of the wrong type never leaves", () => {
  const row = {
    id: "n1", role: "workshop", qty: 2, unitCents: 1337, title: "Tote", rights: true, erasedAt: null, newField: "LEAK1",
    quote: { quoteId: "q1", unitCents: 1337, sig: "LEAK2", shipCents: { home: 500, europe: null, world: null, moon: 1 } },
    placement: { x: 0, y: 0, w: 10_000, h: 10_000, z: "LEAK3" }, stamps: { requested: 1, later: 2 }, artwork: "not an object",
    settlement: { mode: "invoice", state: "due", at: 12.5, events: { shipped: true, other: false }, action: { href: "https://pay.example.test/x", token: "LEAK4" } },
    outSeq: 1.5, inSeq: Infinity, state: () => "x", createdAt: undefined, hold: [true],
  };
  const out = X.pick(X.FIELDS.orders, row);
  assert.deepEqual(out, {
    id: "n1", role: "workshop", qty: 2, unitCents: 1337, title: "Tote", rights: true, erasedAt: null,
    quote: { quoteId: "q1", unitCents: 1337, shipCents: { home: 500, europe: null, world: null } },
    placement: { x: 0, y: 0, w: 10_000, h: 10_000 }, stamps: { requested: 1 },
    settlement: { mode: "invoice", state: "due", events: { shipped: true }, action: { href: "https://pay.example.test/x" } },
  });
  assert.ok(!JSON.stringify(out).includes("LEAK"));
  assert.doesNotThrow(() => Net.canonicalJson(out), "whole numbers only: the canonical JSON takes it");
  // the personal part of the same row: only its listed fields
  assert.deepEqual(X.pick(X.PERSONAL.orders, { delivery: { name: "Camille", address: "1 Rue Inventée", country: "BE", phone: "LEAK5" }, custom: { label: "Name", text: "Lune", extra: "LEAK6" }, tracking: "T1" }),
    { delivery: { name: "Camille", address: "1 Rue Inventée", country: "BE" }, custom: { label: "Name", text: "Lune" }, tracking: "T1" });
  // a list of plain values (the settlement modes of the terms), nothing else in it
  assert.deepEqual(X.pick(X.FIELDS.config.supplierTerms, { settlementModes: ["invoice", "paylink"] }), { settlementModes: ["invoice", "paylink"] });
  assert.deepEqual(X.pick(X.FIELDS.config.supplierTerms, { settlementModes: ["invoice", { x: 1 }] }), {});
  assert.deepEqual(X.pick(X.FIELDS.orders, null), {});
  assert.deepEqual(X.pick(X.FIELDS.orders, "text"), {});
});
