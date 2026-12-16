import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { TAG } from "@/server/cache";
import { publicClient } from "@/server/db";
import { must, mustMaybe } from "@/server/public/must";
import { fetchAll } from "@/server/public/paged";
import { onlyGames } from "@/server/public/only-games";
import {
  decide,
  scorePlayers,
  type PointsGame,
  type PointsLine,
  type PointsRow,
  type TieBreak,
} from "@/lib/player-points";

/**
 * Player of the Week and MVP of the Season, for one season: worked out from
 * the results by src/lib/player-points.ts, with an admin's pick on top.
 *
 * An admin's pick (a player_awards row) always wins; with none, the automatic
 * one stands. A Gameweek's award is final once a later Gameweek is made
 * current (or the season is closed); until then the current one is "leading
 * so far". The MVP is a race until the season is closed.
 *
 * Season 08's Gameweek awards were picked by hand and stay exactly as they
 * are: the automatic Player of the Week starts with Season 09. The MVP is
 * worked out for every season with goals and assists recorded (Season 08 on;
 * the earlier seasons have none).
 *
 * Official matches only: `matches` and `player_match_stats`. Friendlies live
 * in their own tables, which this never reads.
 */

/** The first season whose Player of the Week is worked out automatically. */
export const AUTO_POTW_FROM_SEASON = 9;

/** How many of the season's ranking to keep: the Stats page shows ten. */
const TABLE_SIZE = 10;
/** How many of a Gameweek's ranking to keep: the admin page offers five. */
const WEEK_TOP = 5;

export type AwardPlayer = {
  playerId: string;
  playerName: string;
  photoUrl: string | null;
  teamId: string | null;
  teamName: string | null;
  teamSlug: string | null;
  teamLogo: string | null;
  /** The numbers behind the award; null for an admin pick with no points in the period. */
  points: number | null;
  goals: number | null;
  assists: number | null;
  motm: number | null;
  clubMatches: number | null;
};

export type AwardOutcome = {
  /** Final, or still running (the current Gameweek; the season before it closes). */
  final: boolean;
  /** Who chose: an admin, the points, or nobody yet. */
  source: "admin" | "auto" | "none";
  winner: AwardPlayer | null;
  /** Level on every tie-break, with no admin pick: the admins decide. */
  tied: AwardPlayer[];
  /** The rule that settled a tie on points, for the automatic winner. */
  tieBreak: TieBreak | null;
  /** The admin's note, with an admin pick. */
  note: string | null;
  /** The top of the period's points, best first. */
  top: AwardPlayer[];
};

export type WeekOutcome = AwardOutcome & {
  gameweekId: string;
  number: number;
  name: string | null;
  isCurrent: boolean;
};

export type SeasonPoints = {
  seasonId: string;
  /** Whether this season's Player of the Week is worked out automatically. */
  autoWeeks: boolean;
  /** Every Gameweek with a winner, a race or a pick, in order. */
  weeks: WeekOutcome[];
  /** The MVP; null for a season with no goals or assists recorded. */
  mvp: AwardOutcome | null;
};

type PlayerInfo = { name: string; photo_url: string | null; team_id: string | null };
type TeamInfo = { id: string; name: string; slug: string; logo_url: string | null };

type GameRow = {
  id: string;
  gameweek_id: string | null;
  home_team_id: string;
  away_team_id: string;
  home_score: number;
  away_score: number;
  motm_player_id: string | null;
  created_at: string;
  motm: PlayerInfo | null;
};

type LineRow = {
  match_id: string;
  player_id: string;
  team_id: string;
  goals: number;
  assists: number;
  players: PlayerInfo | null;
};

const PICK = "gameweek_id, player_id, subject_name, team_id, club_name, note, players(photo_url)";

type PickRow = {
  gameweek_id: string | null;
  player_id: string;
  subject_name: string;
  team_id: string | null;
  club_name: string | null;
  note: string | null;
  players: { photo_url: string | null } | null;
};

