import {
  EnvironmentId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";
import { scopedThreadKey } from "./environment/scoped.ts";
import { solarChart, solarSector } from "./solarChart.ts";
import { placeOrbitLabel } from "./solar/labelLayout.ts";
import { buildSolarSystem, fleetNeighbors, fleetRoster, savePlanetGroup } from "./solarSystem.ts";
import { presentThreadShell, scopeProject } from "./state/models.ts";
import { v2Now, v2Project, v2ThreadShell } from "./state/orchestrationV2TestFixtures.ts";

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
  const sections = fleetRoster(solo);
  expect(
    fleetNeighbors(sections, { environmentId: there, threadId: running.id }).previous?.ref,
  ).toEqual({ environmentId: here, threadId: running.id });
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
  expect(planet.ships.map((ship) => ship.status)).toEqual(["failed", "working", "docked"]);
  expect(planet.projects[0]).toMatchObject({ beacon: "failed", shipCount: 3 });
  expect(buildSolarSystem([project], [], [])[0]?.projects[0]).toMatchObject({
    beacon: null,
    shipCount: 0,
  });
});

it("keeps agent waits in the active fleet and reserves attention for human decisions", () => {
  const env = EnvironmentId.make("local");
  const project = scopeProject(env, v2Project);
  const running = presentThreadShell(env, {
    ...v2ThreadShell,
    latestRunId: RunId.make("run"),
    status: "running",
  });
  const ready = presentThreadShell(env, v2ThreadShell);
  const child = presentThreadShell(env, {
    ...v2ThreadShell,
    id: ThreadId.make("child"),
    lineage: {
      ...v2ThreadShell.lineage,
      parentThreadId: running.id,
      relationshipToParent: "subagent",
    },
    status: "running",
    latestRunId: RunId.make("child-run"),
    pendingRuntimeRequest: {
      id: RuntimeRequestId.make("request"),
      kind: "user_input",
      createdAt: v2Now,
    },
  });
  const planets = buildSolarSystem(
    [project],
    [
      { ...running, title: "Delegating", blockedOnThreadWait: true },
      { ...running, title: "Approval", hasPendingApprovals: true },
      { ...running, title: "Question", pendingSubagentRequest: "user_input" },
      { ...child, title: "Coordinator question" },
      {
        ...child,
        title: "Snoozed question",
        lineage: ready.lineage,
        snoozedUntil: "2099-01-01T10:00:00Z",
        snoozedAt: child.pendingUserInputAt ?? null,
      },
      {
        ...child,
        title: "Secret",
        source: {
          ...child.source,
          pendingRuntimeRequest: { ...child.source.pendingRuntimeRequest!, userOnly: true },
        },
      },
      { ...ready, title: "Plan", interactionMode: "plan", hasActionableProposedPlan: true },
      { ...ready, title: "Guest", pendingGuestMessageCount: 1 },
      { ...ready, title: "Idle" },
      { ...running, title: "Disconnected", connectionPhase: "offline", hasPendingApprovals: true },
    ],
    [],
    "2026-06-20T12:15:00.000Z",
  );
  expect(
    fleetRoster(planets).map((section) => [section.key, section.ships.map((ship) => ship.title)]),
  ).toEqual([
    ["attention", ["Approval", "Guest", "Plan", "Question", "Secret"]],
    ["active", ["Coordinator question", "Delegating"]],
    ["other", ["Idle", "Snoozed question", "Disconnected"]],
  ]);
  expect(
    fleetRoster(planets, "  aPpRoV  ").flatMap((section) => section.ships.map((s) => s.title)),
  ).toEqual(["Approval"]);
});

it("includes sessions started without a project while hiding an empty scratch workspace", () => {
  const environment = EnvironmentId.make("local");
  const scratch = { ...scopeProject(environment, v2Project), isScratch: true as const };
  const thread = presentThreadShell(environment, v2ThreadShell);
  expect(buildSolarSystem([scratch], [], [])).toEqual([]);
  expect(
    fleetRoster(buildSolarSystem([scratch], [{ ...thread, hasPendingApprovals: true }], []))[0]!
      .ships[0]?.ref.threadId,
  ).toBe(thread.id);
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
  expect(ships.map((s) => s.key)).toEqual(
    focus.ships.slice(0, ships.length).map((ship) => scopedThreadKey(ship.ref)),
  );
});

it("reports the whole planet's fleet and filters contacts before the drawing limit", () => {
  const env = EnvironmentId.make("local");
  const planet = scopeProject(env, v2Project);
  const shells = Array.from({ length: 19 }, (_, i) =>
    presentThreadShell(env, {
      ...v2ThreadShell,
      id: ThreadId.make(`survey-${i}`),
      title: `Survey ${i}`,
      ...(i < 15 ? { status: "running" as const, latestRunId: RunId.make(`r${i}`) } : {}),
    }),
  );
  const planets = buildSolarSystem(
    [planet],
    shells.map((shell, i) => ({ ...shell, hasPendingApprovals: i < 13 })),
    [],
  );
  const label = (name: string) => name;
  const overview = solarChart(planets, null, label);
  const focused = solarChart(planets, planets[0]!, label, { filter: "active" });
  expect(overview.worlds[0]?.counts).toEqual({ sessions: 19, attention: 13, active: 2 });
  expect(overview.worlds[0]?.ships).toHaveLength(2);
  expect(focused.worlds[0]?.ships.map((ship) => ship.title)).toEqual(["Survey 13", "Survey 14"]);
  expect(focused.worlds[0]?.ships[0]?.detail).toBe("Working");
});

it("keeps contact labels inside the chart and leaves a gap between nearby sessions", () => {
  const viewport = { width: 310, height: 190 };
  const first = placeOrbitLabel(20, 92, 12, 100, 36, viewport, [])!;
  const second = placeOrbitLabel(24, 95, 10, 100, 36, viewport, [first])!;
  expect(first.x).toBeGreaterThanOrEqual(0);
  expect(second.y + second.height).toBeLessThan(first.y);
  expect(placeOrbitLabel(24, 95, 10, 100, 36, viewport, [{ x: 0, y: 0, ...viewport }])).toBeNull();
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
