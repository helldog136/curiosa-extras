// Do simultaneous callers ever pass a limit on the REAL core store (Prisma + SQLite): the last uses of a discount code, one use per person, a nonce, a message id, failed tries?
// Companion of shop-real-store-stress.mjs (the stock). Usage, from the Curiosa core folder (core 0.62.0 or later, it provides the "@/core/..." loader):
//   cd ../Curiosa && CONN=default ROUNDS=60 CALLERS=20 node --import ./tests/helpers/register.mjs ../curiosa-extras/scripts/shop-real-store-stress-uses.mjs
// CONN=default uses the production setting (a pool of connections); CONN=1 uses the core tests' single connection.
// Builds a throwaway migrated database in the system temp folder; invented data only; nothing else is touched.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const extras = path.resolve(here, "..");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "shop-stress-"));
const template = path.join(work, "template.db");
execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: `file:${template}` }, stdio: "pipe" });
const file = path.join(work, "run.db");
fs.copyFileSync(template, file);
process.env.DATABASE_URL = `file:${file}${process.env.CONN === "1" ? "?connection_limit=1" : ""}`;

const { createStore } = await import("@/core/services/store");
const { prisma } = await import("@/core/db");
const { fakeCtx } = await import(path.join(extras, "tests/helpers/fakeCtx.mjs"));
const X = path.join(extras, "modules/shop");
const D = await import(`${X}/data.mjs`), C = await import(`${X}/cart.mjs`), Promo = await import(`${X}/promo.mjs`), Guard = await import(`${X}/promoguard.mjs`), Net = await import(`${X}/net.mjs`), Pair = await import(`${X}/pairing.mjs`);
const en = JSON.parse(fs.readFileSync(`${X}/locales/en.json`, "utf8"));
const rounds = Number(process.env.ROUNDS ?? 60), callers = Number(process.env.CALLERS ?? 20);
const ctx = fakeCtx({ key: "shopreal", basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en"], messages: en, settings: { singleServer: true } });
ctx.api.store = createStore("inst-real");

const started = Date.now();
const bad = { uses: 0, nonce: 0, msgId: 0, fails: 0 };
const made = D.normaliseProduct({ title: "Plush", price: "10", stockMode: "unlimited", published: "on" });
let pid;
for (let r = 0; r < rounds; r++) {
  ctx.api.store = createStore(`inst-real-${r}`);   // a fresh space each round: the shop-wide limit on failed tries must not stop the next round
  pid = await D.saveProduct(ctx, null, made.value);
  const cap = 1 + (r % 3);
  assert.ok((await Promo.savePromo(ctx, null, { code: `CODE${r}`, kind: "percent", valueBp: 1000, maxUses: cap })).ok);
  const tokens = [];
  for (let i = 0; i < callers; i++) tokens.push((await C.addToCart(ctx, null, { productId: pid, variantId: "v1", qty: 1 })).token);
  const res = await Promise.all(tokens.map((t, i) => C.applyPromo(ctx, t, `code${r}`, { ip: `r${r}c${i}` })));
  if (res.filter((x) => x.ok).length !== cap) { bad.uses++; console.log(`USES round ${r}: capacity ${cap}, ${res.filter((x) => x.ok).length} taken`); }

  const nonce = `NONCE${String(r).padStart(4, "0")}AAAAAAAAAAAAAAAA`;
  const n = await Promise.all(Array.from({ length: callers }, () => Net.claimNonce(ctx, Pair.nonceStore(ctx), nonce)));
  if (n.filter((x) => x.ok).length !== 1) { bad.nonce++; console.log(`NONCE round ${r}: ${n.filter((x) => x.ok).length} passed`); }
  const m = await Promise.all(Array.from({ length: callers }, () => Net.claimMessage(Pair.messageStore(ctx, "aaaaaaaaaaaaaaaa"), `msg-${r}`, "a".repeat(64), { ctx, scope: "aaaaaaaaaaaaaaaa" })));
  if (m.filter((x) => x.ok && x.fresh).length !== 1) { bad.msgId++; console.log(`MSG round ${r}: ${m.filter((x) => x.ok && x.fresh).length} fresh`); }
  const f = await Promise.all(Array.from({ length: 8 }, (_, i) => Guard.fail(ctx, { code: `WRONG${r}`, ip: `f${r}-${i}` }, Date.now())));
  if (f.flat().filter((s) => s === "code").length !== 1) { bad.fails++; console.log(`FAILS round ${r}`); }
}
console.log(JSON.stringify({ connections: process.env.CONN ?? "default", rounds, callers, wrongRounds: bad, seconds: +((Date.now() - started) / 1000).toFixed(1) }));
await prisma.$disconnect();
fs.rmSync(work, { recursive: true, force: true });
process.exit(Object.values(bad).some(Boolean) ? 1 : 0);
