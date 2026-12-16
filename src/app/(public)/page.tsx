import Image from "next/image";
import { PageContainer } from "@/components/ui/page-container";
import { NewsCard } from "@/components/public/news-card";
import Link from "next/link";
import { Tr } from "@/components/public/tr";
import { getCurrentSeason, getSeasonBySlug } from "@/server/public/seasons";
import { listCompetitions, getSeasonFinals } from "@/server/public/competitions";
import { finalFor, finalLinkLabel, finalScoreLabel } from "@/lib/season-finals";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { getCurrentGameweek } from "@/server/public/gameweeks";
import { getFixtures, getResults } from "@/server/public/matches";
import { getCompetitionTables, getSeasonForm } from "@/server/public/standings";
import { getLeaderboard } from "@/server/public/stats";
import { getSeasonPoints } from "@/server/public/player-points";
import { listSeasonHonours, type SeasonHonours } from "@/server/public/honours";
import { DeadlineCountdown } from "@/components/public/deadline-countdown";
import { FormGuide } from "@/components/public/form-guide";
import { TeamCrest } from "@/components/public/team-crest";
import { listNews } from "@/server/public/content";
import { MatchCard } from "@/components/public/match-card";
import { StandingsTable } from "@/components/public/standings-table";
import { EmptyState } from "@/components/public/empty-state";
import { COMPETITION_META } from "@/lib/competitions";
import { Network, Shuffle, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_OG_IMAGE, OG_BASE } from "@/lib/og";
import { formatLeague } from "@/lib/league-time";
import { AuctionHomeBanner } from "@/features/auction/promo-links"; // Season 09 auction — temporary
import { AUCTION_SEASON } from "@/features/auction/promo";
import { HomeAuctionLink } from "@/components/public/home-auction-link";
import { auctionSeasonNumber, offSeasonBody } from "@/lib/off-season";
import { cn } from "@/lib/utils";
import { gameweekText } from "@/lib/gameweek-text";
import { AuctionAnnouncement } from "@/features/auction/announcement";
import { PartnerFeature } from "@/components/sponsor/partner";
import { StoreCard } from "@/components/sponsor/store";
import { FriendlyCard } from "@/components/public/friendly-card";
import { getFriendlyData } from "@/server/public/friendlies";
import { homeFriendlies } from "@/lib/friendlies";
import { sponsorShown, storeShown } from "@/lib/sponsor";
import { DRAWS } from "@/features/draw/record";
import { bracketHref, BRACKETS } from "@/features/bracket/record";
import { HomeLinkBanner } from "@/components/public/home-link-banner";

/**
 * The headline partner, Cashly: a full-width row right under the hero (and the
 * auction banner), so it is seen without scrolling far. Never a grid cell.
 */
function HomePartner() {
  if (!sponsorShown("home")) return null;
  return <PartnerFeature />;
}

/** The store partner: a smaller row further down, where Cashly's card used to sit. */
function HomeStore() {
  if (!storeShown("home")) return null;
  return <StoreCard />;
}

/** A section's "All …" link: 44px tall on a touch screen, a text line elsewhere. */
function SectionLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center rounded-md text-body text-accent-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/*
  The one page that has to name its own canonical URL.

  `OG_BASE` sets `url: "./"`, which Next resolves against the page's path — and
  the root route's internal path is "/index", so the home page was the single
  page on the site advertising an address that does not exist.
*/
export const metadata = {
  // The banner has to be repeated: this block replaces the layout's, images
  // and all. `ui:og` caught it missing within a minute of it being written.
  openGraph: { ...OG_BASE, url: "/", images: [DEFAULT_OG_IMAGE] },
};

