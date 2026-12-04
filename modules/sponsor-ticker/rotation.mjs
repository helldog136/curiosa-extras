// Which sponsor is on screen, decided by the SERVER CLOCK alone (no reporting from the page).
// Pure and deterministic. The functions below are used by the server (topic `home.info`) AND copied as text into the overlay page script
// (Function.prototype.toString), so each one must stay self-contained: no import, no reference to anything outside its own body.
// The one allowed exception: `weightedPick` calls its sibling `rotationPick` (equal or missing weights = the unchanged rotation), so the page script receives BOTH texts.
// Neighbour file: dynamic, versioned import (docs/HOT-UPDATE.md).

/** Length of a slot in ms: the display period, never shorter than the hold time plus 2 seconds. */
export function slotMs(period, hold) {
  return Math.max(period, hold + 2) * 1000;
}

/** The sponsor id of a slot. Slots are grouped in cycles of n sponsors; each cycle is a deterministic shuffle of the ids (seeded by the cycle number),
 *  so every sponsor comes once per cycle. The first of a cycle never equals the last of the previous one (that cycle is a pure function too, no recursion).
 *  The order of `ids` and duplicates do not matter. null when there is no id. */
export function rotationPick(ids, slot) {
  var list = Array.from(new Set(ids)).sort(), n = list.length;
  if (!n) return null;
  if (n === 1) return list[0];
  var s = Math.floor(slot), cyc = Math.floor(s / n), pos = s - cyc * n;
  function perm(c) {
    if (n === 2) return list;   // a b a b: any shuffle of two would repeat across a boundary
    var p = list.slice(), a = ((c >>> 0) ^ 0x9e3779b9) >>> 0, i, j, t, r;
    for (i = n - 1; i > 0; i--) {
      a = (a + 0x6d2b79f5) >>> 0; t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      j = Math.floor(r * (i + 1)); t = p[i]; p[i] = p[j]; p[j] = t;
    }
    return p;
  }
  var cur = perm(cyc);
  // Only the first two places may move, so the last one (which the next cycle compares with) is the same in both spellings.
  if (pos < 2 && cur[0] === perm(cyc - 1)[n - 1]) cur = [cur[1], cur[0]].concat(cur.slice(2));
  return cur[pos];
}

/** The sponsor id of a slot when the person chose how often each sponsor appears (T-039). `weights` is the saved `{ id: percent }` (any shape: it is read like the core's `normalizeShares`,
 *  see shares.mjs). Reading, per id of `ids`: an absent or invalid weight counts as absent; with no valid weight at all, or when every share ends up within 1 point of the others
 *  (equal shares), the answer is `rotationPick(ids, slot)` UNCHANGED, bit for bit. A new sponsor (in `ids`, not in `weights`) arrives at floor(100 / (n + 1)) taken from the others in proportion;
 *  a retired one (in `weights`, not in `ids`) is ignored and its share goes to the others in proportion. 0 % is never shown.
 *  The order is a smooth weighted round-robin (the "SWRR" of load balancers) over a round of 100 slots: in each round every sponsor comes EXACTLY as many times as its percent, spread out
 *  (no sponsor twice in a row while none is above 50 %). Slot `s` is position `s mod 100` of the round; the round is the same every time and is turned so that it starts where the previous
 *  one cannot end on the same sponsor (a round starts with a sponsor other than the one that ended the one before, unless a single sponsor has a share at all). The order of `ids` and duplicates do not matter. null when there is no id. */
