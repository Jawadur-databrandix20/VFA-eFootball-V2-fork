#!/usr/bin/env node
/**
 * Proves the filters filter.
 *
 * A search box that renders is not a search box that works, and the failure is
 * quiet: a filter that is silently ignored shows the full list, which looks
 * exactly like a filter that matched everything. So each list is asked three
 * questions against real data:
 *
 *   1. a term taken from a row actually in the list narrows it, and that row
 *      survives
 *   2. a term matching nothing empties it — rather than falling back to
 *      everything, which is the failure mode that hides a broken filter
 *   3. a hand-edited `?sort=` does not error, because the sort column reaches
 *      a SQL `order by` and must never be whatever the URL said
 *
 *   SMOKE_BASE_URL=http://localhost:3001 node scripts/filter-check.mjs
 */

import { createClient } from "@supabase/supabase-js";
import { loadEnv, requireEnv } from "./lib/env.mjs";
import { BASE, assertOurApp } from "./lib/base-url.mjs";
import { signInCookie } from "./lib/session.mjs";

loadEnv();

const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = requireEnv(
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
);

const db = createClient(
  NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY ?? NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false } },
);

/** A term nothing can match, without tripping the escaping. */
const NONSENSE = "zzqxwv";

let passed = 0;
const failed = [];

