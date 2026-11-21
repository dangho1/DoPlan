import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Lightweight localisation (DOP-119).
 *
 * Swedish ships in v1. This module covers the shell a new Swedish user meets
 * first (tabs, welcome, home, notification settings, settings). Deeper screens
 * are translated incrementally by adding keys and calling `t()` — the English
 * dictionary is the fallback, so a missing key never renders a raw identifier.
 */

export type Language = "en" | "sv";

const STORAGE_KEY = "@doplan_language_v1";

const en = {
  "tab.home": "Home",
  "tab.messages": "Messages",
  "tab.calendar": "Calendar",
  "tab.profile": "Profile",
  "common.cancel": "Cancel",
  "common.save": "Save",
  "common.today": "Today",
  "welcome.title": "One family,\none plan.",
  "welcome.subtitle":
    "Share the calendar, the pickup runs and the costs — without another group chat.",
  "welcome.email": "Continue with email",
  "welcome.haveAccount": "Already have an account?",
  "welcome.signIn": "Sign in",
  "welcome.termsPrefix": "By continuing you agree to the",
  "welcome.terms": "Terms of Service",
  "welcome.and": "and",
  "welcome.privacy": "Privacy Policy",
  "home.today": "Today",
  "home.nothingScheduled": "Nothing scheduled yet",
  "home.searchFamily": "Search the family",
  "home.nothingPlanned": "Nothing planned",
  "home.morning": "Good morning",
  "home.afternoon": "Good afternoon",
  "home.evening": "Good evening",
  "home.child": "Your child",
  "home.children": "Your children",
  "home.addAnother": "Add another child",
  "home.emptyTitle": "Add your first child",
  "home.emptyMessage":
    "Their calendar, activities, contacts and shared costs live here.",
  "home.addChild": "Add a child",
  "home.sharedWithYou": "Shared with you",
  "home.shareWith": "Share {name} with a co-parent",
  "home.shareBody":
    "They see the calendar, expenses and custody plan — after they accept.",
  "home.sendInvite": "Send invite",
  "home.failedTitle": "Couldn't load your family",
  "settings.preferences": "Preferences",
  "settings.notifications": "Notifications",
  "settings.legal": "Legal",
  "settings.terms": "Terms of Service",
  "settings.privacy": "Privacy Policy",
  "settings.support": "Contact support",
  "settings.language": "Language",
  "settings.languageDescription": "Choose the language for the app shell.",
  "notifications.title": "Notifications",
  "notifications.subtitle": "Choose what reaches you.",
  "notifications.push": "Push notifications",
  "notifications.pushDescription":
    "Messages, co-parent invites, custody changes and new expenses.",
  "notifications.reminders": "Event reminders",
  "notifications.remindersDescription":
    "Alerts before a calendar event or a weekly activity.",
  "notifications.permission": "System permission",
  "notifications.allowed": "DoPlan is allowed to send notifications on this device.",
  "notifications.blocked":
    "Notifications are off at the system level, so nothing can reach you until this is enabled.",
  "notifications.openSettings": "Open system settings",
  "notifications.refresh": "Refresh status",
} as const;

type TranslationKey = keyof typeof en;

const sv: Record<TranslationKey, string> = {
  "tab.home": "Hem",
  "tab.messages": "Meddelanden",
  "tab.calendar": "Kalender",
  "tab.profile": "Profil",
  "common.cancel": "Avbryt",
  "common.save": "Spara",
  "common.today": "Idag",
  "welcome.title": "En familj,\nen plan.",
  "welcome.subtitle":
    "Dela kalendern, hämtningarna och kostnaderna — utan ännu en gruppchatt.",
  "welcome.email": "Fortsätt med e-post",
  "welcome.haveAccount": "Har du redan ett konto?",
  "welcome.signIn": "Logga in",
  "welcome.termsPrefix": "Genom att fortsätta godkänner du våra",
  "welcome.terms": "användarvillkor",
  "welcome.and": "och vår",
  "welcome.privacy": "integritetspolicy",
  "home.today": "Idag",
  "home.nothingScheduled": "Inget inplanerat än",
  "home.searchFamily": "Sök i familjen",
  "home.nothingPlanned": "Inget planerat",
  "home.morning": "God morgon",
  "home.afternoon": "God eftermiddag",
  "home.evening": "God kväll",
  "home.child": "Ditt barn",
  "home.children": "Dina barn",
  "home.addAnother": "Lägg till ett barn till",
  "home.emptyTitle": "Lägg till ditt första barn",
  "home.emptyMessage":
    "Kalender, aktiviteter, kontakter och delade kostnader samlas här.",
  "home.addChild": "Lägg till barn",
  "home.sharedWithYou": "Delat med dig",
  "home.shareWith": "Dela {name} med en medförälder",
  "home.shareBody":
    "De ser kalendern, kostnaderna och vårdnadsplanen — efter att de tackat ja.",
  "home.sendInvite": "Skicka inbjudan",
  "home.failedTitle": "Kunde inte hämta din familj",
  "settings.preferences": "Inställningar",
  "settings.notifications": "Aviseringar",
  "settings.legal": "Juridik",
  "settings.terms": "Användarvillkor",
  "settings.privacy": "Integritetspolicy",
  "settings.support": "Kontakta support",
  "settings.language": "Språk",
  "settings.languageDescription": "Välj språk för appens gränssnitt.",
  "notifications.title": "Aviseringar",
  "notifications.subtitle": "Välj vad du vill bli aviserad om.",
  "notifications.push": "Push-aviseringar",
  "notifications.pushDescription":
    "Meddelanden, inbjudningar, vårdnadsändringar och nya kostnader.",
  "notifications.reminders": "Påminnelser",
  "notifications.remindersDescription":
    "Avisering före ett kalenderhändelse eller en veckoaktivitet.",
  "notifications.permission": "Systembehörighet",
  "notifications.allowed": "DoPlan får skicka aviseringar på den här enheten.",
  "notifications.blocked":
    "Aviseringar är avstängda i systemet. Inget når dig förrän du slår på dem.",
  "notifications.openSettings": "Öppna systeminställningar",
  "notifications.refresh": "Uppdatera status",
};

const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, sv };

const detectLanguage = (): Language => {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (locale?.toLowerCase().startsWith("sv")) return "sv";
  } catch {
    // Fall through to English.
  }
  return "en";
};

let currentLanguage: Language = detectLanguage();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export function setLanguage(language: Language) {
  currentLanguage = language;
  notify();
  AsyncStorage.setItem(STORAGE_KEY, language).catch(() => {});
}

/** Load the saved choice once at startup; falls back to the device locale. */
export async function hydrateLanguage(): Promise<void> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "sv") {
      currentLanguage = stored;
      notify();
    }
  } catch {
    // Keep the detected language.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function translate(
  key: TranslationKey,
  params?: Record<string, string>,
): string {
  let value = dictionaries[currentLanguage][key] ?? en[key] ?? key;
  if (params) {
    for (const [name, replacement] of Object.entries(params)) {
      value = value.replace(`{${name}}`, replacement);
    }
  }
  return value;
}

export function useLanguage() {
  const language = useSyncExternalStore(
    subscribe,
    () => currentLanguage,
    () => currentLanguage,
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string>) =>
      translate(key, params),
    [language],
  );

  return { language, setLanguage, t };
}

export type { TranslationKey };
