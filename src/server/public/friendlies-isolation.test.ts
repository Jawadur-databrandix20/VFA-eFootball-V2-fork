import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Friendlies never count in a competition (migration 0057, the owner's rule):
 * no table, no competition leaderboard, no records, no honours, nothing in the
 * season close. Those reads live in the modules below; none of them may read
 * the friendly tables or import the friendly helpers. The pages that do count
 * friendlies (club, player, manager, head to head) add them on purpose.
 */
const OFFICIAL = [
  "src/server/public/standings.ts",
  "src/server/public/records.ts",
  "src/server/public/all-time-agg.ts",
  "src/server/public/stats.ts",
  "src/server/public/competitions.ts",
  "src/server/public/awards.ts",
  "src/server/public/player-points.ts",
  "src/lib/player-points.ts",
  "src/server/public/honours.ts",
  "src/server/public/matches.ts",
  "src/server/admin/season-close.ts",
];

describe("official reads stay official", () => {
  it.each(OFFICIAL)("%s never touches friendlies", (file) => {
    const source = readFileSync(join(process.cwd(), file), "utf8");
    expect(source).not.toMatch(/friendly_matches|friendly_player_stats|server\/public\/friendlies|lib\/friendlies/);
  });
});
