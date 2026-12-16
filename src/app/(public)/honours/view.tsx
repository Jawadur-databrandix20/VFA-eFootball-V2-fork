import Link from "next/link";
import { PageContainer } from "@/components/ui/page-container";
import { Trophy, Medal, Star } from "lucide-react";
import {
  listSeasonHonours,
  getTitleTable,
  type Honour,
  type TitleRow,
} from "@/server/public/honours";
import { getAllCompetitionAwards } from "@/server/public/awards";
import { getAllSeasonMvps, type AwardOutcome } from "@/server/public/player-points";
import { listSeasons } from "@/server/public/seasons";
import { EmptyState } from "@/components/public/empty-state";
import { Badge } from "@/components/ui/badge";
import { Surface } from "@/components/ui/surface";
import { ResponsiveTable, type Column } from "@/components/ui/responsive-table";
import { ClubBadge } from "@/components/public/team-crest";
import { PageHeader } from "@/components/ui/page-header";
import { FilterBar, SearchInput } from "@/components/ui/filters";
import { matchesText } from "@/lib/filter";
import { cn } from "@/lib/utils";
import { SearchNoMatches } from "@/components/ui/no-matches";

export const metadata = {
  title: "Honours",
  description: "Champions, runners-up and award winners from every VFA season.",
};

/**
 * A champion or runner-up as one 44px row: the crest, the name and the medal.
 * A club that still exists links to its page end to end; a departed one is a
 * plain row.
 */
function ClubRow({
  honour,
  icon,
  strong,
}: {
  honour: Honour;
  icon: React.ReactNode;
  strong?: boolean;
}) {
  const inner = (
    <>
      <ClubBadge name={honour.subjectName} logoUrl={honour.teamLogo} size={28} />
      <span className={cn("min-w-0 flex-1 truncate", strong ? "font-medium text-fg" : "text-fg-muted")}>
        {honour.subjectName}
      </span>
      {icon}
    </>
  );
  const row = "-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2";
  return honour.teamSlug ? (
    <Link
      href={`/teams/${honour.teamSlug}`}
      className={cn(row, "transition-colors hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-ring")}
    >
      {inner}
    </Link>
  ) : (
    <div className={row}>{inner}</div>
  );
}

type RankedTitle = TitleRow & { rank: number };

const TITLE_COLUMNS: Column<RankedTitle>[] = [
  {
    key: "rank",
    header: "#",
    priority: 1,
    sticky: true,
    width: "2.5rem",
    cell: (row) => <span className="text-fg-muted">{row.rank}</span>,
  },
  {
    key: "club",
    header: "Club",
    priority: 1,
    sticky: true,
    cell: (row) => (
      <span className="flex min-w-0 items-center gap-2 font-medium text-fg">
        <ClubBadge name={row.teamName} logoUrl={row.teamLogo} size={28} />
        {row.teamName}
      </span>
    ),
  },
  {
    key: "titles",
    header: "Titles",
    priority: 1,
    align: "center",
    cell: (row) => <span className="font-semibold text-fg">{row.titles}</span>,
  },
  {
    key: "runnersUp",
    header: "Runners-up",
    priority: 1,
    align: "center",
    cell: (row) => <span className="text-fg-muted">{row.runnersUp}</span>,
  },
  {
    key: "won",
    header: "Won",
    priority: 2,
    cell: (row) => <CodeBadges row={row} />,
  },
];

function CodeBadges({ row }: { row: TitleRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {Object.entries(row.byCode)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, count]) => (
          <Badge key={code} variant="outline">
            {code} ×{count}
          </Badge>
        ))}
    </span>
  );
}

const PLAYER_LINK =
  "inline-flex min-h-9 items-center hover:underline pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-ring";