export default async function Home() {
  const season = await getCurrentSeason();

  // Between seasons there is still plenty to show: the archive, the news and
  // whatever is coming next. A one-line "being set up" page hid all of it.
  if (!season) {
    return (
      <PageContainer kind="dashboard">
        <OffSeasonHome />
      </PageContainer>
    );
  }

  // The league snapshot needs the competition list first; chain it inside the
  // batch rather than after it, so it does not wait for everything else.
  const draws = DRAWS.filter((d) => d.season.number === season.number);
  const brackets = BRACKETS.filter((b) => b.season.number === season.number);
  const competitionsPromise = listCompetitions(season.id);
  const vplTablesPromise = competitionsPromise.then((all) => {
    const vpl = all.find((c) => c.code === "VPL");
    return vpl ? getCompetitionTables(vpl.id) : [];
  });
  const [
    competitions,
    gameweek,
    fixtures,
    results,
    news,
    scorers,
    form,
    seasons,
    vplTables,
    points,
  ] = await Promise.all([
      competitionsPromise,
      getCurrentGameweek(season.id),
      getFixtures(season.id, 4),
      getResults(season.id, 4),
      listNews(4),
      getLeaderboard({ seasonId: season.id, metric: "goals", limit: 5 }),
      getSeasonForm(season.id),
      listSeasonHonours(),
      vplTablesPromise,
      getSeasonPoints(season.id),
    ]);

  // The MVP race: the top three on points (3 a goal, 2 an assist, 2 a MOTM).
  const mvpTop = points.mvp?.top.slice(0, 3) ?? [];

  // The lead article carries the hero when it has a cover; the rest are cards.
  const [lead, ...moreNews] = news;

  /*
    Form is ranked across the whole season, so the three shown are the three
    clubs playing best right now rather than the top of any one table. A club
    with fewer than three results has not established a run worth showing.
  */
  const hottest = form.filter((row) => row.form.length >= 3).slice(0, 3);

  /*
    The most recent *closed* season, for the shelf at the foot of the page.
    There is none yet — the system is here so that the day you close Season 9
    the card appears without another change.
  */
  const lastSeason = seasons.find((entry) => entry.seasonSlug !== season.slug) ?? null;

  // League snapshot: the top of the Premier League table.
  const vpl = competitions.find((c) => c.code === "VPL");
  const vplTop = vplTables[0]?.rows.slice(0, 5) ?? [];

  const formatDeadline = (iso: string) =>
    formatLeague(iso, "datetime");

  return (
    <PageContainer kind="dashboard">
      <div className="flex flex-col gap-10">
        <HomeHero
          badges={
            <>
              <Badge variant="secondary">{season.name}</Badge>
              {gameweek ? (
                <Badge>{gameweekText(gameweek.number, gameweek.name)}</Badge>
              ) : null}
            </>
          }
          aside={
            gameweek ? (
              <div className="flex flex-col gap-2">
                <DeadlineCountdown
                  deadline={gameweek.deadline}
                  label="Deadline closes in"
                  priorityMinutes={season.priority_minutes}
                />
                {/* The date itself, for anyone who wants to plan around it. */}
                <span className="text-small text-fg-subtle">
                  {formatDeadline(gameweek.deadline)}
                </span>
              </div>
            ) : null
          }
          actions={
            <>
              <Button asChild>
                <Link href="/standings">Standings</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/fixtures">Fixtures</Link>
              </Button>
            </>
          }
          lead={lead}
        />

        {/* How this season's cups were drawn up: each one's own page. */}
        {draws.length + brackets.length > 0 ? (
          <div className="grid gap-4 lg:auto-cols-fr lg:grid-flow-col">
            {draws.map((d) => (
              <HomeLinkBanner
                key={d.competition.slug}
                href={`/competitions/${d.competition.slug}/draw`}
                accent="var(--comp-vcl)"
                icon={Shuffle}
                title={`${d.competition.code} ${d.season.name} draw`}
                text={`Watch the ${d.competition.name} draw step by step, and see every club's six opponents.`}
                cta="Watch the draw"
              />
            ))}
            {brackets.map((b) => (
              <HomeLinkBanner
                key={b.competition.slug}
                href={bracketHref(b.competition.slug)}
                accent="var(--comp-vcc)"
                icon={Network}
                title={`${b.competition.code} ${b.season.name} bracket`}
                text={`See how the ${b.competition.name} line-up was made, and every club's road to the Final.`}
                cta="See the bracket"
              />
            ))}
          </div>
        ) : null}

        <AuctionAnnouncement />

        <AuctionHomeBanner />

        <HomePartner />

        {/*
          The three-column dashboard (spec §5.3): the round, the table, then who
          is scoring. Two columns from md, one on a phone. Each panel is its own
          section, so one with nothing to show just leaves the grid.
        */}
        <div className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-2 xl:grid-cols-3 xl:items-start">
          {/* What is happening now — the reason most people open the site. */}
          {fixtures.length > 0 || results.length > 0 ? (
            <section className="flex flex-col gap-4 md:col-span-2 xl:col-span-1">
              <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                <div>
                  <h2 className="text-title font-display text-fg">
                    {gameweek ? gameweekText(gameweek.number, gameweek.name) : "Matches"}
                  </h2>
                  {gameweek ? (
                    <p className="text-small text-fg-muted">
                      Deadline {formatDeadline(gameweek.deadline)}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-x-4">
                  <SectionLink href="/results">All results →</SectionLink>
                  <SectionLink href="/fixtures">All fixtures →</SectionLink>
                  <SectionLink href="/schedule">Schedule →</SectionLink>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-1">
                <div className="flex flex-col gap-3">
                  <h3 className="text-small font-medium tracking-wide text-fg-subtle uppercase">
                    Latest results
                  </h3>
                  {results.length > 0 ? (
                    results.map((match) => <MatchCard key={match.id} match={match} />)
                  ) : (
                    <EmptyState>No results yet.</EmptyState>
                  )}
                </div>
                <div className="flex flex-col gap-3">
                  <h3 className="text-small font-medium tracking-wide text-fg-subtle uppercase">
                    Next up
                  </h3>
                  {fixtures.length > 0 ? (
                    fixtures.map((match) => <MatchCard key={match.id} match={match} />)
                  ) : (
                    <EmptyState>No fixtures published.</EmptyState>
                  )}
                </div>
              </div>
            </section>
          ) : null}

          {/* League snapshot */}
          {vplTop.length > 0 && vpl ? (
            <section className="flex min-w-0 flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-title font-display text-fg">{vpl.name}</h2>
                <SectionLink href={`/competitions/${vpl.slug}`}>Full table →</SectionLink>
              </div>
              <StandingsTable rows={vplTop} showForm={false} />
            </section>
          ) : null}

          {/* Who is scoring, and who is on a run. */}
          {scorers.length > 0 || hottest.length > 0 || mvpTop.length > 0 ? (
            <div
              className={cn(
                "flex min-w-0 flex-col gap-6",
                // Beside the table at md; the whole row if the table is not shown.
                !(vplTop.length > 0 && vpl) && "md:col-span-2 xl:col-span-1",
              )}
            >
              {scorers.length > 0 ? (
                <section className="flex flex-col gap-3 rounded-xl bg-bg-elev p-5 shadow-e1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-subtitle font-display text-fg"><Tr en="Golden Boot race" /></h2>
                    <SectionLink href="/stats" className="text-small">
                      All scorers →
                    </SectionLink>
                  </div>

                  <ol className="flex flex-col gap-1">
                    {scorers.map((row, index) => (
                      <li key={row.playerId}>
                        <Link
                          href={`/players/${row.playerId}`}
                          className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-bg-hover pointer-coarse:min-h-11"
                        >
                          {/* Gold is for honours; the leader is only brighter. */}
                          <span
                            className={
                              index === 0
                                ? "w-5 text-center text-rank text-fg"
                                : "w-5 text-center text-rank text-fg-subtle"
                            }
                          >
                            {index + 1}
                          </span>
                          <TeamCrest name={row.teamName} logoUrl={row.teamLogo} size={28} />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-body font-medium text-fg">
                              {row.playerName}
                            </span>
                            <span className="truncate text-small text-fg-subtle">
                              {row.teamName}
                            </span>
                          </span>
                          <span className="text-stat font-display text-fg">{row.goals}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {mvpTop.length > 0 ? (
                <section className="flex flex-col gap-3 rounded-xl bg-bg-elev p-5 shadow-e1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-subtitle font-display text-fg"><Tr en="MVP race" /></h2>
                    <SectionLink href="/stats#mvp" className="text-small">
                      Top 10 →
                    </SectionLink>
                  </div>

                  <ol className="flex flex-col gap-1">
                    {mvpTop.map((row, index) => (
                      <li key={row.playerId}>
                        <Link
                          href={`/players/${row.playerId}`}
                          className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-bg-hover pointer-coarse:min-h-11"
                        >
                          <span
                            className={
                              index === 0
                                ? "w-5 text-center text-rank text-fg"
                                : "w-5 text-center text-rank text-fg-subtle"
                            }
                          >
                            {index + 1}
                          </span>
                          <PlayerAvatar name={row.playerName} photoUrl={row.photoUrl} size={36} />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-body font-medium text-fg">
                              {row.playerName}
                            </span>
                            <span className="truncate text-small text-fg-subtle">
                              {[row.teamName, `${row.goals}G ${row.assists}A ${row.motm} MOTM`]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                          <span className="flex flex-col items-end">
                            <span className="text-stat font-display text-fg">{row.points}</span>
                            <span className="text-small text-fg-subtle">pts</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {hottest.length > 0 ? (
                <section className="flex flex-col gap-3 rounded-xl bg-bg-elev p-5 shadow-e1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-subtitle font-display text-fg"><Tr en="In form" /></h2>
                    <span className="text-small text-fg-subtle">
                      Across every competition
                    </span>
                  </div>

                  <ul className="flex flex-col gap-1">
                    {hottest.map((row) => (
                      <li key={row.teamId}>
                        <Link
                          href={row.teamSlug ? `/teams/${row.teamSlug}` : "/teams"}
                          className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-bg-hover pointer-coarse:min-h-11"
                        >
                          <TeamCrest name={row.teamName} logoUrl={row.teamLogo} size={32} />
                          <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">
                            {row.teamName}
                          </span>
                          <FormGuide results={row.form} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>

        <HomeFriendlies />

        {/* Competition tiles */}
        {competitions.length > 0 ? (
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {competitions.map((competition) => {
              const meta = COMPETITION_META[competition.code];
              return (
                <Link
                  key={competition.id}
                  href={`/competitions/${competition.slug}`}
                  className="flex flex-col items-center gap-3 rounded-xl bg-bg-elev shadow-e1 p-5 text-center transition-colors hover:bg-bg-hover"
                >
                  <Image src={meta.logo} alt="" width={56} height={56} />
                  <span
                    style={{ color: meta.accentVar }}
                    className="text-subtitle font-display"
                  >
                    {competition.code}
                  </span>
                  <span className="text-small text-fg-muted">{meta.short}</span>
                </Link>
              );
            })}
          </section>
        ) : null}

        <HomeStore />

        <NewsGrid articles={moreNews} />

        {lastSeason ? <LastSeasonShelf season={lastSeason} /> : null}
      </div>
    </PageContainer>
  );
}

type NewsItem = Awaited<ReturnType<typeof listNews>>[number];

/**
 * The page between seasons: the last season closed, the next not yet active.
 * Everything here is archive or news, so it needs no season id.
 */
async function OffSeasonHome() {
  const [news, seasons] = await Promise.all([listNews(4), listSeasonHonours()]);
  const [lead, ...moreNews] = news;
  const lastSeason = seasons[0] ?? null;

  return (
    <div className="flex flex-col gap-10">
      <HomeHero
        badges={
          <>
            <Badge variant="secondary">Off-season</Badge>
            {lastSeason ? <Badge>{lastSeason.seasonName} complete</Badge> : null}
          </>
        }
        aside={
          <p className="max-w-xs text-body text-fg-muted">
            {offSeasonBody(lastSeason?.seasonNumber ?? null, auctionSeasonNumber(AUCTION_SEASON))}
          </p>
        }
        actions={
          <>
            {/* The auction leads: it is what is happening between seasons. */}
            <HomeAuctionLink />
            <Button asChild variant="secondary" className="h-11 px-5">
              <Link href={lastSeason ? `/seasons/${lastSeason.seasonSlug}` : "/seasons"}>
                {lastSeason ? `${lastSeason.seasonName} archive` : "Season archive"}
              </Link>
            </Button>
            <Button asChild variant="ghost" className="h-11 px-5">
              <Link href="/honours">Honours</Link>
            </Button>
          </>
        }
        lead={lead}
      />

      <AuctionAnnouncement />

      <AuctionHomeBanner />

      <HomePartner />

      <HomeFriendlies />

      {/* Two full-width rows at every width: the honours cards, then the news. */}
      {lastSeason ? <LastSeasonShelf season={lastSeason} /> : null}

      <HomeStore />

      <NewsGrid articles={moreNews} />
    </div>
  );
}

/** The band at the top of the page, in season and out of it. */
function HomeHero({
  badges,
  aside,
  actions,
  lead,
}: {
  badges: React.ReactNode;
  aside: React.ReactNode;
  actions: React.ReactNode;
  lead: NewsItem | undefined;
}) {
  return (
    /*
      A band rather than a splash screen. The old hero spent the whole first
      screen on a logo and a sentence describing what the nav above it
      already says, and pushed the actual football below the fold.
    */
    <section className="relative overflow-hidden rounded-2xl shadow-e3">
      {/*
        The banner is the only artwork the project has. It sits behind the hero
        at low opacity under a gradient that runs dark on the left, so the text
        has a solid ground to sit on however the image crops at a given width.
      */}
      <Image
        src="/logos/VFA_banner.webp"
        alt=""
        fill
        preload
        sizes="(max-width: 1280px) 100vw, 1280px"
        className="object-cover object-center opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[var(--brand-primary)] via-[var(--brand-primary)]/85 to-[var(--brand-primary-2)]/60" />

      <div className="relative flex flex-col gap-6 px-5 py-8 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <Image src="/logos/VFA_logo.webp" alt="VFA" width={64} height={64} preload />
            <div className="flex flex-col gap-2">
              <h1 className="text-title font-display text-fg sm:text-display">
                Virtual Football Alliance
              </h1>
              <div className="flex flex-wrap items-center gap-2">{badges}</div>
            </div>
          </div>
          {aside}
        </div>

        <div className="flex flex-wrap gap-2">
          {actions}
          {lead ? (
            // A long headline wraps on a phone instead of running off the band.
            <Button asChild variant="ghost" className="h-auto min-h-9 max-w-full shrink whitespace-normal py-2 text-left">
              <Link href={`/news/${lead.slug}`}>Latest: {lead.title}</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function NewsGrid({ articles }: { articles: NewsItem[] }) {
  if (articles.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-title font-display text-fg"><Tr en="Latest news" /></h2>
        <SectionLink href="/news">All news →</SectionLink>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {articles.map((article) => (
          <NewsCard key={article.id} article={article} variant="tile" />
        ))}
      </div>
    </section>
  );
}

/**
 * How the last closed season finished: a card per champion with the runner-up
 * and a link to the final, and the season's Golden Boot (the combined award,
 * which has no competition) beside them.
 */
async function LastSeasonShelf({ season }: { season: SeasonHonours }) {
  // The final of each knockout competition. A league has none, so its card
  // simply carries no final link; a season we cannot find degrades the same way.
  const seasonRow = await getSeasonBySlug(season.seasonSlug);
  const finals = seasonRow ? await getSeasonFinals(seasonRow.id) : new Map();

  const champions = season.competitions
    .filter((competition) => competition.champion)
    .map((competition) => {
      const final = competition.competitionId ? finals.get(competition.competitionId) : undefined;
      return {
        competition: competition.competitionName,
        code: competition.competitionCode,
        champion: competition.champion!,
        runnerUp: competition.runnerUp,
        // Only a played final the champion won; see finalFor.
        final: finalFor(final, competition.champion?.teamId ?? null),
        league: competition.competitionCode === "VPL",
      };
    });
  const goldenBoot =
    season.competitions.find((competition) => competition.competitionId === null)
      ?.topScorers ?? [];
  if (champions.length === 0 && goldenBoot.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-title font-display text-fg">{season.seasonName}</h2>
          <p className="text-small text-fg-muted">How the last season finished.</p>
        </div>
        <SectionLink href="/honours">All honours →</SectionLink>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {champions.map((row) => {
          const meta = row.code ? COMPETITION_META[row.code] : null;
          const score = row.final
            ? finalScoreLabel(row.final, row.champion.teamSlug)
            : null;
          return (
            <div
              key={row.competition}
              style={meta ? { ["--comp" as string]: meta.accentVar } : undefined}
              className={`flex flex-col gap-2 rounded-xl bg-bg-elev p-4 shadow-e1 ${
                meta ? "comp-wash comp-edge overflow-hidden" : ""
              }`}
            >
              <span className="flex items-center gap-2">
                <Trophy className="size-4 shrink-0 text-gold" aria-hidden="true" />
                <span className="truncate text-small text-fg-subtle">{row.competition}</span>
              </span>
              <span className="flex items-center gap-3">
                <TeamCrest
                  name={row.champion.subjectName}
                  logoUrl={row.champion.teamLogo}
                  size={40}
                />
                {row.champion.teamSlug ? (
                  <Link
                    href={`/teams/${row.champion.teamSlug}`}
                    className="min-w-0 py-2 text-subtitle font-display text-fg hover:underline"
                  >
                    {row.champion.subjectName}
                  </Link>
                ) : (
                  <span className="min-w-0 text-subtitle font-display text-fg">
                    {row.champion.subjectName}
                  </span>
                )}
              </span>
              {row.runnerUp ? (
                <span className="flex items-center gap-2 text-small text-fg-muted">
                  <TeamCrest
                    name={row.runnerUp.subjectName}
                    logoUrl={row.runnerUp.teamLogo}
                    size={20}
                  />
                  <span className="min-w-0 truncate">
                    Runner-up{" "}
                    {row.runnerUp.teamSlug ? (
                      <Link
                        href={`/teams/${row.runnerUp.teamSlug}`}
                        className="text-fg-body hover:underline"
                      >
                        {row.runnerUp.subjectName}
                      </Link>
                    ) : (
                      row.runnerUp.subjectName
                    )}
                  </span>
                </span>
              ) : null}
              {row.final && score ? (
                <Link
                  href={`/matches/${row.final.matchId}`}
                  className="inline-flex w-fit items-center py-2 text-small text-accent-blue hover:underline pointer-coarse:min-h-11"
                >
                  {finalLinkLabel(row.league)} {score} →
                </Link>
              ) : null}
            </div>
          );
        })}
        {goldenBoot.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-xl bg-bg-elev p-4 shadow-e1">
            <span className="flex items-center gap-2">
              <Trophy className="size-4 shrink-0 text-gold" aria-hidden="true" />
              <span className="truncate text-small text-fg-subtle">Golden Boot</span>
            </span>
            <ul className="flex flex-col gap-1">
              {goldenBoot.map((award, index) => (
                <li
                  key={`${award.subjectName}-${index}`}
                  className="flex items-center gap-3 text-subtitle font-display text-fg"
                >
                  <PlayerAvatar name={award.subjectName} photoUrl={award.playerPhoto} size={40} />
                  {award.playerId ? (
                    <Link href={`/players/${award.playerId}`} className="min-w-0 py-2 hover:underline">
                      {award.subjectName}
                    </Link>
                  ) : (
                    <span className="min-w-0">{award.subjectName}</span>
                  )}
                </li>
              ))}
            </ul>
            {goldenBoot[0].value !== null ? (
              <span className="text-small text-fg-muted">{goldenBoot[0].value} goals</span>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Friendlies on the home page: what is coming up and the latest results, six
 * cards at most. Nothing at all when there are none, so the page never shows
 * an empty box. The full list is /friendlies.
 */
async function HomeFriendlies() {
  const { friendlies } = await getFriendlyData();
  const { upcoming, results, total } = homeFriendlies(friendlies);
  if (upcoming.length + results.length === 0) return null;
  const group = (title: string, list: typeof upcoming) =>
    list.length ? (
      <div className="flex flex-col gap-3">
        <h3 className="text-small font-medium tracking-wide text-fg-subtle uppercase">{title}</h3>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((f) => (
            <li key={f.id} className="min-w-0">
              <FriendlyCard friendly={f} />
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <section aria-labelledby="home-friendlies" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div>
          <h2 id="home-friendlies" className="text-title font-display text-fg">Friendlies</h2>
          <p className="text-small text-fg-muted">Matches between clubs outside the competitions.</p>
        </div>
        <SectionLink href="/friendlies">All friendlies ({total}) →</SectionLink>
      </div>
      {group("Coming up", upcoming)}
      {group("Latest results", results)}
    </section>
  );
}
