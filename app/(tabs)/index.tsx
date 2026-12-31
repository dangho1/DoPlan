import { PageTip } from "@/components/PageTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { ConnectParents } from "@/components/ConnectParents";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useQueryClient } from "@tanstack/react-query";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import {
  AppText,
  Avatar,
  Field,
  IconButton,
  Screen,
  Sheet,
  SHEET_DISMISS_MS,
} from "../../components/ui";
import { CoParentInvites } from "../../components/CoParentInvites";
import { MyChildren } from "../../components/MyChildren";
import { OfflineBar } from "../../components/OfflineBar";
import { NotificationBell } from "../../components/NotificationBell";
import { PhoneCalendarPrompt } from "../../components/PhoneCalendarPrompt";
import { RestOfTimePrompt } from "../../components/RestOfTimePrompt";
import { HouseholdAsk } from "../../components/HouseholdAsk";
import { HouseholdSheet } from "@/components/HouseholdSheet";
import { usesCustody } from "@/lib/household";
import type { HouseholdProposal } from "@/lib/householdProposal";
import { DoublesCard } from "../../components/DoublesCard";
import { ScheduleOffer } from "../../components/ScheduleOffer";
import { ScheduleTalks } from "../../components/ScheduleTalks";
import { HandoverToday } from "../../components/handover/HandoverToday";
import { WeekAhead } from "../../components/WeekAhead";
import { TodaySummary } from "../../components/TodaySummary";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useDayActions } from "@/components/calendar/useDayActions";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { useHousehold } from "@/hooks/useHousehold";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";

