// A real site for the studio, small enough for a test: a node server that serves the page shell of the module in a page with the look of a site
// (colours, fonts: set by the query of the address), the three scripts of the page, a logo, and the three routes of the module on top of the SAME store.
// Used by tests/business-card-browser.test.mjs and by the captures. Names are invented (Etoile Nord, Camille).
import http from "node:http";
import fs from "node:fs";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
import { inflateSync } from "node:zlib";
import { def, withSlug } from "./businessCardWorld.mjs";
import { makePng } from "./business-card-make-png.mjs";

const DIR = new URL("../../modules/business-card/", import.meta.url);
const THEMES = {
  light: { bg: "#fbf7f0", surface: "#f1e9dc", fg: "#1d2433", muted: "#5a6272", line: "#c9bfae", accent: "#b4472b", accent2: "#2a6f77" },
  dark: { bg: "#10151f", surface: "#1a2231", fg: "#eef1f6", muted: "#a5afc0", line: "#34405a", accent: "#f2b84b", accent2: "#5fc2cc" },
  vivid: { bg: "#fff200", surface: "#ffe000", fg: "#12002e", muted: "#4a2a6a", line: "#c0a000", accent: "#5a00d6", accent2: "#d6005a" },
  mono: { bg: "#fbf7f0", surface: "#f1e9dc", fg: "#1d2433", muted: "#5a6272", line: "#c9bfae", accent: "#b4472b", accent2: "#b4472b" }, // a site with one colour only (no second accent)
  // a site whose accent is dark on a dark background and whose text is light: the veil of "Page background" cannot make the accent read (the trap of the tests)
  neonflat: { bg: "#0a0612", surface: "#150c22", fg: "#f5f0ff", muted: "#b9a8d6", line: "#3a2a5a", accent: "#ff5af2", accent2: "#ff5af2" }, // the same site with one colour only: a flat veil
  neon: { bg: "#0a0612", surface: "#150c22", fg: "#f5f0ff", muted: "#b9a8d6", line: "#3a2a5a", accent: "#ff5af2", accent2: "#26e8ff" }, // a dark site with a veil that works (the study's first example)
  feodal: { bg: "#d9d2c0", surface: "#cfc7b2", fg: "#1d1a2c", muted: "#4a4658", line: "#8a8266", accent: "#203f94", accent2: "#9d1e1e" }, // the light skin of the study (a veil of 88 %)
  trap: { bg: "#10121c", surface: "#181b28", fg: "#f1f3fa", muted: "#a5afc0", line: "#34405a", accent: "#303a6b", accent2: "#5a2f6b" }
};
/** @font-face rules for the families of the library of the core (the font pairings of the studio), served from /fonts-lib/ by the test site. */
const LIB_FONTS = ["cormorant-garamond", "inter", "dm-sans", "oswald", "work-sans"];
/** The fonts of two public skins for the captures (`?skinfonts=retro|feodal`), read from $CARD_SKINS_DIR (a folder of skins): Press Start 2P + JetBrains Mono, Feodal Titre + Texte. */
const SKIN_FACES = {
  retro: [["Press Start 2P", 400, "retro-neon/fonts/press-start-2p.woff2"], ["JetBrains Mono", 400, "retro-neon/fonts/jetbrains-mono-400.woff2"], ["JetBrains Mono", 700, "retro-neon/fonts/jetbrains-mono-700.woff2"]],
  feodal: [["Feodal Titre", "400 900", "feodal/fonts/titre-grave.woff2"], ["Feodal Texte", "400 800", "feodal/fonts/texte-romain.woff2"]]
};
const skinFaces = (k) => (SKIN_FACES[k] ?? []).map(([f, w, file]) => `@font-face{font-family:"${f}";font-weight:${w};src:url(/skin-fonts/${file})}`).join("");
const LIB_FACES = LIB_FONTS.flatMap((f) => [400, 700].map((w) => `@font-face{font-family:"${f === "dm-sans" ? "DM Sans" : f.split("-").map((x) => x[0].toUpperCase() + x.slice(1)).join(" ")}";font-weight:${w};src:url(/fonts-lib/${f}-${w}-latin.woff2)}`)).join("");

function logoPng() { return makePng({ width: 240, height: 80, gradient: true, channels: 3, level: 6 }); }

