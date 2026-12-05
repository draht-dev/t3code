import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { planetColor, SHIP_COLOR, solarSector } from "@t3tools/client-runtime/solar-chart";
import {
  buildSolarSystem,
  PlanetGroups,
  savePlanetGroup,
  SHIP_LABEL,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderIcon,
  OrbitIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useState } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { isElectron } from "~/env";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import {
  useAllEnvironmentProjectSnapshotsReady,
  useProjects,
  useQuietThreadShells,
} from "~/state/entities";
import { useEnvironmentIdentities } from "~/state/environments";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { PlanetEditor } from "./PlanetEditor";
import { SolarMap } from "./SolarMap";

function PlanetRoster({ planet }: { planet: SolarPlanet }) {
  const gt = useGT();
  const m = useMessages();
  const [limit, setLimit] = useState(24);
  const environments = useEnvironmentIdentities();
  return (
    <>
      <h3 className="font-mono text-3xs tracking-widest text-orbit-signal/75 uppercase">{gt`Surface outposts`}</h3>
      <ul className="mt-2 mb-5 flex flex-wrap gap-1.5">
        {planet.projects.map(({ key, project, shipCount }) => (
          <li
            key={key}
            className="flex min-w-0 items-center gap-1.5 rounded-sm border border-orbit-signal/15 bg-orbit-signal/5 px-2 py-1 text-xs"
          >
            <FolderIcon className="size-3 shrink-0" />
            <span className="truncate">{project.title}</span>
            <span
              className="font-mono text-muted-foreground"
              aria-label={gt`Ships: ${{ count: shipCount }}`}
            >
              {shipCount}
            </span>
          </li>
        ))}
      </ul>
      <h3 className="mb-1 flex items-center justify-between border-b border-orbit-signal/15 pb-2 font-mono text-3xs tracking-widest text-orbit-signal/75 uppercase">
        {gt`Fleet roster`}
        <span className="font-mono text-xs text-muted-foreground">{planet.ships.length}</span>
      </h3>
      {planet.ships.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{gt`No visible agent threads on this planet.`}</p>
      ) : null}
      {planet.ships.slice(0, limit).map((ship, i) => (
        <Link
          key={scopedThreadKey(ship.ref)}
          to="/$environmentId/$threadId"
          params={ship.ref}
          className="group flex items-start gap-2.5 rounded-sm px-1 py-3 hover:bg-white/5 focus-visible:outline-orbit-signal"
        >
          <span className="pt-0.5 font-mono text-xs text-muted-foreground">
            {String(i + 1).padStart(2, "0")}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{ship.title}</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {ship.provider} · {ship.projectName}
              {environments.length > 1
                ? ` · ${environments.find((env) => env.environmentId === ship.ref.environmentId)?.label ?? ship.ref.environmentId}`
                : ""}
            </span>
            <span className="mt-1 inline-flex items-center gap-1.5 text-xs">
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: SHIP_COLOR[ship.status] }}
              />
              {m(SHIP_LABEL[ship.status])}
            </span>
          </span>
          <ArrowUpRightIcon className="mt-1 size-3.5 text-muted-foreground" />
        </Link>
      ))}
      {planet.ships.length > limit ? (
        <Button variant="overlay" onClick={() => setLimit(limit + 24)}>{gt`Show more`}</Button>
      ) : null}
    </>
  );
}

