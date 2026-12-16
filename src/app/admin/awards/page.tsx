import { requireAdmin, can } from "@/server/auth";
import { authedClient } from "@/server/db";
import { getCurrentSeason } from "@/server/public/seasons";
import { getSeasonPoints, type AwardOutcome, type AwardPlayer } from "@/server/public/player-points";
import { pointsBreakdown, POINTS_RULE, TIE_BREAK_LABEL, TIE_BREAK_RULE } from "@/lib/player-points";
import { NoAccess } from "@/components/admin/no-access";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { AwardForm } from "./award-forms";
import { AwardFilters } from "./award-filters";

export const metadata = { title: "Awards" };

/** A player who might deserve it, and the reason they are on the list. */
type Candidate = { id: string; name: string; team: string; why: string };

/**
 * Player of the week, MVP of the season and player of the tournament.
 *
 * Its own page rather than a corner of the Gameweeks one: that page belongs to
 * `gameweeks.manage`, and these awards belong to whoever enters results, which
 * is a different person on a different day.
 *
 * Player of the week and the MVP are worked out from the points (3 a goal, 2
 * an assist, 2 a man of the match; src/lib/player-points.ts) and need nothing
 * from anyone. An admin can override either at any time; clearing the
 * override goes back to the automatic pick. Player of the tournament is still
 * picked by hand: the lists beside it are evidence, not a verdict.
 */
