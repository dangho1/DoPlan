import { isAuthRetryableFetchError, Session } from "@supabase/supabase-js";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { Stack, usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import Auth from "../components/Auth";
import { CountryGate } from "../components/CountryGate";
import { FirstTimeGuide } from "../components/WelcomeGuide";
import { TodoSwipe } from "../components/TodoSwipe";
import { AppText, LogoMark, ToastHost } from "../components/ui";
import { Colors } from "../constants/Colors";
import { useColorScheme } from "../hooks/useColorScheme";
import { usePushNotifications } from "../hooks/usePushNotifications";
import { silencePhone } from "../lib/pushNotifications";
import { handleAuthLink } from "../lib/authLinkHandler";
import { isRecoveryType, parseAuthLink } from "../lib/authLinking";
import { initCrashReporting, setCrashReportingUser } from "../lib/crashReporting";
import { hydrateLanguage, translate } from "../lib/i18n";
import { trackScreen } from "../lib/analytics";
import { supabase } from "../lib/supabase";
import { syncBillingUser } from "../lib/purchases";
import { SubscriptionProvider } from "../lib/subscription";
import { KeyboardProvider } from "react-native-keyboard-controller";

export { ErrorBoundary } from "../components/ErrorBoundary";

// Start crash reporting before anything else runs so early crashes are caught.
initCrashReporting();
hydrateLanguage();

const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

// Retry transient failures a couple of times, then show an explicit error
// state. Queries are kept for a week so a cold start can paint cached data
// before the network answers (DOP-113).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      staleTime: 30 * 1000,
      // As long as the copy on disk, or it would be thrown away first.
      gcTime: CACHE_MAX_AGE,
    },
    mutations: {
      // Without internet, say so at once. What can wait goes in the outbox.
      networkMode: "always",
    },
  },
});

const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "doplan-query-cache-v1",
  throttleTime: 1000,
});

const persistOptions = {
  persister: queryPersister,
  maxAge: CACHE_MAX_AGE,
  // Queries whose data isn't plain JSON (Dates, Maps) opt out with
  // `meta: { persist: false }`; they come back from disk in another shape.
  dehydrateOptions: {
    // Whatever has data, also when the latest try to refresh it failed: that is
    // when it is needed the most.
    shouldDehydrateQuery: (query: {
      state: { data: unknown };
      meta?: Record<string, unknown>;
    }) => query.state.data !== undefined && query.meta?.persist !== false,
  },
};

// The persisted React Query cache is shared across accounts: without an
// explicit wipe, the second account that signs in on the same device is served
// the first account's children, conversations, messages and profile (DOP-135).
// Cleared in-memory and on disk whenever the authenticated user changes.
const QUERY_CACHE_STORAGE_KEY = "doplan-query-cache-v1";

