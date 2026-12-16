"use server";

import { invalidate } from "@/server/admin/invalidate";
import { requireCapability } from "@/server/auth";
import { authedClient } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { guarded, ok, fail, type ActionResult, dbFail } from "@/server/admin/shared";
import type { Database } from "@/lib/database.types";

type AwardKind = Database["public"]["Enums"]["player_award_kind"];
type AwardInsert = Database["public"]["Tables"]["player_awards"]["Insert"];

/**
 * Player of the week, MVP of the season and player of the tournament.
 *
 * One action for all three, because they are one row in one table with one
 * parent apiece. Player of the week and the MVP are worked out from the points
 * (src/lib/player-points.ts); a row here is the admin overriding that, and
 * clearing it goes back to the automatic pick. Player of the tournament is
 * only ever picked.
 */

const PARENT = {
  player_of_the_week: "gameweek_id",
  player_of_the_tournament: "competition_id",
  player_of_the_season: "season_id",
} as const satisfies Record<AwardKind, string>;

function revalidateAwards() {
  invalidate(["player_awards"], ["/admin/awards", "/matchday", "/schedule", "/stats", "/honours", "/"]);
}

export async function savePlayerAward(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  return guarded(async () => {
    const actor = await requireCapability("results.enter");
    const supabase = await authedClient();

    const kind = String(formData.get("kind") ?? "") as AwardKind;
    const parentId = String(formData.get("parent_id") ?? "");
    const playerId = String(formData.get("player_id") ?? "").trim();
    const note = String(formData.get("note") ?? "").trim();

    if (!Object.hasOwn(PARENT, kind)) return fail("Unknown award.");
    if (!parentId) return fail("Missing Gameweek, competition or season.");

    const column = PARENT[kind];

    const { data: existing } = await supabase
      .from("player_awards")
      .select("id, player_id, subject_name")
      .eq(column, parentId)
      .maybeSingle();

    // An empty player is how an award is taken back.
    if (!playerId) {
      if (!existing) return ok;
      const { error } = await supabase
        .from("player_awards")
        .delete()
        .eq("id", existing.id);
      if (error) return dbFail(error);

      await writeAudit(actor, {
        action: "award.player.clear",
        entity: "player_awards",
        entityId: existing.id,
        before: { player_id: existing.player_id, kind },
        after: null,
      });
      revalidateAwards();
      return ok;
    }

    // No current club is needed: after "Release all squads" every player is a
    // free agent, and a past Gameweek still has its winner. The database
    // judges the pick by the squads of that Gameweek (or that competition's
    // season, or the season's stat lines for the MVP) and stores the club and
    // its name as they were (0038, 0060).
    const { data: player } = await supabase
      .from("players")
      .select("id, name")
      .eq("id", playerId)
      .maybeSingle();
    if (!player) return fail("Player not found.");

    /*
      `subject_name` is the name as it is today, which is the whole point: the
      honours board has always recorded who won something under the name they
      had at the time, and a rename should not rewrite that.
    */
    const row: AwardInsert = {
      kind,
      gameweek_id: column === "gameweek_id" ? parentId : null,
      competition_id: column === "competition_id" ? parentId : null,
      season_id: column === "season_id" ? parentId : null,
      player_id: player.id,
      subject_name: player.name,
      note: note || null,
    };

    const { data: saved, error } = existing
      ? await supabase
          .from("player_awards")
          .update(row)
          .eq("id", existing.id)
          .select("id")
          .maybeSingle()
      : await supabase.from("player_awards").insert(row).select("id").maybeSingle();

    if (error) return dbFail(error);

    await writeAudit(actor, {
      action: "award.player.save",
      entity: "player_awards",
      entityId: saved?.id ?? existing?.id ?? null,
      before: existing ? { player_id: existing.player_id } : null,
      after: { player_id: player.id, kind, note: note || null },
    });

    revalidateAwards();
    return ok;
  });
}
