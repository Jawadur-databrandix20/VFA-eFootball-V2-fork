import Link from "next/link";
import { FloatingBackToTop } from "@/components/ui/back-to-top";
import { PageContainer } from "@/components/ui/page-container";
import { Star } from "lucide-react";
import { getCurrentSeason } from "@/server/public/seasons";
import { listGameweeks } from "@/server/public/gameweeks";
import { getGameweekMatches } from "@/server/public/matches";
import { getSeasonPoints, type WeekOutcome } from "@/server/public/player-points";
import { MatchCard } from "@/components/public/match-card";
import { EmptyState } from "@/components/public/empty-state";
import { OffSeason } from "@/components/public/off-season";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { FilterBar, FilterSelect, SearchInput } from "@/components/ui/filters";
import { listCompetitions } from "@/server/public/competitions";
import { matchesText } from "@/lib/filter";
import { deadlineText } from "@/lib/priority-time";
import { SearchNoMatches } from "@/components/ui/no-matches";

export const metadata = { title: "Gameweeks" };

export async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; competition?: string }>;
}) {
  const params = await searchParams;
  const season = await getCurrentSeason();
  if (!season) {
    return <OffSeason route="schedule" />;
  }

  const [gameweeks, all, competitions, points] = await Promise.all([
    listGameweeks(season.id),
    getGameweekMatches(season.id),
    listCompetitions(season.id),
    getSeasonPoints(season.id),
  ]);
  const awards = new Map(points.weeks.map((week) => [week.gameweekId, week]));

  const q = (params.q ?? "").trim();
  const matches = all.filter((match) => {
    if (params.competition && match.competitionCode !== params.competition) return false;
    return matchesText([match.homeName, match.awayName], q);
  });
  const filtered = Boolean(q || params.competition);

  const byGameweek = new Map<number, typeof matches>();
  for (const match of matches) {
    if (match.gameweekNumber === null) continue;
    const list = byGameweek.get(match.gameweekNumber) ?? [];
    list.push(match);
    byGameweek.set(match.gameweekNumber, list);
  }


  return (
    <PageContainer kind="data">
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Gameweeks"
          description={
            <>
              {season.name} — every competition on one calendar, with each Gameweek&apos;s
              submission deadline.
            </>
          }
        />

        <FilterBar params={["q", "competition"]} search={<SearchInput placeholder="Search by club" />}>
          <FilterSelect
            param="competition"
            allLabel="All competitions"
            label="Competition"
            options={competitions.map((competition) => ({
              value: competition.code,
              label: competition.name,
            }))}
          />
        </FilterBar>

        {gameweeks.length > 0 && q && matches.length === 0 ? (
          <SearchNoMatches query={q} noun="matches" filtered={Boolean(params.competition)} />
        ) : gameweeks.length === 0 || (filtered && matches.length === 0) ? (
          <EmptyState>
            {params.competition ? (
              "No match in the calendar matches those filters."
            ) : (
              <>
                No Gameweeks scheduled yet.{" "}
                <Link href="/competitions" className="text-accent-blue hover:underline">
                  The competitions
                </Link>{" "}
                are set up first.
              </>
            )}
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-8">
            {gameweeks.map((gw) => {
              const list = byGameweek.get(gw.number) ?? [];
              return (
                <section key={gw.id} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-subtitle font-display text-fg">
                      Gameweek {gw.number}
                      {gw.name ? (
                        <span className="font-normal text-fg-muted"> — {gw.name}</span>
                      ) : null}
                    </h2>
                    {gw.is_current ? <Badge>Current</Badge> : null}
                    <Badge variant={gw.status === "completed" ? "secondary" : "outline"}>
                      {gw.status === "completed" ? "Completed" : "Active"}
                    </Badge>
                    <span className="text-body text-fg-subtle">
                      Deadline {deadlineText(gw.deadline, season.priority_minutes)}
                    </span>
                  </div>

                  {/*
                    The calendar doubles as the list of past winners, which is
                    why player of the week needed no page of its own.
                  */}
                  <WeekAward week={awards.get(gw.id)} />
                  {list.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {list.map((m) => (
                        <MatchCard key={m.id} match={m} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-body text-fg-subtle">
                      {filtered
                        ? "Nothing in this Gameweek matches those filters."
                        : "No matches assigned to this Gameweek yet."}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
      <FloatingBackToTop />
    </PageContainer>
  );
}

/**
 * The Gameweek's Player of the week, or who leads it so far, or the players
 * level at the top when the admins have to decide. Nothing for a week with no
 * points yet.
 */
function WeekAward({ week }: { week: WeekOutcome | undefined }) {
  if (!week) return null;
  if (week.winner) {
    const status = week.final || week.source === "admin" ? "player of the week" : "leading so far";
    return (
      <Link
        href={`/players/${week.winner.playerId}`}
        className="flex flex-wrap items-center gap-2 text-body text-fg-muted hover:text-fg"
      >
        <Star className="size-4 shrink-0 text-warning" aria-hidden="true" />
        <span className="text-fg">{week.winner.playerName}</span>
        <span className="text-small">
          {status}
          {week.winner.teamName ? ` · ${week.winner.teamName}` : ""}
          {week.winner.points !== null ? ` · ${week.winner.points} pts` : ""}
        </span>
      </Link>
    );
  }
  if (week.tied.length > 0) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-body text-fg-muted">
        <Star className="size-4 shrink-0 text-warning" aria-hidden="true" />
        <span className="text-small">
          {week.tied.map((player) => player.playerName).join(", ")} level on {week.tied[0].points} points
          after every tie-break — the admins will decide
        </span>
      </p>
    );
  }
  return null;
}
