import { describe, expect, it } from "vitest";
import {
  comparePoints,
  decide,
  pointsBreakdown,
  scorePlayers,
  type PointsGame,
  type PointsLine,
  type PointsRow,
} from "./player-points";

function game(
  id: string,
  home: string,
  away: string,
  score: [number, number],
  motm: string | null = null,
  motmTeam: string | null = null,
): PointsGame {
  return {
    id,
    homeTeamId: home,
    awayTeamId: away,
    homeScore: score[0],
    awayScore: score[1],
    motmPlayerId: motm,
    motmTeamId: motmTeam,
  };
}

const line = (matchId: string, playerId: string, teamId: string, goals: number, assists = 0): PointsLine => ({
  matchId,
  playerId,
  teamId,
  goals,
  assists,
});

function row(over: Partial<PointsRow> & { playerId: string }): PointsRow {
  return {
    teamId: "T",
    points: 10,
    goals: 2,
    assists: 2,
    motm: 0,
    bestMatch: 5,
    clubMatches: 2,
    clubPoints: 3,
    ...over,
  };
}

describe("scorePlayers", () => {
  it("scores 3 a goal, 2 an assist and 2 for man of the match", () => {
    const games = [game("m1", "A", "B", [3, 1], "p1")];
    const lines = [line("m1", "p1", "A", 2, 1), line("m1", "p2", "B", 1)];
    const [first, second] = scorePlayers(games, lines);
    expect(first).toMatchObject({ playerId: "p1", points: 3 * 2 + 2 * 1 + 2, goals: 2, assists: 1, motm: 1 });
    expect(second).toMatchObject({ playerId: "p2", points: 3 });
  });

  it("counts every match, however many the club played", () => {
    const games = [
      game("m1", "A", "B", [1, 0]),
      game("m2", "A", "C", [1, 0]),
      game("m3", "B", "C", [2, 0]),
    ];
    const lines = [line("m1", "pa", "A", 1), line("m2", "pa", "A", 1), line("m3", "pb", "B", 1, 1)];
    const ranked = scorePlayers(games, lines);
    expect(ranked.map((r) => [r.playerId, r.points])).toEqual([
      ["pa", 6],
      ["pb", 5],
    ]);
  });

  it("gives a man of the match with no goals or assists the club the reader found", () => {
    const games = [game("m1", "A", "B", [0, 0], "keeper", "B")];
    const [only] = scorePlayers(games, []);
    expect(only).toMatchObject({ playerId: "keeper", teamId: "B", points: 2, motm: 1, clubMatches: 1, clubPoints: 1 });
  });

  it("keeps a man of the match whose club is unknown, with no club numbers", () => {
    const [only] = scorePlayers([game("m1", "A", "B", [0, 0], "ghost")], []);
    expect(only).toMatchObject({ playerId: "ghost", teamId: null, clubMatches: null, clubPoints: null });
  });

  it("adds a goal and man of the match in the same match into one match total", () => {
    const games = [game("m1", "A", "B", [2, 0], "p1"), game("m2", "A", "C", [1, 1])];
    const lines = [line("m1", "p1", "A", 2), line("m2", "p1", "A", 1)];
    const [first] = scorePlayers(games, lines);
    expect(first).toMatchObject({ points: 6 + 2 + 3, bestMatch: 8, clubMatches: 2, clubPoints: 4 });
  });

  it("takes the club a player played most of the period's games for", () => {
    const games = [
      game("m1", "A", "B", [1, 0]),
      game("m2", "C", "B", [1, 0]),
      game("m3", "C", "A", [1, 0]),
    ];
    const lines = [line("m1", "mover", "A", 1), line("m2", "mover", "C", 1), line("m3", "mover", "C", 1)];
    expect(scorePlayers(games, lines)[0].teamId).toBe("C");
  });

  it("ignores lines from matches outside the period", () => {
    expect(scorePlayers([game("m1", "A", "B", [0, 0])], [line("elsewhere", "p", "A", 4)])).toEqual([]);
  });

  it("leaves out players with no points", () => {
    expect(scorePlayers([game("m1", "A", "B", [0, 0])], [line("m1", "p", "A", 0, 0)])).toEqual([]);
  });
});