function check(name, ok, detail = "") {
  if (ok) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed.push(name);
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/**
 * Nothing to check, which is not the same as a failure.
 *
 * A list with no rows in it cannot prove its filter works, and calling that a
 * failure teaches everyone to ignore the run. Season 09 was emptied on 28
 * August and three checks went red at once — all of them about a live season
 * that no longer had anything in it. Said out loud instead, and counted apart.
 */
const uncovered = [];
function skip(name, why) {
  uncovered.push(`${name} — ${why}`);
  console.log(`SKIP  ${name} — ${why}`);
}

async function get(path, cookie) {
  const response = await fetch(`${BASE}${path}`, {
    headers: cookie ? { cookie } : {},
    cache: "no-store",
    redirect: "manual",
  });
  return { status: response.status, body: await response.text() };
}

/**
 * How many rows the list rendered.
 *
 * The empty state sits inside a table row so it can span the columns, so a
 * list showing "nothing matched" still contains one `table-row`. `isEmpty`
 * is the honest question, and the two together separate "no results" from
 * "the filter was ignored".
 */
function rowCount(html) {
  if (isEmpty(html)) return 0;
  const body = html.slice(html.indexOf('data-slot="table-body"'));
  return (body.match(/data-slot="table-row"/g) ?? []).length;
}

/**
 * Rows in a list built from cards rather than a table.
 *
 * Unlike rowCount this does not consult the empty state, and must not: a page
 * can hold two lists — Matchday has "still to play" above "played" — and a
 * filter that empties one while filling the other is working, not broken. A
 * card is a card; an empty state is not one, so counting them is enough. That
 * the empty state appears when nothing matches is a separate assertion below.
 */
function counting(marker) {
  return (html) => (html.match(new RegExp(marker, "g")) ?? []).length;
}

const matchCards = counting('data-slot="match-card"');
const teamCards = counting('data-slot="team-card"');
const newsCards = counting('data-slot="news-card"');
const playerCards = counting('data-slot="player-card"');
/** `/players/<uuid>` in a rendered page — built here so the source stays plain. */
const PLAYER_HREF = new RegExp("/players/([0-9a-f-]{36})", "g");
const managerCards = counting('data-slot="manager-card"');

/** Did the page render the empty state? */
function isEmpty(html) {
  return html.includes('data-empty="true"');
}

/**
 * One list, three questions.
 *
 * `term` has to come from the data rather than be invented, or the test only
 * proves the page renders when nothing matches.
 */
async function assertList({ name, path, term, count = rowCount, cookie }) {
  const separator = path.includes("?") ? "&" : "?";

  const all = await get(path, cookie);
  if (all.status !== 200) {
    check(`${name}: reachable`, false, `status ${all.status}`);
    return;
  }
  const total = count(all.body);
  check(`${name}: has rows to filter`, total > 0, `${total} rows`);
  if (total === 0) return;

  const hit = await get(`${path}${separator}q=${encodeURIComponent(term)}`, cookie);
  const narrowed = count(hit.body);
  check(
    `${name}: "${term}" narrows ${total} → ${narrowed}`,
    hit.status === 200 && narrowed > 0 && narrowed < total,
    `status ${hit.status}, ${narrowed} rows`,
  );

  const miss = await get(`${path}${separator}q=${NONSENSE}`, cookie);
  check(
    `${name}: a term matching nothing empties the list`,
    miss.status === 200 && count(miss.body) === 0 && isEmpty(miss.body),
    `${count(miss.body)} rows, empty state ${isEmpty(miss.body) ? "shown" : "missing"}` +
      ` — a filter that is silently ignored returns the full list instead`,
  );

  const evil = await get(
    `${path}${separator}sort=${encodeURIComponent("name; drop table teams")}&dir=sideways`,
    cookie,
  );
  check(
    `${name}: a hand-edited sort is refused, not run`,
    evil.status === 200 && count(evil.body) === total,
    `status ${evil.status}`,
  );
}

await assertOurApp();

const cookie = await signInCookie({
  url: NEXT_PUBLIC_SUPABASE_URL,
  key: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  email: process.env.ADMIN_EMAIL,
  password: process.env.ADMIN_PASSWORD,
});

if (!cookie) {
  console.error("\nCould not sign in — set ADMIN_EMAIL and ADMIN_PASSWORD.\n");
  process.exit(1);
}

// Terms come from the database so the assertions are about real rows.
const { data: team } = await db.from("teams").select("name").limit(1).maybeSingle();

/**
 * A club that plays in the season the site is currently showing.
 *
 * `teams` in row order is not that. It returned Apex Aces once — whose last
 * match was Season 05 — and every match list "failed" to narrow, because the
 * filter was working perfectly and the honest answer was zero. A check that
 * fails on correct behaviour teaches you to ignore it, so the term has to come
 * from a match rather than from the club list.
 */
const { data: liveSeason } = await db
  .from("seasons")
  .select("id")
  .eq("status", "active")
  .maybeSingle();

const { data: playing } = liveSeason
  ? await db
      .from("matches")
      .select("home:home_team_id(name), competitions!inner(season_id)")
      .eq("competitions.season_id", liveSeason.id)
      .not("home_team_id", "is", null)
      .limit(1)
      .maybeSingle()
  : { data: null };

/**
 * One word that means one club, shortened to a prefix.
 *
 * Four characters of the name was the rule until Season 8 arrived. "The "
 * matches two clubs; worse, `matchesText` splits a query on spaces and asks
 * only that every word appear *somewhere*, so "The D" matched every fixture
 * involving a club with "the" in it and another with a "d" — 40 rows before
 * the search and 40 after, and a working filter looking broken.
 *
 * So: a whole word no other club uses, cut back to four characters while it
 * stays unique. Still a prefix, which is the point of the original rule — an
 * exact match would pass even if the filter were doing equality rather than
 * contains — but a prefix of one word, never one that spans a space.
 */
function distinguishing(name, others) {
  const rivals = others.filter((other) => other !== name).map((o) => o.toLowerCase());
  const unique = (text) => !rivals.some((rival) => rival.includes(text.toLowerCase()));

  for (const word of [...name.split(/\s+/)].sort((a, b) => b.length - a.length)) {
    if (word.length < 4 || !unique(word)) continue;
    for (let n = 4; n <= word.length; n++) {
      if (unique(word.slice(0, n))) return word.slice(0, n);
    }
  }
  return name;
}

const { data: allClubNames } = await db.from("teams").select("name");
const clubNames = (allClubNames ?? []).map((t) => t.name);

const playingTeam = playing?.home?.name ?? null;
const playingTerm = playingTeam ? distinguishing(playingTeam, clubNames) : null;
const { data: player } = await db.from("players").select("name").limit(1).maybeSingle();
const { data: manager } = await db.from("managers").select("name").limit(1).maybeSingle();
const { data: article } = await db.from("news").select("title").limit(1).maybeSingle();

console.log("\nAdmin lists\n");

if (team) {
  await assertList({
    name: "/admin/teams",
    path: "/admin/teams",
    // A prefix, not the whole name: an exact match would pass even if the
    // filter were doing equality rather than contains.
    term: team.name.slice(0, 4),
    cookie,
  });
}

if (player) {
  await assertList({
    name: "/admin/players",
    path: "/admin/players",
    term: player.name.slice(0, 4),
    cookie,
  });
}

if (manager) {
  await assertList({
    name: "/admin/managers",
    path: "/admin/managers",
    term: manager.name.slice(0, 4),
    cookie,
  });
}

if (article) {
  await assertList({
    name: "/admin/news",
    path: "/admin/news",
    term: article.title.slice(0, 5),
    cookie,
  });
}

if (playingTeam) {
  await assertList({
    name: "/admin/matches",
    path: "/admin/matches",
    term: playingTerm,
    cookie,
  });
}

/**
 * Paging and sorting on `/admin/matches`.
 *
 * The list is ordered in the page and then sliced, because PostgREST cannot
 * order parent rows by a joined column and the order this list wants —
 * Gameweek, then competition, then round — lives entirely on other tables.
 * That makes one thing worth proving rather than assuming: **page 2 continues
 * page 1**. Slicing an unordered set gives fifty arbitrary rows sorted after
 * the fact, and every page would then show some of the same matches while
 * others were unreachable.
 */
{
  const first = await get("/admin/matches", cookie);
  const firstRows = rowCount(first.body);
  const ids = (html) => [
    ...new Set([...html.matchAll(/\/admin\/matches\/([0-9a-f-]{36})/g)].map((m) => m[1])),
  ];

  check(
    "/admin/matches: a page is capped, not the whole season",
    first.status === 200 && firstRows === 50,
    `${firstRows} rows on page 1`,
  );

  const second = await get("/admin/matches?page=2", cookie);
  const onOne = ids(first.body);
  const onTwo = ids(second.body);
  const overlap = onTwo.filter((id) => onOne.includes(id));

  check(
    "/admin/matches: page 2 has rows of its own",
    second.status === 200 && rowCount(second.body) > 0,
    `status ${second.status}, ${rowCount(second.body)} rows`,
  );
  check(
    "/admin/matches: page 2 continues page 1 rather than repeating it",
    overlap.length === 0,
    `${overlap.length} match(es) on both pages — the slice is not over an ordered set`,
  );

  const far = await get("/admin/matches?page=999", cookie);
  check(
    "/admin/matches: a page past the end says so instead of erroring",
    far.status === 200 && rowCount(far.body) === 0 && isEmpty(far.body),
    `status ${far.status}, ${rowCount(far.body)} rows`,
  );

  const sorted = await get("/admin/matches?sort=status&dir=desc", cookie);
  check(
    "/admin/matches: sorting by a column reorders the list",
    sorted.status === 200 &&
      rowCount(sorted.body) === firstRows &&
      ids(sorted.body)[0] !== onOne[0],
    `status ${sorted.status}, first row ${ids(sorted.body)[0] === onOne[0] ? "unchanged" : "moved"}`,
  );

  const carried = await get(
    `/admin/matches?status=played&page=2`,
    cookie,
  );
  check(
    "/admin/matches: paging keeps the filter",
    carried.status === 200 && !carried.body.includes(">Scheduled<"),
    "a scheduled match on page 2 of a played-only list means the filter was dropped",
  );
}

/**
 * `/admin/awards` — the one question it gets asked.
 *
 * Nineteen identical cards with no way to tell which were done. The filter is
 * only useful if it actually narrows, and only honest if it says so when the
 * answer is none.
 */
{
  // Gameweek cards only. The player-of-the-tournament cards above them are one
  // per competition and are not what this filter is about.
  const weekCards = counting('data-award="week"');

  const all = await get("/admin/awards", cookie);
  const total = weekCards(all.body);
  check(
    "/admin/awards: has Gameweeks to award",
    all.status === 200 && total > 0,
    `${total} Gameweek cards`,
  );

  if (total > 0) {
    const waiting = await get("/admin/awards?state=awaiting", cookie);
    const chosen = await get("/admin/awards?state=chosen", cookie);
    check(
      "/admin/awards: needs-a-decision and has-a-winner account for every Gameweek",
      waiting.status === 200 &&
        chosen.status === 200 &&
        weekCards(waiting.body) + weekCards(chosen.body) === total,
      `${weekCards(waiting.body)} + ${weekCards(chosen.body)} vs ${total} — ` +
        "the two halves must add up, or the filter is hiding a week from both",
    );
  }
}

/**
 * The participants picker.
 *
 * Every club on screen with a tick, and the enrolled ones already ticked —
 * which is the whole difference from the dropdown it replaced. If the page
 * ever renders only the enrolled ones, this is what says so.
 */
{
  /*
    Active clubs, not every club that ever existed.

    This counted all of them until 27 August, when making a club inactive
    started meaning something: it is no longer offered when a season is built.
    Counting the whole table made this check fail on the fix.
  */
  const { count: clubs } = await db
    .from("teams")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");

  /*
    A competition in a season that is still open.

    A completed season's participants are not editable, so its page renders no
    checkboxes at all — and `competitions.limit(1)` returns a Season 01 one now
    that Season 09 has been emptied. The check was asserting against a screen
    that is correctly read-only.
  */
  const { data: competition } = await db
    .from("competitions")
    .select("id, slug, seasons!inner(status)")
    .neq("seasons.status", "completed")
    .limit(1)
    .maybeSingle();

  if (!competition) {
    skip(
      "/admin/competitions/:slug: the participant picker",
      "no competition in a season that is still open",
    );
  } else if (competition && clubs) {
    const { count: enrolled } = await db
      .from("competition_teams")
      .select("id", { count: "exact", head: true })
      .eq("competition_id", competition.id);

    // The tab has to be named, because tabs only render the panel that is
    // open — which is also why this is worth asserting from the server rather
    // than trusting that the panel exists somewhere in the client bundle.
    const page = await get(
      "/admin/competitions/" + competition.slug + "?tab=participants",
      cookie,
    );
    // Substring, not a regex over attribute syntax: the payload carries this
    // as escaped JSON, so `type="checkbox"` never appears in that shape.
    const occurrences = (needle) => page.body.split(needle).length - 1;
    const boxes = occurrences("checkbox");
    // React renders a checked box as the bare HTML attribute, `checked=""`.
    const ticked = occurrences("checked=");

    check(
      "/admin/competitions/:slug: every active club is on screen to tick",
      page.status === 200 && boxes >= clubs,
      boxes + " checkboxes for " + clubs + " active clubs",
    );
    /*
      An inactive club that is *not* already enrolled here.

      The distinction is the whole rule: an inactive club already in a
      competition stays on the list, because the picker saves exactly what is
      ticked and hiding it would quietly drop it. Picking any inactive club
      failed on Apex Aces, which is inactive and genuinely enrolled in the
      Season 05 competition this check happened to choose.
    */
    const { data: enrolledHere } = await db
      .from("competition_teams")
      .select("team_id")
      .eq("competition_id", competition.id);
    const inside = new Set((enrolledHere ?? []).map((row) => row.team_id));

    const { data: inactive } = await db
      .from("teams")
      .select("id, name")
      .eq("status", "retired");
    const outsider = (inactive ?? []).find((club) => !inside.has(club.id));

    if (outsider) {
      check(
        "/admin/competitions/:slug: an inactive club is not offered",
        !page.body.includes(outsider.name),
        outsider.name + " is still listed",
      );
    }
    check(
      "/admin/competitions/:slug: the enrolled ones arrive ticked",
      ticked >= (enrolled ?? 0) && ticked <= clubs,
      ticked + " ticked, " + enrolled + " enrolled",
    );
  }
}

/**
 * The activity log: the page that exists to answer "who changed that", so its
 * filters are the feature rather than a convenience on top of one.
 */
{
  const auditCards = counting('data-slot="audit-entry"');
  const { data: entry } = await db
    .from("audit_log")
    .select("actor_name, action")
    .limit(1)
    .maybeSingle();

  if (entry) {
    await assertList({
      name: "/admin/audit",
      path: "/admin/audit",
      term: entry.action.slice(0, 5),
      count: auditCards,
      cookie,
    });

    const byActor = await get(
      "/admin/audit?actor=" + encodeURIComponent(entry.actor_name),
      cookie,
    );
    check(
      "/admin/audit: filters to one admin",
      byActor.status === 200 && auditCards(byActor.body) > 0,
      "status " + byActor.status,
    );

    // A window that ended before anything happened has to come back empty,
    // not fall through to everything.
    const impossible = await get("/admin/audit?from=1990-01-01&to=1990-01-02", cookie);
    check(
      "/admin/audit: a date range with nothing in it comes back empty",
      impossible.status === 200 && isEmpty(impossible.body),
      auditCards(impossible.body) + " entries in a window before the log existed",
    );
  }
}

/**
 * The draft rulebook: the same search over the editable tree, and the one
 * place where a feature has to be *withdrawn* — a point can only be moved
 * relative to siblings that are on screen, so a filtered tree cannot offer it.
 */
{
  const full = await get("/admin/rules", cookie);
  const hit = await get("/admin/rules?q=substitute", cookie);
  const miss = await get("/admin/rules?q=" + NONSENSE, cookie);

  check(
    "/admin/rules: a search narrows the draft",
    hit.status === 200 && hit.body.length < full.body.length / 2,
    `${(full.body.length / 1024).toFixed(0)}kb → ${(hit.body.length / 1024).toFixed(0)}kb`,
  );
  check(
    "/admin/rules: a term matching nothing says so",
    miss.status === 200 && isEmpty(miss.body),
    "empty state missing",
  );
  check(
    "/admin/rules: reordering is offered",
    full.body.includes("Move up") && full.body.includes("Move down"),
    "move controls missing from the unfiltered tree",
  );
  // The default view is one part, so the whole draft has to be asked for by
  // name — and it is the only view where a section can be moved past another.
  const everything = await get("/admin/rules?part=all", cookie);
  check(
    "/admin/rules: one part by default, the whole draft on request",
    full.body.length < everything.body.length / 4,
    (full.body.length / 1024).toFixed(0) +
      "kb vs " +
      (everything.body.length / 1024).toFixed(0) +
      "kb",
  );

  check(
    "/admin/rules: reordering is withdrawn while filtered",
    !hit.body.includes("Move up") && !hit.body.includes("Move down"),
    "a move would mean one thing on screen and another to the planner",
  );
}

console.log("\nPublic lists\n");

/**
 * The two directories, and the thing about `/players` worth proving.
 *
 * It holds 338 players and shows fifty, ordered by club — an order the
 * database cannot produce, because PostgREST orders embedded rows rather than
 * parent rows. So the page sorts the whole set and slices it, and the slice is
 * only honest if page 2 continues page 1. Slicing an unordered set would show
 * some players twice and leave others unreachable.
 */
{
  const { data: somebody } = await db
    .from("players")
    .select("name")
    .eq("status", "active")
    .not("team_id", "is", null)
    .limit(1)
    .maybeSingle();

  if (somebody) {
    await assertList({
      name: "/players",
      path: "/players",
      term: somebody.name.split(" ")[0],
      count: playerCards,
    });

    const first = await get("/players");
    const second = await get("/players?page=2");
    const ids = (html) => [
      ...new Set([...html.matchAll(PLAYER_HREF)].map((m) => m[1])),
    ];
    const onOne = ids(first.body);
    const onTwo = ids(second.body);
    const repeated = onTwo.filter((id) => onOne.includes(id));

    check(
      "/players: a page is capped, not the whole league",
      playerCards(first.body) === 50,
      `${playerCards(first.body)} cards on page 1`,
    );
    check(
      "/players: page 2 continues page 1 rather than repeating it",
      onTwo.length > 0 && repeated.length === 0,
      `${repeated.length} player(s) on both pages`,
    );

    const far = await get("/players?page=99");
    check(
      "/players: a page past the end says so",
      far.status === 200 && playerCards(far.body) === 0 && isEmpty(far.body),
      `${playerCards(far.body)} cards`,
    );

    const keepers = await get("/players?position=GK");
    check(
      "/players: the position filter narrows to goalkeepers",
      keepers.status === 200 &&
        playerCards(keepers.body) > 0 &&
        playerCards(keepers.body) < playerCards(first.body),
      `${playerCards(keepers.body)} goalkeepers`,
    );
  }
}

{
  const { data: boss } = await db.from("managers").select("name").limit(1).maybeSingle();

  if (boss) {
    await assertList({
      name: "/managers",
      path: "/managers",
      term: boss.name.split(" ")[0],
      count: managerCards,
    });

    /*
      And that every manager reaches a club. Seven of the twelve were attached
      to none until 29 August — the accounts existed and `teams.manager_id` did
      not — which showed as "No club" here and "no manager" on /teams.
    */
    const all = await get("/managers");
    check(
      "/managers: every manager has a club",
      all.status === 200 && !all.body.includes(">No club<"),
      "a manager with no club means teams.manager_id was never set",
    );
  }
}

if (team) {
  await assertList({
    name: "/teams",
    path: "/teams",
    term: team.name.slice(0, 4),
    count: teamCards,
  });

  // These show the live season only, so the term has to be a club in it.
  for (const path of ["/matchday", "/fixtures", "/results", "/schedule"]) {
    if (!playingTeam) continue;
    await assertList({
      name: path,
      path,
      term: playingTerm,
      count: matchCards,
    });
  }

  /*
    The all-time table: one row per club that has ever *played*.

    So the term comes from a match, not from `teams` in row order — which now
    returns Invincible Gunners, drafted in August with no match behind it, and
    a search for a club that is honestly absent narrowed 36 rows to 0. The same
    trap as `playingTeam` above, one list further down.
  */
  const { data: everPlayed } = await db
    .from("matches")
    .select("home:home_team_id(name)")
    .not("home_team_id", "is", null)
    .limit(1)
    .maybeSingle();

  if (everPlayed?.home?.name) {
    await assertList({
      name: "/records",
      path: "/records",
      term: everPlayed.home.name.slice(0, 4),
    });
  }
}

/**
 * The archive's own results page.
 *
 * It had pagination and nothing else for as long as it existed: 209 matches in
 * Season 06 over six pages with no way to find a club, while `/results` could
 * search the same season perfectly well. Two pages over one set of matches
 * must not have two different answers to "where is this club".
 */
{
  const { data: archived } = await db
    .from("seasons")
    .select("slug")
    .eq("status", "completed")
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (archived) {
    const path = `/seasons/${archived.slug}/results`;
    const page = await get(path);
    const played = (page.body.match(/\/matches\/[0-9a-f-]{36}/g) ?? [])[0];
    const club = played
      ? (
          await db
            .from("matches")
            .select("home:home_team_id(name)")
            .eq("id", played.replace("/matches/", ""))
            .maybeSingle()
        ).data?.home?.name
      : null;

    if (club) {
      await assertList({ name: path, path, term: club.slice(0, 4), count: matchCards });
    } else {
      check(`${path}: found a club to search for`, false, "no match on the first page");
    }
  }
}

/**
 * A club's own history, inside the tab that holds it.
 *
 * The list here is every match the club has played — 123 for the busiest of
 * them — so it carries the same search as everything else.
 */
if (team) {
  const { data: busiest } = await db
    .from("teams")
    .select("id, slug")
    .eq("slug", "astral-warriors")
    .maybeSingle();

  /*
    The term is one of that club's opponents, read from a real match.

    Its own name would match every row on its own page, and a season would
    match every row too — the list names one on each line. An opponent is the
    only thing on the page that some rows have and others do not.
  */
  const { data: met } = busiest
    ? await db
        .from("matches")
        .select("away:away_team_id(name)")
        .eq("home_team_id", busiest.id)
        .not("away_team_id", "is", null)
        .limit(1)
        .maybeSingle()
    : { data: null };

  if (busiest && met?.away?.name) {
    await assertList({
      name: "a club's history tab",
      path: `/teams/${busiest.slug}?tab=history`,
      term: met.away.name.slice(0, 4),
      count: matchCards,
    });
  }

  /*
    The squad tab, which has its own four params.

    They are `sq/pos/psort/pdir` rather than `q/sort/dir` because the opponents
    table on the same page already owns those — so the last check here is the
    one that matters: choosing a column in the squad must not disturb the
    opponents behind the other tab.
  */
  const { data: stocked } = await db
    .from("teams")
    .select("slug, players(id, position)")
    .limit(40);

  const club = (stocked ?? []).find((t) => (t.players ?? []).length >= 6);

  if (club) {
    const players = (html) => (html.match(/href="\/players\//g) ?? []).length;
    const path = `/teams/${club.slug}?tab=squad`;

    const whole = await get(path);
    const total = players(whole.body);
    check(`/teams/${club.slug}: the squad tab lists players`, total > 0, `${total}`);

    const keepers = club.players.filter((p) => p.position === "GK").length;
    const filtered = await get(`${path}&pos=GK`);
    check(
      "a squad narrows to one position",
      players(filtered.body) === keepers && keepers < total,
      `${players(filtered.body)} shown, ${keepers} keepers, ${total} in the squad`,
    );

    const nothing = await get(`${path}&sq=zzzqqq`);
    check(
      "a squad search matching nothing says so",
      /No player matches/.test(nothing.body),
      "no empty state",
    );

    const byName = await get(`${path}&psort=name`);
    const reversed = await get(`${path}&psort=name&pdir=desc`);
    const firstOf = (html) =>
      (html.match(/href="\/players\/[^"]*">([^<]*)</) ?? [])[1] ?? "";
    check(
      "a squad sorts by name, both ways",
      firstOf(byName.body) !== "" && firstOf(byName.body) !== firstOf(reversed.body),
      `${firstOf(byName.body)} vs ${firstOf(reversed.body)}`,
    );

    /*
      Two sortable tables, one page. Sorting the squad reorders the squad and
      leaves the opponents table exactly as it was — which is the whole reason
      the squad does not use `?sort=`.
    */
    const rowsOf = (html) => (html.match(/data-slot="table-row"/g) ?? []).length;
    const opponentsPlain = await get(`/teams/${club.slug}?tab=opponents`);
    const opponentsWhileSquadSorted = await get(
      `/teams/${club.slug}?tab=opponents&psort=name&pdir=desc`,
    );
    check(
      "sorting the squad leaves the opponents table alone",
      rowsOf(opponentsPlain.body) === rowsOf(opponentsWhileSquadSorted.body) &&
        opponentsPlain.body.length > 0,
      `${rowsOf(opponentsPlain.body)} vs ${rowsOf(opponentsWhileSquadSorted.body)} rows`,
    );
  }
}

/**
 * Standings, where a search narrows tables rather than rows.
 *
 * Deliberate, and worth pinning down: filtering the rows of a league table
 * leaves a club with a position and nothing around it, which is not a
 * position. So a matching club keeps its whole table, and only the tables it
 * does not appear in go away.
 */
{
  const tables = (html) => (html.match(/data-slot="table"/g) ?? []).length;

  const all = await get("/standings");
  const total = tables(all.body);
  if (total === 0) {
    // No live season, or one with no table in it yet. Nothing to narrow.
    skip("/standings: filtering", "no standings table on the page");
  } else {
    check("/standings: has tables to filter", total > 0, `${total} tables`);
  }

  if (total > 0 && playingTeam) {
    const hit = await get(`/standings?q=${encodeURIComponent(playingTerm)}`);
    const rows = (hit.body.match(/data-slot="table-row"/g) ?? []).length;
    const allRows = (all.body.match(/data-slot="table-row"/g) ?? []).length;

    check(
      `/standings: a club's table is kept whole`,
      tables(hit.body) > 0 && rows > 0 && rows <= allRows,
      `${tables(hit.body)} tables, ${rows} rows of ${allRows}`,
    );

    const miss = await get(`/standings?q=${NONSENSE}`);
    check(
      "/standings: a term matching nothing leaves no table",
      tables(miss.body) === 0 && isEmpty(miss.body),
      `${tables(miss.body)} tables, empty state ${isEmpty(miss.body) ? "shown" : "missing"}`,
    );
  }
}

if (article) {
  await assertList({
    name: "/news",
    path: "/news",
    term: article.title.slice(0, 5),
    count: newsCards,
  });
}

/**
 * Global search. Every list already has its own; this is the one that works
 * when you do not know which list the thing is in, so what it has to prove is
 * that it reaches more than one kind of record at once.
 */
if (team) {
  const searchHits = counting('data-slot="search-hit"');
  const term = team.name.slice(0, 3);

  const hit = await get("/search?q=" + encodeURIComponent(term));
  const miss = await get("/search?q=" + NONSENSE);
  const tooShort = await get("/search?q=a");

  check(
    `/search: "${term}" finds something`,
    hit.status === 200 && searchHits(hit.body) > 0,
    searchHits(hit.body) + " hits",
  );
  check(
    "/search: a term matching nothing says so",
    miss.status === 200 && searchHits(miss.body) === 0 && isEmpty(miss.body),
    "empty state missing",
  );
  check(
    "/search: one letter is refused rather than matching everything",
    tooShort.status === 200 && searchHits(tooShort.body) === 0,
    searchHits(tooShort.body) + " hits for a single letter",
  );
}

/**
 * The rulebook is its own case: hundreds of points, and the reason a search
 * exists at all. It is also the one place where filtering makes the response
 * *smaller*, which is worth asserting, because that is why it is done on the
 * server rather than by shipping a megabyte of rules to the browser.
 */
{
  const full = await get("/rules");
  const hit = await get("/rules?q=substitute");
  const miss = await get("/rules?q=" + NONSENSE);

  check(
    "/rules: a search narrows the book, and the response with it",
    hit.status === 200 && hit.body.length < full.body.length / 2,
    `${(full.body.length / 1024).toFixed(0)}kb → ${(hit.body.length / 1024).toFixed(0)}kb`,
  );
  check(
    "/rules: a term matching nothing says so",
    miss.status === 200 && isEmpty(miss.body),
    "empty state missing",
  );
  check(
    "/rules: the whole book is still what you get by default",
    full.status === 200 && !isEmpty(full.body),
    `status ${full.status}`,
  );
}

console.log(
  `\n${passed} passed, ${failed.length} failed` +
    (uncovered.length > 0 ? `, ${uncovered.length} not covered` : ""),
);
// Named rather than left as a number: an uncovered check is a hole, and a hole
// nobody can see is one nobody closes.
for (const note of uncovered) console.log(`  · ${note}`);
if (failed.length > 0) process.exitCode = 1;
