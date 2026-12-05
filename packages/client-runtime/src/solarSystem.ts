import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { msg } from "gt-i18n";

import { scopedProjectKey } from "./environment/scoped.ts";
import {
  threadRuntimeIsActive,
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "./state/models.ts";

const PlanetGroup = Schema.Struct({
  id: Schema.NonEmptyString,
  name: Schema.NonEmptyString,
  projectKeys: Schema.Array(Schema.NonEmptyString),
});
export type PlanetGroup = typeof PlanetGroup.Type;
export const PlanetGroups = Schema.Array(PlanetGroup);

/** A project can land on only one planet. Moving its last project retires the old group. */
export function savePlanetGroup(groups: readonly PlanetGroup[], edited: PlanetGroup) {
  const moved = new Set(edited.projectKeys);
  return [
    ...groups
      .filter((group) => group.id !== edited.id)
      .flatMap((group) => {
        const projectKeys = group.projectKeys.filter((key) => !moved.has(key));
        return projectKeys.length ? [{ ...group, projectKeys }] : [];
      }),
    ...(moved.size ? [{ ...edited, name: edited.name.trim(), projectKeys: [...moved] }] : []),
  ];
}

export const SHIP_LABEL = {
  waiting: msg("Waiting"),
  failed: msg("Failed"),
  working: msg("Working"),
  docked: msg({ context: "agent ship with no active run" })`Docked`,
  offline: msg("Offline"),
};
export type ShipStatus = keyof typeof SHIP_LABEL;
const priority = { waiting: 0, failed: 1, working: 2, docked: 3, offline: 4 };

export interface FleetShip {
  readonly ref: ScopedThreadRef;
  readonly title: string;
  readonly provider: string;
  readonly projectName: string;
  readonly status: ShipStatus;
}

interface Outpost {
  readonly key: string;
  readonly project: EnvironmentProject;
  shipCount: number;
  beacon: ShipStatus | null;
}

export interface SolarPlanet {
  readonly key: string;
  readonly name: string;
  readonly group: PlanetGroup | null;
  readonly projects: Outpost[];
  readonly ships: FleetShip[];
  working: number;
}

function shipStatus(thread: EnvironmentThreadShell): ShipStatus {
  if (thread.connectionPhase !== undefined && thread.connectionPhase !== "connected")
    return "offline";
  if (
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null ||
    thread.blockedOnThreadWait ||
    thread.runtime?.status === "waiting" ||
    thread.runtime?.status === "idle"
  )
    return "waiting";
  if (thread.runtime?.status === "failed") return "failed";
  return thread.remoteWorking || threadRuntimeIsActive(thread.runtime) ? "working" : "docked";
}

/** Project and thread shells only; surveying a planet must not subscribe to its chats. */
export function buildSolarSystem(
  projects: readonly EnvironmentProject[],
  threads: readonly EnvironmentThreadShell[],
  groups: readonly PlanetGroup[],
): SolarPlanet[] {
  const membership = new Map(
    groups.flatMap((group) => group.projectKeys.map((key) => [key, group] as const)),
  );
  const byProject = new Map<string, { outpost: Outpost; planet: SolarPlanet }>();
  const planets = new Map<string, SolarPlanet>();
  for (const project of projects) {
    if (project.archivedAt != null || project.isScratch) continue;
    const key = scopedProjectKey({ environmentId: project.environmentId, projectId: project.id });
    const group = membership.get(key) ?? null;
    const planetKey = group ? `group:${group.id}` : `project:${key}`;
    const planet: SolarPlanet = planets.get(planetKey) ?? {
      key: planetKey,
      name: group?.name ?? project.title,
      group,
      projects: [],
      ships: [],
      working: 0,
    };
    const outpost: Outpost = { key, project, shipCount: 0, beacon: null };
    planet.projects.push(outpost);
    planets.set(planetKey, planet);
    byProject.set(key, { outpost, planet });
  }
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.deletedAt !== null) continue;
    const projectKey = scopedProjectKey(thread);
    const colony = byProject.get(projectKey);
    if (!colony) continue;
    const { planet, outpost } = colony;
    const status = shipStatus(thread);
    outpost.shipCount++;
    if (outpost.beacon === null || priority[status] < priority[outpost.beacon])
      outpost.beacon = status;
    if (status === "working") planet.working++;
    planet.ships.push({
      ref: { environmentId: thread.environmentId, threadId: thread.id },
      title: thread.title,
      provider: thread.providerInstanceId,
      projectName: outpost.project.title,
      status,
    });
  }
  for (const planet of planets.values()) {
    planet.ships.sort(
      (a, b) => priority[a.status] - priority[b.status] || a.title.localeCompare(b.title),
    );
  }
  return [...planets.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key),
  );
}
