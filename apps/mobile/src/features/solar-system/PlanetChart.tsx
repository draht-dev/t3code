import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { solarChart } from "@t3tools/client-runtime/solar-chart";
import type { FleetShip, SolarPlanet } from "@t3tools/client-runtime/solar-system";
import script from "@t3tools/mobile-solar-scene";
import { useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";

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
  onPlanet: (key: string) => void;
  onShip: (ship: FleetShip) => void;
}) {
  const gt = useGT(),
    web = useRef<WebView<object>>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const plan = solarChart(planets, focus, (name) => gt`Zoom into ${{ name }}`);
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
  ] as const;
  return (
    <View className="gap-2">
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
    </View>
  );
}
