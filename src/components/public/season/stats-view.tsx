import { listCompetitions } from "@/server/public/competitions";
import { RememberFilters } from "@/components/ui/remember-filters";
import { FloatingBackToTop } from "@/components/ui/back-to-top";
import { listTeams } from "@/server/public/teams";
import {
  getLeaderboard,
  parseMetric,
  seasonHasPlayerStats,
  METRIC_LABEL,
  type LeaderboardRow,
} from "@/server/public/stats";
import { TeamCrest } from "@/components/public/team-crest";
import { EmptyState } from "@/components/public/empty-state";
import { StatsFilters } from "@/components/public/season/stats-filters";
import { goalsPerMatch } from "@/server/public/leaderboard-facts";
import { ResponsiveTable, type Column } from "@/components/ui/responsive-table";
import { matchesText } from "@/lib/filter";
import { SearchNoMatches } from "@/components/ui/no-matches";
import { MvpRace } from "@/components/public/season/mvp-race";

/** Leaderboards for one season — live or archived. */
export async function StatsView({
  seasonId,
  memoryId,
  params,
}: {
  seasonId: string;
  /** Where this leaderboard's filters are remembered: one per season's page. */
  memoryId: string;
  params: { competition?: string; metric?: string; team?: string; q?: string };
}) {
  const metric = parseMetric(params.metric);
  const competitionId =
    params.competition && params.competition !== "all" ? params.competition : null;
  const teamId = params.team && params.team !== "all" ? params.team : null;

  const [competitions, teams, all, hasPlayerStats] = await Promise.all([
    listCompetitions(seasonId),
    listTeams(),
    getLeaderboard({ seasonId, competitionId, teamId, metric }),
    seasonHasPlayerStats(seasonId),
  ]);

  // The club as well: "who is scoring for Real Madrid" is the same question
  // asked from the other end.
  const q = (params.q ?? "").trim();
  const rows = all.filter((row) => matchesText([row.playerName, row.teamName], q));

  /*
    The metric being ranked is its own column, so G and A appear only when they
    are not that metric: a Goals column beside a "Goals" leaderboard said the
    same number twice.
  */
  const rank = new Map(rows.map((row, i) => [row.playerId, i + 1]));
  const columns: Column<LeaderboardRow>[] = [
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
          {/* The crest is on the row at every width; the club's name joins it
              under the player from the point the Club column drops out. */}
          <TeamCrest name={row.teamName} logoUrl={row.teamLogo} size={28} className="shrink-0" />
          <span className="flex min-w-0 flex-col">
            <span className="font-medium whitespace-normal text-fg">{row.playerName}</span>
            <span className="text-small whitespace-normal text-fg-muted @md:hidden">{row.teamName}</span>
          </span>
        </span>
      ),
    },
    {
      key: "club",
      header: "Club",
      priority: 2,
      align: "left",
      cell: (row) => (
        <span className="text-fg-muted">{row.teamName}</span>
      ),
    },
    {
      key: "metric",
      header: METRIC_LABEL[metric],
      priority: 1,
      align: "center",
      cell: (row) => <span className="font-semibold text-fg">{row[metric]}</span>,
    },
    ...(metric !== "goals"
      ? [{ key: "goals", header: "G", srHeader: "Goals", priority: 1, align: "center", cell: (row: LeaderboardRow) => row.goals } satisfies Column<LeaderboardRow>]
      : []),
    ...(metric !== "assists"
      ? [{ key: "assists", header: "A", srHeader: "Assists", priority: 2, align: "center", cell: (row: LeaderboardRow) => row.assists } satisfies Column<LeaderboardRow>]
      : []),
    {
      key: "gpm",
      header: (
        <abbr title="Goals per club match">
          G/M
        </abbr>
      ),
      srHeader: "Goals per club match",
      priority: 2,
      align: "center",
      cell: (row) => {
        const value = goalsPerMatch(row);
        return value === null ? <span className="text-fg-subtle">—</span> : value.toFixed(2);
      },
    },
    {
      key: "motm",
      header: "MOTM",
      srHeader: "Man of the match awards",
      priority: 3,
      align: "center",
      cell: (row) => row.motm,
    },
  ];

  return (
    <>
      <StatsFilters
        competitions={competitions.map((c) => ({
          value: c.id,
          label: `${c.code} — ${c.name}`,
        }))}
        teams={teams.map((t) => ({ value: t.id, label: t.name }))}
      />

      {/* Hidden while remembered filters are being put back (RememberFilters). */}
      <div data-filter-results="" className="flex flex-col gap-4">
        <RememberFilters id={memoryId} keys={["competition", "team", "metric"]} />
        {rows.length === 0 && q && all.length > 0 ? (
          <SearchNoMatches query={q} noun="players" filtered={Boolean(competitionId || teamId)} />
        ) : rows.length === 0 ? (
          <EmptyState>
            {hasPlayerStats
                ? `No ${METRIC_LABEL[metric].toLowerCase()} recorded yet.`
                : /*
                    An older season, run before goals and assists were kept per
                    match. "No goals recorded yet" would say the season had none
                    in it, which is a lie about a season that was played.
                  */
                  "Goals and assists were not recorded for this season, so there is no leaderboard for it. The results and the final tables are complete."}
          </EmptyState>
        ) : (
          <ResponsiveTable
            caption={`Player leaderboard: ${METRIC_LABEL[metric].toLowerCase()}`}
            rows={rows}
            rowKey={(row) => row.playerId}
            rowHref={(row) => `/players/${row.playerId}`}
            rowLabel={(row) => `${row.playerName}, ${row.teamName}`}
            columns={columns}
          />
        )}
      </div>
      <MvpRace seasonId={seasonId} />
      <FloatingBackToTop />
    </>
  );
}