/** Starts the site. `world`: from businessCardWorld. Returns { url, requests, close }. */
export async function startSite(world, { ctx = world.base, files = {} } = {}) {
  // The real QR service of the core (the fake context only draws a stand-in): `qrcode` is a dependency of the core, found from the core folder the tests run in.
  const QRCode = createRequire(`${process.env.CURIOSA_DIR ?? process.cwd()}/package.json`)("qrcode");
  ctx.api.qr = async (text) => QRCode.toString(String(text).slice(0, 2000), { type: "svg", margin: 0, errorCorrectionLevel: "L", color: { dark: "#000000", light: "#0000" } });
  const requests = [];
  const logo = logoPng();
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://localhost");
    requests.push({ method: req.method, url: req.url });
    const send = (status, type, body, headers = {}) => { res.writeHead(status, { "Content-Type": type, ...headers }); res.end(body); };
    try {
      const pageOf = /^\/card\/([^/]+)$/.exec(u.pathname);
      if (pageOf) {
        const page = await def.page(ctx, { segments: [decodeURIComponent(pageOf[1]).toLowerCase()] });
        if (page.notFound) return send(404, "text/html; charset=utf-8", `<!doctype html><html lang="${ctx.locale}"><head><meta charset="utf-8"><title>404</title></head><body><main><h1>404</h1></main></body></html>`);
        const theme = THEMES[u.searchParams.get("theme")] ?? THEMES.light;
        const heading = u.searchParams.get("heading") || '"DejaVu Serif", serif';
        const text = u.searchParams.get("text") || '"Inter", sans-serif';
        const vars = Object.entries({ bg: theme.bg, surface: theme.surface, fg: theme.fg, muted: theme.muted, line: theme.line, accent: theme.accent, accent2: theme.accent2, "accent-fg": theme.bg, font: text }).map(([k, v]) => `--v-${k}:${v}`).join(";");
        const faces = (u.searchParams.get("lib") ? LIB_FACES : "") + skinFaces(u.searchParams.get("skinfonts"));
        const scripts = page.scripts.map((s) => `<script src="/m/business-card/page-script/${s}" defer></script>`).join("");
        const robots = page.robots ? `<meta name="robots" content="${page.robots}, nofollow">` : "";
        return send(200, "text/html; charset=utf-8", `<!doctype html><html lang="${ctx.locale}"${theme.accent2 !== theme.accent ? " data-accent2=\"1\"" : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${robots}<title>${page.title}</title>`
          + `<style>${faces}:root{${vars};--sk-font-heading:${heading};color-scheme:${u.searchParams.get("theme") === "dark" ? "dark" : "light"}}body{margin:0;padding:1rem;font-family:var(--v-font);background:var(--v-bg);color:var(--v-fg)}h1{font-family:var(--sk-font-heading)}</style></head>`
          + `<body><main><h1>${page.title}</h1>${page.blocks[0].html}</main>${scripts}</body></html>`);
      }
      const script = /^\/m\/business-card\/page-script\/([a-z.]+\.js)$/.exec(u.pathname);
      if (script) return send(200, "text/javascript", fs.readFileSync(new URL(`scripts/${script[1]}`, DIR)));
      const lib = /^\/fonts-lib\/([a-z-]+-\d+-latin\.woff2)$/.exec(u.pathname);
      if (lib) { const f = `${process.env.CURIOSA_DIR ?? process.cwd()}/fonts/files/${lib[1]}`; return fs.existsSync(f) ? send(200, "font/woff2", fs.readFileSync(f)) : send(404, "text/plain", "no font"); }
      const skinFont = /^\/skin-fonts\/([a-z-]+\/fonts\/[a-z0-9-]+\.woff2)$/.exec(u.pathname);
      if (skinFont) { const f = `${process.env.CARD_SKINS_DIR ?? "/tmp/claude-0/skins-ro/skins"}/${skinFont[1]}`; return fs.existsSync(f) ? send(200, "font/woff2", fs.readFileSync(f)) : send(404, "text/plain", "no font"); }
      if (u.pathname === "/favicon.ico") return send(204, "image/x-icon", "");
      if (u.pathname === "/uploads/etoile-nord.png") return send(200, "image/png", logo);
      if (files[u.pathname]) { const f = files[u.pathname]; return f.delayMs ? setTimeout(() => send(200, f.type, f.body), f.delayMs) : send(200, f.type, f.body); } // more pictures of the site: a person's upload, a file of a skin
      const libFont = /^\/fonts\/([a-z0-9-]+-(?:400|700)-latin(?:-ext)?)\.[0-9a-f]{10}\.woff2$/.exec(u.pathname); // the library of the core, as ctx.api.fonts.library() names it
      if (libFont) { const f = `${process.env.CURIOSA_DIR ?? process.cwd()}/fonts/files/${libFont[1]}.woff2`; return fs.existsSync(f) ? send(200, "font/woff2", fs.readFileSync(f)) : send(404, "text/plain", "no font"); }
      const fileOf = /^\/m\/business-card\/file\/([A-Za-z0-9_-]{1,80})$/.exec(u.pathname);
      if (fileOf) {
        const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers });
        const out = await def.routes["file/:slug"](request, withSlug(ctx, fileOf[1]));
        return send(out.status, out.headers.get("content-type") ?? "text/plain", Buffer.from(await out.arrayBuffer()), Object.fromEntries([...out.headers].filter(([k]) => k !== "content-type")));
      }
      const route = /^\/m\/business-card\/([a-z-]+)$/.exec(u.pathname);
      if (route && def.routes[route[1]]) {
        const body = ["GET", "HEAD"].includes(req.method) ? undefined : Readable.toWeb(req);
        const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body, duplex: "half" });
        const out = await def.routes[route[1]](request, ctx);
        return send(out.status, out.headers.get("content-type") ?? "text/plain", Buffer.from(await out.arrayBuffer()), Object.fromEntries([...out.headers].filter(([k]) => k !== "content-type")));
      }
      send(404, "text/plain", "not found");
    } catch (e) { send(500, "text/plain", String(e?.stack ?? e)); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise((ok) => server.close(ok)) };
}

