"use client";

import { FilterBar, FilterSelect } from "@/components/ui/filters";

/**
 * One filter, because there is only one question this page gets asked.
 *
 * Not "search the awards" — there are nineteen Gameweeks and four
 * competitions, and nobody is hunting for one by name. Player of the week is
 * worked out from the points, so what an admin wants is the weeks that still
 * have no winner: the top level on every tie-break, waiting for a decision.
 *
 * The default is deliberately everything. A work queue that hides finished
 * rows before you have asked it to is a page that has lost your data as far as
 * you can tell — the filter is one click away and says what it is doing.
 */
export function AwardFilters() {
  return (
    <FilterBar params={["state"]}>
      <FilterSelect
        param="state"
        allLabel="All Gameweeks"
        label="Which Gameweeks"
        options={[
          { value: "awaiting", label: "Needs a decision" },
          { value: "chosen", label: "Has a winner" },
        ]}
        className="sm:w-56"
      />
    </FilterBar>
  );
}
