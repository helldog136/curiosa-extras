// What the studio is told about the site: its background and the fonts of the library, in the form the drawing needs (read-only, never stored).
// `ctx.theme.background` ({ layers, skin }, absent on an older core) holds the layers of the page, then those of the skin; they are drawn in that order over the colour `bg`.
// Everything is re-checked here (types, numbers, colours, addresses, drawings): the core already did, but what reaches the browser is what this file lets through.
// A layer that cannot be drawn on a canvas (a picture of another site, a drawing with something unusual) is KEPT, marked, so that the card says why it falls back to a plain colour.

const TOKENS = new Set(["accent", "accent2", "bg", "fg", "muted", "surface", "line"]);
const SIDES = ["full", "left", "right", "top", "bottom"], FITS = ["cover", "contain", "tile"], EDGES = ["soft", "hard"];
const POSITIONS = ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"];
export const MAX_LAYERS = 12;
const MAX_SVG = 24_000;
// An address of this site's own: a person's upload (with the framing the core may add: `?c=…`, `&s=1`), or a file of the active skin. Nothing else is drawn (no other site, no `data:`, no `..`).
const OWN_SRC = /^\/(?:uploads|skins)\/[A-Za-z0-9._~%/-]{1,300}(?:\?c=[0-9a-z._-]{1,60}(?:&s=1)?)?$/;
// A drawing may not point outside itself, run a script or hold a picture: the core's checker refuses all of it; refused again here (defence in depth).
const UNSAFE_SVG = /<\s*(?:script|foreignObject|image|iframe)\b|\bon\w+\s*=|href\s*=\s*["'](?!#)|@import|url\(\s*["']?(?!#)|<!\[CDATA|<!ENTITY/i;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (v, lo, hi, d) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? d : Math.min(hi, Math.max(lo, Number(v))));
const pick = (v, list, d) => (list.includes(v) ? v : d);
const color = (v, d) => (typeof v === "string" && (TOKENS.has(v) || /^#[0-9a-fA-F]{6}$/.test(v)) ? v : d);
function stops(list) {
  if (!Array.isArray(list) || list.length < 2 || list.length > 6) return null;
  return list.map((s, i) => ({ color: color(s?.color, "fg"), at: num(s?.at, 0, 100, Math.round((i / (list.length - 1)) * 100)), a: num(s?.a, 0, 100, 100), hue: num(s?.hue, -180, 180, 0) }));
}

/** One layer as the drawing wants it (every field present, bounded), or null when it is not a layer this version knows (it is left out). */
export function cleanLayer(raw) {
  if (!isObject(raw)) return null;
  const base = { opacity: num(raw.opacity, 0, 100, 100) };
  const fade = () => ({ side: pick(raw.side, SIDES, "full"), span: num(raw.span, 5, 100, 40), edge: pick(raw.edge, EDGES, "soft") });
  switch (raw.type) {
    case "linear": {
      const s = stops(raw.stops);
      if (!s) return null;
      const out = { type: "linear", ...base, angle: num(raw.angle, 0, 360, 180), stops: s };
      return raw.height === undefined || raw.height === null ? out : { ...out, height: num(raw.height, 1, 200, 26), from: pick(raw.from, ["top", "bottom"], "top") };
    }
    case "radial": {
      const s = stops(raw.stops);
      return s && { type: "radial", ...base, x: num(raw.x, -20, 120, 50), y: num(raw.y, -20, 120, 50), w: num(raw.w, 10, 200, 60), h: num(raw.h, 10, 200, 40), stops: s };
    }
    case "dots": return { type: "dots", ...base, ...fade(), color: color(raw.color, "#ffffff"), size: num(raw.size, 1, 12, 2), gap: num(raw.gap, 8, 80, 28), stagger: raw.stagger === true };
    case "grid": return { type: "grid", ...base, ...fade(), opacity: num(raw.opacity, 0, 100, 10), color: color(raw.color, "fg"), gap: num(raw.gap, 16, 160, 48) };
    case "stripes": {
      const pitch = num(raw.pitch, 2, 200, 4);
      return { type: "stripes", ...base, ...fade(), angle: num(raw.angle, 0, 360, 0), pitch, thickness: Math.min(pitch, num(raw.thickness, 1, 200, 1)), color: color(raw.color, "fg"), a: num(raw.a, 0, 100, 100) };
    }
    case "spots": return { type: "spots", ...base, count: Math.round(num(raw.count, 1, 8, 2)), size: num(raw.size, 30, 120, 60), variance: num(raw.variance, 0, 100, 20), hue: num(raw.hue, 0, 180, 0), intensity: num(raw.intensity, 5, 50, 14), seed: Math.round(num(raw.seed, 1, 9999, 7)), color: color(raw.color, "") };
    case "svg": {
      const markup = typeof raw.svg === "string" ? raw.svg : "";
      const ok = markup.length > 0 && markup.length <= MAX_SVG && /^\s*<svg\b/i.test(markup) && !UNSAFE_SVG.test(markup);
      return { type: "svg", ...base, ...fade(), fit: pick(raw.fit, FITS, "cover"), tile: num(raw.tile, 20, 1200, 200), ...(ok ? { svg: markup } : { svg: "", bad: true }) };
    }
    case "image": {
      const fit = pick(raw.fit, FITS, "cover"), position = pick(raw.position, POSITIONS, "center");
      // no `src` (an https picture, never given by the core) or an address that is not this site's: a canvas could not export it
      return typeof raw.src === "string" && raw.external !== true && OWN_SRC.test(raw.src) && !raw.src.includes("..")
        ? { type: "image", ...base, src: raw.src, fit, position } : { type: "image", ...base, external: true, fit, position };
    }
    default: return null;
  }
}

/** { layers } for the studio, bottom to top (the layers of the page, then the skin's), or undefined on a core that does not give `ctx.theme.background`. */
export function readBackground(ctx) {
  const bg = ctx?.theme?.background;
  if (!isObject(bg)) return undefined;
  const all = [...(Array.isArray(bg.layers) ? bg.layers : []), ...(Array.isArray(bg.skin) ? bg.skin : [])];
  return { layers: all.slice(0, MAX_LAYERS).map(cleanLayer).filter(Boolean) };
}

/** The families of the three font pairings of the studio, as ctx.api.fonts.library() gives them (a core that has no such method: undefined). Only these families, only the
 *  public addresses of the core's own library (`/fonts/<name>.<hash>.woff2`; a font a person sent, `/fonts/u-…`, is never passed), only regular and bold, latin and latin-ext. */
export const PAIR_FAMILIES = ["Cormorant Garamond", "Inter", "DM Sans", "Oswald", "Work Sans"];
const FONT_URL = /^\/fonts\/(?!u-)[a-z0-9][a-z0-9-]*-(?:400|700)-(?:latin|latin-ext)\.[0-9a-f]{10}\.woff2$/;
export function readFonts(ctx) {
  let list;
  try { list = ctx?.api?.fonts?.library?.(); } catch { return undefined; }
  if (!Array.isArray(list)) return undefined;
  const out = [];
  for (const f of list) {
    const want = PAIR_FAMILIES.find((n) => n.toLowerCase() === String(f?.family).toLowerCase());
    if (!want || !Array.isArray(f.files)) continue;
    const files = f.files.filter((x) => isObject(x) && (x.weight === 400 || x.weight === 700) && (x.subset === "latin" || x.subset === "latin-ext") && typeof x.url === "string" && FONT_URL.test(x.url))
      .map((x) => ({ weight: x.weight, subset: x.subset, url: x.url })).sort((a, b) => (a.subset === b.subset ? a.weight - b.weight : a.subset === "latin" ? -1 : 1));
    if (files.length) out.push({ family: want, files });
  }
  return out;
}
