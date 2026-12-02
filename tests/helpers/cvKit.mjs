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
