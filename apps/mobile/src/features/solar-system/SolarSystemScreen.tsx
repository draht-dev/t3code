import {
  StackActions,
  CommonActions,
  useNavigation,
  type StaticScreenProps,
} from "@react-navigation/native";
import { solarSector } from "@t3tools/client-runtime/solar-chart";
import {
  savePlanetGroup,
  type FleetShip,
  type PlanetGroup,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { useGT } from "gt-react-native";
import { lazy, Suspense, useState } from "react";
import { View } from "react-native";

import { AppBar } from "../../components/ui/AppBar";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListToggleRow } from "../../components/ui/ListToggleRow";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { uuidv4 } from "../../lib/uuid";
import { saveMobilePreferences } from "../../state/preferences";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { useAtomCommand } from "../../state/use-atom-command";

import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { FleetRoster } from "./FleetRoster";
import { useFleet } from "./use-fleet";

const PlanetChart = lazy(() =>
  import("./PlanetChart").then(({ PlanetChart: Chart }) => ({ default: Chart })),
);

type Params = { planet?: string | null; edit?: boolean; map?: boolean } | undefined;

function PlanetForm({
  planet,
  planets,
  onSave,
}: {
  planet: SolarPlanet | null;
  planets: SolarPlanet[];
  onSave: (group: PlanetGroup) => void;
}) {
  const gt = useGT();
  const environments = useWorkspaceEnvironments();
  const [name, setName] = useState(planet?.name ?? "");
  const [keys, setKeys] = useState(
    () => new Set(planet?.group?.projectKeys ?? planet?.projects.map((p) => p.key)),
  );
  return (
    <>
      <AppText className="text-foreground-muted">{gt`Selected projects share a planet on this device. Their files and threads stay where they are.`}</AppText>
      <AppTextInput
        accessibilityLabel={gt`Planet name`}
        placeholder={gt`Planet name`}
        value={name}
        onChangeText={setName}
        maxLength={80}
      />
      <View className="rounded-2xl bg-card">
        {planets.flatMap((source) =>
          source.projects.map(({ project, key }) => (
            <ListToggleRow
              key={key}
              label={project.title}
              description={`${environments.find((env) => env.environmentId === project.environmentId)?.environmentLabel ?? project.environmentId} · ${project.workspaceRoot}`}
              value={keys.has(key)}
              onValueChange={(checked) =>
                setKeys((current) => {
                  const next = new Set(current);
                  if (checked) next.add(key);
                  else next.delete(key);
                  return next;
                })
              }
            />
          )),
        )}
      </View>
      <Button
        label={gt`Save`}
        tone="primary"
        disabled={!name.trim() || keys.size === 0}
        onPress={() =>
          onSave({ id: planet?.group?.id ?? uuidv4(), name: name.trim(), projectKeys: [...keys] })
        }
      />
      {planet?.group ? (
        <Button
          label={gt`Ungroup projects`}
          onPress={() => {
            if (planet.group) onSave({ ...planet.group, projectKeys: [] });
          }}
        />
      ) : null}
    </>
  );
}

export function SolarSystemScreen({ route }: StaticScreenProps<Params>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { planets, ready } = useFleet();
  const save = useAtomCommand(saveMobilePreferences);
  const focus = planets.find((planet) => planet.key === route.params?.planet) ?? null;
  const editing = route.params?.edit === true;
  const mapOpen = route.params?.map === true;
  const [page, setPage] = useState(0);
  const sector = solarSector(planets, page);
  const selectPlanet = (planet: string | null) =>
    navigation.dispatch(CommonActions.setParams({ planet }));
  const openShip = (ship: FleetShip) =>
    navigation.dispatch(
      StackActions.push("FleetChat", {
        ...ship.ref,
        planet: focus?.key,
      }),
    );
  return (
    <View className="flex-1 bg-screen">
      <AppBar
        title={editing ? (focus ? gt`Edit planet` : gt`Group projects`) : gt`Agent fleet`}
        subtitle={editing ? undefined : (focus?.name ?? gt`All projects`)}
        onBack={() => navigation.goBack()}
        menus={
          !editing && planets.length > 0
            ? [
                {
                  icon: "line.3.horizontal.decrease",
                  title: gt`Project scope`,
                  items: [
                    {
                      id: "all",
                      title: gt`All projects`,
                      selected: !focus,
                      onPress: () => selectPlanet(null),
                    },
                    ...planets.map((planet) => ({
                      id: planet.key,
                      title: planet.name,
                      selected: focus?.key === planet.key,
                      onPress: () => selectPlanet(planet.key),
                    })),
                  ],
                },
              ]
            : []
        }
        actions={
          !editing && mapOpen && planets.length > 0 && ready
            ? [
                {
                  icon: "slider.horizontal.3",
                  accessibilityLabel: focus ? gt`Edit planet` : gt`Group projects`,
                  onPress: () =>
                    navigation.dispatch(
                      StackActions.push("SolarSystem", {
                        planet: focus?.key,
                        edit: true,
                        map: true,
                      }),
                    ),
                },
              ]
            : []
        }
      />
      <ScreenContent surface="screen">
        <ScreenScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-5 p-4 pb-16"
        >
          {editing && ready ? (
            <PlanetForm
              planet={focus}
              planets={planets}
              onSave={(group) => {
                void save({
                  transform: (current) => ({
                    solarPlanetGroups: savePlanetGroup(current.solarPlanetGroups ?? [], group),
                  }),
                }).then((result) => {
                  if (result._tag !== "Success" || !navigation.isFocused()) return;
                  if (!focus && group.projectKeys.length)
                    navigation.dispatch(
                      StackActions.replace("SolarSystem", {
                        planet: `group:${group.id}`,
                        map: true,
                      }),
                    );
                  else navigation.goBack();
                });
              }}
            />
          ) : !planets.length ? (
            <AppText>
              {ready ? gt`Add a project to see its sessions here.` : gt`Loading projects…`}
            </AppText>
          ) : (
            <>
              <SegmentedControl
                options={[
                  { value: "sessions", label: gt`Sessions` },
                  { value: "map", label: gt`Orbital chart` },
                ]}
                selected={mapOpen ? "map" : "sessions"}
                onSelect={(value) =>
                  navigation.dispatch(CommonActions.setParams({ map: value === "map" }))
                }
              />
              {mapOpen ? (
                <>
                  <Suspense
                    fallback={<View className="aspect-[1.54] w-full rounded-2xl bg-black" />}
                  >
                    <PlanetChart
                      planets={sector.planets}
                      focus={focus}
                      onPlanet={selectPlanet}
                      onShip={openShip}
                    />
                  </Suspense>
                  {!focus && sector.count > 1 && (
                    <View className="flex-row justify-between">
                      <Button
                        label={gt`Previous sector`}
                        disabled={sector.index === 0}
                        onPress={() => setPage(sector.index - 1)}
                      />
                      <Button
                        label={gt`Next sector`}
                        disabled={sector.index + 1 === sector.count}
                        onPress={() => setPage(sector.index + 1)}
                      />
                    </View>
                  )}
                </>
              ) : null}
              <FleetRoster
                planets={focus ? [focus] : planets}
                searchable={!mapOpen}
                onSelect={openShip}
              />
            </>
          )}
        </ScreenScrollView>
      </ScreenContent>
    </View>
  );
}
