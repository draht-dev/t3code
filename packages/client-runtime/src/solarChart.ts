import { mFallback, msg, type M } from "gt-i18n";
import { scopedThreadKey } from "./environment/scoped.ts";
import { fleetSection } from "./solar/activity.ts";
import type { FleetShip, SolarPlanet } from "./solarSystem.ts";
export { SHIP_COLOR } from "./solar/activity.ts";

const SECTOR_SIZE = 6;

export const ORBIT_FILTERS = [
  { key: "sessions", label: msg("Sessions") },
  { key: "attention", label: msg("Needs you") },
  { key: "active", label: msg("Active") },
] as const;
export type OrbitFilter = (typeof ORBIT_FILTERS)[number]["key"];

function orbitCounts(ships: readonly FleetShip[]) {
  const counts = { sessions: ships.length, attention: 0, active: 0 };
  for (const ship of ships) {
    const section = fleetSection(ship.status);
    if (section !== "other") counts[section]++;
  }
  return counts;
}

export function orbitSummary(
  counts: ReturnType<typeof orbitCounts>,
  resolve: M,
  includeTotal = false,
) {
  const fields = ORBIT_FILTERS.filter(({ key }) =>
    key === "sessions" ? includeTotal || (!counts.attention && !counts.active) : counts[key] > 0,
  );
  return fields.map(({ key, label }) => `${resolve(label)} ${counts[key]}`).join(" · ");
}

const TINTS = ["#4bb7ae", "#e19a61", "#9190c9", "#639ec5", "#90b392", "#cb866e"] as const;
function seed(key: string) {
  let value = 5381;
  for (let i = 0; i < key.length; i++) value = Math.imul(value, 33) ^ key.charCodeAt(i);
  return value >>> 0;
}
function planetColor(planet: SolarPlanet) {
  return TINTS[seed(planet.key) % TINTS.length]!;
}
export function solarSector(planets: readonly SolarPlanet[], requested: number) {
  const count = Math.max(1, Math.ceil(planets.length / SECTOR_SIZE));
  const index = Math.min(Math.max(0, requested), count - 1);
  return { index, count, planets: planets.slice(index * SECTOR_SIZE, (index + 1) * SECTOR_SIZE) };
}

/** Only bounded display data crosses into the native WebView, never a project or thread shell. */
export function solarChart(
  sector: readonly SolarPlanet[],
  focus: SolarPlanet | null,
  zoomLabel: (name: string) => string,
  { filter = "sessions", resolve = mFallback }: { filter?: OrbitFilter; resolve?: M } = {},
) {
  const worlds = focus && !sector.some((p) => p.key === focus.key) ? [focus] : sector;
  return {
    focus: focus?.key ?? null,
    worlds: worlds.slice(0, SECTOR_SIZE).map((planet) => {
      const hash = seed(planet.key);
      const counts = orbitCounts(planet.ships);
      const matches =
        filter === "sessions"
          ? planet.ships
          : planet.ships.filter((s) => fleetSection(s.status) === filter);
      return {
        key: planet.key,
        name: planet.name,
        label: zoomLabel(planet.name),
        counts,
        detail: orbitSummary(counts, resolve),
        emphasized: filter === "sessions" || counts[filter] > 0,
        seed: hash,
        tint: planetColor(planet),
        ringed: planet.group !== null || (hash >>> 12) % 3 === 0,
        gas: planet.group === null && (hash >>> 7) % 3 === 0,
        outposts: planet.projects
          .slice(0, 9)
          .map((p) => ({ count: p.shipCount, status: p.beacon })),
        ships: matches.slice(0, planet.key === focus?.key ? 12 : 2).map((ship) => ({
          key: scopedThreadKey(ship.ref),
          title: ship.title,
          status: ship.status,
          detail: resolve(ship.activityLabel),
        })),
      };
    }),
  };
}
export type FlightPlan = ReturnType<typeof solarChart>;
export type FlightWorld = FlightPlan["worlds"][number];

export function orbitDirectoryWorlds(plan: FlightPlan) {
  return plan.worlds
    .filter((world) => world.emphasized)
    .sort((a, b) => b.counts.attention - a.counts.attention || b.counts.active - a.counts.active);
}

export function orbitScopeCounts(plan: FlightPlan) {
  const total = { sessions: 0, attention: 0, active: 0 };
  for (const world of plan.worlds) {
    if (plan.focus && world.key !== plan.focus) continue;
    for (const { key } of ORBIT_FILTERS) total[key] += world.counts[key];
  }
  return total;
}
