import { usageProjectRows } from "@t3tools/client-runtime/state/usage-projects";
import { formatCount, formatPercent, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { isModelCostUnknown, type MergedUsage } from "@t3tools/shared/usageMerge";
import { msg, part, plural, useGT, useMessages } from "gt-react-native";
import { View } from "react-native";

import { ProjectFavicon } from "../../components/ProjectFavicon";
import { AppText as Text } from "../../components/ui/AppText";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { cn } from "../../lib/cn";
import { useProjects } from "../../state/entities";
import { useMobileProjectGroupingSettings } from "../../state/project-grouping";
import { SettingsSection } from "../settings/components/SettingsSection";
import type { UsageChartMetric } from "./usageChartData";

export function UsageProjectRows(props: {
  readonly merged: MergedUsage;
  readonly metric: UsageChartMetric;
  readonly columns: 1 | 2;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const projects = useProjects();
  const settings = useMobileProjectGroupingSettings();
  const rows = usageProjectRows(props.merged, projects, settings, props.metric, m);
  if (rows === null || rows.length === 0) return null;
  const cost = props.metric === "cost";
  return (
    <SettingsSection title={gt`By project`}>
      <View className="flex-row flex-wrap gap-y-4 p-4">
        {rows.map((row, index) => {
          const unpriced = isModelCostUnknown(row);
          const amount = unpriced
            ? gt({ context: "model with no known price" })`Unpriced`
            : formatUsd(row.costUsd, locale);
          const tokens = formatTokens(row.totalTokens, locale);
          const share =
            cost && unpriced
              ? null
              : formatPercent(cost ? row.costShare : row.tokenShare, undefined, locale);
          const formatted = formatCount(row.sessions, locale);
          const sessions = m(
            msg`${plural({ count: row.sessions }, { one: part`${{ formatted }} session`, other: part`${{ formatted }} sessions` })}`,
          );
          const tokenText = m(
            msg`${plural({ count: row.totalTokens }, { one: part`${{ tokens }} token`, other: part`${{ tokens }} tokens` })}`,
          );
          return (
            <View
              key={row.key}
              accessible
              accessibilityLabel={[
                row.label,
                sessions,
                cost ? amount : tokenText,
                share && (cost ? gt`${{ share }} of cost` : gt`${{ share }} of tokens`),
                cost ? tokenText : amount,
              ]
                .filter(Boolean)
                .join(", ")}
              className={cn(
                "flex-row items-center gap-3",
                props.columns === 1 ? "w-full" : index % 2 === 0 ? "w-1/2 pr-4" : "w-1/2 pl-4",
              )}
            >
              {row.project === null ? (
                <View className="size-5" />
              ) : (
                <ProjectFavicon
                  environmentId={row.project.environmentId}
                  projectTitle={row.project.title}
                  workspaceRoot={row.project.workspaceRoot}
                  faviconPath={row.project.faviconPath}
                  projectIcon={row.project.projectIcon}
                  size={20}
                />
              )}
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-base font-t3-medium text-foreground" numberOfLines={2}>
                  {row.label}
                </Text>
                <Text className="text-sm tabular-nums text-foreground-muted">
                  {[share, sessions].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View className="max-w-[46%] items-end gap-0.5">
                <Text className="text-base font-t3-medium tabular-nums text-foreground">
                  {cost ? amount : tokens}
                </Text>
                <Text className="text-sm tabular-nums text-foreground-muted">
                  {cost ? tokenText : amount}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </SettingsSection>
  );
}
