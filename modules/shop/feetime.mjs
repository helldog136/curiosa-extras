// Shop (beta): CALENDAR of the directory's rule. A pure library: civil days and months in a named time zone (Brussels unless the signed rule says another one).
// A civil month is a month of the calendar in THAT zone, never in UTC: an order shipped at 23:30 UTC on the 31st is already in the next month in Brussels in winter (00:30), and a
// month has 23 or 25 hours on the days the clock changes. Everything here works on the zone's local DATE ("YYYY-MM-DD", compared as text) and on its MONTH ("YYYY-MM").
export const DEFAULT_TZ = "Europe/Brussels";

const formats = new Map();
const formatOf = (tz) => {
  let f = formats.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); formats.set(tz, f); }
  return f;
};
/** Is this a time zone name that the runtime knows? (Never throws.) */
export function tzOk(tz) {
  if (typeof tz !== "string" || tz.length < 1 || tz.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(tz)) return false;
  try { formatOf(tz); return true; } catch { return false; }
}
/** The local date of an instant (milliseconds since the epoch) in a zone: "YYYY-MM-DD". */
export function dateOf(ms, tz = DEFAULT_TZ) {
  if (!Number.isSafeInteger(ms)) throw new TypeError("dateOf: bad instant");
  const p = Object.fromEntries(formatOf(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
/** The civil month of an instant in a zone: "YYYY-MM". */
export const monthOf = (ms, tz = DEFAULT_TZ) => dateOf(ms, tz).slice(0, 7);
/** A real calendar date written "YYYY-MM-DD" (31 February is not one). */
export function dateOk(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  return y >= 2000 && y <= 2999 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo);
}
export const monthOk = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s)) && +String(s).slice(0, 4) >= 2000;
export const daysIn = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
/** First and last local day of a month "YYYY-MM": { first, last } as "YYYY-MM-DD". */
export function monthSpan(month) {
  if (!monthOk(month)) throw new TypeError("monthSpan: bad month");
  const y = +month.slice(0, 4), mo = +month.slice(5, 7);
  return { first: `${month}-01`, last: `${month}-${String(daysIn(y, mo)).padStart(2, "0")}` };
}
/** A number that grows by one with each month: months can be subtracted. */
export const monthIndex = (month) => +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1);
/** The month after `month` (or `n` months after; negative goes back). */
export function addMonths(month, n) {
  const i = monthIndex(month) + n;
  return `${String(Math.floor(i / 12)).padStart(4, "0")}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** Do the local day ranges [a1, a2] and [b1, b2] (inclusive, "YYYY-MM-DD") share a day? */
export const overlaps = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;
