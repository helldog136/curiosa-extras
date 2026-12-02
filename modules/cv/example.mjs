// Curriculum vitae : l'exemple « Camille Exemple » (un nom inventé, jamais une vraie personne), ajouté d'un clic quand le CV est vide.
const T = {
  fr: {
    experience: [{ title: "Développeuse web", text: "Création et entretien de sites accessibles." }, { title: "Stagiaire", text: "Première expérience en équipe." }],
    education: [{ title: "Licence en informatique", text: "" }],
    skills: [{ title: "Accessibilité" }, { title: "Conception de pages" }],
    languages: [{ title: "Français" }, { title: "Anglais" }],
    links: [{ title: "Mon site" }],
  },
  en: {
    experience: [{ title: "Web developer", text: "Building and maintaining accessible websites." }, { title: "Intern", text: "First experience in a team." }],
    education: [{ title: "Bachelor in computer science", text: "" }],
    skills: [{ title: "Accessibility" }, { title: "Page design" }],
    languages: [{ title: "French" }, { title: "English" }],
    links: [{ title: "My website" }],
  },
};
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
