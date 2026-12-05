import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  SHIP_COLOR,
  orbitDirectoryWorlds,
  orbitSummary,
  type FlightPlan,
  type OrbitFilter,
} from "@t3tools/client-runtime/solar-chart";
import {
  fleetRoster,
  type FleetShip,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

export function OrbitDirectory({
  plan,
  focus,
  filter,
  onFocus,
  onShip,
}: {
  plan: FlightPlan;
  focus: SolarPlanet | null;
  filter: OrbitFilter;
  onFocus: (key: string) => void;
  onShip: (ship: FleetShip) => void;
}) {
  const gt = useGT(),
    m = useMessages();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(12);
  const ships = focus
    ? fleetRoster([focus], query)
        .filter((section) => filter === "sessions" || section.key === filter)
        .flatMap((section) => section.ships)
    : [];
  const worlds = orbitDirectoryWorlds(plan);
  const count = focus ? ships.length : worlds.length;
  const heading = focus ? gt`Sessions` : gt`Planets`;
  const row =
    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-2.5 text-start outline-none hover:bg-white/7 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-orbit-signal";
  return (
    <aside
      aria-label={heading}
      className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden border-t border-white/10 bg-white/3 p-3 @3xl:border-s @3xl:border-t-0"
    >
      <h3 className="flex items-center justify-between px-2 text-sm font-semibold">
        {heading}
        <span className="font-mono text-xs font-normal text-orbit-signal/65">{count}</span>
      </h3>
      {focus && focus.ships.length > 6 && (
        <Input
          type="search"
          aria-label={gt`Find a session`}
          placeholder={gt`Find a session`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="min-h-0 overflow-y-auto">
        {count === 0 && (
          <p className="px-2 py-3 text-xs text-white/65">
            {filter === "attention"
              ? gt`No sessions need your attention.`
              : filter === "active"
                ? gt`No sessions are working.`
                : gt`No matching sessions.`}
          </p>
        )}
        {focus
          ? ships.slice(0, limit).map((ship) => (
              <button
                type="button"
                className={row}
                key={scopedThreadKey(ship.ref)}
                onClick={() => onShip(ship)}
              >
                <span
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: SHIP_COLOR[ship.status] }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{ship.title}</span>
                  <span className="block truncate text-xs text-white/65">
                    {m(ship.activityLabel)} · {ship.projectName}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="size-3 shrink-0 text-white/40" />
              </button>
            ))
          : worlds.map((world) => (
              <button
                type="button"
                className={row}
                key={world.key}
                onClick={() => onFocus(world.key)}
              >
                <span
                  aria-hidden
                  className="size-5 shrink-0 rounded-full"
                  style={{
                    background: `radial-gradient(circle at 30% 26%, #e8f5fb, ${world.tint} 27%, #1a2a3a 77%)`,
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{world.name}</span>
                  <span className="block text-xs text-white/65">
                    {orbitSummary(world.counts, m, true)}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="size-3 shrink-0 text-white/40" />
              </button>
            ))}
        {focus && ships.length > limit && (
          <Button
            variant="overlay"
            size="sm"
            onClick={() => setLimit(limit + 24)}
          >{gt`Show more`}</Button>
        )}
      </div>
    </aside>
  );
}
