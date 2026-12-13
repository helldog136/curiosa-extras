// Shop (beta): is the address of another shop safe to call? Checked when the address is PINNED (pairing) AND before EVERY request to it.
// Two layers:
//  1. The text of the address (net.mjs `checkPeerAddress`): https only, port 443, no user name, no numeric address, no local name, plus the path of a shop's routes `/m/<key>`.
//  2. The DNS answer: every A and AAAA address of the name is looked up (node:dns `lookup` with `all: true`); one private, local, shared, reserved or multicast address
//     refuses the whole name. A name that does not resolve is refused too.
// LIMIT (written in the README): the core's network client (`ctx.api.net`) resolves the name AGAIN when it connects. Between our lookup and its connection, a name whose
// owner changes its DNS answer very fast (DNS rebinding) can point to a private address. Only the core can close that (connect to the address it checked); until then the
// harm is bounded: we only send signed POST requests to the fixed path `/m/<key>/net/<route>`, we read the answer by its schema, and nothing of it is ever shown or sent back.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Net = await import(`./net.mjs${v}`);

/** For tests only: replaces the name lookup (never a real network in a test). A function `(host) => [{ address, family }]` or null. */
export const hooks = { resolve: null };
const LOOKUP_MS = 3000;

/** The eight 16-bit groups of a valid IPv6 address (a dotted IPv4 tail becomes two groups), or null. */
function groups6(a) {
  let s = a;
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const [p, q, r, t] = tail[2].split(".").map(Number);
    s = `${tail[1]}${((p << 8) | q).toString(16)}:${((r << 8) | t).toString(16)}`;
  }
  const [head, rest] = s.includes("::") ? s.split("::") : [s, null];
  const h = head ? head.split(":") : [];
  const t = rest ? rest.split(":") : [];
  const fill = rest === null ? [] : Array(8 - h.length - t.length).fill("0");
  const g = [...h, ...fill, ...t].map((x) => parseInt(x, 16));
  return g.length === 8 && g.every((x) => Number.isInteger(x) && x >= 0 && x <= 0xffff) ? g : null;
}

/** A numeric address that is private, local, shared, reserved, documentation, multicast or mapped: refused. Anything that is not a readable address is refused too. */
export function isPrivateAddress(ip) {
  const a = String(ip ?? "").toLowerCase().replace(/%.*$/, "");
  const kind = isIP(a);
  if (kind === 4) {
    const [p, q, r] = a.split(".").map(Number);
    return p === 0 || p === 10 || p === 127 || (p === 100 && q >= 64 && q <= 127) || (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168)
      || (p === 192 && q === 0 && (r === 0 || r === 2)) || (p === 198 && (q === 18 || q === 19)) || (p === 198 && q === 51 && r === 100) || (p === 203 && q === 0 && r === 113)
      || (p === 192 && q === 88 && r === 99)                                     // 6to4 relay (192.88.99.0/24)
      || (p === 192 && q === 31 && r === 196) || (p === 192 && q === 175 && r === 48)   // AS112 (192.31.196.0/24, 192.175.48.0/24)
      || p >= 224;
  }
  if (kind === 6) {
    const g = groups6(a);
    if (!g) return true;
    if (g.slice(0, 5).every((x) => x === 0)) {
      // ::ffff:a.b.c.d (mapped) is judged by its IPv4 address; the rest of ::/80 (unspecified, loopback, ::a.b.c.d the old compatible form...) is refused
      if (g[5] === 0xffff && /^::ffff:\d+\.\d+\.\d+\.\d+$/.test(a)) return isPrivateAddress(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
      return true;
    }
    const [g0, g1, g2] = g;
    return (g0 & 0xfe00) === 0xfc00                       // unique local fc00::/7
      || (g0 & 0xff80) === 0xfe80                         // link-local fe80::/10 and site-local fec0::/10
      || (g0 & 0xff00) === 0xff00                         // multicast
      || (g0 === 0x64 && g1 === 0xff9b)                   // NAT64 64:ff9b::/96 and 64:ff9b:1::/48
      || g0 === 0x100                                     // discard 100::/64
      || (g0 === 0x2001 && g1 < 0x200)                    // IETF protocol assignments 2001::/23 (Teredo, benchmarking, ORCHID...)
      || (g0 === 0x2001 && g1 === 0xdb8)                  // documentation
      || (g0 === 0x3fff && g1 < 0x1000)                   // documentation 3fff::/20
      || g0 === 0x2002                                    // 6to4
      || (g0 === 0x2620 && g1 === 0x4f && g2 === 0x8000); // AS112 2620:4f:8000::/48
  }
  return true;
}

/** The text of the address of another shop: `https://<public name>/m/<key>` (no query, no fragment). → { ok: true, base, host } | { ok: false, reason: "address" } */
export function checkBaseText(input) {
  const no = { ok: false, reason: "address" };
  const o = Net.checkPeerAddress(input);
  if (!o.ok) return no;
  let u;
  try { u = new URL(input); } catch { return no; }
  if (u.search || u.hash) return no;
  const path = u.pathname.replace(/\/+$/, "");
  if (!/^\/m\/[A-Za-z0-9_-]{1,80}$/.test(path)) return no;
  return { ok: true, base: `${o.origin}${path}`, host: o.origin.slice("https://".length) };
}

/** Every address of a name, or null when it cannot be read in time. Never throws. */
async function addressesOf(host) {
  const resolve = hooks.resolve ?? ((h) => dnsLookup(h, { all: true, verbatim: true }));
  let timer;
  try {
    const late = new Promise((res) => { timer = setTimeout(() => res(null), LOOKUP_MS); });
    const list = await Promise.race([Promise.resolve().then(() => resolve(host)), late]);
    return Array.isArray(list) ? list.map((x) => String(x?.address ?? "")) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/**
 * The full check of another shop's address: the text, then every DNS answer. Called at pin time and before every request.
 * → { ok: true, base } | { ok: false, reason: "address" | "private" | "dns" }. The reason stays in our own journal and screens: it is never sent to the other shop.
 */
export async function checkPeer(input) {
  const t = checkBaseText(input);
  if (!t.ok) return t;
  const list = await addressesOf(t.host);
  if (!list || list.length === 0) return { ok: false, reason: "dns" };
  if (list.some(isPrivateAddress)) return { ok: false, reason: "private" };
  return { ok: true, base: t.base };
}
