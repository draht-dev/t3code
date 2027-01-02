import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { mSource, msg } from "gt-i18n";
import type { M } from "gt-i18n";

import { scopedProjectKey, scopeProjectRef } from "../environment/scoped.ts";
import type { EnvironmentProject } from "./models.ts";
import { buildProjectGroups, type ProjectGroupingSettings } from "./projectGrouping.ts";

export interface UsageProjectRow<TProject extends EnvironmentProject = EnvironmentProject> {
  readonly key: string;
  readonly label: string;
  /** Whose icon to show. Null for a deleted project and for usage outside every project. */
  readonly project: TProject | null;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly records: number;
  readonly unpricedRecords: number;
  readonly sessions: number;
  readonly costShare: number;
  readonly tokenShare: number;
}

/**
 * Usage per project, one row for checkouts the sidebar groups together and a last one for usage no
 * project accounts for, so the rows add up to the totals. Null when no server reports projects.
 */
export function usageProjectRows<TProject extends EnvironmentProject>(
  merged: MergedUsage,
  projects: ReadonlyArray<TProject>,
  settings: ProjectGroupingSettings,
  metric: "cost" | "tokens",
  resolve: M = mSource,
): readonly UsageProjectRow<TProject>[] | null {
  if (merged.projects === null) return null;
  const groupByProject = new Map(
    buildProjectGroups({ projects, settings, groupScratchProjects: true }, resolve).flatMap(
      (group) => group.memberProjectRefs.map((ref) => [scopedProjectKey(ref), group] as const),
    ),
  );
  const rows = new Map<string, Omit<UsageProjectRow<TProject>, "costShare" | "tokenShare">>();
  const rest = {
    costUsd: merged.costUsd,
    totalTokens: merged.totalTokens,
    records: merged.records,
    unpricedRecords: merged.unpricedRecords,
    sessions: merged.sessions,
  };
  for (const usage of merged.projects) {
    const scopedKey = scopedProjectKey(scopeProjectRef(usage.environmentId, usage.projectId));
    const group = groupByProject.get(scopedKey);
    const key = group?.key ?? scopedKey;
    const known = rows.get(key);
    rows.set(key, {
      key,
      label: group?.label ?? usage.title ?? resolve(msg("Deleted project")),
      project: group?.representative ?? null,
      costUsd: (known?.costUsd ?? 0) + usage.costUsd,
      totalTokens: (known?.totalTokens ?? 0) + usage.totalTokens,
      records: (known?.records ?? 0) + usage.records,
      unpricedRecords: (known?.unpricedRecords ?? 0) + usage.unpricedRecords,
      sessions: (known?.sessions ?? 0) + usage.sessions,
    });
    rest.costUsd -= usage.costUsd;
    rest.totalTokens -= usage.totalTokens;
    rest.records -= usage.records;
    rest.unpricedRecords -= usage.unpricedRecords;
    rest.sessions -= usage.sessions;
  }
  const value = (row: { readonly costUsd: number; readonly totalTokens: number }) =>
    metric === "tokens" ? row.totalTokens : row.costUsd;
  // Hermes lacks toSorted.
  const ordered = [...rows.values()].sort(
    (a, b) => value(b) - value(a) || b.totalTokens - a.totalTokens || b.costUsd - a.costUsd,
  );
  if (rest.records > 0) {
    ordered.push({
      key: "\0outside",
      label: resolve(msg("Not linked to a project")),
      project: null,
      // Subtracting leaves float noise, and a session can count under two sources.
      costUsd: Math.max(0, rest.costUsd),
      totalTokens: Math.max(0, rest.totalTokens),
      records: rest.records,
      unpricedRecords: Math.max(0, rest.unpricedRecords),
      sessions: Math.max(0, rest.sessions),
    });
  }
  return ordered.map((row) => ({
    ...row,
    costShare: merged.costUsd === 0 ? 0 : row.costUsd / merged.costUsd,
    tokenShare: merged.totalTokens === 0 ? 0 : row.totalTokens / merged.totalTokens,
  }));
}
