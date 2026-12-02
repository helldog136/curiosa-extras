// Curriculum vitae — module de Curiosa.
//
// Un CV public facile à tenir : un poste, une formation, une compétence, une langue ou un lien se règle en deux champs ; le reste est replié sous « Plus d'options ».
// Les textes existent par langue du site ; les dates, l'entreprise et les adresses sont communes. La page publique et le PDF arrivent à l'étape suivante.
//
// Fichiers : text.mjs (outils de texte et de dates) · sections.mjs (les cinq listes) · data.mjs (données) · example.mjs (l'exemple) · admin.mjs (administration)

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { adminActions, adminPanel } = await import(`./admin.mjs${v}`);
const { SECTIONS } = await import(`./sections.mjs${v}`);
const { loadRows } = await import(`./data.mjs${v}`);
const { periodText } = await import(`./text.mjs${v}`);

const cell = (value) => { const t = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };

export default {
  // PAGE PUBLIQUE : pas encore (étape suivante) ; en attendant, l'adresse répond « introuvable ».
  async page() {
    return { notFound: true, blocks: [] };
  },

  adminPanel,
  adminActions,

  // SAUVEGARDE LISIBLE : un tableau par liste, lisible dans n'importe quel tableur même si le site n'existe plus.
  backup: {
    async readable(ctx) {
      const langs = [...new Set([ctx.defaultLocale, ...ctx.locales])].slice(0, 12);
      const files = [];
      for (const section of SECTIONS) {
        const rows = await loadRows(ctx, section);
        const head = ["id", "position", ...langs.map((l) => `title_${l}`), ...langs.map((l) => `text_${l}`), "organisation", "place", "period", "level", "url"].map(cell).join(",");
        const lines = rows.map((r) => [r.id, r.pos, ...langs.map((l) => r.tr[l]?.title ?? ""), ...langs.map((l) => r.tr[l]?.text ?? ""), r.org, r.place, periodText(r.period), r.level, r.url].map(cell).join(","));
        files.push({ path: `${section.id}.csv`, content: `﻿${[head, ...lines].join("\r\n")}\r\n` });
      }
      return files;
    },
  },
};
