import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  ORBIT_FILTERS,
  orbitScopeCounts,
  solarChart,
  type OrbitFilter,
} from "@t3tools/client-runtime/solar-chart";
import type { SolarViewer } from "@t3tools/client-runtime/solar-viewer";
import type { FleetShip, SolarPlanet } from "@t3tools/client-runtime/solar-system";
import { useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  OrbitIcon,
  FocusIcon,
  MaximizeIcon,
  MinimizeIcon,
  MinusIcon,
  PlusIcon,
  RotateCwIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { OrbitDirectory } from "./OrbitDirectory";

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
  const m = useMessages();
  const [filter, setFilter] = useState<OrbitFilter>("sessions");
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
  const plan = solarChart(sector, focus, (name) => gt`Zoom into ${{ name }}`, {
    filter,
    resolve: m,
  });
  const counts = orbitScopeCounts(plan);
  const openShip = (ship: FleetShip) => {
    if (document.fullscreenElement === stage.current && stage.current) {
      void document
        .exitFullscreen()
        .catch(() => undefined)
        .then(() => onShip(ship));
    } else onShip(ship);
  };
  const sync = useEffectEvent(() => viewer.current?.update(plan));
  const select = useEffectEvent((key: string) => {
    const ship = focus?.ships.find((s) => scopedThreadKey(s.ref) === key);
    if (ship) {
      openShip(ship);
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
    { label: gt`Zoom out`, icon: MinusIcon, action: "out" },
    { label: gt`Zoom in`, icon: PlusIcon, action: "in" },
    { label: gt`Reset view`, icon: FocusIcon, action: "reset" },
  ] as const;
  const projects = focus?.projects
    .slice(0, 3)
    .map(({ project }) => project.title)
    .join(" · ");
  return (
    <section
      ref={stage}
      data-solar-stage
      aria-label={gt`Orbital chart`}
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-white/10 bg-orbit-deep text-white shadow-sm",
        full && "h-full rounded-none",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 @lg:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {focus ? (
            <Button
              variant="overlay"
              size="icon-sm"
              aria-label={gt`System overview`}
              title={gt`System overview`}
              onClick={() => onFocus(null)}
            >
              <ArrowLeftIcon />
            </Button>
          ) : (
            <OrbitIcon aria-hidden className="size-4 text-orbit-signal" />
          )}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">{focus?.name ?? gt`System overview`}</h3>
            {focus && focus.group && (
              <div className="max-w-64 truncate text-xs text-orbit-signal/70">
                {projects}
                {focus.projects.length > 3 && ` +${focus.projects.length - 3}`}
              </div>
            )}
          </div>
        </div>
        <div
          role="group"
          aria-label={gt`Filter sessions`}
          className="flex max-w-full flex-wrap gap-1"
        >
          {ORBIT_FILTERS.map(({ key, label }) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === filter}
              onClick={() => setFilter(key)}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-xs text-white/65 outline-none hover:bg-white/7 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-orbit-signal aria-pressed:border-white/15 aria-pressed:bg-white/9 aria-pressed:text-white"
            >
              {key !== "sessions" && (
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    key === "attention" ? "bg-orbit-attention" : "bg-orbit-active",
                  )}
                />
              )}
              {m(label)}
              <span className="font-mono tabular-nums">{counts[key]}</span>
            </button>
          ))}
        </div>
      </header>
      <div
        className={cn(
          "grid min-h-0 @3xl:grid-cols-[minmax(0,1fr)_14.5rem]",
          full && "flex-1 grid-rows-[minmax(0,1fr)_minmax(0,30%)] @3xl:grid-rows-1",
        )}
      >
        <div
          className={cn(
            "relative min-h-0 min-w-0",
            full ? "h-full" : "h-72 @lg:h-[clamp(23rem,54vh,38rem)]",
          )}
        >
          {unavailable ? (
            <p
              role="status"
              className="grid h-full place-items-center px-4 text-center text-sm text-orbit-signal"
            >{gt`3D is unavailable on this browser`}</p>
          ) : (
            <div ref={host} className="h-full w-full" />
          )}
        </div>
        <div
          className={cn(
            "grid min-h-0 max-h-72",
            !full && "@3xl:max-h-[clamp(23rem,54vh,38rem)]",
            full && "@3xl:max-h-none",
          )}
        >
          <OrbitDirectory
            key={focus?.key ?? ""}
            plan={plan}
            focus={focus}
            filter={filter}
            onFocus={onFocus}
            onShip={openShip}
          />
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
        <span className="text-xs text-white/60">{gt`Drag to orbit · Pinch or scroll to zoom`}</span>
        <div className="flex items-center gap-1">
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
          {fullscreen !== "none" && (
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
          )}
        </div>
      </footer>
    </section>
  );
}
