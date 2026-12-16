/**
 * Player of the Week and MVP of the Season: the points, and the order (the
 * owner's rules, December 2026). One set of rules for both; only the period
 * differs, a Gameweek or a whole season.
 *
 * Points, from every official match in the period (league, Champions League,
 * cup, Super Cup; friendlies never, they are kept apart in their own tables):
 *
 *   3 for a goal, 2 for an assist, 2 for man of the match.
 *
 * Every match counts, however many a club played. Level on points, in order:
 *
 *   1. the player whose club played fewer matches in the period;
 *   2. the better single match (most points in one match);
 *   3. more man-of-the-match awards;
 *   4. the club's better results: points (3 a win, 1 a draw) per match played;
 *   5. more goals;
 *   6. still level: the admins decide (no automatic winner).
 *
 * Pure: the rows go in, the ranking comes out. The reads live in
 * src/server/public/player-points.ts.
 */

export const POINTS = { goal: 3, assist: 2, motm: 2 } as const;

/** A played official match in the period. */
export type PointsGame = {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
  motmPlayerId: string | null;
  /** The man of the match's club, when the reader could tell it. */
  motmTeamId: string | null;
};

/** A player's goals and assists in one match, for one club. */
export type PointsLine = {
  matchId: string;
  playerId: string;
  teamId: string;
  goals: number;
  assists: number;
};

export type PointsRow = {
  playerId: string;
  /** The club the player played most of the period's matches for; null if unknown. */
  teamId: string | null;
  points: number;
  goals: number;
  assists: number;
  motm: number;
  /** Most points in a single match. */
  bestMatch: number;
  /** Matches that club played in the period; null if the club is unknown. */
  clubMatches: number | null;
  /** That club's points (3 a win, 1 a draw) from those matches. */
  clubPoints: number | null;
};

/** The step that separated two players level on points. */
export type TieBreak = "clubMatches" | "bestMatch" | "motm" | "clubForm" | "goals";

export const TIE_BREAK_LABEL: Record<TieBreak, string> = {
  clubMatches: "fewer club matches",
  bestMatch: "a better single match",
  motm: "more man-of-the-match awards",
  clubForm: "better club results",
  goals: "more goals",
};

type Entry = {
  playerId: string;
  perMatch: Map<string, number>;
  /** The games (by index) played for each club. */
  clubs: Map<string, Set<number>>;
  goals: number;
  assists: number;
  motm: number;
};

function entryFor(map: Map<string, Entry>, playerId: string): Entry {
  let entry = map.get(playerId);
  if (!entry) {
    entry = { playerId, perMatch: new Map(), clubs: new Map(), goals: 0, assists: 0, motm: 0 };
    map.set(playerId, entry);
  }
  return entry;
}

function noteClub(entry: Entry, teamId: string | null, index: number) {
  if (!teamId) return;
  const games = entry.clubs.get(teamId) ?? new Set<number>();
  games.add(index);
  entry.clubs.set(teamId, games);
}

