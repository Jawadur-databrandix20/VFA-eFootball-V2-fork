import Link from "next/link";
import { Star } from "lucide-react";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { pointsBreakdown, TIE_BREAK_LABEL } from "@/lib/player-points";
import type { AwardOutcome, AwardPlayer } from "@/server/public/player-points";

/**
 * One Player of the Week or MVP, as a card: the face, the name, the club and
 * the points behind it. `label` says which award and for when ("Gameweek 4",
 * "Leading Gameweek 5 so far"); the card says nothing about how it was
 * decided beyond the tie-break that settled a tie and an admin's note.
 */
export function AwardPlayerCard({
  outcome,
  label,
}: {
  outcome: AwardOutcome;
  label: string;
}) {
  const player = outcome.winner;
  if (!player) return <TiedCard outcome={outcome} label={label} />;
  const breakdown = pointsBreakdown(player);
  const detail =
    outcome.source === "admin"
      ? outcome.note
      : outcome.tieBreak
        ? `Level on points; ahead on ${TIE_BREAK_LABEL[outcome.tieBreak]}.`
        : null;
  return (
    <Link
      href={`/players/${player.playerId}`}
      className="flex items-center gap-3 rounded-xl bg-bg-elev p-4 shadow-e1 transition-colors hover:bg-bg-hover"
    >
      <PlayerAvatar name={player.playerName} photoUrl={player.photoUrl} size={56} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-small text-fg-subtle">
          <Star className="size-4 shrink-0 text-warning" aria-hidden="true" />
          {label}
        </span>
        <span className="truncate text-subtitle font-display text-fg">{player.playerName}</span>
        <span className="text-small text-fg-muted">
          {[player.teamName, breakdown].filter(Boolean).join(" · ")}
        </span>
        {detail ? <span className="text-small text-fg-subtle">{detail}</span> : null}
      </span>
      {player.points !== null ? (
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-stat font-display text-fg">{player.points}</span>
          <span className="text-small text-fg-subtle">pts</span>
        </span>
      ) : null}
    </Link>
  );
}

/** Level on everything at the top, with no admin pick yet. */
function TiedCard({ outcome, label }: { outcome: AwardOutcome; label: string }) {
  if (outcome.tied.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-bg-elev p-4 shadow-e1">
      <span className="flex items-center gap-1.5 text-small text-fg-subtle">
        <Star className="size-4 shrink-0 text-warning" aria-hidden="true" />
        {label}
      </span>
      <span className="text-body text-fg">
        {outcome.tied.map((player: AwardPlayer, i) => (
          <span key={player.playerId}>
            {i > 0 ? (i === outcome.tied.length - 1 ? " and " : ", ") : null}
            <Link href={`/players/${player.playerId}`} className="font-medium hover:underline">
              {player.playerName}
            </Link>
          </span>
        ))}
      </span>
      <span className="text-small text-fg-subtle">
        Level on {outcome.tied[0].points} points after every tie-break — the admins will decide.
      </span>
    </div>
  );
}
