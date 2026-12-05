import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { solarChart, solarSector } from "./solarChart.ts";
import { buildSolarSystem, savePlanetGroup } from "./solarSystem.ts";
import { presentThreadShell, scopeProject } from "./state/models.ts";
import { v2Project, v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";

it("keeps identically numbered projects and agent threads on different machines distinct", () => {
  const here = EnvironmentId.make("here"),
    there = EnvironmentId.make("there");
  const projects = [here, there].map((id) => scopeProject(id, v2Project));
  const running = presentThreadShell(here, {
    ...v2ThreadShell,
    latestRunId: RunId.make("r"),
    status: "running",
  });
  const away = { ...running, environmentId: there, connectionPhase: "offline" as const };
  const threads = [
    running,
    away,
    { ...running, archivedAt: running.createdAt },
    { ...away, deletedAt: away.createdAt },
  ];
  const solo = buildSolarSystem(projects, threads, []);
  expect(solo.map((p) => p.ships.map((s) => s.status))).toEqual([["working"], ["offline"]]);
  expect(solo.map((p) => p.working)).toEqual([1, 0]);
  const group = {
    id: "fleet",
    name: "Meridian",
    projectKeys: solo.flatMap((p) => p.projects.map((c) => c.key)),
  };
  const joined = buildSolarSystem(
    projects,
    [{ ...running, hasPendingUserInput: true }, away],
    [group],
  );
  expect(
    joined.map((p) => [
      p.name,
      p.ships.map((s) => [s.ref.environmentId, s.ref.threadId, s.status]),
    ]),
  ).toEqual([
    [
      "Meridian",
      [
        [here, running.id, "waiting"],
        [there, away.id, "offline"],
      ],
    ],
  ]);
  expect(
    buildSolarSystem([{ ...projects[0]!, archivedAt: running.createdAt }], threads, [group]),
  ).toEqual([]);
});

it("lights and grows an outpost from its own visible fleet", () => {
  const env = EnvironmentId.make("local");
  const project = scopeProject(env, v2Project);
  const shell = presentThreadShell(env, v2ThreadShell);
  const failed = presentThreadShell(env, {
    ...v2ThreadShell,
    id: ThreadId.make("failure"),
    latestRunId: RunId.make("run"),
    status: "failed",
  });
  const fleet = [shell, failed, { ...shell, id: ThreadId.make("remote"), remoteWorking: true }];
  const planet = buildSolarSystem([project], fleet, [])[0]!;
  expect(planet.working).toBe(1);
  expect(planet.ships.map((ship) => ship.status)).toEqual(["failed", "working", "docked"]);
  expect(planet.projects[0]).toMatchObject({ beacon: "failed", shipCount: 3 });
  expect(buildSolarSystem([project], [], [])[0]?.projects[0]).toMatchObject({
    beacon: null,
    shipCount: 0,
  });
});

it("keeps big systems navigable without drawing an unbounded scene", () => {
  const env = EnvironmentId.make("local");
  const projects = Array.from({ length: 10 }, (_, i) =>
    scopeProject(env, { ...v2Project, id: ProjectId.make(`p${i}`), title: `Planet ${i}` }),
  );
  const threads = Array.from({ length: 30 }, (_, i) =>
    presentThreadShell(env, {
      ...v2ThreadShell,
      id: ThreadId.make(`ship:${i}`),
      projectId: projects[0]!.id,
    }),
  );
  const planets = buildSolarSystem(projects, threads, []);
  const first = solarSector(planets, 0),
    last = solarSector(planets, 8);
  expect(last.index).toBe(last.count - 1);
  expect([...first.planets, ...last.planets]).toEqual(planets);
  const focus = planets[0]!;
  const label = (name: string) => `Zoom into ${name}`;
  const overview = solarChart(first.planets, null, label);
  const deepLink = solarChart(last.planets, focus, label);
  const ships = deepLink.worlds[0]!.ships;
  expect(deepLink.focus).toBe(focus.key);
  expect(deepLink.worlds[0]?.seed).toBe(overview.worlds[0]?.seed);
  expect(ships.length).toBeGreaterThan(overview.worlds[0]!.ships.length);
  expect(ships.length).toBeLessThan(threads.length);
  expect(ships.map((s) => decodeURIComponent(s.href.split("/").at(-1)!))).toEqual(
    focus.ships.slice(0, ships.length).map((ship) => ship.ref.threadId),
  );
});

it("moves just the chosen projects, keeps absent memberships, and releases projects when ungrouped", () => {
  const old = { id: "old", name: "Old", projectKeys: ["a", "unavailable"] };
  const moved = { id: "moved", name: "Outer", projectKeys: ["a", "b"] };
  const groups = savePlanetGroup([old, { id: "single", name: "B", projectKeys: ["b"] }], moved);
  expect(groups).toEqual([{ ...old, projectKeys: ["unavailable"] }, moved]);
  expect(savePlanetGroup(groups, { ...moved, projectKeys: [] })).toEqual([
    { ...old, projectKeys: ["unavailable"] },
  ]);
});