/** Compares two numbers where a missing one always loses. */
function lowerFirst(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/** Which rule puts `a` ahead of `b` (or behind it), or null when they are level on everything. */
function firstDifference(a: PointsRow, b: PointsRow): { rule: TieBreak | "points"; order: number } | null {
  if (a.points !== b.points) return { rule: "points", order: b.points - a.points };
  const matches = lowerFirst(a.clubMatches, b.clubMatches);
  if (matches !== 0) return { rule: "clubMatches", order: matches };
  if (a.bestMatch !== b.bestMatch) return { rule: "bestMatch", order: b.bestMatch - a.bestMatch };
  if (a.motm !== b.motm) return { rule: "motm", order: b.motm - a.motm };
  // Both clubs played the same number of matches by now (rule 1), so points
  // per match compare as points.
  const formA = a.clubPoints ?? -1;
  const formB = b.clubPoints ?? -1;
  if (formA !== formB) return { rule: "clubForm", order: formB - formA };
  if (a.goals !== b.goals) return { rule: "goals", order: b.goals - a.goals };
  return null;
}

/** The ranking order: negative when `a` ranks above `b`. Level rows keep their input order. */
export function comparePoints(a: PointsRow, b: PointsRow): number {
  return firstDifference(a, b)?.order ?? 0;
}

/** Scores every player with points in the period, best first. */
export function scorePlayers(games: readonly PointsGame[], lines: readonly PointsLine[]): PointsRow[] {
  const index = new Map(games.map((g, i) => [g.id, i]));
  const entries = new Map<string, Entry>();

  for (const line of lines) {
    const at = index.get(line.matchId);
    if (at === undefined) continue; // not a played official match of the period
    const entry = entryFor(entries, line.playerId);
    noteClub(entry, line.teamId, at);
    const points = POINTS.goal * line.goals + POINTS.assist * line.assists;
    entry.perMatch.set(line.matchId, (entry.perMatch.get(line.matchId) ?? 0) + points);
    entry.goals += line.goals;
    entry.assists += line.assists;
  }

  games.forEach((game, at) => {
    if (!game.motmPlayerId) return;
    const entry = entryFor(entries, game.motmPlayerId);
    const lineTeam = lines.find((l) => l.matchId === game.id && l.playerId === game.motmPlayerId)?.teamId;
    noteClub(entry, lineTeam ?? game.motmTeamId, at);
    entry.perMatch.set(game.id, (entry.perMatch.get(game.id) ?? 0) + POINTS.motm);
    entry.motm += 1;
  });

  // Each club's matches and points in the period.
  const clubs = new Map<string, { matches: number; points: number }>();
  for (const game of games) {
    const sides: Array<[string, number, number]> = [
      [game.homeTeamId, game.homeScore, game.awayScore],
      [game.awayTeamId, game.awayScore, game.homeScore],
    ];
    for (const [team, scored, conceded] of sides) {
      const club = clubs.get(team) ?? { matches: 0, points: 0 };
      club.matches += 1;
      club.points += scored > conceded ? 3 : scored === conceded ? 1 : 0;
      clubs.set(team, club);
    }
  }

  const rows: PointsRow[] = [];
  for (const entry of entries.values()) {
    const perMatch = [...entry.perMatch.values()];
    const points = perMatch.reduce((sum, p) => sum + p, 0);
    if (points <= 0) continue;
    // The club with the most of the player's games; level, the more recent one.
    let teamId: string | null = null;
    let best = { count: -1, last: -1 };
    for (const [team, played] of entry.clubs) {
      const seen = { count: played.size, last: Math.max(...played) };
      if (seen.count > best.count || (seen.count === best.count && seen.last > best.last)) {
        teamId = team;
        best = seen;
      }
    }
    const club = teamId ? clubs.get(teamId) : undefined;
    rows.push({
      playerId: entry.playerId,
      teamId,
      points,
      goals: entry.goals,
      assists: entry.assists,
      motm: entry.motm,
      bestMatch: Math.max(...perMatch),
      clubMatches: club?.matches ?? null,
      clubPoints: club?.points ?? null,
    });
  }

  return rows.sort(comparePoints);
}

export type PointsOutcome = {
  /** The automatic winner; null when there is nobody, or the top is level on everything. */
  winner: PointsRow | null;
  /** Players level with the top on every rule, when the admins have to decide. */
  tied: PointsRow[];
  /** The rule that put the winner ahead of a player level on points; null if clear on points. */
  tieBreak: TieBreak | null;
};

/** The top of a ranking from scorePlayers. */
export function decide(ranked: readonly PointsRow[]): PointsOutcome {
  const [first, second] = ranked;
  if (!first) return { winner: null, tied: [], tieBreak: null };
  if (!second) return { winner: first, tied: [], tieBreak: null };
  const difference = firstDifference(first, second);
  if (!difference) {
    return { winner: null, tied: ranked.filter((row) => !firstDifference(first, row)), tieBreak: null };
  }
  return {
    winner: first,
    tied: [],
    tieBreak: difference.rule === "points" ? null : difference.rule,
  };
}

/** The rule in one line, for the pages that show the points. */
export const POINTS_RULE =
  "3 points a goal, 2 an assist and 2 for man of the match, from every official match (friendlies do not count).";

/** The tie-breaks in one line, in order. */
export const TIE_BREAK_RULE =
  "Level on points: fewer club matches, then the better single match, more man-of-the-match awards, better club results (points per match), more goals; still level, the admins decide.";

/**
 * "4 goals · 1 assist · 1 MOTM": the parts that are not zero. Each number is
 * held to its word with a no-break space, so a wrapped line never strands one.
 */
export function pointsBreakdown(numbers: {
  goals: number | null;
  assists: number | null;
  motm: number | null;
}): string {
  const parts: string[] = [];
  if (numbers.goals) parts.push(`${numbers.goals}\u00a0goal${numbers.goals === 1 ? "" : "s"}`);
  if (numbers.assists) parts.push(`${numbers.assists}\u00a0assist${numbers.assists === 1 ? "" : "s"}`);
  if (numbers.motm) parts.push(`${numbers.motm}\u00a0MOTM`);
  return parts.join(" · ");
}
