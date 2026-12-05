import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createRenderScheduler } from "../device/renderScheduler.ts";
import type { FlightPlan } from "../solarChart.ts";
import { bakeSky } from "./materials.ts";
import { createSurfaceAtlas } from "./atlas.ts";
import { createSector, distantStars, type Contact } from "./universe.ts";

type Command = "rotate" | "in" | "out";
export type SolarViewer = ReturnType<typeof createSolarViewer>;
const UP = new Vector3(0, 1, 0);
const css = `[data-flight-screen]{position:relative;overflow:hidden;isolation:isolate;background:#060b14}
[data-flight-screen] canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}[data-flight-screen] canvas:active{cursor:grabbing}
[data-flight-labels]{position:absolute;inset:0;pointer-events:none;overflow:hidden}
[data-flight-labels] :is(button,a){position:absolute;top:0;left:0;display:block;max-width:28%;padding:3px 6px;border:0;border-left:2px solid var(--signal);border-radius:1px;background:rgba(5,13,22,.80);color:#eaf3f7;font:500 11px/1.3 ui-monospace,Menlo,monospace;text-decoration:none;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;cursor:pointer;pointer-events:auto;translate:-50% 0}
[data-flight-labels] [hidden]{display:none!important}[data-flight-labels] :is(button,a):is(:hover,:focus-visible){outline:1px solid var(--signal);background:#102336;color:white}`;

