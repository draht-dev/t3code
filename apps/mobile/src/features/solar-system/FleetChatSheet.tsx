import { CommonActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { fleetNeighbors, fleetRoster, type FleetShip } from "@t3tools/client-runtime/solar-system";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { InspectorContentScope } from "../threads/thread-inspector-preview";
import { ThreadRouteScreen } from "../threads/ThreadRouteScreen";
import { useFleet } from "./use-fleet";
import { FleetRoster } from "./FleetRoster";

type Params = ScopedThreadRef & { planet?: string };

export function FleetChatSheet({ route }: StaticScreenProps<Params>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { planets } = useFleet();
  const { planet } = route.params;
  const [choosing, setChoosing] = useState(false);
  const focus = planets.find((candidate) => candidate.key === planet);
  const scopedPlanets = focus ? [focus] : planets;
  const { previous, next } = fleetNeighbors(fleetRoster(scopedPlanets), route.params);
  const select = (ship: FleetShip | undefined) => {
    if (!ship) return;
    navigation.dispatch(CommonActions.setParams(ship.ref));
    setChoosing(false);
  };
  if (choosing)
    return (
      <View className="flex-1 bg-sheet">
        <SheetHeader
          title={gt`Switch session`}
          accessibilityLabel={gt`Back to chat`}
          onClose={() => setChoosing(false)}
        />
        <ScreenContent>
          <ScreenScrollView
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="gap-5 p-4 pb-16"
          >
            <FleetRoster planets={scopedPlanets} onSelect={select} />
          </ScreenScrollView>
        </ScreenContent>
      </View>
    );
  return (
    <InspectorContentScope>
      <ThreadRouteScreen
        key={scopedThreadKey(route.params)}
        route={route}
        inspectorPresentation={{
          onClose: () => navigation.goBack(),
          actions: [
            {
              icon: "sidebar.left",
              accessibilityLabel: gt`Switch session`,
              onPress: () => setChoosing(true),
            },
            {
              icon: "chevron.left",
              accessibilityLabel: gt`Previous session`,
              disabled: !previous,
              onPress: () => select(previous),
            },
            {
              icon: "chevron.right",
              accessibilityLabel: gt`Next session`,
              disabled: !next,
              onPress: () => select(next),
            },
          ],
        }}
      />
    </InspectorContentScope>
  );
}