/** Pixels of a PNG (colour type 2 or 6, 8 bits) as { width, height, rgb } (alpha dropped). Test-side decoder. */
export function decodePng(buf) {
  let pos = 8, w = 0, h = 0, ctype = 2; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString("latin1", pos + 4, pos + 8);
    if (type === "IHDR") { w = buf.readUInt32BE(pos + 8); h = buf.readUInt32BE(pos + 12); ctype = buf[pos + 17]; }
    if (type === "IDAT") idat.push(buf.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  return unfilter(inflateSync(Buffer.concat(idat)), w, h, ctype === 6 ? 4 : 3);
}
export function unfilter(raw, w, h, bpp) {
  const stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[dst - stride + x] : 0, c = x >= bpp && y ? out[dst - stride + x - bpp] : 0;
      const p = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (() => { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; })();
      out[dst + x] = (raw[src + x] + p) & 255;
    }
  }
  if (bpp === 3) return { width: w, height: h, rgb: out };
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0, j = 0; i < out.length; i += 4) { rgb[j++] = out[i]; rgb[j++] = out[i + 1]; rgb[j++] = out[i + 2]; }
  return { width: w, height: h, rgb };
}

/** The pages of a PDF made by pdf.js: [{ width, height, rgb }] and the boxes of the first page. Test-side reader. */
export function readPdf(buf) {
  const text = buf.toString("latin1");
  const boxes = /\/MediaBox (\[[^\]]+\]) \/TrimBox (\[[^\]]+\]) \/BleedBox (\[[^\]]+\])/.exec(text);
  const pages = [];
  const re = /\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^>]*\/Length (\d+) >>\nstream\n/g;
  for (let m; (m = re.exec(text));) {
    const start = m.index + m[0].length;
    pages.push({ width: Number(m[1]), height: Number(m[2]), rgb: inflateSync(buf.subarray(start, start + Number(m[3]))) });
  }
  return { head: text.slice(0, 8), media: boxes?.[1], trim: boxes?.[2], bleed: boxes?.[3], pages };
}

/** `ctx.api.fonts.library()` as the core gives it (the families of the library with their public addresses), read from the library of the core the tests run with. `only`: family names to keep. */
export function libraryFonts(only) {
  const dir = `${process.env.CURIOSA_DIR ?? process.cwd()}/fonts`;
  const lib = JSON.parse(fs.readFileSync(`${dir}/library.json`, "utf8"));
  return lib.fonts.filter((f) => !only || only.includes(f.name)).map((f) => ({
    id: f.id, family: f.name, weights: [...new Set(f.files.map((x) => x.weight))].sort(),
    files: f.files.map((x) => ({ weight: x.weight, subset: x.subset, url: `/fonts/${x.file.replace(/\.woff2$/, "")}.${x.sha256.slice(0, 10)}.woff2` }))
  }));
}
