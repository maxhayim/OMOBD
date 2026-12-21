// Vehicle profile resolution: a profile extends another; defaults merge,
// slots replace. Profiles never name pixel sizes: hardware is per slot.
export function resolveProfile(profiles, id, seen = []) {
  const p = profiles.find((x) => x.id === id);
  if (!p) throw new Error(`unknown profile '${id}'`);
  if (seen.includes(id)) throw new Error(`profile cycle: ${[...seen, id].join(" -> ")}`);
  if (!p.extends) return { ...p, defaults: { ...p.defaults, units: { ...(p.defaults || {}).units } }, slots: p.slots || [] };
  const base = resolveProfile(profiles, p.extends, [...seen, id]);
  const d = p.defaults || {};
  return {
    ...base, ...p,
    defaults: { ...base.defaults, ...d, units: { ...base.defaults.units, ...(d.units || {}) } },
    slots: p.slots || base.slots,
  };
}
