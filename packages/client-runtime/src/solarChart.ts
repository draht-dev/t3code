import { scopedThreadKey } from "./environment/scoped.ts";
import type { ShipStatus, SolarPlanet } from "./solarSystem.ts";

const SECTOR_SIZE = 6;
export const SHIP_COLOR: Record<ShipStatus, string> = {
  working: "#60ffe4",
  waiting: "#ffbc5f",
  docked: "#a5caf3",
  failed: "#ff677e",
  offline: "#8596a6",
};

const TINTS = ["#4bb7ae", "#e19a61", "#9190c9", "#639ec5", "#90b392", "#cb866e"] as const;
function seed(key: string) {
  let value = 5381;
  for (let i = 0; i < key.length; i++) value = Math.imul(value, 33) ^ key.charCodeAt(i);
  return value >>> 0;
}
export function planetColor(planet: SolarPlanet) {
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
) {
  const worlds = focus && !sector.some((p) => p.key === focus.key) ? [focus] : sector;
  return {
    focus: focus?.key ?? null,
    worlds: worlds.slice(0, SECTOR_SIZE).map((planet) => {
      const hash = seed(planet.key);
      return {
        key: planet.key,
        name: planet.name,
        label: zoomLabel(planet.name),
        seed: hash,
        tint: planetColor(planet),
        ringed: planet.group !== null || (hash >>> 12) % 3 === 0,
        gas: planet.group === null && (hash >>> 7) % 3 === 0,
        outposts: planet.projects
          .slice(0, 9)
          .map((p) => ({ count: p.shipCount, status: p.beacon })),
        ships: planet.ships.slice(0, planet.key === focus?.key ? 12 : 2).map((ship) => ({
          key: scopedThreadKey(ship.ref),
          title: ship.title,
          status: ship.status,
          href: `/${encodeURIComponent(ship.ref.environmentId)}/${encodeURIComponent(ship.ref.threadId)}`,
        })),
      };
    }),
  };
}
export type FlightPlan = ReturnType<typeof solarChart>;
export type FlightWorld = FlightPlan["worlds"][number];
