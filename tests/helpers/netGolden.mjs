// Test helper: the signed messages of the shop network, made in a FIXED world (fixed keys, clock, nonces and ids), so that two versions of the code can be
// compared byte for byte (T-088 lot T2: « messages signés identiques octet pour octet »). Importing this file makes every source of chance of this process
// fixed: node:crypto randomBytes, randomUUID, randomInt and generateKeyPairSync (ed25519), Math.random, and Date.now (one fixed instant). It must be imported
// BEFORE any file of the shop (lib.mjs draws a salt when it loads), in a test file of its own (each test file runs in its own process).
//
//  - `transcript()`: the whole set-up through the screens (netWorld.mjs world), one purchase, the outboxes, the workshop accepts, the outboxes again.
//    → [{ route, op, request, answer }] for every signed message between the two shops (request: the canonical JSON of the envelope; answer: the text sent back).
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";

/** The fixed instant of the whole transcript (2026-03-01, invented). */
export const T0 = Date.parse("2026-03-01T10:00:00Z");
// ONE STREAM PER PURPOSE: what a draw gives depends on what draws (the two innermost functions of the shop's files on the stack, by bare name and file, e.g. newNonce in
// makeResponse, newMessageId in onQuote) and on how many draws that purpose made before, never on the order in which unrelated tasks of the process happen to
// run (an outbox pass in the background, the other shop answering). So the nonce of a message is fixed by the message, as a fixed nonce must be.
const counters = new Map();
// A function the workshop files call from their verbatim copy (workshop.lib.mjs, T-088 T4-2: checked line for line against the shop file it copies) is the
// SAME function: its draws keep the stream of the file it was copied from, so a copy changes no byte of the transcript.
const COPIED_FROM = { "workshop.lib.mjs": { newMessageId: "net.mjs" } };
const fileOf = (name, file) => COPIED_FROM[file]?.[name] ?? file;
const purpose = () => {
  const frames = [];
  for (const line of String(new Error().stack).split("\n").slice(1)) {
    const m = /at (?:async )?(?:(\S+) \()?(?:file:\/\/)?([^\s()]+?):\d+:\d+\)?$/.exec(line.trim());
    if (!m || !m[2].includes("/modules/")) continue;
    const name = (m[1] ?? "<anonymous>").split(".").pop();
    frames.push(`${name}@${fileOf(name, m[2].split("/").pop())}`);   // the bare name: « Module.onQuote » and « onQuote » are the same function
    if (frames.length === 2) break;
  }
  return frames.join("<") || "elsewhere";
};
const stream = (label) => (size) => {
  const key = `${label}|${purpose()}`;
  let n = counters.get(key) ?? 0;
  const out = Buffer.alloc(size);
  for (let at = 0; at < size; at += 32) crypto.createHash("sha256").update(`${key}|${n++}`).digest().copy(out, at);
  counters.set(key, n);
  return out;
};
const bytes = stream("golden-bytes");
const seeds = stream("golden-keys");
const ED25519_PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");   // the fixed DER head of an ed25519 private key; the 32 bytes of the seed follow
const realGenerate = crypto.generateKeyPairSync;
crypto.randomBytes = (size, cb) => { const b = bytes(size); if (typeof cb === "function") { cb(null, b); return undefined; } return b; };
crypto.randomUUID = () => { const h = bytes(16).toString("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
crypto.randomInt = (a, b) => { const [min, max] = b === undefined ? [0, a] : [a, b]; return min + (bytes(4).readUInt32BE(0) % (max - min)); };
crypto.generateKeyPairSync = (type, options) => {
  if (type !== "ed25519") return realGenerate(type, options);
  const privateKey = crypto.createPrivateKey({ key: Buffer.concat([ED25519_PKCS8, seeds(32)]), format: "der", type: "pkcs8" });
  const publicKey = crypto.createPublicKey(privateKey);
  const out = (k, o) => (o?.format ? k.export(o) : k);
  return { privateKey: out(privateKey, options?.privateKeyEncoding), publicKey: out(publicKey, options?.publicKeyEncoding) };
};
syncBuiltinESMExports();
const chance = bytes;
Math.random = () => chance(4).readUInt32BE(0) / 2 ** 32;
Date.now = () => T0;

const W = await import("./netWorld.mjs");
const NO = await import("../../modules/shop/netorder.mjs");

/** The route and op of one request of the fake network, or null when it is not a signed message between the two shops. */
const routeOf = (url) => /\/net\/([a-z]+)$/.exec(new URL(url).pathname)?.[1] ?? null;

export async function transcript() {
  const w = await W.world({ mode: "invoice" });
  await W.buy(w);
  await W.sync(w);
  const x = await W.latest(w.S, "workshop");
  const r = await NO.accept(w.S.ctx, x);
  if (!r.ok) throw new Error(`the workshop could not accept: ${JSON.stringify(r)}`);
  await W.sync(w);
  // the k-th request to an address is answered by the k-th answer from that address (a request to another address may come in between: a visual read)
  const seen = new Map(), out = [];
  for (const m of w.net.sent) {
    const k = seen.get(m.url) ?? 0;
    seen.set(m.url, k + 1);
    const route = routeOf(m.url);
    if (!route || m.body === undefined) continue;
    const a = w.net.answers.filter((y) => y.url === m.url)[k];
    out.push({ route, op: String(m.body?.op ?? ""), request: JSON.stringify(m.body), answer: a?.text ?? null });
  }
  return out;
}
