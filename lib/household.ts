/**
 * How the children live, as whoever has the account says. Schedules, handovers
 * and changes of custody are only for those who live apart.
 */
export const HOUSEHOLDS = ["apart", "together", "alone", "none"] as const;
export type Household = (typeof HOUSEHOLDS)[number];

/** As saved with the account, or null when it has not been said. */
export const readHousehold = (value: unknown): Household | null =>
  HOUSEHOLDS.find((household) => household === value) ?? null;

/**
 * Accounts from before it was asked keep the schedule. So do those who said
 * they had no children and have been let in to somebody's since.
 */
export const usesCustody = (household: Household | null): boolean =>
  household !== "together" && household !== "alone";

/** What it comes to in the settings, where "no children" can't be true with children. */
export const shownHousehold = (
  household: Household | null,
  hasChildren: boolean,
): Household => (hasChildren && household === "none" ? "apart" : (household ?? (hasChildren ? "apart" : "none")));

export type StartStep = "children" | "living" | "parent";

/** What the start guide has to ask. */
export const startSteps = (household: Household | null): StartStep[] =>
  household === "alone"
    ? ["children"]
    : household === "together"
      ? ["children", "parent"]
      : ["children", "living", "parent"];
