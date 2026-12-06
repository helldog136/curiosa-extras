// Aides communes aux tests du module « Curriculum vitae » (faux contexte avec les vrais textes).
import fs from "node:fs";
import { fakeCtx } from "./fakeCtx.mjs";

export const DIR = new URL("../../modules/cv", import.meta.url).pathname;
export const manifest = JSON.parse(fs.readFileSync(`${DIR}/module.json`, "utf8"));
export const messages = (lang) => JSON.parse(fs.readFileSync(`${DIR}/locales/${lang}.json`, "utf8"));
export const def = (await import("../../modules/cv/index.mjs")).default;
export const text = await import("../../modules/cv/text.mjs");
export const sections = await import("../../modules/cv/sections.mjs");
export const data = await import("../../modules/cv/data.mjs");
export const example = await import("../../modules/cv/example.mjs");

let seq = 0;
export function ctxFor(opts = {}) {
  const { locale = "fr", locales = ["fr", "en"], ...rest } = opts;
  const ctx = fakeCtx({ key: `cv${++seq}`, basePath: "cv", moduleId: "cv", name: "CV", locale, defaultLocale: "fr", locales, messages: messages(["fr", "en"].includes(locale) ? locale : "en"), permissions: manifest.permissions, ...rest });
  ctx.can = () => true;
  return ctx;
}
export const rows = (ctx, collection) => ctx.dumpStore().filter((r) => r.collection === collection).map((r) => ({ id: r.id, ...r.data }));
export const act = (ctx, name, values = {}) => def.adminActions[name](ctx, values);
export const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });

// ── L'assistant IA : ce que fait le cœur avant d'appeler un outil (accès accordé, arguments conformes au schéma), puis l'outil du module ──────
/** Un contexte comme celui d'un outil MCP : `ctx.can` est toujours faux (le cœur ne connaît aucune personne derrière un outil). */
export function mcpCtx(opts = {}) { const ctx = ctxFor(opts); ctx.can = () => false; return ctx; }
const grantedByDefault = (d) => (d.destructive ? false : (d.default ?? d.readOnly === true));
function checkArgs(schema, args) {
  const props = schema?.properties ?? {};
  for (const k of Object.keys(args)) if (!props[k]) throw new Error(`unknown argument ${k}`);
  for (const k of schema?.required ?? []) if (args[k] === undefined) throw new Error(`missing ${k}`);
  for (const [k, p] of Object.entries(props)) {
    const x = args[k]; if (x === undefined) continue;
    if (p.type === "string" && (typeof x !== "string" || (p.maxLength && x.length > p.maxLength) || (p.enum && !p.enum.includes(x)))) throw new Error(`bad ${k}`);
    if (p.type === "integer" && (!Number.isInteger(x) || x < (p.minimum ?? -Infinity) || x > (p.maximum ?? Infinity))) throw new Error(`bad ${k}`);
  }
}
/** Appelle un outil comme le serveur MCP : `grants` = les outils que la personne a accordés à cet accès (les écritures ne le sont jamais d'office). */
export async function tool(ctx, name, args = {}, grants = []) {
  const decl = manifest.mcp.find((t) => t.name === name);
  if (!decl || !(grantedByDefault(decl) || grants.includes(name))) throw new Error("unknown tool");
  checkArgs(decl.input, args);
  return def.mcp[name](ctx, args, { name: "assistant-test" });
}
export const ALL = ["cv_row_add", "cv_row_update", "cv_row_publish", "cv_row_move", "cv_row_remove"];