export default async function AdminAwardsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state } = await searchParams;
  const actor = await requireAdmin();
  if (!can(actor, "results.enter"))
    return <NoAccess capability="results.enter" />;

  const season = await getCurrentSeason();
  const supabase = await authedClient();

  if (!season) {
    return (
      <p className="rounded-xl bg-bg-elev p-8 text-center text-fg-muted shadow-e1">
        No season is running yet.
      </p>
    );
  }

  const [
    points,
    { data: competitions },
    { data: matches },
    { data: stats },
    { data: awards },
    { data: players },
  ] = await Promise.all([
    getSeasonPoints(season.id),
    supabase
      .from("competitions")
      .select("id, code, name, slug")
      .eq("season_id", season.id)
      .order("code"),
    supabase
      .from("matches")
      .select(
        "id, gameweek_id, competition_id, status, motm_player_id, competitions!inner(season_id)",
      )
      .eq("competitions.season_id", season.id)
      .eq("status", "played"),
    supabase
      .from("player_match_stats")
      .select(
        "player_id, match_id, competition_id, goals, assists, players(name, teams(name)), competitions!inner(season_id)",
      )
      .eq("competitions.season_id", season.id),
    supabase
      .from("player_awards")
      .select("gameweek_id, competition_id, season_id, player_id, subject_name, note"),
    supabase
      .from("players")
      .select("id, name, teams(name)")
      .eq("status", "active")
      .order("name"),
  ]);

  const everyone = (players ?? []).map((player) => ({
    id: player.id,
    name: player.name,
    team: player.teams?.name ?? "No club",
  }));

  const awardFor = (key: "gameweek_id" | "competition_id" | "season_id", id: string) =>
    (awards ?? []).find((award) => award[key] === id) ?? null;

  /** Man of the match awards per competition. */
  const motmByCompetition = new Map<string, Set<string>>();
  for (const match of matches ?? []) {
    if (!match.motm_player_id) continue;
    const set = motmByCompetition.get(match.competition_id) ?? new Set();
    set.add(match.motm_player_id);
    motmByCompetition.set(match.competition_id, set);
  }

  /** Goals and assists, totalled per competition. */
  type Tally = { name: string; team: string; goals: number; assists: number };
  const perCompetition = new Map<string, Map<string, Tally>>();
  for (const stat of stats ?? []) {
    const bucket = perCompetition.get(stat.competition_id) ?? new Map<string, Tally>();
    const current = bucket.get(stat.player_id) ?? {
      name: stat.players?.name ?? "Unknown",
      team: stat.players?.teams?.name ?? "—",
      goals: 0,
      assists: 0,
    };
    current.goals += stat.goals;
    current.assists += stat.assists;
    bucket.set(stat.player_id, current);
    perCompetition.set(stat.competition_id, bucket);
  }

  /**
   * The five who did most, plus anyone who was man of the match.
   *
   * Ordered by goals then assists, which is the ordering the seed script uses
   * and the one anybody would reach for — but it is a list to read, not a
   * ranking to obey.
   */
  const candidatesFrom = (
    tallies: Map<string, Tally> | undefined,
    motm: Set<string> | undefined,
  ): Candidate[] => {
    const rows = [...(tallies?.entries() ?? [])]
      .sort(([, a], [, b]) => b.goals - a.goals || b.assists - a.assists)
      .slice(0, 5)
      .map(([id, tally]) => ({
        id,
        name: tally.name,
        team: tally.team,
        why: [
          tally.goals > 0 ? `${tally.goals}G` : null,
          tally.assists > 0 ? `${tally.assists}A` : null,
          motm?.has(id) ? "MOTM" : null,
        ]
          .filter(Boolean)
          .join(" · "),
      }));

    const seen = new Set(rows.map((row) => row.id));
    for (const id of motm ?? []) {
      if (seen.has(id)) continue;
      const player = everyone.find((one) => one.id === id);
      if (player) rows.push({ ...player, why: "MOTM" });
    }
    return rows;
  };

  /** The top of the points, as buttons that fill the override picker. */
  const pointsCandidates = (top: AwardPlayer[]): Candidate[] =>
    top.map((player) => ({
      id: player.playerId,
      name: player.playerName,
      team: player.teamName ?? "—",
      why: [`${player.points} pts`, pointsBreakdown(player)].filter(Boolean).join(" · "),
    }));

  /*
    Only Gameweeks with a played match (or a pick), newest first, and then
    whichever half the filter asked for: the weeks still without a winner (the
    top level on everything, waiting for an admin) or the ones with one.
  */
  const playedWeeks = [...points.weeks].reverse();
  const awaiting = playedWeeks.filter((week) => !week.winner);
  const weeks =
    state === "awaiting"
      ? awaiting
      : state === "chosen"
        ? playedWeeks.filter((week) => Boolean(week.winner))
        : playedWeeks;
  const seasonPick = awardFor("season_id", season.id);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Awards"
        description={
          <>
            {season.name} — player of the week and the MVP of the season are
            worked out from the results: {POINTS_RULE} The automatic pick
            stands unless you choose someone else; set the winner back to
            “Automatic” to undo your choice. Player of the tournament is yours
            to pick.
            {awaiting.length > 0
              ? ` ${awaiting.length} of ${playedWeeks.length} Gameweeks are level at the top and need your decision.`
              : ""}
          </>
        }
      />

      <section className="flex flex-col gap-3">
        <h2 className="text-subtitle font-display text-fg">MVP of the season</h2>
        <p className="text-small text-fg-subtle">
          The same points over the whole season; final when the season is closed. {TIE_BREAK_RULE}
        </p>
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {season.name}
              {points.mvp?.final ? <Badge>final</Badge> : <Badge variant="outline">race</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <AutoLine outcome={points.mvp} picked={Boolean(seasonPick)} />
            <AwardForm
              kind="player_of_the_season"
              parentId={season.id}
              players={everyone}
              candidates={pointsCandidates(points.mvp?.top.slice(0, 5) ?? [])}
              current={seasonPick?.player_id ?? null}
              currentName={seasonPick?.subject_name ?? null}
              note={seasonPick?.note ?? null}
            />
          </CardContent>
        </Card>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-subtitle font-display text-fg">
          Player of the tournament
        </h2>
        <p className="text-small text-fg-subtle">
          One per competition, for when it finishes. It appears on the honours
          board beside the champions.
        </p>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {(competitions ?? []).map((competition) => {
            const award = awardFor("competition_id", competition.id);
            return (
              <Card key={competition.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{competition.code}</Badge>
                    {competition.name}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <AwardForm
                    kind="player_of_the_tournament"
                    parentId={competition.id}
                    players={everyone}
                    candidates={candidatesFrom(
                      perCompetition.get(competition.id),
                      motmByCompetition.get(competition.id),
                    )}
                    current={award?.player_id ?? null}
                    currentName={award?.subject_name ?? null}
                    note={award?.note ?? null}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-subtitle font-display text-fg">
          Player of the week
        </h2>
        <p className="text-small text-fg-subtle">
          Only Gameweeks with a played match in them. Newest first. A week is
          final once the next one is made current.
        </p>
        <AwardFilters />
        {weeks.length === 0 ? (
          <p className="rounded-xl bg-bg-elev p-6 text-body text-fg-muted shadow-e1">
            {playedWeeks.length === 0
              ? "No Gameweek has a played match yet."
              : state === "awaiting"
                ? "Every played Gameweek has a player of the week."
                : "No Gameweek has one yet."}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {weeks.map((week) => {
              const award = awardFor("gameweek_id", week.gameweekId);
              return (
                // Marked so the filter check can count these without also
                // counting the other cards on the page, which it does not filter.
                <Card key={week.gameweekId} data-award="week">
                  <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      {week.name
                        ? `Gameweek ${week.number} — ${week.name}`
                        : `Gameweek ${week.number}`}
                      {week.isCurrent ? <Badge>current</Badge> : null}
                      {week.final ? <Badge variant="outline">final</Badge> : null}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <AutoLine outcome={week} picked={Boolean(award)} />
                    <AwardForm
                      kind="player_of_the_week"
                      parentId={week.gameweekId}
                      players={everyone}
                      candidates={pointsCandidates(week.top)}
                      current={award?.player_id ?? null}
                      currentName={award?.subject_name ?? null}
                      note={award?.note ?? null}
                    />
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * What the points say, beside the override: the automatic winner and how the
 * tie was settled, or the players level on everything, or that an admin's
 * pick is standing in for it.
 */
function AutoLine({ outcome, picked }: { outcome: AwardOutcome | null; picked: boolean }) {
  if (!outcome) {
    return <p className="text-small text-fg-subtle">No goals or assists recorded yet.</p>;
  }
  const auto = outcome.source === "admin" ? null : outcome;
  const leader = outcome.top[0];
  return (
    <p className="text-small text-fg-muted">
      {picked ? (
        <>
          <span className="font-medium text-fg">Overridden by an admin.</span>{" "}
          {leader
            ? `On points it would be ${leader.playerName} (${leader.points} pts).`
            : null}
        </>
      ) : auto?.winner ? (
        <>
          Automatic: <span className="font-medium text-fg">{auto.winner.playerName}</span>
          {auto.winner.teamName ? ` · ${auto.winner.teamName}` : ""} · {auto.winner.points} pts
          {auto.tieBreak ? ` — level on points, ahead on ${TIE_BREAK_LABEL[auto.tieBreak]}` : ""}
          {outcome.final ? "." : " (so far)."}
        </>
      ) : auto && auto.tied.length > 0 ? (
        <>
          <span className="font-medium text-fg">Your decision:</span>{" "}
          {auto.tied.map((player) => player.playerName).join(", ")} are level on{" "}
          {auto.tied[0].points} points after every tie-break.
        </>
      ) : (
        "Nobody has any points here yet."
      )}
    </p>
  );
}
