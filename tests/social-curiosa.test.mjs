// Réseau « Curiosa » : un bouton vers un AUTRE site Curiosa (adresse complète du site, pas un compte). Le dessin de l'icône vit dans le cœur (resolveIcon, cœur >= 0.53.0) :
// la partie « le cœur sait dessiner l'icône » est passée quand le cœur testé est plus ancien (CI « cœur publié »), jamais contournée : l'entrée exige `minCore` pour cela.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { readUnpublished } from "../scripts/unpublished.mjs";
import { NETWORKS } from "../scripts/social-networks.mjs";

const root = new URL("../", import.meta.url).pathname;
const manifest = JSON.parse(fs.readFileSync(`${root}modules/curiosa/module.json`, "utf8"));
const { profile, buttonLabel, default: mod } = await import("../modules/curiosa/index.mjs");
const link = (value) => mod.exports["social.link"]({ setting: (k) => (k === "profile" ? value : undefined) });

test("curiosa : l'adresse complète d'un site donne le bouton « Curiosa · nom du site » et l'icône curiosa", () => {
  assert.deepEqual(link("https://monsite.example"), [{ label: "Curiosa · monsite.example", url: "https://monsite.example/", icon: "curiosa" }]);
  assert.deepEqual(link("https://monsite.example/"), link("https://monsite.example"), "avec ou sans barre finale : le même bouton");
  assert.deepEqual(link("https://sous.mon-site.example/?utm_source=x#haut"), [{ label: "Curiosa · sous.mon-site.example", url: "https://sous.mon-site.example/", icon: "curiosa" }], "suivi et ancre retirés");
  assert.equal(buttonLabel(profile("https://monsite.example")), "Curiosa · monsite.example");
});

test("curiosa : refuse ce qui n'est pas l'adresse d'un site (pas de pseudo, pas de page, pas d'http, pas d'adresse IP, pas de localhost, pas d'identifiants)", () => {
  for (const bad of ["", "monsite.example", "@nom", "nom", "http://monsite.example", "https://monsite.example/blog", "https://monsite.example/fr", "https://localhost", "https://203.0.113.9",
    "https://a..example", "https://-x.example", "https://x.1ab", "https://user:pw@monsite.example", "javascript:alert(1)", "mon site", "https://" + "a".repeat(120) + ".example"]) {
    assert.deepEqual(link(bad), [], `refusé : ${JSON.stringify(bad)}`);
  }
});

test("curiosa : le réglage dit « Adresse du site Curiosa », avec un exemple fr+en inventé, et le module exige le cœur qui dessine l'icône", () => {
  const f = manifest.settings.find((s) => s.key === "profile");
  assert.deepEqual(f.label, { en: "Curiosa site address", fr: "Adresse du site Curiosa" });
  assert.deepEqual(f.example, { en: "https://mysite.example", fr: "https://monsite.example" });
  assert.equal(manifest.social.icon, "curiosa");
  assert.equal(manifest.social.detect, false, "jamais devinée à partir d'une adresse collée : un lien de blog ne devient pas un faux réseau Curiosa");
  const n = NETWORKS.find((x) => x.id === "curiosa");
  assert.equal(manifest.minCore, n.minCore);
  assert.ok(n.minCore !== "0.6.0" && /^\d+\.\d+\.\d+$/.test(n.minCore), "une version précise du cœur, pas le gabarit commun");
  assert.equal(manifest.platform, undefined, "ce n'est pas une plateforme de diffusion");
  const index = JSON.parse(fs.readFileSync(`${root}catalogue/index.json`, "utf8")).modules.find((m) => m.id === "curiosa");
  if (readUnpublished(root).includes("curiosa")) assert.equal(index, undefined, "not yet published: the catalogue does not offer it");
  else {
    assert.equal(index.requires.core, n.minCore, "le catalogue recopie le minimum du cœur");
    assert.equal(index.social, undefined, "le bloc reste dans le module, pas dans l'index : un cœur plus ancien ne le devine pas");
  }
});

const core = path.resolve(process.env.CURIOSA_DIR ?? process.cwd());
const coreDraws = (() => { try { return /curiosa:\s*\{ slug: "curiosa"/.test(fs.readFileSync(path.join(core, "src/core/icons.ts"), "utf8")); } catch { return false; } })();
test("curiosa : le cœur testé sait dessiner l'icône « curiosa » (passé avec un cœur publié qui ne la contient pas encore)", { skip: coreDraws ? false : "cœur sans l'icône « curiosa » (avant la version qui la contient)" }, async () => {
  const { resolveIcon } = await import("@/core/icons");
  const r = resolveIcon("curiosa");
  assert.ok(r && "svg" in r, "un tracé, pas le mot « curiosa » en texte");
});

const coreHasDetect = (() => { try { return /detect/.test(fs.readFileSync(path.join(core, "src/core/socialRecognize.ts"), "utf8")); } catch { return false; } })();
test("curiosa : la zone de collage du cœur ne propose jamais « Curiosa » pour une adresse de site nue (passé avec un cœur qui ne connaît pas encore la clé detect)", { skip: coreHasDetect ? false : "cœur sans la clé social.detect (avant la version qui la contient)" }, async () => {
  const R = await import("@/core/socialRecognize");
  const S = await import("@/core/socialSpec");
  const index = JSON.parse(fs.readFileSync(`${root}catalogue/index.json`, "utf8"));
  const sources = R.socialSourcesOf(index.modules.map((e) => ({ id: e.id, social: S.parseSocialSpec(e.social) })));
  assert.ok(!sources.some((s) => s.id === "curiosa"), "pas dans l'index : jamais une source de reconnaissance");
  // même si le bloc du module (detect:false) était mis dans les sources, le cœur qui connaît la clé le saute
  sources.push({ id: "curiosa", spec: S.parseSocialSpec(manifest.social) });
  for (const text of ["https://monsite.example", "https://blog.example/", "https://boutique.example"]) assert.deepEqual(R.recognizeSocial(text, sources).map((r) => r.kind), ["unknown"], text);
  assert.deepEqual(R.recognizeSocial("https://github.com/moi", sources).map((r) => r.id), ["github"], "les autres réseaux sont reconnus comme avant");
});
