import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { fleetRoster, FleetShip } from "@t3tools/client-runtime/solar-system";
import { useGT, useMessages } from "gt-react";
import { ActivityIcon, HistoryIcon, InboxIcon, MessageSquareIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { useEnvironmentIdentities } from "~/state/environments";
import { Button } from "../ui/button";

type Section = ReturnType<typeof fleetRoster>[number];

const sectionIcons = { attention: InboxIcon, active: ActivityIcon, other: HistoryIcon };
const tone = {
  waiting: "text-warning-foreground",
  failed: "text-error-foreground",
  working: "text-success-foreground",
  docked: "text-muted-foreground",
  offline: "text-muted-foreground",
};

function FleetSection({
  section,
  selectedKey,
  onSelect,
  compact,
}: {
  section: Section;
  selectedKey?: string | undefined;
  onSelect: (ship: FleetShip) => void;
  compact: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const environments = useEnvironmentIdentities();
  const labels = new Map(environments.map((env) => [env.environmentId, env.label]));
  const [limit, setLimit] = useState(6);
  const Icon = sectionIcons[section.key];
  if (compact && !section.ships.length) return null;
  return (
    <section
      aria-label={m(section.label)}
      className={cn("min-w-0", section.key === "other" && !compact && "@3xl:col-span-2")}
    >
      <h3 className="mb-1.5 flex items-center gap-2 px-1 text-sm font-semibold">
        <Icon
          aria-hidden
          className={cn(
            "size-4",
            section.key === "attention"
              ? tone.waiting
              : section.key === "active"
                ? tone.working
                : tone.docked,
          )}
        />
        {m(section.label)}
        <span className="text-xs font-normal tabular-nums text-muted-foreground">
          {section.ships.length}
        </span>
      </h3>
      {section.ships.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
          {m(section.empty)}
        </p>
      ) : (
        <div className={cn("divide-y overflow-hidden", !compact && "rounded-lg border bg-card")}>
          {section.ships.slice(0, limit).map((ship) => {
            const key = scopedThreadKey(ship.ref);
            return (
              <button
                type="button"
                key={key}
                aria-current={key === selectedKey ? "true" : undefined}
                onClick={() => onSelect(ship)}
                className={cn(
                  "group flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-start outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-current:bg-accent",
                  compact && "flex-wrap gap-y-1 px-2",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{ship.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {[
                      ship.projectName,
                      ship.provider,
                      ...(labels.size > 1
                        ? [labels.get(ship.ref.environmentId) ?? ship.ref.environmentId]
                        : []),
                    ].join(" · ")}
                  </span>
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs",
                    tone[ship.status],
                    compact && "w-full",
                  )}
                >
                  <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
                  {m(ship.activityLabel)}
                </span>
                {!compact && (
                  <MessageSquareIcon
                    aria-hidden
                    className="hidden size-3.5 text-muted-foreground/60 sm:block"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
      {section.ships.length > limit && (
        <div className="mt-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLimit(limit + 24)}
          >{gt`Show more`}</Button>
        </div>
      )}
    </section>
  );
}

export function FleetRoster({
  sections,
  onSelect,
  selectedKey,
  compact = false,
}: {
  sections: Section[];
  onSelect: (ship: FleetShip) => void;
  selectedKey?: string;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "space-y-5" : "grid items-start gap-6 @3xl:grid-cols-2"}>
      {sections.map((section) => (
        <FleetSection
          key={section.key}
          section={section}
          selectedKey={selectedKey}
          onSelect={onSelect}
          compact={compact}
        />
      ))}
    </div>
  );
}