function Players({ honours }: { honours: Honour[] }) {
  return (
    <>
      {honours.map((honour, index) => (
        <span key={`${honour.playerId}-${index}`} className="inline-flex items-center">
          {index > 0 ? <span className="mr-1">,</span> : null}
          {honour.playerId ? (
            <Link href={`/players/${honour.playerId}`} className={PLAYER_LINK}>
              {honour.subjectName}
            </Link>
          ) : (
            honour.subjectName
          )}
          {honour.value !== null ? (
            <span className="ml-1 text-fg-subtle">({honour.value})</span>
          ) : null}
        </span>
      ))}
    </>
  );
}

export async function HonoursPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = ((await searchParams).q ?? "").trim();
  const [allSeasons, allTitles, players, seasonRows] = await Promise.all([
    listSeasonHonours(),
    getTitleTable(),
    getAllCompetitionAwards(),
    listSeasons(),
  ]);

  // Each closed season's MVP (worked out from the points, or the admins' pick).
  const closed = seasonRows.filter((season) => season.status === "completed");
  const mvpById = await getAllSeasonMvps(closed.map((season) => season.id));
  const mvpBySlug = new Map(
    closed.flatMap((season) => {
      const mvp = mvpById.get(season.id);
      return mvp ? [[season.slug, mvp] as const] : [];
    }),
  );
  const mvpNames = (slug: string) => {
    const mvp = mvpBySlug.get(slug);
    if (!mvp) return [];
    return mvp.winner ? [mvp.winner.playerName] : mvp.tied.map((player) => player.playerName);
  };

  /*
    "What has this club ever won" is the question this page is asked, and
    before this it meant reading every season in turn. A season survives if
    anything in it names the club; the roll of titles narrows to it too.
  */
  const named = (honour: { subjectName: string } | null) =>
    honour !== null && matchesText([honour.subjectName], q);

  const seasons = q
    ? allSeasons
        .map((season) => ({
          ...season,
          competitions: season.competitions.filter(
            (competition) =>
              named(competition.champion) ||
              named(competition.runnerUp) ||
              competition.topScorers.some(named) ||
              competition.topAssisters.some(named) ||
              // The player of the tournament is on this page too, so a search
              // for their name has to find the season they won it in.
              matchesText(
                [
                  competition.competitionId
                    ? (players.get(competition.competitionId)?.playerName ?? "")
                    : "",
                ],
                q,
              ) ||
              matchesText([competition.competitionName], q),
          ),
        }))
        .filter(
          (season) =>
            season.competitions.length > 0 ||
            // The MVP is on this page too: a search for them finds their season.
            mvpNames(season.seasonSlug).some((name) => matchesText([name], q)),
        )
    : allSeasons;

  const titles = q
    ? allTitles.filter((row) => matchesText([row.teamName], q))
    : allTitles;
  // Rank is the club's place in the whole roll, so a search keeps the real one.
  const ranked = titles.map((row) => ({ ...row, rank: allTitles.indexOf(row) + 1 }));

  return (
    <PageContainer kind="data">
      <div className="flex flex-col gap-8">
        <PageHeader
          title="Honours"
          description={
            q
              ? `${seasons.length} of ${allSeasons.length} seasons mention "${q}".`
              : "Every champion, runner-up and award winner, recorded as the season closed — names are kept as they were at the time."
          }
        />

        <FilterBar params={["q"]} search={<SearchInput placeholder="Search a club or a player" />} />

        {seasons.length === 0 && q && allSeasons.length > 0 ? (
          <SearchNoMatches query={q} />
        ) : seasons.length === 0 ? (
          <EmptyState>
            No season has been closed yet. Honours appear here the moment the first one is.
          </EmptyState>
        ) : (
          <>
            {titles.length > 0 ? (
              <section className="flex flex-col gap-3">
                <h2 className="text-subtitle font-display text-fg">Most titles</h2>
                <ResponsiveTable
                  caption="Most titles"
                  columns={TITLE_COLUMNS}
                  rows={ranked}
                  rowKey={(row) => row.teamSlug ?? row.teamName}
                  rowHref={(row) => (row.teamSlug ? `/teams/${row.teamSlug}` : "")}
                  rowLabel={(row) => `${row.teamName}, ${row.titles} titles`}
                  cardBreakpoint="sm"
                  renderCard={(row) => (
                    <Surface pad="sm" className="flex min-h-11 items-center gap-3">
                      <span className="tnum w-5 shrink-0 text-center text-fg-muted">{row.rank}</span>
                      <ClubBadge name={row.teamName} logoUrl={row.teamLogo} size={40} />
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate font-medium text-fg">{row.teamName}</span>
                        <CodeBadges row={row} />
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="tnum block text-stat font-display leading-none text-fg">
                          {row.titles}
                        </span>
                        <span className="block text-small text-fg-subtle">
                          {row.runnersUp} runner-up{row.runnersUp === 1 ? "" : "s"}
                        </span>
                      </span>
                    </Surface>
                  )}
                />
              </section>
            ) : null}

            {seasons.map((season) => (
              <section key={season.seasonSlug} className="flex flex-col gap-3">
                <h2 className="text-subtitle font-display text-fg">{season.seasonName}</h2>
                <SeasonMvp mvp={mvpBySlug.get(season.seasonSlug)} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {season.competitions.map((competition) => (
                    <div
                      key={competition.competitionId ?? "combined"}
                      className="flex flex-col gap-2 rounded-xl bg-bg-elev shadow-e1 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-fg">
                          {competition.competitionName}
                        </span>
                        {competition.competitionCode ? (
                          <Badge variant="outline">{competition.competitionCode}</Badge>
                        ) : null}
                      </div>

                      {competition.champion ? (
                        <ClubRow
                          honour={competition.champion}
                          strong
                          icon={<Trophy className="size-4 shrink-0 text-warning" aria-label="Champion" />}
                        />
                      ) : null}

                      {competition.runnerUp ? (
                        <ClubRow
                          honour={competition.runnerUp}
                          icon={<Medal className="size-4 shrink-0 text-fg-subtle" aria-label="Runner-up" />}
                        />
                      ) : null}

                      {competition.topScorers.length > 0 ? (
                        <p className="flex flex-wrap items-center gap-x-1 text-body text-fg-muted">
                          <span className="text-fg-subtle">
                            {competition.competitionId ? "Top scorer" : "Golden Boot"}:
                          </span>{" "}
                          <Players honours={competition.topScorers} />
                        </p>
                      ) : null}

                      {competition.topAssisters.length > 0 ? (
                        <p className="flex flex-wrap items-center gap-x-1 text-body text-fg-muted">
                          <span className="text-fg-subtle">Most assists:</span>{" "}
                          <Players honours={competition.topAssisters} />
                        </p>
                      ) : null}

                      {competition.competitionId &&
                      players.get(competition.competitionId) ? (
                        <p className="flex flex-wrap items-center gap-x-1 text-body text-fg-muted">
                          <span className="text-fg-subtle">Player of the tournament:</span>{" "}
                          <Link
                            href={`/players/${players.get(competition.competitionId)!.playerId}`}
                            className={PLAYER_LINK}
                          >
                            {players.get(competition.competitionId)!.playerName}
                          </Link>
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </PageContainer>
  );
}

/** The season's MVP: the points' winner or the admins' pick, or the players level at the top. */
function SeasonMvp({ mvp }: { mvp: AwardOutcome | undefined }) {
  if (!mvp) return null;
  const winner = mvp.winner;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-body text-fg-muted">
      <Star className="size-4 shrink-0 text-warning" aria-hidden="true" />
      <span className="text-fg-subtle">MVP of the Season:</span>
      {winner ? (
        <>
          <Link href={`/players/${winner.playerId}`} className={PLAYER_LINK}>
            {winner.playerName}
          </Link>
          <span className="text-small text-fg-subtle">
            {[winner.teamName, winner.points !== null ? `${winner.points} pts` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      ) : (
        <span>
          {mvp.tied.map((player) => player.playerName).join(", ")} — level, for the admins to decide
        </span>
      )}
    </p>
  );
}
