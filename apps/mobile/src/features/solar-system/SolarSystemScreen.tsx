import { useAtomValue } from "@effect/atom-react";
import {
  StackActions,
  useIsFocused,
  useNavigation,
  type StaticScreenProps,
} from "@react-navigation/native";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { planetColor, SHIP_COLOR, solarSector } from "@t3tools/client-runtime/solar-chart";
import {
  buildSolarSystem,
  savePlanetGroup,
  SHIP_LABEL,
  type FleetShip,
  type PlanetGroup,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { AsyncResult } from "effect/reactivity";
import { useGT, useMessages } from "gt-react-native";
import { lazy, Suspense, useState } from "react";
import { View } from "react-native";

import { AppBar } from "../../components/ui/AppBar";
import { AppText, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListToggleRow } from "../../components/ui/ListToggleRow";
import { NavigationRow } from "../../components/ui/NavigationRow";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { uuidv4 } from "../../lib/uuid";
import { environmentProjects } from "../../state/projects";
import { environmentThreadShells } from "../../state/threads";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { shellCachesReadAtom } from "../../state/shell";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomValueWhileVisible } from "../home/home-route-visibility";

const PlanetChart = lazy(() =>
  import("./PlanetChart").then(({ PlanetChart: Chart }) => ({ default: Chart })),
);

type Params = { planet?: string; edit?: boolean } | undefined;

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
  const m = useMessages();
  const navigation = useNavigation();
  const environments = useWorkspaceEnvironments();
  const visible = useIsFocused();
  const projects = useAtomValueWhileVisible(environmentProjects.projectsAtom, visible);
  const threads = useAtomValueWhileVisible(environmentThreadShells.quietThreadShellsAtom, visible);
  const saved = useAtomValue(mobilePreferencesAtom);
  const ready = useAtomValue(shellCachesReadAtom) && AsyncResult.isSuccess(saved);
  const groups = AsyncResult.isSuccess(saved) ? (saved.value.solarPlanetGroups ?? []) : [];
  const save = useAtomCommand(saveMobilePreferences);
  const planets = buildSolarSystem(projects, threads, groups);
  const focus = planets.find((planet) => planet.key === route.params?.planet) ?? null;
  const editing = route.params?.edit === true;
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(24);
  const sector = solarSector(planets, page);
  const openPlanet = (planet: string) =>
    navigation.dispatch(StackActions.push("SolarSystem", { planet }));
  const openShip = (ship: FleetShip) => navigation.dispatch(StackActions.push("Thread", ship.ref));
  const title = editing
    ? focus
      ? gt`Edit planet`
      : gt`Group projects`
    : (focus?.name ?? gt`Solar system`);
  return (
    <View className="flex-1 bg-screen">
      <AppBar
        title={title}
        onBack={() => navigation.goBack()}
        actions={
          !editing && planets.length > 0 && ready
            ? [
                {
                  icon: "slider.horizontal.3",
                  accessibilityLabel: focus ? gt`Edit planet` : gt`Group projects`,
                  onPress: () =>
                    navigation.dispatch(
                      StackActions.push("SolarSystem", { planet: focus?.key, edit: true }),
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
          contentContainerClassName="gap-4 p-4 pb-16"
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
                      StackActions.replace("SolarSystem", { planet: `group:${group.id}` }),
                    );
                  else navigation.goBack();
                });
              }}
            />
          ) : (
            <>
              {visible ? (
                <Suspense fallback={<View className="aspect-[1.54] w-full rounded-2xl bg-black" />}>
                  <PlanetChart
                    planets={sector.planets}
                    focus={focus}
                    onPlanet={openPlanet}
                    onShip={openShip}
                  />
                </Suspense>
              ) : null}
              <AppText className="text-sm text-foreground-muted">
                {focus
                  ? gt`Each project has an outpost that grows with its fleet. Ship colors show thread status.`
                  : gt`Projects are planets. Group them to bring their fleets together.`}
              </AppText>
              {focus ? (
                <>
                  <AppText className="font-t3-medium">{gt`Surface outposts`}</AppText>
                  {focus.projects.map(({ project, key, shipCount }) => (
                    <AppText key={key}>
                      {project.title} · {gt`Ships: ${{ count: shipCount }}`}
                    </AppText>
                  ))}
                  <AppText className="font-t3-medium">{gt`Fleet roster`}</AppText>
                  <View className="overflow-hidden rounded-2xl">
                    {focus.ships.slice(0, limit).map((ship, i) => (
                      <NavigationRow
                        key={scopedThreadKey(ship.ref)}
                        title={ship.title}
                        subtitle={[
                          m(SHIP_LABEL[ship.status]),
                          ship.provider,
                          ship.projectName,
                          ...(environments.length > 1
                            ? [
                                environments.find(
                                  (env) => env.environmentId === ship.ref.environmentId,
                                )?.environmentLabel ?? ship.ref.environmentId,
                              ]
                            : []),
                        ].join(" · ")}
                        leading={
                          <View className="items-center">
                            <AppText className="text-xs">{String(i + 1).padStart(2, "0")}</AppText>
                            <View
                              className="size-2 rounded-full"
                              style={{ backgroundColor: SHIP_COLOR[ship.status] }}
                            />
                          </View>
                        }
                        onPress={() => openShip(ship)}
                      />
                    ))}
                  </View>
                  {focus.ships.length > limit ? (
                    <Button label={gt`Show more`} onPress={() => setLimit(limit + 24)} />
                  ) : null}
                  {focus.ships.length === 0 ? (
                    <AppText>{gt`No visible agent threads on this planet.`}</AppText>
                  ) : null}
                </>
              ) : (
                <>
                  <AppText className="font-t3-medium">{gt`Planet index`}</AppText>
                  <View className="overflow-hidden rounded-2xl">
                    {sector.planets.map((planet) => (
                      <NavigationRow
                        key={planet.key}
                        title={planet.name}
                        subtitle={
                          planet.working > 0
                            ? `${gt`Ships: ${{ count: planet.ships.length }}`} · ${gt`Working: ${{ count: planet.working }}`}`
                            : gt`Ships: ${{ count: planet.ships.length }}`
                        }
                        leading={
                          <View
                            className="size-5 rounded-full"
                            style={{ backgroundColor: planetColor(planet) }}
                          />
                        }
                        onPress={() => openPlanet(planet.key)}
                      />
                    ))}
                  </View>
                  {sector.count > 1 ? (
                    <View className="flex-row items-center justify-between">
                      <Button
                        label={gt`Previous sector`}
                        disabled={sector.index === 0}
                        onPress={() => setPage(sector.index - 1)}
                      />
                      <Button
                        label={gt`Next sector`}
                        disabled={sector.index === sector.count - 1}
                        onPress={() => setPage(sector.index + 1)}
                      />
                    </View>
                  ) : null}
                  {planets.length === 0 ? (
                    <AppText>
                      {ready
                        ? gt`Add a project to put your first planet on the chart.`
                        : gt`Loading projects…`}
                    </AppText>
                  ) : null}
                </>
              )}
            </>
          )}
        </ScreenScrollView>
      </ScreenContent>
    </View>
  );
}
