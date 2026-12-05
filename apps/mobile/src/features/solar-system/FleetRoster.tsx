import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { OrbitFilter } from "@t3tools/client-runtime/solar-chart";
import {
  fleetRoster,
  type FleetShip,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { NavigationRow } from "../../components/ui/NavigationRow";
import { useWorkspaceEnvironments } from "../../state/workspace";

function SessionSection({
  section,
  onSelect,
}: {
  section: ReturnType<typeof fleetRoster>[number];
  onSelect: (ship: FleetShip) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const environments = useWorkspaceEnvironments();
  const labels = new Map(environments.map((env) => [env.environmentId, env.environmentLabel]));
  const [limit, setLimit] = useState(6);
  return (
    <View className="gap-2">
      <View className="flex-row items-baseline gap-2">
        <AppText accessibilityRole="header" className="font-t3-medium text-lg">
          {m(section.label)}
        </AppText>
        <AppText className="text-sm text-foreground-muted">{section.ships.length}</AppText>
      </View>
      {section.ships.length ? (
        <View className="overflow-hidden rounded-2xl">
          {section.ships.slice(0, limit).map((ship) => (
            <NavigationRow
              key={scopedThreadKey(ship.ref)}
              title={ship.title}
              subtitle={[
                m(ship.activityLabel),
                ship.projectName,
                ship.provider,
                ...(labels.size > 1
                  ? [labels.get(ship.ref.environmentId) ?? ship.ref.environmentId]
                  : []),
              ].join(" · ")}
              onPress={() => onSelect(ship)}
            />
          ))}
        </View>
      ) : (
        <AppText className="text-sm text-foreground-muted">{m(section.empty)}</AppText>
      )}
      {section.ships.length > limit && (
        <Button size="compact" label={gt`Show more`} onPress={() => setLimit(limit + 24)} />
      )}
    </View>
  );
}

export function FleetRoster({
  planets,
  onSelect,
  searchable = true,
  filter = "sessions",
}: {
  planets: readonly SolarPlanet[];
  onSelect: (ship: FleetShip) => void;
  searchable?: boolean;
  filter?: OrbitFilter;
}) {
  const gt = useGT();
  const [query, setQuery] = useState("");
  const sections = fleetRoster(planets, searchable ? query : "").filter(
    (section) => filter === "sessions" || section.key === filter,
  );
  return (
    <>
      {searchable && (
        <AppTextInput
          accessibilityLabel={gt`Find a session`}
          placeholder={gt`Find a session`}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
      )}
      {searchable && query.trim() && sections.every((section) => section.ships.length === 0) ? (
        <AppText className="text-foreground-muted">{gt`No matching sessions.`}</AppText>
      ) : (
        sections.map((section) => (
          <SessionSection key={section.key} section={section} onSelect={onSelect} />
        ))
      )}
    </>
  );
}
