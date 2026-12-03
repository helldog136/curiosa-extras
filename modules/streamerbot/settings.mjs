// The settings of the module, read with their bounds: `ctx.setting` may return anything (a number as text, an empty box…), it is converted and bounded here, once.

export const BOUNDS = {
  expirySeconds: { min: 15, max: 300, def: 60 },
  pollSeconds: { min: 2, max: 30, def: 3 },
};

const number = (raw, { min, max, def }) => {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};

export function settingsOf(ctx) {
  const s = (k) => ctx.setting(k);
  return {
    expirySeconds: number(s("expirySeconds"), BOUNDS.expirySeconds),
    pollSeconds: number(s("pollSeconds"), BOUNDS.pollSeconds),
  };
}
