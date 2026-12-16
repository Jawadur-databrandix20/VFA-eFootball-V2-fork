import { ScreenTitle } from "@/components/app-shell/screen-title";
import { getFriendlyData } from "@/server/public/friendlies";
import { ScopeSwitch } from "@/components/public/scope-switch";
import { playerFriendlyTotals } from "@/lib/friendlies";
import { PageContainer } from "@/components/ui/page-container";
import { Breadcrumbs } from "@/components/web-shell/breadcrumbs";
import { atLeastOne, isNoParam } from "@/lib/static-params";
import { JsonLd } from "@/components/json-ld";
import { person } from "@/lib/structured-data";
import { listPlayers } from "@/server/public/teams";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentSeason, listSeasons } from "@/server/public/seasons";
import { getPlayer } from "@/server/public/teams";
import {
  getLeaderboard,
  getPlayerStats,
  getPlayerMotmCount,
  getPlayerCareer,
} from "@/server/public/stats";
import { getPlayerAwardCounts } from "@/server/public/awards";
import { getPlayerAwardTally } from "@/server/public/player-points";
import { getPlayerHonours } from "@/server/public/honours";
import { HonoursStrip } from "@/components/public/honours-strip";
import { TeamCrest } from "@/components/public/team-crest";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PhotoCredit } from "@/components/public/photo-credit";
import { PlayerAvatar } from "@/components/public/player-avatar";
import { ProfileCard, ProfileLayout } from "@/components/public/profile-layout";
import { ordinal, seasonLabel } from "@/lib/labels";
import { leagueRank } from "@/lib/rank";
import { StatTile } from "@/components/ui/stat";
import { DEFAULT_OG_IMAGE, OG_BASE } from "@/lib/og";

/** Active players only; a retired profile renders on first request. */
export async function generateStaticParams() {
  return atLeastOne((await listPlayers()).map((player) => ({ id: player.id })), "id");
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (isNoParam(id)) return {};
  const player = await getPlayer(id);
  const title = `${player?.name ?? "Player"}`;
  const description = player
    ? `${player.name} — ${player.position}${player.teams?.name ? ` for ${player.teams.name}` : ""}. Goals, assists and honours.`
    : undefined;
  return {
    title,
    description,
    openGraph: {
      ...OG_BASE,
      title,
      description,
      type: "profile",
      images: [DEFAULT_OG_IMAGE],
    },
  };
}

