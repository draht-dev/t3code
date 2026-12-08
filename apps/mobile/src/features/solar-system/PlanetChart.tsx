import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  ORBIT_FILTERS,
  orbitDirectoryWorlds,
  orbitScopeCounts,
  orbitSummary,
  solarChart,
  type OrbitFilter,
} from "@t3tools/client-runtime/solar-chart";
import type { FleetShip, SolarPlanet } from "@t3tools/client-runtime/solar-system";
import script from "@t3tools/mobile-solar-scene";
import { useGT, useMessages } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { NavigationRow } from "../../components/ui/NavigationRow";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { FleetRoster } from "./FleetRoster";

function sceneDocument() {
  return {
    html: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline'"><style>html,body,#viewport{height:100%;margin:0;overflow:hidden;background:#060b14}</style><main id="viewport"></main><script>${script.replace(/<\/script/gi, "<\\/script")}\nT3SolarScene.start();</script>`,
  };
}
export function PlanetChart({
  planets,
  focus,
  onPlanet,
  onShip,
}: {
  planets: SolarPlanet[];
  focus: SolarPlanet | null;
  onPlanet: (key: string | null) => void;
  onShip: (ship: FleetShip) => void;
}) {
  const gt = useGT(),
    web = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const m = useMessages();
  const [filter, setFilter] = useState<OrbitFilter>("sessions");
  const plan = solarChart(planets, focus, (name) => gt`Zoom into ${{ name }}`, {
    filter,
    resolve: m,
  });
  const counts = orbitScopeCounts(plan);
  const worlds = orbitDirectoryWorlds(plan);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- send bounded display data into the existing WebGL document, without reloading it or resetting its camera
  useEffect(() => {
    if (status === "ready")
      web.current?.injectJavaScript(
        `T3SolarScene.update(${JSON.stringify(plan).replace(/</g, "\\u003c")}); true;`,
      );
  }, [status, plan]);
  const controls = [
    { label: gt`Rotate view`, action: "rotate" },
    { label: gt`Zoom in`, action: "in" },
    { label: gt`Zoom out`, action: "out" },
    { label: gt`Reset view`, action: "reset" },
  ] as const;
  return (
    <View className="gap-3">
      {focus && (
        <Button
          size="compact"
          icon="chevron.left"
          label={gt`System overview`}
          onPress={() => onPlanet(null)}
        />
      )}
      <SegmentedControl
        selected={filter}
        onSelect={setFilter}
        options={ORBIT_FILTERS.map(({ key, label }) => ({
          value: key,
          label: `${m(label)} ${counts[key]}`,
        }))}
      />
      <View className="aspect-[1.54] w-full overflow-hidden rounded-2xl bg-black">
        {status === "unavailable" ? (
          <View className="flex-1 items-center justify-center px-4">
            <AppText className="text-center text-slate-200">{gt`3D is unavailable on this browser`}</AppText>
          </View>
        ) : (
          <WebView<object>
            ref={web}
            source={sceneDocument()}
            originWhitelist={["*"]}
            onShouldStartLoadWithRequest={(request) => request.url === "about:blank"}
            scrollEnabled={false}
            bounces={false}
            setSupportMultipleWindows={false}
            contentInsetAdjustmentBehavior="never"
            onError={() => setStatus("unavailable")}
            onContentProcessDidTerminate={() => setStatus("unavailable")}
            onRenderProcessGone={() => setStatus("unavailable")}
            onMessage={(event) => {
              const message = event.nativeEvent.data;
              if (message === "ready" || message === "unavailable") {
                setStatus(message);
                return;
              }
              if (!message.startsWith("pick:")) return;
              const key = message.slice(5);
              const ship = focus?.ships.find((s) => scopedThreadKey(s.ref) === key);
              if (ship) onShip(ship);
              else if (planets.some((p) => p.key === key)) onPlanet(key);
            }}
          />
        )}
      </View>
      <View className="flex-row flex-wrap gap-2">
        {controls.map(({ label, action }) => (
          <Button
            key={action}
            label={label}
            size="compact"
            disabled={status !== "ready"}
            onPress={() =>
              web.current?.injectJavaScript(`T3SolarScene.command('${action}'); true;`)
            }
          />
        ))}
      </View>
      {focus ? (
        <FleetRoster
          key={focus.key}
          planets={[focus]}
          filter={filter}
          searchable={focus.ships.length > 6}
          onSelect={onShip}
        />
      ) : (
        <View className="gap-2">
          <AppText
            accessibilityRole="header"
            className="font-t3-medium text-lg"
          >{gt`Planets`}</AppText>
          {worlds.length ? (
            <View className="overflow-hidden rounded-2xl">
              {worlds.map((world) => (
                <NavigationRow
                  key={world.key}
                  title={world.name}
                  subtitle={orbitSummary(world.counts, m, true)}
                  onPress={() => onPlanet(world.key)}
                />
              ))}
            </View>
          ) : (
            <AppText className="text-foreground-muted">
              {filter === "attention"
                ? gt`No sessions need your attention.`
                : gt`No sessions are working.`}
            </AppText>
          )}
        </View>
      )}
    </View>
  );
}
