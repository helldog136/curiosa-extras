// Curriculum vitae — module de Curiosa.
//
// Un CV public facile à tenir : un poste, une formation, une compétence, une langue ou un lien se règle en deux champs ; le reste est replié sous « Plus d'options ».
// Les textes existent par langue du site ; les dates, l'entreprise et les adresses sont communes.
// La page publique montre seulement les lignes que la personne a choisi d'afficher ; sa vue d'impression (A4) donne le PDF par l'impression du navigateur : zéro dépendance, polices et couleurs du skin.
//
// Fichiers : text.mjs (outils de texte et de dates) · sections.mjs (les cinq listes) · data.mjs (données) · example.mjs (l'exemple) · admin.mjs (administration) · view.mjs (page publique et feuille d'impression) · scripts/cv.js (bouton « Imprimer ou enregistrer en PDF ») · mcp.mjs (outils de l'assistant IA)

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { adminActions, adminPanel } = await import(`./admin.mjs${v}`);
const { mcp } = await import(`./mcp.mjs${v}`);
const { SECTIONS } = await import(`./sections.mjs${v}`);
const { loadRows, loadIdentity, identityEmpty, summaryEmpty } = await import(`./data.mjs${v}`);
const { periodText } = await import(`./text.mjs${v}`);
const { renderPage } = await import(`./view.mjs${v}`);

const cell = (value) => { const t = String(value ?? ""); const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };

export default {
  adminPanel,
  adminActions,
  mcp,

  // PAGE PUBLIQUE : le CV (lignes affichées seulement) et sa vue d'impression. Le titre (onglet et h1) vient du cœur : `title` = « Nom, métier » quand la personne les a écrits, sinon le nom de l'instance. Le script du bouton « Imprimer ou enregistrer en PDF » ne se charge que sur cette page.
  async page(ctx, { segments }) {
    if (segments.length > 0) return { notFound: true, blocks: [] };
    const { html, empty, title } = await renderPage(ctx);
    if (empty) return { notFound: true, blocks: [] };
    return { title: title || ctx.instance.name || ctx.t("pageTitle"), blocks: [{ type: "html", html }], scripts: ["cv.js"] };
  },

  // SAUVEGARDE LISIBLE : un tableau par liste, puis l'identité (identity.csv), lisible dans n'importe quel tableur même si le site n'existe plus.
  backup: {
    async readable(ctx) {
      const langs = [...new Set([ctx.defaultLocale, ...ctx.locales])].slice(0, 12);
      const files = [];
      for (const section of SECTIONS) {
        const rows = await loadRows(ctx, section);
        const head = ["id", "position", ...langs.map((l) => `title_${l}`), ...langs.map((l) => `text_${l}`), "organisation", "place", "period", "level", "url", "shown", ...(section.tech ? ["technologies"] : []), ...(section.kind ? ["kind"] : [])].map(cell).join(",");
        const lines = rows.map((r) => [r.id, r.pos, ...langs.map((l) => r.tr[l]?.title ?? ""), ...langs.map((l) => r.tr[l]?.text ?? ""), r.org, r.place, periodText(r.period), r.level, r.url, r.shown ? "1" : "0", ...(section.tech ? [r.tech] : []), ...(section.kind ? [r.kind || "professional"] : [])].map(cell).join(","));
        files.push({ path: `${section.id}.csv`, content: `﻿${[head, ...lines].join("\r\n")}\r\n` });
      }
      // The identity (name, job, place, contact details and where each shows, then the summary per language): it is the person's own backup, nothing is masked.
      const id = await loadIdentity(ctx);
      const head = ["name", ...langs.map((l) => `title_${l}`), "place", "email", "email_state", "phone", "phone_state", "profile", "profile_state", ...langs.map((l) => `summary_${l}`)].map(cell).join(",");
      const line = identityEmpty(id) && summaryEmpty(id) ? [] : [[id.name, ...langs.map((l) => id.tr[l]?.title ?? ""), id.place, id.email, id.emailState, id.phone, id.phoneState, id.profile, id.profileState, ...langs.map((l) => id.summary[l] ?? "")].map(cell).join(",")];
      files.push({ path: "identity.csv", content: `﻿${[head, ...line].join("\r\n")}\r\n` });
      return files;
    },
  },
};
