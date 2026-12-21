// Node helper: load the design sources (master, displays, gauges, themes, profiles).
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const j = (...p) => JSON.parse(readFileSync(join(ROOT, ...p), "utf8"));

export function loadAll() {
  const master = j("design", "master.json");
  const displays = j("hardware", "displays.json").displays;
  const catalog = j("gauges", "gauges.json");
  const themes = readdirSync(join(ROOT, "themes")).filter((f) => f.endsWith(".json")).sort().map((f) => j("themes", f));
  const profiles = [];
  for (const dir of readdirSync(join(ROOT, "profiles"), { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const f of readdirSync(join(ROOT, "profiles", dir.name)).filter((f) => f.endsWith(".json")).sort()) profiles.push({ ...j("profiles", dir.name, f), _file: `profiles/${dir.name}/${f}` });
  }
  const scenarios = j("simulation", "scenarios.json");
  return { master, displays, catalog, themes, profiles, scenarios };
}
