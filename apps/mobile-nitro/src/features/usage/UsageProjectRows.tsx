import type { UsageProjectRow } from "@t3tools/client-runtime/state/usage-projects";
import { formatCount, formatPercent, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import { isModelCostUnknown } from "@t3tools/shared/usageMerge";
import { msg, part, plural } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";

import { useFormattingLocale, useMessages } from "../../i18n/messages.ts";
import { ProjectFavicon } from "../../ui/ProjectFavicon.tsx";
import { useTheme } from "../../ui/theme.ts";
import type { UsageChartMetric } from "./usageChartData.ts";

export function UsageProjectRows(props: {
  readonly rows: readonly UsageProjectRow[];
  readonly metric: UsageChartMetric;
}) {
  const theme = useTheme();
  const m = useMessages();
  const locale = useFormattingLocale();
  const cost = props.metric === "cost";
  return (
    <View layout={{ gap: 12 }}>
      {props.rows.map((row) => {
        const unpriced = isModelCostUnknown(row);
        const amount = unpriced
          ? m(msg({ context: "model with no known price" })`Unpriced`)
          : formatUsd(row.costUsd, locale);
        const tokens = formatTokens(row.totalTokens, locale);
        const share =
          cost && unpriced
            ? null
            : formatPercent(cost ? row.costShare : row.tokenShare, undefined, locale);
        const formatted = formatCount(row.sessions, locale);
        return (
          <View key={row.key} layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {row.project === null ? (
              <View layout={{ width: 20, height: 20 }} />
            ) : (
              <ProjectFavicon
                environmentId={row.project.environmentId}
                projectTitle={row.project.title}
                workspaceRoot={row.project.workspaceRoot}
                faviconPath={row.project.faviconPath ?? null}
                projectIcon={row.project.projectIcon ?? null}
                size={20}
              />
            )}
            <View layout={{ flex: 1, gap: 2 }}>
              <Text fontSize={15} color={theme.foreground} numberOfLines={2}>
                {row.label}
              </Text>
              <Text fontSize={12} color={theme.secondary} numberOfLines={2}>
                {[
                  share && (cost ? m(msg`${{ share }} of cost`) : m(msg`${{ share }} of tokens`)),
                  m(
                    msg`${plural({ count: row.sessions }, { one: part`${{ formatted }} session`, other: part`${{ formatted }} sessions` })}`,
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
            <View layout={{ alignItems: "flex-end", gap: 2 }}>
              <Text fontSize={15} fontWeight="medium" color={theme.foreground}>
                {cost ? amount : tokens}
              </Text>
              <Text fontSize={12} color={theme.secondary}>
                {cost
                  ? m(
                      msg`${plural({ count: Math.round(row.totalTokens) }, { one: part`${{ tokens }} token`, other: part`${{ tokens }} tokens` })}`,
                    )
                  : amount}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
