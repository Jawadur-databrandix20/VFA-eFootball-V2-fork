import Link from "next/link";
import { PageContainer } from "@/components/ui/page-container";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/public/list-skeleton";
import { getCurrentSeason } from "@/server/public/seasons";
import { getCurrentGameweek } from "@/server/public/gameweeks";
import { getMatchesInGameweek } from "@/server/public/matches";
import { getSeasonPoints } from "@/server/public/player-points";
import { AwardPlayerCard } from "@/components/public/award-player";
import { POINTS_RULE } from "@/lib/player-points";
import { listCompetitions } from "@/server/public/competitions";
import { MatchList } from "@/components/public/match-list";
import { DeadlineCountdown } from "@/components/public/deadline-countdown";
import { EmptyState } from "@/components/public/empty-state";
import { OffSeason } from "@/components/public/off-season";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat";
import { FilterBar, FilterSelect, SearchInput } from "@/components/ui/filters";
import { matchesText } from "@/lib/filter";
import { OG_BASE } from "@/lib/og";
import { SeasonPartnerLine } from "@/components/sponsor/partner";
import { seasonPartnerShown } from "@/lib/sponsor";
import { SearchNoMatches } from "@/components/ui/no-matches";

export const metadata = {
  title: "Matchday",
  description: "The Gameweek being played right now: what is left, and what is done.",
  openGraph: { ...OG_BASE, title: "Matchday — VFA" },
};

/**
 * The round being played, and nothing else.
 *
 * `/fixtures` is everything still to come and `/schedule` is the whole
 * calendar; both answer "what is coming up" and neither answers "what is
 * happening now" without scrolling past rounds that are finished or not yet
 * started. This page is the current Gameweek — the one an admin marked
 * current (D26/D32), never a guess from dates, because results arrive whenever
 * managers get round to playing.
 */
type MatchdaySearch = Promise<{ q?: string; competition?: string }>;

