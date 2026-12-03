// Cleaning of every text that crosses the module: names of actions, signals from Streamer.bot, arguments sent to Streamer.bot. Pure functions.
// Rule: never trust a text from outside (Streamer.bot, another module, a viewer). One line, no control or invisible character, no tag, no link, bounded length.

const RE_LINK = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\d?\.)[^\s]+/giu;

const cut = (s, n) => [...s].slice(0, n).join("").trim();

/** One clean line of text, `max` code points at most (empty string if nothing is left). */
export function line(raw, max = 60) {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  let s = String(raw).slice(0, 2000).normalize("NFKC");
  s = s.replace(/[\t\n\r\u000b\u000c\u0085\u2028\u2029]+/gu, " ").replace(/[\p{Cc}\p{Co}\p{Cs}\p{Cn}\p{Cf}]/gu, "");
  s = s.replace(/<[^<>]*>/gu, " ").replace(/[<>{}`\\]/gu, " ");
  s = s.replace(RE_LINK, " ");
  return cut(s.replace(/\s+/gu, " ").trim(), max);
}

/** The name of an action in Streamer.bot as kept here: one clean line of 1 to 60 characters. `ok` false when empty or too long. */
export const NAME_MAX = 60;
export function actionName(raw) {
  const text = line(String(raw ?? "").slice(0, 400), 400);
  const long = [...text].length > NAME_MAX;
  return { text: long ? cut(text, NAME_MAX) : text, ok: !!text && !long, code: !text ? "empty" : long ? "long" : null };
}

/** Same names: case, accents and spacing ignored (« Confettis » and « confettis » are one name). */
export const nameKey = (s) => String(s ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();