export default async function PlayerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (isNoParam(id)) notFound();
  const [player, season, seasons] = await Promise.all([
    getPlayer(id),
    getCurrentSeason(),
    listSeasons(),
  ]);
  if (!player) notFound();
  // Between seasons nothing is live; the ranking then speaks for the season just finished.
  const rankSeason = season ?? seasons.find((s) => s.status === "completed") ?? null;

  const [stats, honours, motm, awards, career, scorers, assisters, friendlyData, tally] = await Promise.all([
    season
      ? getPlayerStats(player.id, season.id)
      : Promise.resolve({ goals: 0, assists: 0, involvement: 0, perCompetition: [] }),
    getPlayerHonours(player.id),
    getPlayerMotmCount(player.id),
    getPlayerAwardCounts(player.id),
    getPlayerCareer(player.id),
    // The season's boards, already cached for the Stats page; the player's place on them.
    rankSeason ? getLeaderboard({ seasonId: rankSeason.id, metric: "goals", limit: 1000 }) : Promise.resolve([]),
    rankSeason ? getLeaderboard({ seasonId: rankSeason.id, metric: "assists", limit: 1000 }) : Promise.resolve([]),
    getFriendlyData(),
    // Player of the Week and MVP, final ones only: the picks and the automatic ones.
    getPlayerAwardTally(player.id, seasons.map((s) => s.id)),
  ]);
  /*
    Friendlies (0057) count by default, like any match: this season's goals and
    assists, and player-of-the-match awards over every season. The switch above
    the tiles shows official or friendly only. Rankings stay official: they are
    a competition's leaderboard.
  */
  const friendlySeason = season ? playerFriendlyTotals(friendlyData, player.id, season.id) : { goals: 0, assists: 0, motm: 0 };
  const friendlyAllTime = playerFriendlyTotals(friendlyData, player.id);
  const scoped = {
    all: { goals: stats.goals + friendlySeason.goals, assists: stats.assists + friendlySeason.assists, motm: motm + friendlyAllTime.motm },
    official: { goals: stats.goals, assists: stats.assists, motm },
    friendly: { goals: friendlySeason.goals, assists: friendlySeason.assists, motm: friendlyAllTime.motm },
  };
  const scopeTiles = (n: { goals: number; assists: number; motm: number }) => (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <StatTile label="Goals" value={n.goals} hint="This season" />
      <StatTile label="Assists" value={n.assists} hint="This season" />
      <StatTile label="Man of the match" value={n.motm} hint="All seasons" className="col-span-2 sm:col-span-1" />
    </div>
  );
  const ranks = [
    { label: "Goals", rank: leagueRank(scorers, player.id, "goals") },
    { label: "Assists", rank: leagueRank(assisters, player.id, "assists") },
  ].flatMap((row) => (row.rank ? [{ label: row.label, ...row.rank }] : []));

  const team = player.teams;
  // No current club: the most recent spell on record (the career list is newest first).
  const lastSpell = team ? null : (career.seasons[0] ?? null);

  return (
    <PageContainer kind="dashboard">
      <div className="flex flex-col gap-6">
        <ScreenTitle title={player.name} />
        <Breadcrumbs
          items={
            team
              ? [
                  { label: "Clubs", href: "/teams" },
                  { label: team.name, href: `/teams/${team.slug}` },
                  { label: player.name },
                ]
              : [{ label: "Players", href: "/players" }, { label: player.name }]
          }
        />
        <JsonLd
          data={person({
            path: `/players/${player.id}`,
            name: player.name,
            photoUrl: player.photo_url,
            teamName: team?.name,
          })}
        />
        <ProfileLayout
          aside={
            <ProfileCard
              media={
                <PlayerAvatar
                  name={player.name}
                  photoUrl={player.photo_url}
                  jerseyNo={player.jersey_no}
                  size={80}
                />
              }
              title={player.name}
              meta={
                <>
                  <Badge variant="outline">{player.position}</Badge>
                  {team ? (
                    <Link
                      href={`/teams/${team.slug}`}
                      className="flex items-center gap-2 text-accent-blue hover:underline"
                    >
                      <TeamCrest name={team.name} logoUrl={team.logo_url} size={18} />
                      {team.name}
                    </Link>
                  ) : lastSpell ? (
                    <span>
                      Last club:{" "}
                      {lastSpell.teamSlug ? (
                        <Link
                          href={`/teams/${lastSpell.teamSlug}`}
                          className="text-accent-blue hover:underline"
                        >
                          {lastSpell.teamName}
                        </Link>
                      ) : (
                        lastSpell.teamName
                      )}{" "}
                      (S{seasonLabel(lastSpell.seasonNumber).slice(-2)})
                    </span>
                  ) : (
                    <span>No club — free agent</span>
                  )}
                </>
              }
              facts={[
                { label: "Goals", value: scoped.all.goals },
                { label: "Assists", value: scoped.all.assists },
                { label: "MOTM", value: scoped.all.motm },
              ]}
            >
              <PhotoCredit photoUrl={player.photo_url} />
            </ProfileCard>
          }
        >
          <HonoursStrip honours={honours} />

          {/*
            Two on a phone, three from 640px. At 360px three tracks leave 69px of
            content inside each tile, and a long label is one unbreakable word
            that a grid track cannot shrink below, which once took the whole
            document sideways.
          */}
          <ScopeSwitch
            label="Matches counted"
            views={{ all: scopeTiles(scoped.all), official: scopeTiles(scoped.official), friendly: scopeTiles(scoped.friendly) }}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {/* Shown only where there is one, so a page is not four zeroes wide. */}
            {tally.mvp > 0 ? (
              <StatTile label="MVP of the Season" value={tally.mvp} hint="All seasons" />
            ) : null}
            {tally.week > 0 ? (
              <StatTile label="Player of the week" value={tally.week} hint="All seasons" />
            ) : null}
            {awards.tournament > 0 ? (
              <StatTile
                label="Player of the tournament"
                value={awards.tournament}
                hint="All seasons"
              />
            ) : null}
          </div>

          {/* Place on this season's boards; only where the player has any. */}
          {rankSeason && ranks.length > 0 ? (
            <section data-slot="season-ranks" className="flex flex-col gap-3">
              <h2 className="text-subtitle font-display text-fg">
                {seasonLabel(rankSeason.number)} ranking
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {ranks.map((row) => (
                  <StatTile
                    key={row.label}
                    label={`${row.label} rank`}
                    value={`${row.tied ? "=" : ""}${ordinal(row.rank)}`}
                    hint={`of ${row.of} ${row.label === "Goals" ? "scorers" : "assisters"}`}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {career.seasons.length > 0 ? (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-subtitle font-display text-fg">Career</h2>
                <span className="text-small text-fg-subtle">
                  {career.totals.goals} goal{career.totals.goals === 1 ? "" : "s"} ·{" "}
                  {career.totals.assists} assist{career.totals.assists === 1 ? "" : "s"}
                  {friendlyAllTime.goals + friendlyAllTime.assists > 0
                    ? ` · plus ${friendlyAllTime.goals} goal${friendlyAllTime.goals === 1 ? "" : "s"} and ${friendlyAllTime.assists} assist${friendlyAllTime.assists === 1 ? "" : "s"} in friendlies`
                    : ""}
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl bg-bg-elev shadow-e1">
                <Table className="sm:min-w-[560px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 z-10 bg-bg-elev">Season</TableHead>
                      <TableHead>Club</TableHead>
                      <TableHead className="hidden w-24 text-center sm:table-cell">Gameweeks</TableHead>
                      {/*
                        No appearances column: nothing records that a player was in
                        a squad for a match, only that they scored or assisted in
                        one, and a number labelled "played" that counted the latter
                        would read as an appearance record it is not.
                      */}
                      <TableHead className="w-14 text-center">G</TableHead>
                      <TableHead className="w-14 text-center">A</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {career.seasons.map((spell, index) => (
                      <TableRow key={`${spell.seasonId}-${spell.teamId}-${index}`}>
                        <TableCell className="sticky left-0 z-10 bg-bg-elev text-fg">{seasonLabel(spell.seasonNumber)}</TableCell>
                        <TableCell>
                          {spell.teamSlug ? (
                            <Link
                              href={`/teams/${spell.teamSlug}`}
                              className="text-fg hover:underline"
                            >
                              {spell.teamName}
                            </Link>
                          ) : (
                            spell.teamName
                          )}
                        </TableCell>
                        <TableCell className="hidden text-center text-small text-fg-subtle sm:table-cell">
                          {/* Only where a spell did not last the whole season. */}
                          {spell.fromGameweek || spell.toGameweek
                            ? `GW ${spell.fromGameweek ?? 1}–${spell.toGameweek ?? ""}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {spell.goals}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {spell.assists}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          ) : null}

          {stats.perCompetition.length > 0 || friendlySeason.goals + friendlySeason.assists > 0 ? (
            <section className="flex flex-col gap-3">
              <h2 className="text-subtitle font-display text-fg">By competition</h2>
              <div className="overflow-x-auto rounded-xl bg-bg-elev shadow-e1">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Competition</TableHead>
                      <TableHead className="text-center">Goals</TableHead>
                      <TableHead className="text-center">Assists</TableHead>
                      <TableHead className="text-center">Involvement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stats.perCompetition.map((row) => (
                      <TableRow key={row.slug}>
                        <TableCell>
                          <Link
                            href={`/competitions/${row.slug}`}
                            className="text-fg hover:underline"
                          >
                            {row.name}
                          </Link>
                        </TableCell>
                        <TableCell className="tnum text-center font-semibold text-fg">
                          {row.goals}
                        </TableCell>
                        <TableCell className="tnum text-center">{row.assists}</TableCell>
                        <TableCell className="tnum text-center">
                          {row.goals + row.assists}
                        </TableCell>
                      </TableRow>
                    ))}
                    {friendlySeason.goals + friendlySeason.assists > 0 ? (
                      <TableRow>
                        <TableCell>
                          <Link href="/friendlies" className="text-fg hover:underline">Friendlies</Link>
                        </TableCell>
                        <TableCell className="tnum text-center font-semibold text-fg">{friendlySeason.goals}</TableCell>
                        <TableCell className="tnum text-center">{friendlySeason.assists}</TableCell>
                        <TableCell className="tnum text-center">{friendlySeason.goals + friendlySeason.assists}</TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
            </section>
          ) : null}
        </ProfileLayout>
      </div>
    </PageContainer>
  );
}
