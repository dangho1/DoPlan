import type { TranslationKey } from "./i18n";

/**
 * Supabase answers sign-in and sign-up failures in English only. Map the ones
 * people actually meet to our own texts; anything else gets a general message.
 */
const AUTH_ERRORS: readonly [RegExp, TranslationKey][] = [
  [/invalid login credentials/i, "auth.wrongLogin"],
  [/already registered|already been registered/i, "auth.emailRegistered"],
  [/rate limit|for security purposes|too many/i, "auth.tooManyTries"],
  [/different from the old password/i, "auth.samePassword"],
  [/password should be at least/i, "auth.minCharacters"],
  [/password/i, "auth.weakPassword"],
  [/validate email|email address.*invalid|invalid.*email/i, "auth.validEmail"],
  [/network request failed|failed to fetch|timed? ?out/i, "common.checkConnection"],
];

export function authErrorKey(message: string): TranslationKey {
  return AUTH_ERRORS.find(([pattern]) => pattern.test(message))?.[1] ?? "auth.somethingWrong";
}