describe("the tie-breaks, in order", () => {
  it("1. fewer club matches", () => {
    const a = row({ playerId: "a", clubMatches: 3 });
    const b = row({ playerId: "b", clubMatches: 2 });
    expect([a, b].sort(comparePoints)[0].playerId).toBe("b");
    expect(decide([b, a])).toMatchObject({ winner: b, tieBreak: "clubMatches" });
  });

  it("2. the better single match", () => {
    const a = row({ playerId: "a", bestMatch: 6 });
    const b = row({ playerId: "b", bestMatch: 8, motm: 0 });
    expect(decide([a, b].sort(comparePoints))).toMatchObject({ winner: b, tieBreak: "bestMatch" });
  });

  it("3. more man-of-the-match awards", () => {
    const a = row({ playerId: "a", motm: 1 });
    const b = row({ playerId: "b", motm: 2 });
    expect(decide([a, b].sort(comparePoints))).toMatchObject({ winner: b, tieBreak: "motm" });
  });

  it("4. better club results", () => {
    const a = row({ playerId: "a", clubPoints: 3 });
    const b = row({ playerId: "b", clubPoints: 4 });
    expect(decide([a, b].sort(comparePoints))).toMatchObject({ winner: b, tieBreak: "clubForm" });
  });

  it("5. more goals", () => {
    const a = row({ playerId: "a", goals: 2 });
    const b = row({ playerId: "b", goals: 3 });
    expect(decide([a, b].sort(comparePoints))).toMatchObject({ winner: b, tieBreak: "goals" });
  });

  it("6. still level: no automatic winner, the admins decide", () => {
    const a = row({ playerId: "a" });
    const b = row({ playerId: "b" });
    const c = row({ playerId: "c", points: 4 });
    expect(decide([a, b, c])).toEqual({ winner: null, tied: [a, b], tieBreak: null });
  });

  it("points come first, and a clear winner needs no tie-break", () => {
    const a = row({ playerId: "a", points: 9, clubMatches: 1, bestMatch: 9, motm: 3 });
    const b = row({ playerId: "b", points: 10 });
    expect(decide([a, b].sort(comparePoints))).toEqual({ winner: b, tied: [], tieBreak: null });
  });

  it("a player with an unknown club loses the club-matches step", () => {
    const a = row({ playerId: "a", teamId: null, clubMatches: null, clubPoints: null });
    const b = row({ playerId: "b", clubMatches: 4 });
    expect([a, b].sort(comparePoints)[0].playerId).toBe("b");
  });

  it("nobody with points, no winner", () => {
    expect(decide([])).toEqual({ winner: null, tied: [], tieBreak: null });
  });
});

describe("Season 09, Gameweek 1 shape: three on 14 points", () => {
  /*
    Maza (RAVENIX) 11 + 3, Forlán (Astral) 11 + 3, Adriano 8 + 6. Adriano
    drops out on the best single match; Maza and Forlán have one man of the
    match each; RAVENIX took 4 points from 2 games, Astral 3 from 2.
  */
  const games = [
    game("r1", "RAV", "X", [3, 0], "maza"),
    game("r2", "Y", "RAV", [1, 1]),
    game("a1", "AST", "Z", [4, 1], "forlan"),
    game("a2", "W", "AST", [2, 0]),
    game("m1", "MYS", "V", [2, 0], "adriano"),
    game("m2", "MYS", "U", [2, 1]),
  ];
  const lines = [
    line("r1", "maza", "RAV", 3),
    line("r2", "maza", "RAV", 1),
    line("a1", "forlan", "AST", 3),
    line("a2", "forlan", "AST", 1),
    line("m1", "adriano", "MYS", 2),
    line("m2", "adriano", "MYS", 0, 3),
  ];

  it("gives it to Maza on club results", () => {
    const ranked = scorePlayers(games, lines);
    expect(ranked.slice(0, 3).map((r) => [r.playerId, r.points, r.bestMatch])).toEqual([
      ["maza", 14, 11],
      ["forlan", 14, 11],
      ["adriano", 14, 8],
    ]);
    expect(decide(ranked)).toMatchObject({ winner: { playerId: "maza" }, tieBreak: "clubForm" });
  });
});

describe("pointsBreakdown", () => {
  it("names the parts that are not zero", () => {
    expect(pointsBreakdown({ goals: 4, assists: 1, motm: 1 })).toBe("4\u00a0goals · 1\u00a0assist · 1\u00a0MOTM");
    expect(pointsBreakdown({ goals: 0, assists: 3, motm: 0 })).toBe("3\u00a0assists");
    expect(pointsBreakdown({ goals: null, assists: null, motm: null })).toBe("");
  });
});
