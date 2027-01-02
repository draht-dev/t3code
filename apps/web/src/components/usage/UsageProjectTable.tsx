import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { UsageProjectRow } from "@t3tools/client-runtime/state/usage-projects";
import { formatPercent, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { isModelCostUnknown } from "@t3tools/shared/usageMerge";
import { T, useLocale } from "gt-react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useProjectIconFallbacks } from "../../state/projects";
import { ProjectFavicon } from "../ProjectFavicon";

function ProjectIcon({ project }: { readonly project: EnvironmentProject }) {
  const fallbacks = useProjectIconFallbacks(
    project,
    useClientSettings(selectProjectGroupingSettings),
  );
  return <ProjectFavicon project={project} fallbackProjects={fallbacks} className="size-3.5" />;
}

export function UsageProjectTable({
  rows,
  metric,
  figuresClassName,
}: {
  readonly rows: readonly UsageProjectRow[];
  readonly metric: "tokens" | "cost";
  readonly figuresClassName: string;
}) {
  const locale = useLocale();
  const valueOf = (row: UsageProjectRow) => (metric === "tokens" ? row.totalTokens : row.costUsd);
  const peak = rows.reduce((max, row) => Math.max(max, valueOf(row)), 0);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border text-right text-xs text-muted-foreground">
          <th className="w-full py-2 pl-2 text-left font-normal">
            <T>Project</T>
          </th>
          <th className="py-2 pl-6 font-normal">
            <T>Cost</T>
          </th>
          <th className="hidden py-2 pl-6 font-normal sm:table-cell">
            <T context="column heading, percentage share">Share</T>
          </th>
          <th className="py-2 pr-2 pl-6 font-normal">
            <T>Tokens</T>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={4} className="py-6 text-center text-muted-foreground">
              <T>No activity in this window.</T>
            </td>
          </tr>
        ) : (
          rows.map((row) => {
            const value = valueOf(row);
            const unpriced = isModelCostUnknown(row);
            return (
              <tr
                key={row.key}
                className="border-b border-border/50 text-right whitespace-nowrap text-muted-foreground tabular-nums transition-colors hover:bg-muted/50"
              >
                <td className="py-2.5 pl-2 text-left whitespace-normal">
                  <span
                    className={cn(
                      "flex items-center gap-2",
                      row.project !== null && "text-foreground",
                    )}
                  >
                    {row.project === null ? (
                      <span aria-hidden className="size-3.5 shrink-0" />
                    ) : (
                      <ProjectIcon project={row.project} />
                    )}
                    <span dir="auto">{row.label}</span>
                  </span>
                  {value > 0 && peak > 0 ? (
                    <div aria-hidden className={cn("mt-1.5 h-0.5 max-w-48", figuresClassName)}>
                      <div
                        className="h-full rounded-full bg-muted-foreground"
                        style={{ width: `max(0.5rem, ${(value / peak) * 100}%)` }}
                      />
                    </div>
                  ) : null}
                </td>
                <td className={cn("py-2.5 pl-6 text-foreground", figuresClassName)}>
                  {unpriced ? (
                    <span className="text-muted-foreground">
                      <T>Unpriced</T>
                    </span>
                  ) : (
                    formatUsd(row.costUsd, locale)
                  )}
                </td>
                <td className={cn("hidden py-2.5 pl-6 sm:table-cell", figuresClassName)}>
                  {metric === "cost" && unpriced
                    ? ""
                    : formatPercent(
                        metric === "tokens" ? row.tokenShare : row.costShare,
                        undefined,
                        locale,
                      )}
                </td>
                <td className={cn("py-2.5 pr-2 pl-6", figuresClassName)}>
                  {formatTokens(row.totalTokens, locale)}
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}