export function createSolarViewer(
  host: HTMLElement,
  onPick: (key: string) => void,
  onUnavailable: () => void,
) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const style = document.createElement("style");
  style.textContent = css;
  const labels = document.createElement("div");
  labels.dataset.flightLabels = "";
  host.dataset.flightScreen = "";
  host.append(style, canvas, labels);
  const scene = new Scene(),
    camera = new PerspectiveCamera(38, 1, 0.012, 230);
  const atlas = createSurfaceAtlas(renderer);
  const sky = bakeSky(renderer),
    shell = new SphereGeometry(120, 50, 32),
    stars = distantStars();
  scene.environment = sky.probe?.texture ?? null;
  scene.environmentIntensity = 2.3;
  scene.add(
    new Mesh(shell, sky.material),
    stars.points,
    new HemisphereLight(0xc3deff, 0x596981, 1.18),
  );
  const keyLight = new DirectionalLight(0xffdfb5, 2.7),
    rimLight = new DirectionalLight(0x8bc4f3, 1.65);
  rimLight.position.set(1, 2, -3);
  scene.add(keyLight, rimLight);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.rotateSpeed = 0.67;
  controls.zoomSpeed = 0.72;
  const raycaster = new Raycaster(),
    ndc = new Vector2(),
    point = new Vector3(),
    ray = new Vector3(),
    toCenter = new Vector3();
  let sector: ReturnType<typeof createSector> | null = null,
    plan: FlightPlan | null = null,
    lastPlan = "";
  let markers: { contact: Contact; element: HTMLElement }[] = [];
  let width = 0,
    height = 0,
    ratio = 1,
    failed = false;
  let flight: {
    from: Vector3;
    fromTarget: Vector3;
    to: Vector3;
    target: Vector3;
    start: number;
  } | null = null;
  const focusBody = () => sector?.bodies.find((b) => b.key === plan?.focus);
  const setLimits = () => {
    const body = focusBody();
    controls.minDistance = body ? body.radius * 1.72 : 4;
    controls.maxDistance = body ? body.radius * 15 : 33;
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = body ? Math.PI - 0.06 : Math.PI * 0.67;
  };
  const frame = (animate: boolean) => {
    const body = focusBody();
    const fit = Math.max(1, 1.49 / (width / height || 1.49));
    const target = body
      ? body.center
          .clone()
          .addScaledVector(new Vector3().crossVectors(UP, body.eye).normalize(), 0.2 * body.radius)
      : new Vector3(0, -0.1, 0.36);
    const eye = body ? body.eye : new Vector3(0, 0.465, 0.885).normalize();
    const distance =
      (body ? body.radius * 4.75 : plan && plan.worlds.length > 4 ? 15.6 : 13.6) * fit;
    const to = target.clone().addScaledVector(eye, distance);
    if (animate && width && height && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      controls.minDistance = 0.01;
      controls.maxDistance = 80;
      flight = {
        from: camera.position.clone(),
        fromTarget: controls.target.clone(),
        to,
        target,
        start: performance.now(),
      };
    } else {
      flight = null;
      setLimits();
      controls.target.copy(target);
      camera.position.copy(to);
      controls.update();
    }
  };
  const unavailable = () => {
    if (!failed) {
      failed = true;
      host.removeAttribute("data-solar-ready");
      onUnavailable();
    }
  };
  const scheduler = createRenderScheduler(() => {
    if (failed || !width || !height || !sector || document.hidden) return;
    try {
      if (
        canvas.width !== Math.floor(width * ratio) ||
        canvas.height !== Math.floor(height * ratio)
      )
        renderer.setDrawingBufferSize(width, height, ratio);
      if (flight) {
        const t = Math.min(1, (performance.now() - flight.start) / 650),
          e = t * t * (3 - 2 * t);
        camera.position.lerpVectors(flight.from, flight.to, e);
        controls.target.lerpVectors(flight.fromTarget, flight.target, e);
        if (t === 1) {
          flight = null;
          setLimits();
        }
        controls.update();
      }
      renderer.render(scene, camera);
      for (const { contact, element } of markers) {
        point.copy(contact.position).project(camera);
        ray.subVectors(contact.position, camera.position);
        const distance = ray.length();
        ray.normalize();
        const hidden =
          point.z > 1 ||
          point.z < -1 ||
          Math.abs(point.x) > 1.01 ||
          Math.abs(point.y) > 1.01 ||
          sector.bodies.some((b) => {
            if (b.key === contact.key) return false;
            toCenter.subVectors(b.center, camera.position);
            const along = toCenter.dot(ray);
            return (
              along > 0 &&
              along < distance &&
              toCenter.lengthSq() - along * along < b.radius * b.radius
            );
          });
        element.hidden = hidden;
        if (hidden) continue;
        const lift = Math.min(
          85,
          (height * contact.radius) / (2 * distance * Math.tan((camera.fov * Math.PI) / 360)),
        );
        element.style.transform = `translate(${Math.round(((point.x + 1) * width) / 2)}px,${Math.round(((1 - point.y) * height) / 2 + lift + 4)}px)`;
      }
      if (!flight) host.dataset.solarReady = "true";
      else scheduler.invalidate();
    } catch {
      unavailable();
    }
  });
  const redraw = () => scheduler.invalidate();
  const stopFlight = () => {
    if (flight) {
      flight = null;
      setLimits();
    }
  };
  controls.addEventListener("start", stopFlight);
  controls.addEventListener("change", redraw);
  const resize = () => {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const was = width / height;
    width = w;
    height = h;
    ratio = Math.min(window.devicePixelRatio || 1, 1.65, 1600 / w, 1100 / h);
    stars.material.uniforms.ratio!.value = ratio;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (plan && (!Number.isFinite(was) || Math.abs(w / h - was) > 0.3)) frame(false);
    redraw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const materialize = (contact: Contact) => {
    const el = contact.href ? document.createElement("a") : document.createElement("button");
    if (el instanceof HTMLAnchorElement && contact.href) el.href = contact.href;
    else if (el instanceof HTMLButtonElement) el.type = "button";
    el.hidden = true;
    el.textContent = contact.text;
    el.title = contact.title;
    el.setAttribute("aria-label", contact.title);
    el.style.setProperty("--signal", contact.color);
    el.addEventListener("click", (event) => {
      if (
        contact.href &&
        event instanceof MouseEvent &&
        (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      )
        return;
      event.preventDefault();
      onPick(contact.key);
    });
    labels.append(el);
    return { contact, element: el };
  };
  let tap: { id: number; x: number; y: number } | null = null;
  const down = (e: PointerEvent) => {
    tap = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  };
  const move = (e: PointerEvent) => {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5) tap = null;
  };
  const cancel = () => {
    tap = null;
  };
  const up = (e: PointerEvent) => {
    if (!tap || tap.id !== e.pointerId || !sector) return;
    tap = null;
    const box = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - box.left) / width) * 2 - 1, 1 - ((e.clientY - box.top) / height) * 2);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(sector.contacts.map((c) => c.object));
    const object = hits[0]?.object;
    const found = markers.find(
      ({ contact, element }) =>
        !element.hidden && (contact.object === object || contact.object === object?.parent),
    );
    if (found) onPick(found.contact.key);
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("webglcontextlost", unavailable);
  document.addEventListener("visibilitychange", redraw);
  return {
    update(next: FlightPlan) {
      const serialized = JSON.stringify(next);
      if (failed || serialized === lastPlan) return;
      lastPlan = serialized;
      const previousCenter = focusBody()?.center;
      const first = plan === null,
        travel = !first && next.focus !== plan?.focus;
      plan = next;
      host.removeAttribute("data-solar-ready");
      const previous = sector;
      atlas.trim(next);
      sector = createSector(next, atlas);
      scene.add(sector.root);
      if (previous) {
        scene.remove(previous.root);
        previous.dispose();
      }
      labels.replaceChildren();
      markers = sector.contacts.map(materialize);
      const body = focusBody();
      if (body) keyLight.position.copy(body.center).negate().normalize().addScaledVector(UP, 0.38);
      else keyLight.position.set(-5, 5, 4);
      const relocated = previousCenter && body && !body.center.equals(previousCenter);
      if (first || travel || relocated) frame(!first);
      redraw();
    },
    command(cmd: Command) {
      stopFlight();
      const offset = camera.position.clone().sub(controls.target);
      if (cmd === "rotate") offset.applyAxisAngle(UP, Math.PI / 7);
      else
        offset.setLength(
          Math.min(
            controls.maxDistance,
            Math.max(controls.minDistance, offset.length() * (cmd === "in" ? 0.78 : 1 / 0.78)),
          ),
        );
      camera.position.copy(controls.target).add(offset);
      controls.update();
      redraw();
    },
    dispose() {
      scheduler.dispose();
      observer.disconnect();
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", unavailable);
      document.removeEventListener("visibilitychange", redraw);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      sector?.dispose();
      atlas.dispose();
      sky.probe?.dispose();
      sky.target.dispose();
      sky.material.dispose();
      shell.dispose();
      stars.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.replaceChildren();
      delete host.dataset.flightScreen;
      delete host.dataset.solarReady;
    },
  };
}