export default function HomeScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const tabBarHeight = useBottomTabBarHeight();

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: profile } = useUserProfile(userId);

  const { data: loadedChildren, refetch } = useChildren(userId);
  const children = loadedChildren ?? [];

  const { household } = useHousehold();
  const addsChildren =
    loadedChildren?.length === 0 && household !== null && household !== "none";
  // It is still under Profile when it has been put away here.
  const { data: seenConnect } = useSeenTip("connect", userId);
  const dismissConnect = useMarkTipSeen("connect", userId);
  const { data: guardians, isLoading: guardiansLoading } = useChildGuardians(children.map(({ id }) => id));
  const connects =
    seenConnect === false &&
    (household === "apart" || household === "together") &&
    children.length > 0 &&
    // Once somebody shares any of them, the rest is in the child's settings.
    children.every(({ id }) => guardians?.[id]?.filter((person) => !person.isKid).length === 1);

  /** How the children live, when it is asked here which of them it is about. */
  const [choosing, setChoosing] = useState<HouseholdProposal | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const { openDay, sheets: daySheets } = useDayActions(userId);
  const { data: searchResults, message: searchMessage } = useFamilySearch(
    userId,
    children.map((child) => ({
      id: child.id,
      name: child.name,
      color: child.color ?? null,
    })),
    searchOpen ? searchTerm : "",
  );

  const queryClient = useQueryClient();
  const pull = usePullToRefresh(() => {
    void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    void queryClient.invalidateQueries({ queryKey: ["childInvites"] });
    void queryClient.invalidateQueries({ queryKey: ["todos"] });
    void queryClient.invalidateQueries({ queryKey: ["handoverNotes"] });
    void queryClient.invalidateQueries({ queryKey: ["childGuardians"] });
    // What the other parent has asked about custody.
    void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
    void queryClient.invalidateQueries({ queryKey: ["custodyOverrideRequests"] });
    void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    return refetch();
  });

  const displayName = profile?.first_name || profile?.display_name || "";
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return t("home.morning");
    if (hour < 18) return t("home.afternoon");
    return t("home.evening");
  })();

  return (
    <Screen>
      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing.lg,
          flexDirection: "row",
          alignItems: "flex-end",
        }}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="footnote" tone="secondary">
            {new Date().toLocaleDateString(getLocale(), {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </AppText>
          <AppText variant="headline" style={{ marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {displayName ? `${greeting}, ${displayName}` : greeting}
          </AppText>
        </View>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <IconButton
            icon="search"
            label={t("home.searchFamily")}
            onPress={() => {
              setSearchTerm("");
              setSearchOpen(true);
            }}
          />
          <NotificationBell />
        </View>
      </View>

      <OfflineBar />

      <ScrollView
        style={{ flex: 1 }}
        // The sheets below sit in it: without this, the first tap in them only hides the keyboard.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            {...pull}
            tintColor={colors.primary}
          />
        }
      >
        {/* Invitations need an answer, so they go above everything (DOP-193). */}
        <CoParentInvites />
        <DoublesCard />
        <HandoverToday userId={userId} />

        <HouseholdAsk userId={userId} />
        <ScheduleTalks userId={userId} />
        {usesCustody(household) ? <RestOfTimePrompt userId={userId} /> : <ScheduleOffer userId={userId} onChoose={setChoosing} />}

        {/* First of all, for whoever has children to add. */}
        {addsChildren ? <MyChildren userId={userId} onlyWhenEmpty /> : null}

        {/* Being connected comes before how the page is read, and waits for nothing. */}
        {!loadedChildren || addsChildren || guardiansLoading ? null : (
          <>
            {connects ? (
              <ConnectParents
                userId={userId}
                onDismiss={() => dismissConnect.mutate()}
                style={{ marginBottom: spacing.xl }}
              />
            ) : null}
            {/* A question, so it does not wait behind how the page is read. */}
            <PhoneCalendarPrompt userId={userId} />
            <PageTip tip="home" style={{ marginBottom: spacing.xl }} />
          </>
        )}

        <WeekAhead userId={userId} />
        <TodaySummary userId={userId} />

        {/* Whoever said they have no children finds it under Profile. */}
        {household === "none" || addsChildren ? null : (
          <MyChildren userId={userId} onlyWhenEmpty />
        )}
      </ScrollView>

      {userId ? (
        <HouseholdSheet
          userId={userId}
          hasChildren={children.length > 0}
          visible={choosing !== null}
          start={choosing}
          onClose={() => setChoosing(null)}
        />
      ) : null}
      <Sheet
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        title={t("home.searchFamily")}
      >
        <Field
          label=""
          value={searchTerm}
          onChangeText={setSearchTerm}
          placeholder={t(children.length > 0 ? "home.searchPlaceholder" : "home.searchOwnPlaceholder")}
          icon="search-outline"
          autoCapitalize="none"
          autoFocus
          containerStyle={{ marginBottom: spacing.md }}
        />

        {searchResults?.children.map((child) => (
          <Pressable
            key={`child-${child.id}`}
            accessibilityRole="button"
            onPress={() => {
              setSearchOpen(false);
              router.navigate({ pathname: "/profile", params: { childId: child.id, at: String(Date.now()) } });
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md }}
          >
            <Avatar name={child.name} size={36} />
            <AppText variant="callout" style={{ flex: 1 }}>
              {child.name}
            </AppText>
            <Ionicons name="person-outline" size={16} color={colors.inkTertiary} />
          </Pressable>
        ))}

        {searchResults?.events.map((event) => (
          <Pressable
            key={`event-${event.id}`}
            accessibilityRole="button"
            onPress={() => {
              setSearchOpen(false);
              // Your own is in no child's calendar, so its day is shown here.
              if (event.childId === PERSONAL_ID) {
                setTimeout(() => openDay(new Date(event.startTime)), SHEET_DISMISS_MS);
                return;
              }
              router.push({
                pathname: "/child/calendar",
                params: {
                  childId: event.childId,
                  childName: event.childName,
                  date: formatLocalDateKey(new Date(event.startTime)),
                },
              });
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md }}
          >
            <Ionicons name={event.recurring ? "repeat-outline" : "calendar-outline"} size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{event.name}</AppText>
              <AppText variant="caption" tone="secondary">
                {event.childName} · {new Date(event.startTime).toLocaleString(getLocale(), {
                  dateStyle: "medium", timeStyle: "short",
                })}
              </AppText>
            </View>
          </Pressable>
        ))}

        {searchResults?.contacts.map((contact) => (
          <Pressable
            key={`contact-${contact.id}`}
            accessibilityRole="button"
            onPress={() => {
              setSearchOpen(false);
              router.push({ pathname: "/child/contacts", params: { childId: contact.childId, childName: contact.childName } });
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md }}
          >
            <Ionicons name="people-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{contact.name}</AppText>
              <AppText variant="caption" tone="secondary">
                {[contact.role, contact.childName].filter(Boolean).join(" · ")}
              </AppText>
            </View>
          </Pressable>
        ))}

        {searchMessage ? (
          <AppText variant="footnote" tone="secondary">
            {t(searchMessage)}
          </AppText>
        ) : null}
      </Sheet>
      {daySheets}
    </Screen>
  );
}
