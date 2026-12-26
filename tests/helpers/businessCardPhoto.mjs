// Test-only pictures for the background of the site: a synthetic PHOTOGRAPH (smooth light, blurred shapes, grain: not a real person's picture, nothing in it to recognise) and tiles
// like the ones skins ship (a grid, a stone-like pattern). Invented for the tests; no skin of the catalogue is copied.
import { deflateSync, crc32 } from "node:zlib";

function chunk(type, data) {
  const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([head, body, crc]);
}
/** A PNG (8 bits, RGB) from a function (x, y) -> [r, g, b]. */
export function pngOf(width, height, pixel) {
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = y * (1 + width * 3) + 1 + x * 3, c = pixel(x, y); raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** A photograph-like picture: a sky-to-ground light, soft blobs (out of focus lights), and camera grain of `grain` levels. Bright and dark parts both. */
export function syntheticPhoto(width = 1920, height = 1080, { grain = 7, seed = 3 } = {}) {
  const r = rng(seed), blobs = Array.from({ length: 14 }, () => ({ x: r() * width, y: r() * height, s: 60 + r() * 260, c: [r() * 255, r() * 255, r() * 255], a: 0.25 + r() * 0.5 }));
  const noise = rng(seed + 100);
  return pngOf(width, height, (x, y) => {
    const t = y / height, c = [40 + 150 * (1 - t) + 30 * Math.sin(x / 90), 70 + 120 * (1 - t), 140 + 90 * (1 - t) - 40 * t];
    for (const b of blobs) { const d = Math.hypot(x - b.x, y - b.y) / b.s, w = b.a * Math.exp(-d * d); for (let i = 0; i < 3; i++) c[i] += (b.c[i] - c[i]) * w; }
    const g = (noise() + noise() + noise() - 1.5) * grain * 2;
    return c.map((v) => Math.max(0, Math.min(255, Math.round(v + g))));
  });
}
/** The grid tile of a neon skin (a 64 x 64 square with lines at its edges), as an SVG. */
export const GRID_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><path d="M0 0H64M0 0V64" stroke="#26e8ff" stroke-opacity=".12" stroke-width="1" fill="none"/></svg>';
/** A stone-like tile, 192 x 128, as an SVG. */
export const STONE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="128" viewBox="0 0 192 128"><rect width="192" height="128" fill="#8a8266" fill-opacity=".08"/><path d="M0 64H192M96 0V64M48 64V128M144 64V128" stroke="#5a5240" stroke-opacity=".22" stroke-width="2" fill="none"/></svg>';
