import type { Household } from "./household";

export type FirstStep = "plan" | "birthday" | "todo";

/**
 * What to begin with, for whoever has nothing that comes from another parent.
 * Those who live apart begin with the custody days instead.
 */
export const firstSteps = ({
  household,
  hasPlans,
  hasTodos,
  withoutBirthday,
}: {
  household: Household | null;
  hasPlans: boolean;
  hasTodos: boolean;
  /** How many of the children have no birthday. */
  withoutBirthday: number;
}): FirstStep[] => {
  if (household === null || household === "apart") return [];
  const steps: FirstStep[] = [];
  if (!hasPlans) steps.push("plan");
  if (withoutBirthday > 0) steps.push("birthday");
  if (!hasTodos) steps.push("todo");
  return steps;
};
