/** What the server says about the country and birthday of an account. */
export type Onboarding =
  /** minimum_age.sql has not been run yet, so only the account itself can tell. */
  | { state: "notInstalled" }
  | { state: "missing" }
  | { state: "done"; country: string | null };

export type GateStep =
  /** Into the app. */
  | "open"
  | "wait"
  /** It has to be looked up once, and there is no internet. */
  | "offline"
  | "retry"
  /** Country and birthday, checked together by the server. */
  | "ask"
  /** Only the country: an account from before it was asked for. */
  | "askCountry"
  /** As before minimum_age.sql. */
  | "askOld";

/**
 * Whether somebody gets into the app. Having a country is not enough, and
 * neither is being offline: only an account this phone has let in before.
 */
export function getGateStep({
  letInBefore,
  onboarding,
  failed,
  offline,
  country,
}: {
  /** Undefined until it has been read from the phone. */
  letInBefore: boolean | undefined;
  onboarding: Onboarding | undefined;
  failed: boolean;
  offline: boolean;
  /** The one saved with the account. */
  country: string | null;
}): GateStep {
  if (letInBefore === undefined) return "wait";
  if (letInBefore) return "open";
  if (!onboarding) return offline ? "offline" : failed ? "retry" : "wait";
  if (onboarding.state === "missing") return offline ? "offline" : "ask";
  if (country) return "open";
  if (offline) return "offline";
  return onboarding.state === "done" ? "askCountry" : "askOld";
}