export async function MatchdayPage({ searchParams }: { searchParams: MatchdaySearch }) {
  const season = await getCurrentSeason();
  if (!season) {
    return <OffSeason route="matchday" kind="dashboard" />;
  }

  const gameweek = await getCurrentGameweek(season.id);

  if (!gameweek) {
    return (
      <PageContainer kind="dashboard">
        <div className="flex flex-col gap-6">
          <PageHeader
            title="Matchday"
            description={
              <>
                {season.name} — the Gameweek being played right now.
                {seasonPartnerShown(season) ? (
                  <SeasonPartnerLine n={season.number} className="mt-1 flex" />
                ) : null}
              </>
            }
          />
          <EmptyState>
            No Gameweek is running at the moment. The{" "}
            <Link href="/schedule" className="text-fg underline">
              calendar
            </Link>{" "}
            has every round, and{" "}
            <Link href="/fixtures" className="text-fg underline">
              fixtures
            </Link>{" "}
            has what is still to play.
          </EmptyState>
        </div>
      </PageContainer>
    );
  }

  const [all, competitions, points] = await Promise.all([
    getMatchesInGameweek(gameweek.id),
    listCompetitions(season.id),
    getSeasonPoints(season.id),
  ]);

  /*
    Player of the week: the last finished Gameweek's winner, and who leads this
    one so far. A week is final once the next one is made current.
  */
  const thisWeek = points.weeks.find((week) => week.gameweekId === gameweek.id) ?? null;
  const lastWeek =
    points.weeks
      .filter((week) => week.final && week.number < gameweek.number && (week.winner || week.tied.length > 0))
      .at(-1) ?? null;
  const thisWeekShown = thisWeek && (thisWeek.winner || thisWeek.tied.length > 0) ? thisWeek : null;

  // Counted before the filters, because "9 of 20 played" is a fact about the
  // round and must not change when someone searches for a club.
  const total = all.length;
  const done = all.filter((match) => match.status === "played").length;
  const goals = all.reduce(
    (sum, match) => sum + (match.homeScore ?? 0) + (match.awayScore ?? 0),
    0,
  );

  const name = gameweek.name ?? `Gameweek ${gameweek.number}`;

  return (
    <PageContainer kind="dashboard">
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Matchday"
          description={
            <>
              {name} — {season.name}
              {seasonPartnerShown(season) ? (
                <SeasonPartnerLine n={season.number} className="mt-1 flex" />
              ) : null}
            </>
          }
          action={
            <DeadlineCountdown
              deadline={gameweek.deadline}
              label="Deadline"
              priorityMinutes={season.priority_minutes}
              className="items-start sm:items-end sm:text-right"
            />
          }
        />

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile label="Matches" value={total} />
          <StatTile label="Played" value={done} />
          <StatTile label="To play" value={total - done} />
          <StatTile label="Goals" value={goals} />
        </div>

        {lastWeek || thisWeekShown ? (
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-subtitle font-display text-fg">Player of the week</h2>
              <Link href="/stats#mvp" className="text-small text-fg-subtle hover:text-fg">
                MVP race →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {lastWeek ? (
                <AwardPlayerCard outcome={lastWeek} label={`Gameweek ${lastWeek.number}`} />
              ) : null}
              {thisWeekShown ? (
                <AwardPlayerCard
                  outcome={thisWeekShown}
                  label={
                    thisWeekShown.source === "admin"
                      ? `Gameweek ${thisWeekShown.number}`
                      : `Leading Gameweek ${thisWeekShown.number} so far`
                  }
                />
              ) : null}
            </div>
            <p className="text-small text-fg-subtle">{POINTS_RULE}</p>
          </section>
        ) : null}

        <Suspense fallback={<ListSkeleton />}>
          <MatchdayLists all={all} competitions={competitions} searchParams={searchParams} />
        </Suspense>

        <p className="text-small text-fg-subtle">
          A match that was not played by the deadline is settled by the VFA Administration.{" "}
          <Link href="/schedule" className="hover:text-fg">
            Every Gameweek is on the calendar →
          </Link>
        </p>
      </div>
    </PageContainer>
  );
}

/** The searchable part: reads `?q=` / `?competition=`, so it streams in after the shell. */
async function MatchdayLists({
  all,
  competitions,
  searchParams,
}: {
  all: Awaited<ReturnType<typeof getMatchesInGameweek>>;
  competitions: Awaited<ReturnType<typeof listCompetitions>>;
  searchParams: MatchdaySearch;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const matches = all.filter((match) => {
    if (params.competition && match.competitionCode !== params.competition) return false;
    return matchesText([match.homeName, match.awayName], q);
  });

  const toPlay = matches.filter((match) => match.status !== "played");
  const played = matches.filter((match) => match.status === "played");
  const filtered = Boolean(q || params.competition);

  return (
    <div className="flex flex-col gap-6">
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

      {/*
        Still to play first: on a matchday the question is what is left, and
        the results are the record of what has already been answered.
        A search that found nothing at all says so once, not once per list.
      */}
      {q && all.length > 0 && matches.length === 0 ? (
        <SearchNoMatches query={q} noun="matches" filtered={Boolean(params.competition)} />
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-subtitle font-display text-fg">Still to play</h2>
              <span className="text-small text-fg-subtle">
                {toPlay.length} {toPlay.length === 1 ? "match" : "matches"}
              </span>
            </div>
            <MatchList
              matches={toPlay}
              grouped={false}
              empty={
                filtered
                  ? "No unplayed match matches those filters."
                  : "Every match in this Gameweek has been played."
              }
            />
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-subtitle font-display text-fg">Played</h2>
              <span className="text-small text-fg-subtle">
                {played.length} {played.length === 1 ? "result" : "results"}
              </span>
            </div>
            <MatchList
              matches={played}
              grouped={false}
              empty={
                filtered
                  ? "No result matches those filters."
                  : "Nothing has been played yet in this Gameweek."
              }
            />
          </section>
        </>
      )}
    </div>
  );
}
