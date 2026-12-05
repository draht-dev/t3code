export const SHIP_COLOR = {
  working: "#65dfc4",
  waiting: "#ffc47c",
  docked: "#a5caf3",
  failed: "#ff677e",
  offline: "#8596a6",
} as const;
export type ShipStatus = keyof typeof SHIP_COLOR;

export function fleetSection(status: ShipStatus) {
  if (status === "working") return "active";
  if (status === "waiting" || status === "failed") return "attention";
  return "other";
}