export function SolarSystemPage() {
  const gt = useGT();
  const navigate = useNavigate();
  const { planet: requested } = useSearch({ from: "/_chat/solar-system" });
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const [groups, setGroups] = useLocalStorage("t3code:solar-planets:v1", [], PlanetGroups);
  const planets = buildSolarSystem(projects, threads, groups);
  const focus = planets.find((planet) => planet.key === requested) ?? null;
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(false);
  const sector = solarSector(planets, page);
  const select = (key: string | null) =>
    void navigate({ to: "/solar-system", search: key === null ? {} : { planet: key } });
  const shown = focus ? [focus] : planets;
  const stats = [
    {
      label: focus ? gt`Projects` : gt`Planets`,
      count: focus ? focus.projects.length : planets.length,
    },
    { label: gt`Ships`, count: shown.reduce((count, planet) => count + planet.ships.length, 0) },
    { label: gt`Working`, count: shown.reduce((count, planet) => count + planet.working, 0) },
  ];
  return (
    <SidebarInset
      {...workspaceAreaProps("solar-system", 1, gt`Solar system`)}
      className="h-dvh min-h-0 overflow-hidden"
    >
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <OrbitIcon className="size-4 shrink-0 text-muted-foreground" />
        <h1 className="flex-1 truncate text-sm font-medium">{gt`Solar system`}</h1>
        {planets.length ? (
          <Button
            className="[-webkit-app-region:no-drag]"
            size="sm"
            variant="outline"
            onClick={() => setEditing(true)}
          >
            {focus ? <SlidersHorizontalIcon /> : <PlusIcon />}
            {focus ? gt`Edit planet` : gt`Group projects`}
          </Button>
        ) : null}
      </WorkspacePageHeader>
      <div className="@container min-h-0 flex-1 overflow-y-auto bg-linear-to-br from-orbit-panel to-orbit-deep text-white/95 scrollbar-gutter-both [--contrast-muted-foreground:var(--color-zinc-400)]">
        <div className="mx-auto flex max-w-[108rem] flex-col gap-4 p-3 @lg:p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              {focus ? (
                <Button size="compact" variant="overlay" onClick={() => select(null)}>
                  <ArrowLeftIcon />
                  {gt`System overview`}
                </Button>
              ) : null}
              <h2 className="mt-1 truncate text-2xl font-medium tracking-tight text-white @lg:text-3xl">
                {focus?.name ?? gt`Orbital chart`}
              </h2>
              <p className="mt-1.5 text-xs text-white/75">
                {focus
                  ? gt`Each project has an outpost that grows with its fleet. Ship colors show thread status.`
                  : gt`Projects are planets. Group them to bring their fleets together.`}
              </p>
            </div>
            <dl className="flex divide-x divide-orbit-signal/15 rounded-sm border border-orbit-signal/15 bg-black/20 py-2">
              {stats.map((stat) => (
                <div key={stat.label} className="flex flex-col-reverse px-3">
                  <dt className="font-mono text-3xs tracking-widest text-orbit-signal/70 uppercase">
                    {stat.label}
                  </dt>
                  <dd className="font-mono text-lg tabular-nums">
                    {String(stat.count).padStart(2, "0")}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="grid items-start gap-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(12rem,0.28fr)]">
            <SolarMap
              sector={sector.planets}
              focus={focus}
              onFocus={(planet) => select(planet.key)}
            />
            <section className="min-w-0 rounded-lg border border-orbit-signal/15 bg-orbit-panel/55 p-3.5">
              {focus ? (
                <PlanetRoster key={focus.key} planet={focus} />
              ) : (
                <>
                  <h3 className="mb-1 flex items-center justify-between gap-2 border-b border-orbit-signal/15 pb-3 font-mono text-3xs tracking-widest text-orbit-signal/75 uppercase">
                    {gt`Planet index`}
                    <OrbitIcon className="size-4 text-muted-foreground" />
                  </h3>
                  {sector.planets.map((planet) => (
                    <button
                      type="button"
                      key={planet.key}
                      onClick={() => select(planet.key)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-sm px-1 py-3 text-left hover:bg-white/5 focus-visible:outline-orbit-signal"
                    >
                      <span
                        aria-hidden
                        className="size-6 shrink-0 rounded-full"
                        style={{
                          background: `radial-gradient(circle at 30% 25%, #f5f2df -20%, ${planetColor(planet)} 45%, #131c33 95%)`,
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{planet.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {gt`Ships: ${{ count: planet.ships.length }}`}
                          {planet.working > 0 ? (
                            <> · {gt`Working: ${{ count: planet.working }}`}</>
                          ) : null}
                        </span>
                      </span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                  {sector.count > 1 ? (
                    <div className="mt-2 flex items-center justify-between border-t pt-2">
                      <Button
                        size="icon-sm"
                        variant="overlay"
                        aria-label={gt`Previous sector`}
                        disabled={sector.index === 0}
                        onClick={() => setPage(sector.index - 1)}
                      >
                        <ChevronLeftIcon />
                      </Button>
                      <span className="text-xs text-muted-foreground">{gt`Sector ${{ page: sector.index + 1 }} of ${{ total: sector.count }}`}</span>
                      <Button
                        size="icon-sm"
                        variant="overlay"
                        aria-label={gt`Next sector`}
                        disabled={sector.index === sector.count - 1}
                        onClick={() => setPage(sector.index + 1)}
                      >
                        <ChevronRightIcon />
                      </Button>
                    </div>
                  ) : null}
                  {planets.length === 0 ? (
                    <div className="space-y-3 py-2 text-sm text-muted-foreground">
                      <p>
                        {ready
                          ? gt`Add a project to put your first planet on the chart.`
                          : gt`Loading projects…`}
                      </p>
                      {ready ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openCommandPalette({ open: "add-project" })}
                        >
                          <PlusIcon />
                          {gt`Add project`}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
      {editing ? (
        <PlanetEditor
          planet={focus}
          planets={planets}
          onClose={() => setEditing(false)}
          onSave={(group) => {
            setGroups((previous) => savePlanetGroup(previous, group));
            setEditing(false);
            select(group.projectKeys.length ? `group:${group.id}` : null);
          }}
        />
      ) : null}
    </SidebarInset>
  );
}
