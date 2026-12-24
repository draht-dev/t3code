import { isDelegatedAppThread } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { msg } from "gt-i18n";

import { scopedProjectKey } from "./environment/scoped.ts";
import { fleetSection, type ShipStatus } from "./solar/activity.ts";
import { THREAD_STATUS_TEXT } from "./state/threadActivityAnnouncement.ts";
import { effectiveSnoozed, hasUnseenRunFailure } from "./state/threadSettled.ts";
import {
  threadRuntimeIsActive,
  type EnvironmentProject,
  type EnvironmentThreadShell,
} from "./state/models.ts";

export type { ShipStatus } from "./solar/activity.ts";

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

const priority = { waiting: 0, failed: 1, working: 2, docked: 3, offline: 4 } satisfies Record<
  ShipStatus,
  number
>;

const activities = {
  approval: { status: "waiting", label: THREAD_STATUS_TEXT.approval },
  input: { status: "waiting", label: THREAD_STATUS_TEXT.input },
  guest: { status: "waiting", label: msg("Guest request") },
  plan: { status: "waiting", label: msg("Review plan") },
  failed: { status: "failed", label: THREAD_STATUS_TEXT.failed },
  working: { status: "working", label: THREAD_STATUS_TEXT.working },
  queued: { status: "working", label: msg("Queued") },
  starting: { status: "working", label: msg("Starting") },
  delegated: { status: "working", label: msg("Waiting on agents") },
  background: { status: "working", label: msg("Background work") },
  idle: { status: "docked", label: msg("Idle") },
  snoozed: { status: "docked", label: msg("Snoozed") },
  offline: { status: "offline", label: msg("Offline") },
} as const;

const FLEET_SECTIONS = [
  { key: "attention", label: msg("Needs you"), empty: msg("No sessions need your attention.") },
  { key: "active", label: msg("Active"), empty: msg("No sessions are working.") },
  { key: "other", label: msg("Other sessions"), empty: msg("No other sessions.") },
] as const;

export interface FleetShip {
  readonly ref: ScopedThreadRef;
  readonly title: string;
  readonly provider: string;
  readonly projectName: string;
  readonly status: ShipStatus;
  readonly activityLabel: (typeof activities)[keyof typeof activities]["label"];
  readonly updatedAt: string;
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
}

function activityOf(thread: EnvironmentThreadShell, now: string): keyof typeof activities {
  if (thread.connectionPhase !== undefined && thread.connectionPhase !== "connected")
    return "offline";
  if (effectiveSnoozed(thread, { now })) return "snoozed";
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") return "approval";
  if (thread.pendingSubagentRequest === "user_input") return "input";
  if (thread.hasPendingUserInput)
    return isDelegatedAppThread(thread.source) &&
      thread.source.pendingRuntimeRequest?.userOnly !== true
      ? "delegated"
      : "input";
  if ((thread.pendingGuestMessageCount ?? 0) > 0) return "guest";
  const runtime = thread.runtime;
  if (threadRuntimeIsActive(runtime)) {
    if (thread.blockedOnThreadWait) return "delegated";
    if (runtime?.status === "queued") return "queued";
    if (runtime?.status === "preparing" || runtime?.status === "starting") return "starting";
    return "working";
  }
  if (thread.settledOverride !== "settled" && hasUnseenRunFailure(thread)) return "failed";
  if (thread.remoteWorking) return "delegated";
  if (backgroundWorkHoldsCompletion(thread.pendingBackgroundTasks)) return "background";
  if (thread.interactionMode === "plan" && thread.hasActionableProposedPlan) return "plan";
  return "idle";
}

function compareShips(a: FleetShip, b: FleetShip) {
  return (
    priority[a.status] - priority[b.status] ||
    b.updatedAt.localeCompare(a.updatedAt) ||
    a.title.localeCompare(b.title) ||
    a.ref.environmentId.localeCompare(b.ref.environmentId) ||
    a.ref.threadId.localeCompare(b.ref.threadId)
  );
}

export function fleetRoster(planets: readonly SolarPlanet[], query = "") {
  const match = query.trim().toLocaleLowerCase();
  const sections: Record<(typeof FLEET_SECTIONS)[number]["key"], FleetShip[]> = {
    attention: [],
    active: [],
    other: [],
  };
  for (const planet of planets) {
    for (const ship of planet.ships) {
      if (
        match &&
        ![ship.title, ship.projectName, ship.provider, planet.name].some((value) =>
          value.toLocaleLowerCase().includes(match),
        )
      )
        continue;
      sections[fleetSection(ship.status)].push(ship);
    }
  }
  return FLEET_SECTIONS.map((section) => ({
    ...section,
    ships: sections[section.key].sort(compareShips),
  }));
}

export function fleetNeighbors(
  sections: ReturnType<typeof fleetRoster>,
  selected: ScopedThreadRef,
) {
  const sessions = sections.flatMap((section) => section.ships);
  const index = sessions.findIndex(
    ({ ref }) => ref.environmentId === selected.environmentId && ref.threadId === selected.threadId,
  );
  return { current: sessions[index], previous: sessions[index - 1], next: sessions[index + 1] };
}

/** Project and thread shells only; surveying a planet must not subscribe to its chats. */
export function buildSolarSystem(
  projects: readonly EnvironmentProject[],
  threads: readonly EnvironmentThreadShell[],
  groups: readonly PlanetGroup[],
  now = DateTime.formatIso(DateTime.nowUnsafe()),
): SolarPlanet[] {
  const membership = new Map(
    groups.flatMap((group) => group.projectKeys.map((key) => [key, group] as const)),
  );
  const byProject = new Map<string, { outpost: Outpost; planet: SolarPlanet }>();
  const planets = new Map<string, SolarPlanet>();
  for (const project of projects) {
    if (project.archivedAt != null) continue;
    const key = scopedProjectKey({ environmentId: project.environmentId, projectId: project.id });
    const group = membership.get(key) ?? null;
    const planetKey = group ? `group:${group.id}` : `project:${key}`;
    const planet: SolarPlanet = planets.get(planetKey) ?? {
      key: planetKey,
      name: group?.name ?? project.title,
      group,
      projects: [],
      ships: [],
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
    const { status, label } = activities[activityOf(thread, now)];
    outpost.shipCount++;
    if (outpost.beacon === null || priority[status] < priority[outpost.beacon])
      outpost.beacon = status;
    planet.ships.push({
      ref: { environmentId: thread.environmentId, threadId: thread.id },
      title: thread.title,
      provider: thread.providerInstanceId,
      projectName: outpost.project.title,
      status,
      activityLabel: label,
      updatedAt: thread.updatedAt,
    });
  }
  for (const planet of planets.values()) {
    planet.ships.sort(compareShips);
  }
  return [...planets.values()]
    .filter(
      (planet) => planet.ships.length || planet.projects.some(({ project }) => !project.isScratch),
    )
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}
