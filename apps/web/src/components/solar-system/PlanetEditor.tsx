import type { PlanetGroup, SolarPlanet } from "@t3tools/client-runtime/solar-system";
import { useGT } from "gt-react";
import { useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useEnvironmentIdentities } from "~/state/environments";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

export function PlanetEditor({
  planet,
  planets,
  onClose,
  onSave,
}: {
  planet: SolarPlanet | null;
  planets: readonly SolarPlanet[];
  onClose: () => void;
  onSave: (group: PlanetGroup) => void;
}) {
  const gt = useGT();
  const environments = useEnvironmentIdentities();
  const [name, setName] = useState(planet?.name ?? "");
  // Keep memberships from environments that aren't currently in the chart.
  const [keys, setKeys] = useState(
    () => new Set(planet?.group?.projectKeys ?? planet?.projects.map((p) => p.key)),
  );
  const valid = name.trim().length > 0 && keys.size > 0;
  const save = () => {
    if (valid)
      onSave({ id: planet?.group?.id ?? randomUUID(), name: name.trim(), projectKeys: [...keys] });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{planet ? gt`Edit planet` : gt`Group projects`}</DialogTitle>
          <DialogDescription>{gt`Selected projects share a planet on this device. Their files and threads stay where they are.`}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-2">
            <Label htmlFor="solar-planet-name">{gt`Planet name`}</Label>
            <Input
              id="solar-planet-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) save();
              }}
            />
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{gt`Projects`}</legend>
            {planets.flatMap((source) =>
              source.projects.map(({ key, project }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted"
                >
                  <Checkbox
                    checked={keys.has(key)}
                    onCheckedChange={(checked) =>
                      setKeys((current) => {
                        const next = new Set(current);
                        if (checked) next.add(key);
                        else next.delete(key);
                        return next;
                      })
                    }
                  />
                  <span className="flex min-w-0 flex-col text-sm">
                    <span className="truncate font-medium">{project.title}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {environments.find((env) => env.environmentId === project.environmentId)
                        ?.label ?? project.environmentId}{" "}
                      · {project.workspaceRoot}
                      {source.group ? ` · ${source.name}` : ""}
                    </span>
                  </span>
                </label>
              )),
            )}
          </fieldset>
        </DialogPanel>
        <DialogFooter>
          {planet?.group ? (
            <Button
              variant="ghost"
              className="sm:mr-auto"
              onClick={() => {
                if (planet.group) onSave({ ...planet.group, projectKeys: [] });
              }}
            >{gt`Ungroup projects`}</Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>{gt`Cancel`}</Button>
          <Button disabled={!valid} onClick={save}>{gt`Save`}</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