export function weightedPick(weights, ids, slot) {
  var list = Array.from(new Set(ids)).sort(), n = list.length;
  if (!n) return null;
  if (n === 1) return list[0];
  function split(total, w) {   // the core's splitTotal: whole numbers by the largest remainder, ties to the earlier one; all at 0 = equal shares
    var m = w.length, sum = 0, raw = [], base = [], left, order = [], k;
    for (k = 0; k < m; k++) sum += w[k];
    for (k = 0; k < m; k++) { raw.push(sum > 0 ? (total * w[k]) / sum : total / m); base.push(Math.floor(raw[k])); }
    left = total; for (k = 0; k < m; k++) left -= base[k];
    for (k = 0; k < m; k++) order.push({ i: k, f: raw[k] - Math.floor(raw[k]) });
    order.sort(function (a, b) { return b.f - a.f || a.i - b.i; });
    for (k = 0; k < left; k++) base[order[k].i]++;
    return base;
  }
  var src = weights && typeof weights === "object" && !Array.isArray(weights) ? weights : null, known = [], kw = [], i, x;
  for (i = 0; i < n; i++) {
    x = src && Object.prototype.hasOwnProperty.call(src, list[i]) ? src[list[i]] : undefined;
    if (typeof x === "string" && x.trim() !== "") x = Number(x);
    if (typeof x === "number" && isFinite(x) && x >= 0) { known.push(i); kw.push(x); }
  }
  if (!known.length) return rotationPick(ids, slot);
  var cur = split(100, kw), order = known.slice(), shares = [];
  for (i = 0; i < n; i++) if (known.indexOf(i) < 0) {
    var arrive = Math.floor(100 / (order.length + 1));
    cur = split(100 - arrive, cur).concat([arrive]);
    order.push(i);
  }
  for (i = 0; i < n; i++) shares.push(cur[order.indexOf(i)]);
  var lo = 100, hi = 0, live = [];
  for (i = 0; i < n; i++) { lo = Math.min(lo, shares[i]); hi = Math.max(hi, shares[i]); if (shares[i] > 0) live.push(i); }
  if (hi - lo <= 1 && lo >= 1) return rotationPick(ids, slot);
  if (live.length === 1) return list[live[0]];
  // The round: smooth weighted round-robin (each sponsor's credit grows by its percent every slot, the richest one is shown and pays 100). When no share is above 50 %, a sponsor
  // never follows itself: the richest one that is not the previous one and still has slots left in this round wins, provided the rest of the round can still be arranged without a repeat.
  var m = live.length, acc = [], left = [], seq = [], t, j, best, prev = -1;
  for (j = 0; j < m; j++) { acc.push(0); left.push(shares[live[j]]); }
  function fits(c, rest) {   // can `rest` more slots be arranged with no repeat after a slot of sponsor c?
    for (var q = 0; q < m; q++) if (left[q] - (q === c ? 1 : 0) > (q === c ? Math.floor(rest / 2) : Math.ceil(rest / 2))) return false;
    return true;
  }
  for (t = 0; t < 100; t++) {
    best = -1;
    for (j = 0; j < m; j++) acc[j] += shares[live[j]];
    for (j = 0; j < m; j++) {
      if (left[j] <= 0 || (hi <= 50 && (j === prev || (best >= 0 && acc[j] <= acc[best])))) continue;
      if (hi <= 50 ? fits(j, 99 - t) : best < 0 || acc[j] > acc[best]) best = j;
    }
    acc[best] -= 100; left[best]--; seq.push(best); prev = best;
  }
  if (hi <= 50 && seq[0] === seq[99]) {   // the round must not end on the sponsor that starts the next: move its last slot between two other sponsors
    for (j = 98; j > 1; j--) if (seq[j] !== seq[0] && seq[j - 1] !== seq[0]) { seq.pop(); seq.splice(j, 0, seq[0]); break; }
  }
  var o = 0;   // above 50 % repeats are unavoidable: the round is turned so that it still starts on another sponsor than the one that ended it
  while (o < 100 && seq[o] === seq[(o + 99) % 100]) o++;
  return list[live[seq[(o + ((Math.floor(slot) % 100) + 100) % 100) % 100]]];
}

/** What the server says is on screen at `now` (ms): the id of the slot's sponsor during the first `hold` seconds of the slot, else null. `weights` (optional): see `weightedPick`.
 *  `shift` (optional, ms, T-041): how long the rotation stood still for chat promotions (promo.mjs); the slots are counted from `now - shift`. Without it (or 0), the answer is the one of before, bit for bit. */
export function scheduledId(ids, now, period, hold, weights, shift) {
  const p = slotMs(period, hold);
  if (shift) now -= shift;
  const slot = Math.floor(now / p);
  if (!(now - slot * p < hold * 1000)) return null;
  return weights ? weightedPick(weights, ids, slot) : rotationPick(ids, slot);
}
