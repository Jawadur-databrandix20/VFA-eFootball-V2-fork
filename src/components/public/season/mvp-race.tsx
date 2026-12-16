import { getSeasonPoints, type AwardPlayer } from "@/server/public/player-points";
import { AwardPlayerCard } from "@/components/public/award-player";
import { TeamCrest } from "@/components/public/team-crest";
import { ResponsiveTable, type Column } from "@/components/ui/responsive-table";
import { POINTS_RULE, TIE_BREAK_RULE } from "@/lib/player-points";

/**
 * The MVP of the Season: the race while the season runs, the winner once it is
 * closed. The same points as Player of the Week, over the whole season.
 * Nothing for a season with no goals or assists recorded.
 */
export async function MvpRace({ seasonId }: { seasonId: string }) {
  const { mvp } = await getSeasonPoints(seasonId);
  if (!mvp || mvp.top.length === 0) return null;

  const rank = new Map(mvp.top.map((row, i) => [row.playerId, i + 1]));
  const columns: Column<AwardPlayer>[] = [
    {
      key: "rank",
      header: "#",
      srHeader: "Position",
      priority: 1,
      align: "center",
      width: "2.5rem",
      cell: (row) => <span className="text-rank text-fg-muted">{rank.get(row.playerId)}</span>,
    },
    {
      key: "player",
      header: "Player",
      priority: 1,
      align: "left",
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-2">
          <TeamCrest name={row.teamName ?? ""} logoUrl={row.teamLogo} size={28} className="shrink-0" />
          <span className="flex min-w-0 flex-col">
            <span className="font-medium whitespace-normal text-fg">{row.playerName}</span>
            <span className="text-small whitespace-normal text-fg-muted">{row.teamName}</span>
          </span>
        </span>
      ),
    },
    {
      key: "points",
      header: "Pts",
      srHeader: "Points",
      priority: 1,
      align: "center",
      cell: (row) => <span className="font-semibold text-fg">{row.points}</span>,
    },
    { key: "goals", header: "G", srHeader: "Goals", priority: 1, align: "center", cell: (row) => row.goals },
    { key: "assists", header: "A", srHeader: "Assists", priority: 1, align: "center", cell: (row) => row.assists },
    {
      key: "motm",
      header: "MOTM",
      srHeader: "Man of the match awards",
      priority: 2,
      align: "center",
      cell: (row) => row.motm,
    },
    {
      key: "matches",
      header: <abbr title="Club matches">CM</abbr>,
      srHeader: "Club matches",
      priority: 3,
      align: "center",
      cell: (row) => row.clubMatches ?? "—",
    },
  ];

  const title = mvp.final ? "MVP of the Season" : "MVP race";
  return (
    <section id="mvp" className="flex scroll-mt-24 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-subtitle font-display text-fg">{title}</h2>
        <p className="text-small text-fg-subtle">
          {POINTS_RULE}{mvp.final ? "" : " Final when the season ends."}
        </p>
      </div>
      {/* The table already shows who leads; the card is for a decided MVP. */}
      {(mvp.final || mvp.source === "admin") && (mvp.winner || mvp.tied.length > 0) ? (
        <AwardPlayerCard outcome={mvp} label={mvp.final ? "MVP of the Season" : "MVP of the Season (chosen by the admins)"} />
      ) : null}
      <ResponsiveTable
        caption={title}
        rows={mvp.top}
        rowKey={(row) => row.playerId}
        rowHref={(row) => `/players/${row.playerId}`}
        rowLabel={(row) => `${row.playerName}${row.teamName ? `, ${row.teamName}` : ""}`}
        columns={columns}
      />
      <p className="text-small text-fg-subtle">{TIE_BREAK_RULE}</p>
    </section>
  );
}
