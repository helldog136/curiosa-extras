// A small world for the business card tests: ONE module instance (one store), several people who look at it through the same store, and the three routes.
// People, site and words are invented (Camille, etoile_nord, Etoile Nord).
import fs from "node:fs";
import { fakeCtx } from "./fakeCtx.mjs";
import def from "../../modules/business-card/index.mjs";

const read = (lang) => JSON.parse(fs.readFileSync(new URL(`../../modules/business-card/locales/${lang}.json`, import.meta.url), "utf8"));
export const manifest = JSON.parse(fs.readFileSync(new URL("../../modules/business-card/module.json", import.meta.url), "utf8"));
export const messages = { en: read("en"), fr: read("fr") };
export { def };

export const SITE = { name: "Etoile Nord", tagline: "Des histoires pour les nuits calmes", logo: "/uploads/etoile-nord.png" };

/** The people of the site: the account list the core gives through the topic `core.user`. */
export const PEOPLE = [
  { id: "u-camille", name: "Camille", email: "camille@example.test", level: "editor", roles: ["Writing"] },
  { id: "u-lune", name: "Lune douce", email: "lune@example.test", level: "editor", roles: ["Writing"] },
  { id: "u-admin", name: "Etoile Nord", email: "admin@example.test", level: "admin", roles: ["Administration"] }
];

/**
 * { base, as(person, rights), call(route, request, who), accounts } — `rights` are the LOCAL rights the person holds ("cards.create", "cards.all", "open").
 */
export function world({ locale = "en", people = [...PEOPLE], permissions = manifest.permissions } = {}) {
  const accounts = people;
  const base = fakeCtx({
    moduleId: "business-card", key: "business-card", basePath: "card", locale, messages: messages[locale], permissions,
    site: SITE, siteUrl: "https://etoile-nord.example", topics: { "core.user": () => accounts }, logEvents: manifest.logEvents
  });
  base.instance.basePath = "card";
  base.instance.key = "business-card";
  const as = (person, rights = ["open", "cards.create"]) => {
    const ctx = Object.create(base);
    ctx.can = (r) => rights.includes(r);
    if (person) ctx.viewer = Object.freeze({ id: person.id, name: person.name });
    return ctx;
  };
  const url = (route, qs = "") => `https://etoile-nord.example/m/business-card/${route}${qs}`;
  const call = (route, { method = "POST", token, query = "", body, headers = {}, ctx = base, ip = "203.0.113.7" } = {}) => {
    const h = { "x-forwarded-for": ip, ...(token ? { "x-card-token": token } : {}), ...headers };
    const init = { method, headers: h };
    if (body !== undefined && method !== "GET") init.body = body;
    return def.routes[route](new Request(url(route, query), init), ctx);
  };
  return { base, as, call, url, accounts };
}

/** Runs an admin action as a person. */
export const act = (ctx, name, values) => (typeof def.adminActions[name] === "function" ? def.adminActions[name] : def.adminActions[name].run)(ctx, values);

/** Goes through the whole hand-over: action -> ticket -> panel -> link; returns { token, cardId } read from the link, or null. */
export async function openStudio(ctx, cardId) {
  const r = await act(ctx, "open", { id: cardId });
  if (!r.redirect) return null;
  const blocks = await def.adminPanel(ctx, { query: Object.fromEntries(new URLSearchParams(r.redirect.slice(1))) });
  const link = blocks.find((b) => b.type === "links")?.items?.[0]?.href;
  const m = /#t=([0-9a-f]{32})&c=([a-z0-9-]+)$/.exec(link ?? "");
  return m ? { token: m[1], cardId: m[2], link } : null;
}

/** The context of a visit to /m/business-card/file/<slug>: the core gives the last segment of the address in `ctx.params.slug`. */
export const withSlug = (ctx, slug) => Object.create(ctx, { params: { value: Object.freeze({ slug }) } });

/** GET /m/business-card/file/<slug> as a visitor with the address `ip`. */
export const getFile = (w, slug, { ip = "203.0.113.7", ctx = w.base, method = "GET", query = "" } = {}) =>
  def.routes["file/:slug"](new Request(w.url(`file/${slug}`, query), { method, headers: { "x-forwarded-for": ip } }), withSlug(ctx, slug));

/** A response as comparable data: status, headers without Date, body text. */
export async function shape(res) {
  return { status: res.status, headers: [...res.headers].filter(([k]) => k !== "date").sort(([a], [b]) => (a < b ? -1 : 1)), body: Buffer.from(await res.arrayBuffer()).toString("latin1") };
}
