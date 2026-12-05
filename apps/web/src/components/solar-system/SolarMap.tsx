import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { solarChart } from "@t3tools/client-runtime/solar-chart";
import type { SolarViewer } from "@t3tools/client-runtime/solar-viewer";
import type { FleetShip, SolarPlanet } from "@t3tools/client-runtime/solar-system";
import { useGT } from "gt-react";
import {
  ArrowLeftIcon,
  CrosshairIcon,
  MaximizeIcon,
  MinimizeIcon,
  MinusIcon,
  PlusIcon,
  RotateCwIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../ui/button";

const loadViewer = () => import("@t3tools/client-runtime/solar-viewer");

function subscribeFullScreen(notify: () => void) {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
}

export function SolarMap({
  sector,
  focus,
  onFocus,
  onShip,
}: {
  sector: readonly SolarPlanet[];
  focus: SolarPlanet | null;
  onFocus: (key: string | null) => void;
  onShip: (ship: FleetShip) => void;
}) {
  const gt = useGT();
  const stage = useRef<HTMLElement>(null);
  const fullscreen = useSyncExternalStore(
    subscribeFullScreen,
    () =>
      document.fullscreenElement?.hasAttribute("data-solar-stage")
        ? "active"
        : document.fullscreenEnabled
          ? "available"
          : "none",
    () => "none",
  );
  const full = fullscreen === "active";
  const host = useRef<HTMLDivElement>(null),
    viewer = useRef<SolarViewer | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const plan = solarChart(sector, focus, (name) => gt`Zoom into ${{ name }}`);
  const sync = useEffectEvent(() => viewer.current?.update(plan));
  const select = useEffectEvent((key: string) => {
    const ship = focus?.ships.find((s) => scopedThreadKey(s.ref) === key);
    if (ship) {
      if (document.fullscreenElement === stage.current && stage.current) {
        void document
          .exitFullscreen()
          .catch(() => undefined)
          .then(() => onShip(ship));
      } else onShip(ship);
      return;
    }
    const planet = sector.find((p) => p.key === key);
    if (planet) onFocus(planet.key);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one GPU context owns this viewport until the route unmounts or WebGL is lost
  useEffect(() => {
    const node = host.current;
    if (!node || unavailable) return;
    let closed = false;
    void loadViewer()
      .then(({ createSolarViewer }) => {
        if (closed) return;
        viewer.current = createSolarViewer(node, select, () => setUnavailable(true));
        sync();
      })
      .catch(() => {
        if (!closed) setUnavailable(true);
      });
    return () => {
      closed = true;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, [unavailable]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- update the external scene without resetting its orbit controls
  useEffect(() => {
    viewer.current?.update(plan);
  }, [plan]);
  const controls = [
    { label: gt`Rotate view`, icon: RotateCwIcon, action: "rotate" },
    { label: gt`Zoom in`, icon: PlusIcon, action: "in" },
    { label: gt`Zoom out`, icon: MinusIcon, action: "out" },
  ] as const;
  return (
    <section
      ref={stage}
      data-solar-stage
      className="relative isolate min-w-0 overflow-hidden rounded-lg border border-orbit-signal/15 bg-orbit-deep text-white/95"
      aria-label={gt`Orbital chart`}
    >
      <div
        ref={host}
        className={full ? "h-full w-full" : "aspect-[1.54] max-h-[28rem] w-full min-w-0"}
      />
      {unavailable ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-sm text-white/80">{gt`3D is unavailable on this browser`}</div>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-4 bg-linear-to-b from-black/60 to-transparent px-3 py-2.5 @lg:px-4">
        <span className="flex items-center gap-2 font-mono text-3xs tracking-widest text-orbit-signal/85 uppercase">
          <CrosshairIcon className="size-3.5 text-orbit-signal" />
          {focus ? gt`Planet orbit` : gt`System overview`}
          {full && focus ? (
            <Button
              className="pointer-events-auto"
              variant="overlay"
              size="compact"
              aria-label={gt`System overview`}
              onClick={() => onFocus(null)}
            >
              <ArrowLeftIcon />
              {focus.name}
            </Button>
          ) : null}
        </span>
        <div className="pointer-events-auto flex gap-1">
          {controls.map(({ label, icon: Icon, action }) => (
            <Button
              key={action}
              aria-label={label}
              title={label}
              variant="overlay"
              size="icon-sm"
              disabled={unavailable}
              onClick={() => viewer.current?.command(action)}
            >
              <Icon />
            </Button>
          ))}
          {fullscreen !== "none" ? (
            <Button
              size="icon-sm"
              variant="overlay"
              aria-label={full ? gt`Exit full screen` : gt`Open full screen`}
              title={full ? gt`Exit full screen` : gt`Open full screen`}
              onClick={() => {
                const operation = full
                  ? document.exitFullscreen()
                  : stage.current?.requestFullscreen();
                void operation?.catch(() => undefined);
              }}
            >
              {full ? <MinimizeIcon /> : <MaximizeIcon />}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-linear-to-t from-black/70 to-transparent px-4 py-3 text-xs text-white/85">
        <span>
          {focus
            ? gt`Each ship opens its agent thread.`
            : gt`Select a planet to inspect its fleet.`}
        </span>
        <span className="text-3xs text-orbit-signal/75">{gt`Drag to orbit · Pinch or scroll to zoom`}</span>
      </div>
    </section>
  );
}
