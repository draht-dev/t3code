import { createFileRoute } from "@tanstack/react-router";
import { SolarSystemPage } from "../components/solar-system/SolarSystemPage";

export const Route = createFileRoute("/_chat/solar-system")({
  validateSearch: (raw): { planet?: string } =>
    typeof raw.planet === "string" ? { planet: raw.planet } : {},
  component: SolarSystemPage,
});
