/**
 * MVP of the Season (migration 0060): the admin's pick for a season's MVP is a
 * player_awards row of the new kind, one per season, with the club worked out
 * by the guard and locked once the season is closed. The two older kinds still
 * behave as before.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { as, freshDb, grantCapability, makeProfile } from "./harness";

let db: PGlite;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await db?.close();
});

async function q<T>(sql: string, params: unknown[] = []) {
  const { rows } = await db.query<T>(sql, params);
  return rows;
}

const svc = (sql: string, params: unknown[] = []) =>
  as(db, { role: "service_role" }, (d) => d.query(sql, params));

/**
 * A season with one cup of clubs A, B and C, a Gameweek, a played match
 * A v B in it, and player P, who scored for A in that match and has since
 * moved to C.
 */
async function world() {
  const tag = randomUUID().slice(0, 8);
  const [season] = await q<{ id: string }>(
    `insert into seasons (number, name, slug, status)
     values ((select coalesce(max(number), 0) + 1 from seasons), $1, $1, 'upcoming') returning id`,
    [`probe-${tag}`],
  );
  const [comp] = await q<{ id: string }>(
    `insert into competitions (season_id, code, name, slug, format)
     values ($1, 'VCC', 'Probe cup', $2, 'knockout') returning id`,
    [season.id, `probe-${tag}`],
  );
  const [stage] = await q<{ id: string }>(
    "insert into stages (competition_id, name, type) values ($1, 'Knockout', 'knockout') returning id",
    [comp.id],
  );
  const [gw] = await q<{ id: string }>(
    `insert into gameweeks (season_id, number, start_date, deadline)
     values ($1, 1, '2026-01-01', '2026-01-08') returning id`,
    [season.id],
  );
  const teams: string[] = [];
  for (const name of ["Alpha", "Bravo", "Charlie"]) {
    const [t] = await q<{ id: string }>(
      "insert into teams (name, short_name, slug) values ($1, $2, $1) returning id",
      [`${name} ${tag}`, name.slice(0, 3).toUpperCase()],
    );
    teams.push(t.id);
    await db.query("insert into competition_teams (competition_id, team_id) values ($1, $2)", [
      comp.id,
      t.id,
    ]);
  }
  const [a, b, c] = teams;
  const {
    rows: [m],
  } = await as(db, { role: "service_role" }, (d) =>
    d.query<{ id: string }>(
      `insert into matches (competition_id, stage_id, gameweek_id, home_team_id, away_team_id)
       values ($1, $2, $3, $4, $5) returning id`,
      [comp.id, stage.id, gw.id, a, b],
    ),
  );
  await svc("update matches set status = 'played', home_score = 2, away_score = 0 where id = $1", [
    m.id,
  ]);
  const [p] = await q<{ id: string }>(
    "insert into players (team_id, name, position) values ($1, 'Probe Player', 'FW') returning id",
    [a],
  );
  await db.query(
    `insert into roster_memberships (season_id, team_id, player_id, name, position)
     values ($1, $2, $3, 'Probe Player', 'FW')`,
    [season.id, a, p.id],
  );
  await svc(
    `insert into player_match_stats (match_id, competition_id, team_id, player_id, goals, assists)
     values ($1, $2, $3, $4, 2, 0)`,
    [m.id, comp.id, a, p.id],
  );
  // He has moved on since: the award still names the club he played for.
  await svc("update players set team_id = $2 where id = $1", [p.id, c]);
  return { season: season.id, comp: comp.id, gw: gw.id, a, b, c, match: m.id, player: p.id, tag };
}

async function seasonAward(seasonId: string, playerId: string) {
  const [row] = await q<{ id: string; team_id: string; club_name: string }>(
    `insert into player_awards (kind, season_id, player_id, subject_name)
     values ('player_of_the_season', $1, $2, 'Probe Player') returning id, team_id, club_name`,
    [seasonId, playerId],
  );
  return row;
}