/** One season's Player of the Week for every Gameweek, and its MVP. */
export async function getSeasonPoints(seasonId: string): Promise<SeasonPoints> {
  "use cache";
  cacheLife("days");
  // Results and stat lines move the points; a Gameweek made current or a
  // season closed makes an award final; a pick is a player_awards write
  // (honours, gameweeks, players); a rename or a crest change shows here too.
  cacheTag(TAG.matches, TAG.stats, TAG.gameweeks, TAG.seasons, TAG.honours, TAG.players, TAG.teams);
  const supabase = publicClient();

  const [season, gameweeks, games, lines, weekPicks, seasonPicks, teams] = await Promise.all([
    supabase
      .from("seasons")
      .select("id, number, status")
      .eq("id", seasonId)
      .maybeSingle()
      .then((res) => mustMaybe(res)),
    supabase
      .from("gameweeks")
      .select("id, number, name, is_current")
      .eq("season_id", seasonId)
      .order("number")
      .then((res) => must(res)),
    fetchAll<GameRow>((from, to) =>
      onlyGames(
        supabase
          .from("matches")
          .select(
            "id, gameweek_id, home_team_id, away_team_id, home_score, away_score, motm_player_id, created_at, motm:players!matches_motm_player_id_fkey(name, photo_url, team_id), competitions!inner(season_id)",
          ),
      )
        .eq("status", "played")
        .eq("competitions.season_id", seasonId)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: GameRow[] | null; error: { message: string } | null }>,
    ),
    fetchAll<LineRow>((from, to) =>
      supabase
        .from("player_match_stats")
        .select("match_id, player_id, team_id, goals, assists, players(name, photo_url, team_id), competitions!inner(season_id)")
        .eq("competitions.season_id", seasonId)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: LineRow[] | null; error: { message: string } | null }>,
    ),
    supabase
      .from("player_awards")
      .select(`${PICK}, gameweeks!inner(season_id)`)
      .eq("kind", "player_of_the_week")
      .eq("gameweeks.season_id", seasonId)
      .then((res) => must(res) as unknown as PickRow[]),
    supabase
      .from("player_awards")
      .select(PICK)
      .eq("kind", "player_of_the_season")
      .eq("season_id", seasonId)
      .then((res) => must(res) as unknown as PickRow[]),
    supabase
      .from("teams")
      .select("id, name, slug, logo_url")
      .then((res) => must(res) as TeamInfo[]),
  ]);

  if (!season) return { seasonId, autoWeeks: false, weeks: [], mvp: null };

  const autoWeeks = season.number >= AUTO_POTW_FROM_SEASON;
  const closed = season.status === "completed";
  const teamById = new Map(teams.map((team) => [team.id, team]));

  // Everyone's name and face, from whichever read saw them.
  const people = new Map<string, PlayerInfo>();
  for (const line of lines) if (line.players) people.set(line.player_id, line.players);
  for (const game of games) {
    if (game.motm_player_id && game.motm && !people.has(game.motm_player_id)) {
      people.set(game.motm_player_id, game.motm);
    }
  }

  // Games in the order they were entered, so "the more recent club" means something.
  const ordered = [...games].sort((a, b) => a.created_at.localeCompare(b.created_at));

  /*
    A man of the match with no goal or assist has no stat line to say which
    side they were on. Their club now, if it played in the match; else the one
    of the two they have a stat line for this season; else unknown.
  */
  const seasonClubs = new Map<string, Set<string>>();
  for (const line of lines) {
    const set = seasonClubs.get(line.player_id) ?? new Set<string>();
    set.add(line.team_id);
    seasonClubs.set(line.player_id, set);
  }
  const motmTeam = (game: GameRow): string | null => {
    if (!game.motm_player_id) return null;
    const sides = [game.home_team_id, game.away_team_id];
    const now = game.motm?.team_id ?? null;
    if (now && sides.includes(now)) return now;
    return sides.find((side) => seasonClubs.get(game.motm_player_id!)?.has(side)) ?? null;
  };

  const pointsGames: (PointsGame & { gameweekId: string | null })[] = ordered.map((game) => ({
    id: game.id,
    gameweekId: game.gameweek_id,
    homeTeamId: game.home_team_id,
    awayTeamId: game.away_team_id,
    homeScore: game.home_score,
    awayScore: game.away_score,
    motmPlayerId: game.motm_player_id,
    motmTeamId: motmTeam(game),
  }));
  const pointsLines: PointsLine[] = lines.map((line) => ({
    matchId: line.match_id,
    playerId: line.player_id,
    teamId: line.team_id,
    goals: line.goals,
    assists: line.assists,
  }));

  const player = (row: PointsRow): AwardPlayer => {
    const person = people.get(row.playerId);
    const team = row.teamId ? teamById.get(row.teamId) : undefined;
    return {
      playerId: row.playerId,
      playerName: person?.name ?? "Unknown player",
      photoUrl: person?.photo_url ?? null,
      teamId: row.teamId,
      teamName: team?.name ?? null,
      teamSlug: team?.slug ?? null,
      teamLogo: team?.logo_url ?? null,
      points: row.points,
      goals: row.goals,
      assists: row.assists,
      motm: row.motm,
      clubMatches: row.clubMatches,
    };
  };

  /** An admin's pick, with the numbers from the period when the player has any. */
  const picked = (pick: PickRow, ranked: PointsRow[]): AwardPlayer => {
    const row = ranked.find((one) => one.playerId === pick.player_id);
    const team = pick.team_id ? teamById.get(pick.team_id) : undefined;
    return {
      playerId: pick.player_id,
      // The name and club as they were when the pick was made (0038).
      playerName: pick.subject_name,
      photoUrl: pick.players?.photo_url ?? people.get(pick.player_id)?.photo_url ?? null,
      teamId: pick.team_id,
      teamName: pick.club_name ?? team?.name ?? null,
      teamSlug: team?.slug ?? null,
      teamLogo: team?.logo_url ?? null,
      points: row?.points ?? null,
      goals: row?.goals ?? null,
      assists: row?.assists ?? null,
      motm: row?.motm ?? null,
      clubMatches: row?.clubMatches ?? null,
    };
  };

  const outcome = (
    ranked: PointsRow[],
    pick: PickRow | undefined,
    auto: boolean,
    final: boolean,
    keep: number,
  ): AwardOutcome => {
    const top = ranked.slice(0, keep).map(player);
    if (pick) {
      return { final, source: "admin", winner: picked(pick, ranked), tied: [], tieBreak: null, note: pick.note, top };
    }
    if (!auto) return { final, source: "none", winner: null, tied: [], tieBreak: null, note: null, top };
    const decided = decide(ranked);
    return {
      final,
      source: decided.winner ? "auto" : "none",
      winner: decided.winner ? player(decided.winner) : null,
      tied: decided.tied.map(player),
      tieBreak: decided.tieBreak,
      note: null,
      top,
    };
  };

  const weekPick = new Map(weekPicks.map((row) => [row.gameweek_id as string, row]));
  const seasonPick = seasonPicks[0];

  const current = gameweeks.find((week) => week.is_current);
  const weeks: WeekOutcome[] = [];
  for (const week of gameweeks) {
    const inWeek = pointsGames.filter((game) => game.gameweekId === week.id);
    const pick = weekPick.get(week.id);
    if (inWeek.length === 0 && !pick) continue;
    // Final once a later Gameweek is current, or the season is closed.
    const final = closed || (current ? week.number < current.number : false);
    const ranked = scorePlayers(inWeek, pointsLines);
    weeks.push({
      gameweekId: week.id,
      number: week.number,
      name: week.name,
      isCurrent: week.is_current,
      ...outcome(ranked, pick, autoWeeks, final, WEEK_TOP),
    });
  }

  const seasonRanked = scorePlayers(pointsGames, pointsLines);
  const mvp =
    seasonRanked.length > 0 || seasonPick
      ? outcome(seasonRanked, seasonPick, true, closed, TABLE_SIZE)
      : null;

  return { seasonId, autoWeeks, weeks, mvp };
}