async function clearPersistedQueryCache() {
  queryClient.clear();
  try {
    await AsyncStorage.removeItem(QUERY_CACHE_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to clear persisted query cache:", error);
  }
}

// A refresh attempted right after the access token expires (e.g. opening the
// app after it sat backgrounded overnight) can hit a transient network/server
// error even though the persisted refresh token is still perfectly valid.
// Retry a few times with backoff before treating the user as logged out.
const SESSION_LOAD_MAX_RETRIES = 3;
const SESSION_LOAD_RETRY_BASE_MS = 500;

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  usePushNotifications(session?.user.id);

  const pathname = usePathname();
  useEffect(() => {
    // Strip record ids so analytics never stores child/conversation identifiers.
    const coarse = pathname
      .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ":id")
      .replace(/recurring-[^/]+/g, ":id");
    trackScreen(coarse);
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    let lastAuthUrl: string | null = null;
    const handleAuthDeepLink = async (url: string) => {
      const { accessToken, refreshToken, code, tokenHash, type } = parseAuthLink(url);
      const hasCredentials = !!(code || tokenHash || (accessToken && refreshToken));
      const isCallback = /(?:^|\/)auth\/callback\/?(?:[?#]|$)/i.test(url);
      if ((!isCallback && !hasCredentials) || url === lastAuthUrl) return;
      lastAuthUrl = url;

      const recovery = hasCredentials && isRecoveryType(type);
      if (recovery) setIsPasswordRecovery(true);
      try {
        if (!hasCredentials) throw new Error("Missing auth link credentials");
        const { type: resultType, error } = await handleAuthLink(url);
        if (error) throw error;
        if (!cancelled && isRecoveryType(resultType)) setIsPasswordRecovery(true);
      } catch {
        if (cancelled) return;
        if (lastAuthUrl === url) lastAuthUrl = null;
        if (recovery) setIsPasswordRecovery(false);
        Alert.alert(translate("auth.linkFailed"), translate("auth.requestNewLink"));
      }
    };

    const linkSubscription = Linking.addEventListener("url", ({ url }) => {
      void handleAuthDeepLink(url);
    });

    const loadSession = async () => {
      for (let attempt = 0; attempt <= SESSION_LOAD_MAX_RETRIES; attempt++) {
        try {
          const {
            data: { session },
            error,
          } = await supabase.auth.getSession();

          // A session, a non-retryable error (e.g. truly invalid refresh
          // token), or the final attempt all resolve immediately. Do NOT sign
          // out here: if the refresh token is truly invalid, supabase-js
          // emits SIGNED_OUT on its own.
          const isLastAttempt = attempt === SESSION_LOAD_MAX_RETRIES;
          if (
            session ||
            !error ||
            !isAuthRetryableFetchError(error) ||
            isLastAttempt
          ) {
            if (!cancelled) {
              if (error) console.error("Error getting session:", error);
              // Also for a phone signed out by a version that did not do this.
              else if (!session) void silencePhone();
              setSession(session);
              setLoading(false);
            }
            return;
          }

          await new Promise((resolve) =>
            setTimeout(
              resolve,
              SESSION_LOAD_RETRY_BASE_MS * Math.pow(2, attempt),
            ),
          );
        } catch (error) {
          if (!cancelled) {
            console.error("Error getting session:", error);
            setSession(null);
            setLoading(false);
          }
          return;
        }
      }
    };

    const initialUrl =
      Platform.OS === "web" && typeof window !== "undefined"
        ? Promise.resolve(window.location.href)
        : Linking.getInitialURL();
    void initialUrl
      .then((url) => (url && !cancelled ? handleAuthDeepLink(url) : undefined))
      .catch(() => undefined)
      .finally(loadSession);

    try {
      const { data: subscription } = supabase.auth.onAuthStateChange(
        (event: string, session: Session | null) => {
          console.log("Main layout - Auth state change:", event);
          // Also sent when the sign-in could not be renewed without internet.
          // `loadSession` knows the difference.
          if (event === "INITIAL_SESSION" && !session) return;

          if (event === "SIGNED_OUT") {
            // Field diagnostic: this is the only path that drops the user to
            // the login screen mid-session.
            console.warn(
              `[auth] SIGNED_OUT at ${new Date().toISOString()} — session removed by supabase-js`,
            );
            setIsPasswordRecovery(false);
            // RevenueCat keeps the last customer for the process; detach it so
            // a different account cannot inherit the previous Pro status.
            void syncBillingUser(null);
            // Drop the previous account's cached data so it can never leak
            // into the next sign-in (DOP-135).
            void clearPersistedQueryCache();
          } else if (event === "PASSWORD_RECOVERY") {
            setIsPasswordRecovery(true);
            void clearPersistedQueryCache();
          } else if (event === "SIGNED_IN") {
            // Explicit sign-in (supabase-js fires INITIAL_SESSION, not
            // SIGNED_IN, on cold start, so this does not discard the offline
            // cache on a normal launch). Wipe anything cached for a prior
            // account before the new user's data starts loading.
            void clearPersistedQueryCache();
          }

          setSession(session);
        },
      );

      return () => {
        cancelled = true;
        linkSubscription.remove();
        subscription?.subscription?.unsubscribe();
      };
    } catch (error) {
      console.error("Error setting up auth state change listener:", error);
      return () => {
        cancelled = true;
        linkSubscription.remove();
      };
    }
  }, []);

  useEffect(() => {
    setCrashReportingUser(session ? { id: session.user.id } : null);
  }, [session]);

  if (loading) {
    return (
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <GestureHandlerRootView style={styles.gestureRoot}>
          <SafeAreaProvider>
            <View
              style={[
                styles.keyboardContainer,
                styles.loadingScreen,
                { backgroundColor: Colors[colorScheme ?? "light"].background },
              ]}
            >
              <LogoMark size={64} />
              <AppText
                variant="callout"
                tone="secondary"
                style={{ marginTop: 16 }}
              >
                {translate("app.loading")}
              </AppText>
            </View>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </PersistQueryClientProvider>
    );
  }

  if (!session || isPasswordRecovery) {
    return (
      <KeyboardProvider>
        <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
          <GestureHandlerRootView style={styles.gestureRoot}>
            <SafeAreaProvider>
              <View style={styles.keyboardContainer}>
                <Auth
                  forceShow={isPasswordRecovery}
                  onPasswordRecoveryComplete={() =>
                    setIsPasswordRecovery(false)
                  }
                />
              </View>
            </SafeAreaProvider>
          </GestureHandlerRootView>
        </PersistQueryClientProvider>
      </KeyboardProvider>
    );
  }

  return (
    <KeyboardProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <GestureHandlerRootView style={styles.gestureRoot}>
          <SafeAreaProvider>
            <View style={styles.keyboardContainer}>
              <CountryGate user={session.user}>
                <SubscriptionProvider userId={session.user.id}>
                  <TodoSwipe>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                      }}
                    >
                      <Stack.Screen
                        name="(tabs)"
                        options={{
                          headerShown: false,
                        }}
                      />
                      {/* Opened by a notification. The list always comes from the left. */}
                      <Stack.Screen
                        name="todos"
                        options={{
                          headerShown: false,
                          animation: "slide_from_left",
                        }}
                      />
                      <Stack.Screen
                        name="paywall"
                        options={{
                          headerShown: false,
                          presentation: "modal",
                          animation: "slide_from_bottom",
                        }}
                      />
                    </Stack>
                  </TodoSwipe>
                  <FirstTimeGuide user={session.user} />
                </SubscriptionProvider>
              </CountryGate>
              <ToastHost />
            </View>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </PersistQueryClientProvider>
    </KeyboardProvider>
  );
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  keyboardContainer: {
    flex: 1,
  },
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  keyboardAccessoryBar: {
    position: "absolute",
    left: 0,
    right: 0,
    borderTopWidth: 1,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  keyboardAccessoryButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  keyboardAccessoryButtonText: {
    fontSize: 17,
    fontWeight: "600",
  },
});
