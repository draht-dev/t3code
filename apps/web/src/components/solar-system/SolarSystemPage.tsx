import {
  buildSolarSystem,
  fleetRoster,
  PlanetGroups,
  savePlanetGroup,
  type FleetShip,
} from "@t3tools/client-runtime/solar-system";
import { solarSector } from "@t3tools/client-runtime/solar-chart";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  ListIcon,
  OrbitIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useState } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import {
  useAllEnvironmentProjectSnapshotsReady,
  useProjects,
  useQuietThreadShells,
} from "~/state/entities";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { useSnoozeWakeClock } from "../Sidebar.logic";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { FleetChat } from "./FleetChat";
import { FleetRoster } from "./FleetRoster";
import { PlanetEditor } from "./PlanetEditor";
import { SolarMap } from "./SolarMap";

export function SolarSystemPage() {
  const gt = useGT();
  const navigate = useNavigate();
  const search = useSearch({ from: "/_chat/solar-system" });
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const [groups, setGroups] = useLocalStorage("t3code:solar-planets:v1", [], PlanetGroups);
  const now = new Date(useSnoozeWakeClock(threads)).toISOString();
  const planets = buildSolarSystem(projects, threads, groups, now);
  const focus = planets.find((planet) => planet.key === search.planet) ?? null;
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<FleetShip | null>(null);
  const mapOpen = search.view === "map";
  const sector = solarSector(planets, page);
  const scopedPlanets = focus ? [focus] : planets;
  const sections = mapOpen ? [] : fleetRoster(scopedPlanets, query);
  const selectPlanet = (planet: string | null) =>
    void navigate({
      to: "/solar-system",
      search: { ...(mapOpen ? { view: "map" } : {}), ...(planet ? { planet } : {}) },
    });
  const viewLabel = mapOpen ? gt`Sessions` : gt`Orbital chart`;
  return (
    <SidebarInset
      {...workspaceAreaProps("solar-system", 1, gt`Agent fleet`)}
      className="h-dvh min-h-0 overflow-hidden"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <LayersIcon className="size-4 shrink-0 text-muted-foreground" />
        <h1 className="flex-1 truncate text-sm font-medium">{gt`Agent fleet`}</h1>
        <Button
          size="sm"
          variant="outline"
          className="[-webkit-app-region:no-drag]"
          onClick={() =>
            void navigate({
              to: "/solar-system",
              search: {
                ...(focus ? { planet: focus.key } : {}),
                ...(mapOpen ? {} : { view: "map" }),
              },
            })
          }
        >
          {mapOpen ? <ListIcon /> : <OrbitIcon />}
          {viewLabel}
        </Button>
      </WorkspacePageHeader>
      <main className="@container min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <div
          className={cn(
            "mx-auto flex flex-col gap-6 px-4 py-6 @lg:px-8 @lg:py-8",
            mapOpen ? "max-w-7xl" : "max-w-5xl",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="min-w-0 text-2xl font-semibold tracking-tight">
              {mapOpen ? gt`Orbital chart` : gt`Fleet overview`}
            </h2>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {planets.length > 0 && (
                <div className="min-w-0">
                  <Select
                    value={focus?.key ?? ""}
                    onValueChange={(key) => selectPlanet(key || null)}
                  >
                    <SelectTrigger aria-label={gt`Project scope`} size="sm">
                      <span className="max-w-48 truncate">{focus?.name ?? gt`All projects`}</span>
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="">{gt`All projects`}</SelectItem>
                      {planets.map((planet) => (
                        <SelectItem key={planet.key} value={planet.key}>
                          {planet.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              )}
              {mapOpen && ready && planets.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                  {focus ? <SlidersHorizontalIcon /> : <PlusIcon />}
                  {focus ? gt`Edit planet` : gt`Group projects`}
                </Button>
              )}
            </div>
          </div>
          {planets.length === 0 ? (
            <div className="space-y-3 rounded-lg border p-5 text-sm text-muted-foreground">
              <p>{ready ? gt`Add a project to see its sessions here.` : gt`Loading projects…`}</p>
              {ready && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openCommandPalette({ open: "add-project" })}
                >
                  <PlusIcon />
                  {gt`Add project`}
                </Button>
              )}
            </div>
          ) : (
            <>
              {mapOpen ? (
                <div className="space-y-2">
                  <SolarMap
                    sector={sector.planets}
                    focus={focus}
                    onFocus={selectPlanet}
                    onShip={setSelected}
                  />
                  {!focus && sector.count > 1 && (
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={gt`Previous sector`}
                        disabled={sector.index === 0}
                        onClick={() => setPage(sector.index - 1)}
                      >
                        <ChevronLeftIcon />
                      </Button>
                      <span className="text-xs text-muted-foreground">{gt`Sector ${{ page: sector.index + 1 }} of ${{ total: sector.count }}`}</span>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={gt`Next sector`}
                        disabled={sector.index + 1 === sector.count}
                        onClick={() => setPage(sector.index + 1)}
                      >
                        <ChevronRightIcon />
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <Input
                  type="search"
                  aria-label={gt`Find a session`}
                  placeholder={gt`Find a session`}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
              {!mapOpen &&
              query.trim() &&
              sections.every((section) => section.ships.length === 0) ? (
                <p
                  role="status"
                  className="text-sm text-muted-foreground"
                >{gt`No matching sessions.`}</p>
              ) : (
                !mapOpen && <FleetRoster sections={sections} onSelect={setSelected} />
              )}
            </>
          )}
        </div>
      </main>
      {selected && (
        <FleetChat
          selected={selected}
          planets={scopedPlanets}
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
      {editing && (
        <PlanetEditor
          planet={focus}
          planets={planets}
          onClose={() => setEditing(false)}
          onSave={(group) => {
            setGroups((previous) => savePlanetGroup(previous, group));
            setEditing(false);
            selectPlanet(group.projectKeys.length ? `group:${group.id}` : null);
          }}
        />
      )}
    </SidebarInset>
  );
}
