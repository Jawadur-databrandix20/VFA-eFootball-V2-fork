-- 0060 · MVP of the Season (2026-12-17).
--
-- The owner's ask: a Player of the Week worked out automatically every
-- Gameweek, and an MVP of the Season the same way, each with an admin override.
-- The working-out happens in the app (src/lib/player-points.ts), from the
-- results; nothing is stored for it. What is stored is the override, in the
-- table that already holds the hand-picked awards:
--
--   * player_of_the_week rows: an admin's pick for a Gameweek (unchanged);
--   * player_of_the_season rows, new: an admin's pick for a season's MVP.
--
-- No row means "use the automatic one"; deleting the row returns to it.
--
-- Additive: a new enum value, a nullable column, a wider check, an index, a
-- season lock, and the award guard learning the new kind. Existing rows are
-- untouched (all 17 are player_of_the_week, which the new check still admits).

set local lock_timeout = '5s';

-- A new enum value cannot be used in the transaction that adds it, so nothing
-- below compares `kind` with it as an enum: the check reads kind::text, and the
-- guard function is only compiled when it first runs, after the commit.
alter type player_award_kind add value if not exists 'player_of_the_season';

alter table player_awards
  add column season_id uuid references seasons (id) on delete cascade;

alter table player_awards drop constraint player_awards_parent_matches_kind;
alter table player_awards add constraint player_awards_parent_matches_kind check (
  (kind::text = 'player_of_the_week'
     and gameweek_id is not null and competition_id is null and season_id is null)
  or (kind::text = 'player_of_the_tournament'
     and competition_id is not null and gameweek_id is null and season_id is null)
  or (kind::text = 'player_of_the_season'
     and season_id is not null and gameweek_id is null and competition_id is null)
);

create unique index player_awards_one_per_season
  on player_awards (season_id) where season_id is not null;

-- A closed season is read-only, as its Gameweek and competition awards are.
create trigger player_awards_season_lock
  before insert or update or delete on player_awards
  for each row execute function public.enforce_season_lock('season_id', 'season');

-- The guard (0040's body) plus the season kind: the club is the one the player
-- played most of that season's matches for, from the stat lines, else their
-- squad that season, else their club now if it played in the season.
create or replace function public.enforce_player_award()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  player_team uuid;
begin
  if public.is_internal_write() then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.player_id = old.player_id
     and new.kind = old.kind
     and new.gameweek_id is not distinct from old.gameweek_id
     and new.competition_id is not distinct from old.competition_id
     and new.season_id is not distinct from old.season_id then
    new.team_id := old.team_id;
    new.club_name := old.club_name;
    return new;
  end if;

  if new.kind::text = 'player_of_the_week' then
    select s.team_id into player_team
    from matches m
    cross join lateral public.match_squads(m.id) s
    where m.gameweek_id = new.gameweek_id
      and m.status = 'played'
      and s.player_id = new.player_id
    order by s.priority
    limit 1;

    if player_team is null then
      raise exception 'That player''s club has no played match in this Gameweek';
    end if;
  elsif new.kind::text = 'player_of_the_season' then
    select x.team_id into player_team
    from player_match_stats x
    join competitions c on c.id = x.competition_id
    where c.season_id = new.season_id
      and x.player_id = new.player_id
    group by x.team_id
    order by count(*) desc
    limit 1;

    if player_team is null then
      select r.team_id into player_team
      from roster_memberships r
      where r.season_id = new.season_id
        and r.player_id = new.player_id
      order by (r.left_on is null) desc, r.joined_on desc nulls last
      limit 1;
    end if;

    if player_team is null then
      select p.team_id into player_team
      from players p
      where p.id = new.player_id
        and exists (
          select 1 from competition_teams ct
          join competitions c on c.id = ct.competition_id
          where c.season_id = new.season_id and ct.team_id = p.team_id
        );
    end if;

    if player_team is null then
      raise exception 'That player did not play for a club in this season';
    end if;
  else
    select ct.team_id into player_team
    from competitions c
    join competition_teams ct on ct.competition_id = c.id
    left join players p on p.id = new.player_id and p.team_id = ct.team_id
    left join roster_memberships r on r.player_id = new.player_id
                                  and r.team_id = ct.team_id
                                  and r.season_id = c.season_id
    where c.id = new.competition_id
      and (p.id is not null or r.id is not null)
    order by (p.id is not null) desc, (r.left_on is null) desc, r.joined_on desc nulls last
    limit 1;

    if player_team is null then
      raise exception 'That player''s club is not in this competition';
    end if;
  end if;

  new.team_id := player_team;
  new.club_name := (select name from teams where id = player_team);

  return new;
end;
$$;
