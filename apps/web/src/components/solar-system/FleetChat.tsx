import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  fleetNeighbors,
  fleetRoster,
  type FleetShip,
  type SolarPlanet,
} from "@t3tools/client-runtime/solar-system";
import { useGT, useMessages } from "gt-react";
import { ChevronLeftIcon, ChevronRightIcon, ListIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { useEnvironmentIdentities } from "~/state/environments";
import { EmbeddedThreadPane } from "../chat/EmbeddedThreadPane";
import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { FleetRoster } from "./FleetRoster";

export function FleetChat({
  selected,
  planets,
  onSelect,
  onClose,
}: {
  selected: FleetShip;
  planets: readonly SolarPlanet[];
  onSelect: (ship: FleetShip) => void;
  onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const environments = useEnvironmentIdentities();
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState("");
  const key = scopedThreadKey(selected.ref);
  const sections = fleetRoster(planets);
  const matches = query.trim() ? fleetRoster(planets, query) : sections;
  const { current = selected, previous, next } = fleetNeighbors(sections, selected.ref);
  const environment = environments.find((env) => env.environmentId === current.ref.environmentId);
  const choose = (ship: FleetShip) => {
    onSelect(ship);
    setChoosing(false);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        className="h-[min(88dvh,56rem)] max-w-[76rem] max-sm:h-[calc(100dvh-3rem)]"
        showCloseButton={false}
      >
        <div className="flex h-full min-h-0 overflow-hidden rounded-[inherit] bg-background">
          <aside
            aria-label={gt`Switch session`}
            className={cn(
              "w-full shrink-0 flex-col gap-3 border-e bg-muted/25 px-3 py-3 lg:flex lg:w-64",
              choosing ? "flex" : "hidden",
            )}
          >
            <div className="lg:hidden">
              <Button variant="ghost" size="sm" onClick={() => setChoosing(false)}>
                <ChevronLeftIcon />
                {gt`Back to chat`}
              </Button>
            </div>
            <Input
              type="search"
              aria-label={gt`Find a session`}
              placeholder={gt`Find a session`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="min-h-0 overflow-y-auto">
              {matches.every((section) => !section.ships.length) ? (
                <p className="px-1 text-xs text-muted-foreground">{gt`No matching sessions.`}</p>
              ) : (
                <FleetRoster sections={matches} selectedKey={key} onSelect={choose} compact />
              )}
            </div>
          </aside>
          <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", choosing && "max-lg:hidden")}>
            <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <DialogTitle>
                  <span className="block truncate">{current.title}</span>
                </DialogTitle>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    current.projectName,
                    ...(environments.length > 1
                      ? [environment?.label ?? current.ref.environmentId]
                      : []),
                    m(current.activityLabel),
                  ].join(" · ")}
                </p>
              </div>
              <div className="lg:hidden">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={gt`Switch session`}
                  title={gt`Switch session`}
                  onClick={() => setChoosing(true)}
                >
                  <ListIcon />
                </Button>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                title={gt`Previous session`}
                aria-label={gt`Previous session`}
                disabled={!previous}
                onClick={() => previous && onSelect(previous)}
              >
                <ChevronLeftIcon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                title={gt`Next session`}
                aria-label={gt`Next session`}
                disabled={!next}
                onClick={() => next && onSelect(next)}
              >
                <ChevronRightIcon />
              </Button>
              <DialogClose
                aria-label={gt`Close chat`}
                render={<Button size="icon-sm" variant="ghost" />}
              >
                <XIcon />
              </DialogClose>
            </header>
            <EmbeddedThreadPane key={key} threadRef={current.ref} />
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
