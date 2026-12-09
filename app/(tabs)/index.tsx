import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import {
  useGuardianCounts,
  useInviteChildGuardian,
  useInviteChildGuardianById,
} from "@/hooks/queries/useChildInvites";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import type { Child, UserSearchResult } from "@/lib/types";
import { looksLikeEmail, searchProfiles } from "@/lib/profileSearch";
import { CoParentSuggestions } from "../../components/CoParentSuggestions";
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
  Button,
  Card,
  DateField,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Screen,
  Sheet,
  SkeletonRow,
} from "../../components/ui";
import { getChildCalendarColor } from "../../constants/ChildColors";
import { CoParentInvites } from "../../components/CoParentInvites";
import { TodaySummary } from "../../components/TodaySummary";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { ageLabel, isValidBirthDate, toDate } from "../../lib/dateUtils";

interface ChildCardProps {
  child: Child;
  onPress: () => void;
}

function ChildCard({ child, onPress }: ChildCardProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: upcoming } = useUpcomingEvents(child.id);
  const next = upcoming?.[0];
  const color = getChildCalendarColor(child.id, child.color);

  const age = ageLabel(child.date_of_birth);

  const nextStart = toDate(next?.startTime);
  const nextLabel = nextStart
    ? `${nextStart.toLocaleDateString(getLocale(), {
        weekday: "short",
      })} · ${nextStart.toLocaleTimeString(getLocale(), {
        hour: "numeric",
        minute: "2-digit",
      })}`
    : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${child.name}`}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.line,
        marginBottom: spacing.md,
        overflow: "hidden",
        flexDirection: "row",
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <View style={{ width: 5, backgroundColor: color }} />
      <View style={{ flex: 1, padding: spacing.lg }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Avatar uri={child.avatar_url} name={child.name} size={52} color={color} />
          <View style={{ flex: 1 }}>
            <AppText variant="subhead" numberOfLines={1}>
              {child.name}
            </AppText>
            <AppText variant="footnote" tone="secondary">
              {age}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </View>

        {next ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginTop: spacing.md,
              paddingTop: spacing.md,
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <Ionicons name="time-outline" size={15} color={color} />
            <AppText variant="footnote" style={{ flex: 1 }} numberOfLines={1}>
              {next.activityName}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {nextLabel}
            </AppText>
          </View>
        ) : (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              marginTop: spacing.md,
              paddingTop: spacing.md,
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <Ionicons name="calendar-outline" size={15} color={colors.inkTertiary} />
            <AppText variant="footnote" tone="muted" style={{ flex: 1 }}>
              {t("home.nothingScheduled")}
            </AppText>
          </View>
        )}
      </View>
    </Pressable>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const tabBarHeight = useBottomTabBarHeight();

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: profile } = useUserProfile(userId);

  const {
    data: children = [],
    isLoading,
    isError: childrenFailed,
    refetch,
    isRefetching,
  } = useChildren(userId);
  const addChild = useAddChild(userId);
  const { data: guardianCounts = {} } = useGuardianCounts(
    children.map((child) => child.id),
  );

  const [sheetVisible, setSheetVisible] = useState(false);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Onboarding: after the first child exists, offer the co-parent invite once.
  const [inviteChild, setInviteChild] = useState<Child | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSent, setInviteSent] = useState<string | null>(null);
  const [inviteMatches, setInviteMatches] = useState<UserSearchResult[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const { data: searchResults } = useFamilySearch(
    children.map((child) => ({
      id: child.id,
      name: child.name,
      color: child.color ?? null,
    })),
    searchTerm,
  );
  const inviteGuardian = useInviteChildGuardian(inviteChild?.id);
  const inviteGuardianById = useInviteChildGuardianById(inviteChild?.id);

  const childWithoutCoParent = children.find(
    (child) => (guardianCounts[child.id] ?? 1) <= 1,
  );

  const displayName = profile?.first_name || profile?.display_name || "";
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return t("home.morning");
    if (hour < 18) return t("home.afternoon");
    return t("home.evening");
  })();

  const openAddChild = () => {
    setName("");
    setBirthDate("");
    setFormError(null);
    setSheetVisible(true);
  };

  const handleAddChild = () => {
    if (!name.trim()) {
      setFormError("Give your child a name.");
      return;
    }
    if (birthDate && !isValidBirthDate(birthDate)) {
      setFormError("Enter a valid date of birth.");
      return;
    }
    if (!userId) return;

    addChild.mutate(
      { name: name.trim(), dateOfBirth: birthDate },
      {
        onSuccess: (child) => {
          setSheetVisible(false);
          setName("");
          setBirthDate("");
          if (child) {
            setInviteChild(child as Child);
            setInviteEmail("");
            setInviteError(null);
            setInviteSent(null);
          }
        },
        onError: (error) => {
          if (error instanceof Error && error.message === "duplicate-child-name") {
            setFormError("A child with that name is already in your family.");
          } else if (
            error instanceof Error &&
            error.message === "invalid-birth-date"
          ) {
            setFormError("Enter a valid date of birth.");
          } else {
            setFormError("Couldn't add this child. Try again.");
          }
        },
      },
    );
  };

  const openInvite = (child: Child) => {
    setInviteChild(child);
    setInviteEmail("");
    setInviteError(null);
    setInviteSent(null);
    setInviteMatches([]);
  };

  const describeInviteStatus = (
    status: string,
    displayName?: string,
  ): boolean => {
    if (status === "invited") {
      setInviteSent(
        `${displayName ?? "They"} will see the invite next time they open DoPlan.`,
      );
      setInviteEmail("");
      setInviteMatches([]);
      return true;
    }
    if (status === "already_guardian") {
      setInviteError("They already have access.");
    } else if (status === "not_found") {
      setInviteError("No DoPlan account uses that email.");
    } else {
      setInviteError("Couldn't send the invite. Please try again.");
    }
    return false;
  };

  const inviteResolvedUser = async (userIdToInvite: string, name: string) => {
    try {
      const { status, displayName } = await inviteGuardianById.mutateAsync(
        userIdToInvite,
      );
      if (!describeInviteStatus(status, displayName ?? name)) return;
    } catch {
      setInviteError("Couldn't send the invite. Please try again.");
    }
  };

  const handleInvite = async () => {
    const value = inviteEmail.trim();
    if (!value) {
      setInviteError("Enter an email or @username.");
      return;
    }

    setInviteError(null);
    setInviteSent(null);
    setInviteMatches([]);

    try {
      if (looksLikeEmail(value)) {
        const { status, displayName } = await inviteGuardian.mutateAsync(value);
        describeInviteStatus(status, displayName);
        return;
      }

      // DOP-166: an @handle (or plain username) is a first-class way to
      // find someone, not just an e-mail.
      const results = await searchProfiles(value, userId ?? "");
      if (results.length === 0) {
        setInviteError("No DoPlan account uses that email or username.");
        return;
      }
      if (results.length === 1) {
        await inviteResolvedUser(results[0].user_id, results[0].display_name);
        return;
      }
      setInviteMatches(results);
      setInviteError(`Which “${value}” did you mean? Pick one below.`);
    } catch {
      setInviteError("Couldn't send the invite. Please try again.");
    }
  };

  return (
    <Screen>
      <View
        style={{
          paddingHorizontal: spacing.xl,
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
          <AppText variant="headline" style={{ marginTop: 2 }} numberOfLines={1}>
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
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 24,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={colors.primary}
          />
        }
      >
        {!isLoading ? (
          <TodaySummary
            childRefs={children.map((child) => ({
              id: child.id,
              name: child.name,
              color: child.color ?? null,
            }))}
          />
        ) : null}

        <CoParentInvites />

        {!isLoading && childWithoutCoParent ? (
          <Card style={{ marginBottom: spacing.xl }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: colors.primarySoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="people-outline" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {t("home.shareWith", { name: childWithoutCoParent.name })}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {t("home.shareBody")}
                </AppText>
              </View>
            </View>
            <Button
              label={t("home.sendInvite")}
              variant="secondary"
              onPress={() => openInvite(childWithoutCoParent)}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        ) : null}

        {isLoading ? (
          <View>
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : childrenFailed && children.length === 0 ? (
          <ErrorState
            title={t("home.failedTitle")}
            onRetry={() => refetch()}
          />
        ) : children.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={t("home.emptyTitle")}
            message={t("home.emptyMessage")}
            actionLabel={t("home.addChild")}
            onAction={openAddChild}
          />
        ) : (
          <>
            <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
              {children.length === 1 ? t("home.child") : t("home.children")}
            </AppText>

            {children.map((child) => (
              <ChildCard
                key={child.id}
                child={child}
                onPress={() =>
                  router.push({
                    pathname: "/child/menu",
                    params: {
                      childId: child.id,
                      childName: child.name,
                      childDob: child.date_of_birth ?? "",
                      childAvatarUrl: child.avatar_url ?? "",
                    },
                  })
                }
              />
            ))}

            <Button
              label={t("home.addAnother")}
              variant="ghost"
              icon="add"
              onPress={openAddChild}
              style={{ marginTop: spacing.sm }}
            />
          </>
        )}
      </ScrollView>

      <Sheet
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search"
        subtitle="Children, events and contacts across your family."
      >
        <Field
          label=""
          value={searchTerm}
          onChangeText={setSearchTerm}
          placeholder="Name, event or contact"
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
              router.push({ pathname: "/child/menu", params: { childId: child.id, childName: child.name } });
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
              router.push({ pathname: "/child/calendar", params: { childId: event.childId, childName: event.childName } });
            }}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md }}
          >
            <Ionicons name="calendar-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{event.name}</AppText>
              <AppText variant="caption" tone="secondary">
                {event.childName}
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

        {searchTerm.trim().length >= 2 &&
        searchResults &&
        searchResults.children.length === 0 &&
        searchResults.events.length === 0 &&
        searchResults.contacts.length === 0 ? (
          <AppText variant="footnote" tone="secondary">
            No matches.
          </AppText>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title="Add a child"
        subtitle="You can change these details later."
        footer={
          <Button
            label="Add child"
            size="lg"
            loading={addChild.isPending}
            onPress={handleAddChild}
          />
        }
      >
        <Field
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFormError(null);
          }}
          placeholder="Their first name"
          autoCapitalize="words"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleAddChild}
        />

        <DateField
          label="Date of birth"
          value={birthDate}
          onChange={setBirthDate}
          maximumDate={new Date()}
          minimumDate={new Date(1900, 0, 1)}
          allowClear
          hint="Optional, but it powers birthdays and age labels."
        />

        {formError ? (
          <AppText variant="footnote" tone="danger">
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      <Sheet
        visible={!!inviteChild}
        onClose={() => setInviteChild(null)}
        title="Add a co-parent"
        subtitle={
          inviteChild
            ? `Invite someone to share ${inviteChild.name}'s calendar.`
            : undefined
        }
        footer={
          <Button
            label="Send invite"
            loading={inviteGuardian.isPending}
            onPress={handleInvite}
          />
        }
      >
        <Field
          label="Email or @username"
          value={inviteEmail}
          onChangeText={(value) => {
            setInviteEmail(value);
            setInviteError(null);
            setInviteSent(null);
          }}
          error={inviteError}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="parent@example.com or @username"
          icon="mail-outline"
          onSubmitEditing={handleInvite}
          returnKeyType="search"
        />
        <AppText variant="footnote" tone="secondary">
          They must already have a DoPlan account. Access starts only when they
          accept.
        </AppText>
        {inviteMatches.map((match) => (
          <Pressable
            key={match.user_id}
            accessibilityRole="button"
            accessibilityLabel={`Invite ${match.display_name}`}
            onPress={() =>
              void inviteResolvedUser(match.user_id, match.display_name)
            }
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              paddingVertical: spacing.md,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <Avatar uri={match.avatar_url} name={match.display_name} size={38} />
            <AppText variant="callout" style={{ flex: 1 }}>
              {match.display_name}
              {match.username ? ` · @${match.username}` : ""}
            </AppText>
            <Ionicons name="person-add-outline" size={20} color={colors.primary} />
          </Pressable>
        ))}
        {inviteSent ? (
          <AppText variant="footnote" tone="primary" style={{ marginTop: spacing.md }}>
            {inviteSent}
          </AppText>
        ) : null}
        <CoParentSuggestions
          userId={userId}
          childId={inviteChild?.id}
          onInvited={(name) =>
            setInviteSent(`${name} will see the invite next time they open DoPlan.`)
          }
        />
        <Button
          label="Not now"
          variant="ghost"
          onPress={() => setInviteChild(null)}
          style={{ marginTop: spacing.lg }}
        />
      </Sheet>
    </Screen>
  );
}