describe("MVP of the Season override", () => {
  it("takes the club he played the season for, not the one he is at now", async () => {
    const w = await world();
    const award = await seasonAward(w.season, w.player);
    expect(award.team_id).toBe(w.a);
    expect(award.club_name).toBe(`Alpha ${w.tag}`);
  });

  it("allows one per season", async () => {
    const w = await world();
    await seasonAward(w.season, w.player);
    await expect(seasonAward(w.season, w.player)).rejects.toThrow(/player_awards_one_per_season/);
  });

  it("must name a season and nothing else", async () => {
    const w = await world();
    await expect(
      db.query(
        `insert into player_awards (kind, player_id, subject_name)
         values ('player_of_the_season', $1, 'Probe Player')`,
        [w.player],
      ),
      // The guard runs first and finds no season to look in.
    ).rejects.toThrow(/did not play for a club in this season/);
    await expect(
      db.query(
        `insert into player_awards (kind, season_id, gameweek_id, player_id, subject_name)
         values ('player_of_the_season', $1, $2, $3, 'Probe Player')`,
        [w.season, w.gw, w.player],
      ),
    ).rejects.toThrow(/player_awards_parent_matches_kind/);
    await expect(
      db.query(
        `insert into player_awards (kind, season_id, gameweek_id, player_id, subject_name)
         values ('player_of_the_week', $1, $2, $3, 'Probe Player')`,
        [w.season, w.gw, w.player],
      ),
    ).rejects.toThrow(/player_awards_parent_matches_kind/);
  });

  it("refuses a player who did not play in the season", async () => {
    const w = await world();
    const [stranger] = await q<{ id: string }>(
      "insert into players (name, position) values ('Nobody', 'DF') returning id",
    );
    await expect(seasonAward(w.season, stranger.id)).rejects.toThrow(
      /did not play for a club in this season/,
    );
  });

  it("falls back to the squad when he has no stat line", async () => {
    const w = await world();
    const [quiet] = await q<{ id: string }>(
      "insert into players (team_id, name, position) values ($1, 'Quiet', 'GK') returning id",
      [w.b],
    );
    await db.query(
      `insert into roster_memberships (season_id, team_id, player_id, name, position)
       values ($1, $2, $3, 'Quiet', 'GK')`,
      [w.season, w.b, quiet.id],
    );
    const award = await seasonAward(w.season, quiet.id);
    expect(award.team_id).toBe(w.b);
  });

  it("a note edit keeps the club; deleting returns to the automatic pick", async () => {
    const w = await world();
    const award = await seasonAward(w.season, w.player);
    await db.query("update player_awards set note = 'Twelve goals' where id = $1", [award.id]);
    const [row] = await q<{ team_id: string; note: string }>(
      "select team_id, note from player_awards where id = $1",
      [award.id],
    );
    expect(row).toEqual({ team_id: w.a, note: "Twelve goals" });
    await db.query("delete from player_awards where id = $1", [award.id]);
    const [{ n }] = await q<{ n: number }>(
      "select count(*)::int as n from player_awards where season_id = $1",
      [w.season],
    );
    expect(n).toBe(0);
  });

  it("is locked once the season is closed", async () => {
    const w = await world();
    const sub = await makeProfile(db, { role: "admin" });
    await grantCapability(db, sub, "results.enter");
    await svc("update seasons set status = 'completed' where id = $1", [w.season]);
    await expect(
      as(db, { role: "authenticated", sub }, (d) =>
        d.query(
          `insert into player_awards (kind, season_id, player_id, subject_name)
           values ('player_of_the_season', $1, $2, 'Probe Player')`,
          [w.season, w.player],
        ),
      ),
    ).rejects.toThrow(/Season is closed and read-only/);
  });

  it("an admin with results.enter can set and clear it; others cannot", async () => {
    const w = await world();
    const sub = await makeProfile(db, { role: "admin" });
    await grantCapability(db, sub, "results.enter");
    await as(db, { role: "authenticated", sub }, (d) =>
      d.query(
        `insert into player_awards (kind, season_id, player_id, subject_name)
         values ('player_of_the_season', $1, $2, 'Probe Player')`,
        [w.season, w.player],
      ),
    );
    const other = await makeProfile(db, { role: "admin" });
    await grantCapability(db, other, "gameweeks.manage");
    const { rows } = await as(db, { role: "authenticated", sub: other }, (d) =>
      d.query("delete from player_awards where season_id = $1 returning id", [w.season]),
    );
    expect(rows).toHaveLength(0);
    const { rows: gone } = await as(db, { role: "authenticated", sub }, (d) =>
      d.query("delete from player_awards where season_id = $1 returning id", [w.season]),
    );
    expect(gone).toHaveLength(1);
  });
});

describe("the older kinds are unchanged", () => {
  it("a Gameweek award still takes the club from that week's squads", async () => {
    const w = await world();
    const [row] = await q<{ team_id: string }>(
      `insert into player_awards (kind, gameweek_id, player_id, subject_name)
       values ('player_of_the_week', $1, $2, 'Probe Player') returning team_id`,
      [w.gw, w.player],
    );
    // Not C, where he is now: A, whom he played for that week (match_squads).
    expect(row.team_id).toBe(w.a);
  });

  it("a tournament award still needs a club in the competition", async () => {
    const w = await world();
    const [row] = await q<{ team_id: string }>(
      `insert into player_awards (kind, competition_id, player_id, subject_name)
       values ('player_of_the_tournament', $1, $2, 'Probe Player') returning team_id`,
      [w.comp, w.player],
    );
    expect([w.a, w.c]).toContain(row.team_id);
  });
});