/**
 * Every MVP there has been, by season id: the honours board shows them all.
 * Only final ones (a closed season); a season still running has a race, not a
 * winner.
 */
export async function getAllSeasonMvps(seasonIds: readonly string[]): Promise<Map<string, AwardOutcome>> {
  "use cache";
  cacheLife("days");
  cacheTag(TAG.matches, TAG.stats, TAG.gameweeks, TAG.seasons, TAG.honours, TAG.players, TAG.teams);
  const boards = await Promise.all(seasonIds.map((id) => getSeasonPoints(id)));
  const byId = new Map<string, AwardOutcome>();
  for (const board of boards) {
    if (board.mvp?.final && (board.mvp.winner || board.mvp.tied.length > 0)) byId.set(board.seasonId, board.mvp);
  }
  return byId;
}

/**
 * How many Player of the Week and MVP awards a player has won, over every
 * season: final ones only, the picks and the automatic ones alike.
 */
export async function getPlayerAwardTally(
  playerId: string,
  seasonIds: readonly string[],
): Promise<{ week: number; mvp: number }> {
  "use cache";
  cacheLife("days");
  cacheTag(TAG.matches, TAG.stats, TAG.gameweeks, TAG.seasons, TAG.honours, TAG.players, TAG.teams);
  const boards = await Promise.all(seasonIds.map((id) => getSeasonPoints(id)));
  let week = 0;
  let mvp = 0;
  for (const board of boards) {
    for (const one of board.weeks) if (one.final && one.winner?.playerId === playerId) week++;
    if (board.mvp?.final && board.mvp.winner?.playerId === playerId) mvp++;
  }
  return { week, mvp };
}
