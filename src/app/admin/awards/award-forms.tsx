"use client";

import { useId, useState } from "react";
import { useToastAction } from "@/components/admin/use-toast-action";
import { savePlayerAward } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChipGroup } from "@/components/ui/toggle-chip";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * One award, with the round's, the season's or the tournament's evidence
 * beside it.
 *
 * The candidates are buttons rather than a pre-filled answer: pressing one
 * fills the picker, which still holds every player. For player of the week and
 * the MVP the picker is an override: "Automatic" (no row) lets the points
 * decide, and choosing it again undoes an override.
 */
export function AwardForm({
  kind,
  parentId,
  players,
  candidates,
  current,
  currentName,
  note,
}: {
  kind: "player_of_the_week" | "player_of_the_tournament" | "player_of_the_season";
  parentId: string;
  players: { id: string; name: string; team: string }[];
  candidates: { id: string; name: string; team: string; why: string }[];
  current: string | null;
  currentName: string | null;
  note: string | null;
}) {
  const uid = useId();
  const NONE = "__none__";
  const [playerId, setPlayerId] = useState(current ?? NONE);
  const [action, pending] = useToastAction(savePlayerAward, "Award saved.");
  // Worked out from the points unless an admin overrides it.
  const automatic = kind !== "player_of_the_tournament";

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="parent_id" value={parentId} />
      <input type="hidden" name="player_id" value={playerId === NONE ? "" : playerId} />

      {candidates.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span aria-hidden className="text-small text-fg-subtle">
            {automatic ? "Top on points" : "Who did most"}
          </span>
          <ChipGroup
            label={automatic ? "Top on points" : "Who did most"}
            value={candidates.some((c) => c.id === playerId) ? playerId : null}
            onChange={(id) => setPlayerId(id ?? NONE)}
            options={candidates.map((candidate) => ({
              value: candidate.id,
              label: (
                <>
                  {candidate.name}
                  {candidate.why ? (
                    <span className="ml-1.5 text-fg-subtle">{candidate.why}</span>
                  ) : null}
                </>
              ),
            }))}
          />
        </div>
      ) : (
        <span className="text-small text-fg-subtle">
          No goals or assists recorded here yet — pick anyone.
        </span>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${uid}-winner`} className="text-small">
            {automatic ? "Winner (override)" : "Winner"}
          </Label>
          <Select value={playerId} onValueChange={setPlayerId}>
            <SelectTrigger id={`${uid}-winner`} className="w-full sm:w-64">
              <SelectValue placeholder="Select player…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{automatic ? "Automatic (on points)" : "Nobody"}</SelectItem>
              {players.map((player) => (
                <SelectItem key={player.id} value={player.id}>
                  {player.name} · {player.team}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Label htmlFor={`${uid}-note`} className="text-small">Note (optional)</Label>
          <Input
            id={`${uid}-note`}
            name="note"
            defaultValue={note ?? ""}
            placeholder="Three goals and an assist"
            maxLength={140}
          />
        </div>

        <Button type="submit" disabled={pending}>
          Save
        </Button>
      </div>

      {currentName ? (
        <span className="text-small text-fg-subtle">
          {automatic
            ? `Overridden: ${currentName}. Choose “Automatic” and save to go back to the points.`
            : `Currently ${currentName}.`}
        </span>
      ) : null}
    </form>
  );
}
