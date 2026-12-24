import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "@react-navigation/native";
import { buildSolarSystem } from "@t3tools/client-runtime/solar-system";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { environmentProjects } from "../../state/projects";
import { environmentThreadShells } from "../../state/threads";
import { mobilePreferencesAtom } from "../../state/preferences";
import { shellCachesReadAtom } from "../../state/shell";
import { useAtomValueWhileVisible } from "../home/home-route-visibility";
import { useThreadListNow } from "../threads/use-thread-list-now";

export function useFleet() {
  const visible = useIsFocused();
  const projects = useAtomValueWhileVisible(environmentProjects.projectsAtom, visible);
  const threads = useAtomValueWhileVisible(environmentThreadShells.quietThreadShellsAtom, visible);
  const saved = useAtomValue(mobilePreferencesAtom);
  const ready = useAtomValue(shellCachesReadAtom) && AsyncResult.isSuccess(saved);
  const groups = AsyncResult.isSuccess(saved) ? (saved.value.solarPlanetGroups ?? []) : [];
  const now = useThreadListNow(threads);
  return { planets: buildSolarSystem(projects, threads, groups, now), ready };
}
