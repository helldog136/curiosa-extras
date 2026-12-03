// Curriculum vitae : l'exemple « Camille Exemple » (un nom inventé, jamais une vraie personne), ajouté d'un clic quand le CV est vide.
const T = {
  fr: {
    experience: [{ title: "Développeuse web", text: "- Refonte de 12 pages d'un site d'association : temps de chargement divisé par deux en 3 mois.\n- Correction de 40 défauts d'accessibilité : note de 62 à 95 sur 100 en 6 semaines.\n- Formation de 8 bénévoles à la mise à jour du site, en 2 ateliers." }, { title: "Stagiaire", text: "Première expérience en équipe." }],
    education: [{ title: "Licence en informatique", text: "" }],
    skills: [{ title: "Accessibilité" }, { title: "Conception de pages" }],
    languages: [{ title: "Français" }, { title: "Anglais" }],
    links: [{ title: "Mon site" }],
  },
  en: {
    experience: [{ title: "Web developer", text: "- Rebuilt 12 pages of a charity site: load time halved in 3 months.\n- Fixed 40 accessibility issues: score raised from 62 to 95 out of 100 in 6 weeks.\n- Trained 8 volunteers to update the site, in 2 workshops." }, { title: "Intern", text: "First experience in a team." }],
    education: [{ title: "Bachelor in computer science", text: "" }],
    skills: [{ title: "Accessibility" }, { title: "Page design" }],
    languages: [{ title: "French" }, { title: "English" }],
    links: [{ title: "My website" }],
  },
};
/** The summary of the example, per language (the hook under the header). */
const SUMMARY = {
  fr: "Développeuse web, je conçois des sites rapides et accessibles pour des associations. J'aime relier le code, le design et les besoins des personnes qui les utilisent.",
  en: "Web developer building fast, accessible sites for charities. I like linking code, design and the needs of the people who use them.",
};
/** The summary for the languages of the site: French for « fr », English for every other language. */
export const exampleSummary = (locales) => Object.fromEntries(locales.map((l) => [l, SUMMARY[l] ?? SUMMARY.en]));

const ORG = { experience: ["Atelier Exemple", "Studio Lune"], education: ["Université Exemple"] };
const PERIOD = { experience: ["2019-03-01/", "2018-06-01/2018-12-31"], education: ["2015-09-01/2018-06-30"] };
const LEVEL = { skills: ["advanced", "intermediate"], languages: ["native", "fluent"] };

/** Les lignes de l'exemple pour les langues du site : le français si la langue est « fr », l'anglais pour toutes les autres. */
export function exampleRows(locales) {
  const out = {};
  for (const id of Object.keys(T.en)) {
    out[id] = T.en[id].map((_, n) => {
      const tr = {};
      for (const l of locales) { const src = (T[l] ?? T.en)[id][n]; tr[l] = { title: src.title, text: src.text ?? "" }; }
      const row = { tr, org: ORG[id]?.[n] ?? "", place: "", period: null, level: LEVEL[id]?.[n] ?? "", url: id === "links" ? "https://www.example.org" : "" };
      const p = PERIOD[id]?.[n];
      if (p) { const [from, to = ""] = p.split("/"); row.period = { from, to }; }
      return row;
    });
  }
  return out;
}
