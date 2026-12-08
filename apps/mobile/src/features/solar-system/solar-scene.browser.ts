import type { FlightPlan } from "@t3tools/client-runtime/solar-chart";
import { createSolarViewer, type SolarViewer } from "@t3tools/client-runtime/solar-viewer";

let viewer: SolarViewer | null = null;
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- This is the single-string native WebView bridge.
const post = (message: string) => window.ReactNativeWebView.postMessage(message);
export function start() {
  viewer?.dispose();
  const host = document.getElementById("viewport");
  if (!host) return;
  try {
    viewer = createSolarViewer(
      host,
      (key) => post(`pick:${key}`),
      () => post("unavailable"),
    );
    post("ready");
  } catch {
    post("unavailable");
  }
}
export function update(plan: FlightPlan) {
  viewer?.update(plan);
}
export function command(action: Parameters<SolarViewer["command"]>[0]) {
  viewer?.command(action);
}
