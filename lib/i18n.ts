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
  "chat.search": "Search messages",
  "chat.closeSearch": "Close message search",
  "chat.searching": "Searching…",
  "chat.retrySearch": "Retry search",
  "chat.noMatches": "No messages match your search",
  "chat.olderMatches": "Older matches",
  "chat.newerMatches": "Newer matches",
  "chat.messageActions": "Message actions",
  "chat.messageActionsHint": "Long press for message actions",
  "chat.reactWith": "React with {emoji}",
  "chat.reply": "Reply",
  "chat.copy": "Copy",
  "chat.copied": "Copied to clipboard",
  "chat.deleteMessage": "Delete message",
  "chat.deleteConfirm": "Delete this message for everyone?",
  "chat.deleteFailed": "Couldn't delete the message",
  "chat.reactionFailed": "Couldn't update the reaction",
  "chat.replyingTo": "Replying to {name}",
  "chat.cancelReply": "Cancel reply",
  "chat.attachmentPreview": "Attachment",
  "chat.photo": "Photo",
  "chat.voiceMessage": "Voice message",
  "chat.you": "You",
  "chat.jumpHint": "Opens this message in the chat",
  "chat.jumpFailed": "Couldn't find that message",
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
  "auth.linkFailed": "Couldn't open the email link",
  "auth.requestNewLink": "The link may have expired. Request a new one and open it on this device.",
  "reset.title": "Reset your password",
  "reset.subtitle": "We'll email you a link to choose a new one.",
  "reset.emailLabel": "Email",
  "reset.sendLink": "Send reset link",
  "reset.sentTitle": "Email sent",
  "reset.sentBody":
    "If an account exists for {email}, a reset link is on its way. Check spam if it doesn't arrive in a few minutes.",
  "reset.backToSignIn": "Back to sign in",
  "reset.invalidEmail": "Enter a valid email address.",
  "reset.sendError": "Couldn't send the email right now. Try again in a moment.",
  "settings.pro": "DoPlan Pro",
  "settings.proActive": "Active",
  "settings.proFree": "Upgrade",
  "settings.proShared": "Shared by {name}",
  "paywall.title": "DoPlan Pro",
  "paywall.subtitle":
    "Shared costs, receipts and settle-up — one plan for your whole family.",
  "paywall.benefitCosts": "Add and split costs, and see who owes whom",
  "paywall.benefitReceipts": "Receipts and recurring expenses in one place",
  "paywall.benefitSettle": "Settle up with a clear payment history",
  "paywall.benefitFamily": "One plan covers every guardian you co-parent with",
  "paywall.monthly": "Monthly",
  "paywall.yearly": "Yearly",
  "paywall.weekly": "Weekly",
  "paywall.bestValue": "Best value",
  "paywall.perMonth": "per month",
  "paywall.perYear": "per year",
  "paywall.perWeek": "per week",
  "paywall.ctaTrial": "Start free trial",
  "paywall.ctaSubscribe": "Subscribe",
  "paywall.restore": "Restore purchases",
  "paywall.familyNote":
    "Invited co-parents get Pro automatically. The calendar, custody plan and chat stay free.",
  "paywall.legal":
    "Payment is charged to your store account and renews automatically unless cancelled at least 24 hours before the period ends. Manage or cancel any time in your account settings.",
  "paywall.unavailableTitle": "Subscriptions aren't available yet",
  "paywall.unavailableBody":
    "The store products for this build aren't configured. Everything you already use keeps working.",
  "paywall.alreadyProTitle": "You're all set",
  "paywall.alreadyProBody": "DoPlan Pro is active on this account.",
  "paywall.restoredTitle": "Purchases restored",
  "paywall.restoredBody": "DoPlan Pro is active on this account.",
  "paywall.restoreNothing": "No previous purchase was found for this account.",
  "paywall.sharedTitle": "Pro is shared with you",
  "paywall.sharedBody": "{name} has DoPlan Pro, so it's unlocked for you too.",
  "paywall.trial": "{count} days free",
  "paywall.loadingPlans": "Loading plans…",
  "paywall.manage": "Manage subscription",
  "paywall.renews": "Renews",
  "paywall.ends": "Ends",
  "paywall.close": "Close",
  "paywall.errorTitle": "Couldn't complete that",
  "paywall.retry": "Try again",
  "calendar.family": "Family calendar",
  "calendar.count": "{visible} of {total} calendars",
  "calendar.loadError": "Couldn't load the calendar",
  "calendar.addChildHint": "Add a child from Home to start planning.",
  "calendar.retryHint": "Check your connection and try again.",
  "calendar.retry": "Try again",
  "calendar.weekShort": "Wk",
  "calendar.openDay": "Open day view",
  "calendar.openWeek": "Open week view",
  "calendar.add": "Add event",
  "calendar.chooseChild": "Which child?",
  "custody.requestsHeading": "Day changes waiting",
  "custody.requestIncoming": "{name} asks to change {child} on {date}",
  "custody.requestOutgoing": "Waiting for approval: {child}, {date}",
  "custody.requestAssignee": "{child} would be with {who}",
  "custody.requestRemoval": "Go back to the usual schedule for {child}",
  "custody.noOne": "no one",
  "custody.approve": "Approve",
  "custody.decline": "Decline",
  "custody.withdraw": "Withdraw request",
  "custody.requestFailed": "Couldn't update the request. Try again.",
  "chat.attachment": "Attachment",
  "chat.noMessages": "No messages yet",
  "chat.attachmentFailed": "Couldn't send the attachment",
  "chat.choosePhoto": "Choose chat photo",
  "chat.removePhoto": "Remove chat photo",
  "chat.photoFailed": "Couldn't update the chat photo",
  "chat.tryAgain": "Please try again.",
  "chat.theme": "Theme",
  "chat.themeDefault": "Default",
  "chat.themeFailed": "Couldn't change the theme",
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
  "chat.search": "Sök meddelanden",
  "chat.closeSearch": "Stäng meddelandesökningen",
  "chat.searching": "Söker…",
  "chat.retrySearch": "Sök igen",
  "chat.noMatches": "Inga meddelanden matchar din sökning",
  "chat.olderMatches": "Äldre träffar",
  "chat.newerMatches": "Nyare träffar",
  "chat.messageActions": "Meddelandeåtgärder",
  "chat.messageActionsHint": "Håll kvar för meddelandeåtgärder",
  "chat.reactWith": "Reagera med {emoji}",
  "chat.reply": "Svara",
  "chat.copy": "Kopiera",
  "chat.copied": "Kopierat",
  "chat.deleteMessage": "Ta bort meddelande",
  "chat.deleteConfirm": "Ta bort meddelandet för alla?",
  "chat.deleteFailed": "Det gick inte att ta bort meddelandet",
  "chat.reactionFailed": "Det gick inte att uppdatera reaktionen",
  "chat.replyingTo": "Svarar {name}",
  "chat.cancelReply": "Avbryt svar",
  "chat.attachmentPreview": "Bilaga",
  "chat.photo": "Bild",
  "chat.voiceMessage": "Röstmeddelande",
  "chat.you": "Du",
  "chat.jumpHint": "Öppnar meddelandet i chatten",
  "chat.jumpFailed": "Det gick inte att hitta meddelandet",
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
  "auth.linkFailed": "Det gick inte att öppna länken",
  "auth.requestNewLink": "Länken kan ha gått ut. Be om en ny och öppna den på den här enheten.",
  "reset.title": "Återställ ditt lösenord",
  "reset.subtitle": "Vi skickar en länk så du kan välja ett nytt.",
  "reset.emailLabel": "E-post",
  "reset.sendLink": "Skicka återställningslänk",
  "reset.sentTitle": "E-post skickat",
  "reset.sentBody":
    "Om det finns ett konto för {email} skickar vi en återställningslänk. Kolla skräpposten om den inte dyker upp inom några minuter.",
  "reset.backToSignIn": "Tillbaka till inloggning",
  "reset.invalidEmail": "Ange en giltig e-postadress.",
  "reset.sendError": "Kunde inte skicka e-posten just nu. Försök igen om en stund.",
  "settings.pro": "DoPlan Pro",
  "settings.proActive": "Aktiv",
  "settings.proFree": "Uppgradera",
  "settings.proShared": "Delas av {name}",
  "paywall.title": "DoPlan Pro",
  "paywall.subtitle":
    "Delade kostnader, kvitton och avräkning — en plan för hela familjen.",
  "paywall.benefitCosts": "Lägg till och dela kostnader, och se vem som är skyldig vem",
  "paywall.benefitReceipts": "Kvitton och återkommande kostnader på ett ställe",
  "paywall.benefitSettle": "Gör upp med en tydlig betalningshistorik",
  "paywall.benefitFamily": "En plan gäller alla vårdnadshavare du delar barn med",
  "paywall.monthly": "Månadsvis",
  "paywall.yearly": "Årsvis",
  "paywall.weekly": "Veckovis",
  "paywall.bestValue": "Bäst värde",
  "paywall.perMonth": "per månad",
  "paywall.perYear": "per år",
  "paywall.perWeek": "per vecka",
  "paywall.ctaTrial": "Starta gratis provperiod",
  "paywall.ctaSubscribe": "Prenumerera",
  "paywall.restore": "Återställ köp",
  "paywall.familyNote":
    "Inbjudna medföräldrar får Pro automatiskt. Kalender, vårdnadsplan och chatt är alltid gratis.",
  "paywall.legal":
    "Betalningen dras från ditt konto i appbutiken och förnyas automatiskt om du inte avslutar minst 24 timmar före periodens slut. Hantera eller avsluta när som helst i dina kontoinställningar.",
  "paywall.unavailableTitle": "Prenumerationer är inte tillgängliga än",
  "paywall.unavailableBody":
    "Butiksprodukterna för den här versionen är inte konfigurerade. Allt du redan använder fungerar som vanligt.",
  "paywall.alreadyProTitle": "Klart",
  "paywall.alreadyProBody": "DoPlan Pro är aktivt på det här kontot.",
  "paywall.restoredTitle": "Köp återställda",
  "paywall.restoredBody": "DoPlan Pro är aktivt på det här kontot.",
  "paywall.restoreNothing": "Inget tidigare köp hittades för det här kontot.",
  "paywall.sharedTitle": "Pro delas med dig",
  "paywall.sharedBody": "{name} har DoPlan Pro, så det är upplåst för dig också.",
  "paywall.trial": "{count} dagar gratis",
  "paywall.loadingPlans": "Laddar planer…",
  "paywall.manage": "Hantera prenumeration",
  "paywall.renews": "Förnyas",
  "paywall.ends": "Slutar",
  "paywall.close": "Stäng",
  "paywall.errorTitle": "Det gick inte",
  "paywall.retry": "Försök igen",
  "calendar.family": "Familjekalender",
  "calendar.count": "{visible} av {total} kalendrar",
  "calendar.loadError": "Det gick inte att ladda kalendern",
  "calendar.addChildHint": "Lägg till ett barn på startsidan för att börja planera.",
  "calendar.retryHint": "Kontrollera anslutningen och försök igen.",
  "calendar.retry": "Försök igen",
  "calendar.weekShort": "V",
  "calendar.openDay": "Öppna dagsvy",
  "calendar.openWeek": "Öppna veckovy",
  "calendar.add": "Lägg till händelse",
  "calendar.chooseChild": "Vilket barn?",
  "custody.requestsHeading": "Dagändringar som väntar",
  "custody.requestIncoming": "{name} vill ändra för {child} den {date}",
  "custody.requestOutgoing": "Väntar på godkännande: {child}, {date}",
  "custody.requestAssignee": "{child} skulle vara hos {who}",
  "custody.requestRemoval": "Gå tillbaka till det vanliga schemat för {child}",
  "custody.noOne": "ingen",
  "custody.approve": "Godkänn",
  "custody.decline": "Avslå",
  "custody.withdraw": "Dra tillbaka förfrågan",
  "custody.requestFailed": "Det gick inte att uppdatera förfrågan. Försök igen.",
  "chat.attachment": "Bilaga",
  "chat.noMessages": "Inga meddelanden än",
  "chat.attachmentFailed": "Det gick inte att skicka bilagan",
  "chat.choosePhoto": "Välj chattbild",
  "chat.removePhoto": "Ta bort chattbilden",
  "chat.photoFailed": "Det gick inte att uppdatera chattbilden",
  "chat.tryAgain": "Försök igen.",
  "chat.theme": "Tema",
  "chat.themeDefault": "Standard",
  "chat.themeFailed": "Det gick inte att byta tema",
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
