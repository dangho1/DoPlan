import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import {
  useChildGuardianInvites,
  useChildGuardians,
  type ChildGuardian,
} from "@/hooks/queries/useChildInvites";
import { useQueryClient } from "@tanstack/react-query";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import type { Child } from "@/lib/types";
import { CoParentInviteForm } from "@/components/CoParentInviteForm";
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
  /** The other guardians, so it is clear who the child is shared with. */
  coParents: ChildGuardian[];
  onPress: () => void;
}

function ChildCard({ child, coParents, onPress }: ChildCardProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: upcoming } = useUpcomingEvents(child.id);
  const next = upcoming?.[0];
  const color = getChildCalendarColor(child.id, child.color);

  const age = ageLabel(child.date_of_birth);
  const coParentNames = coParents
    .map((parent) => parent.name || t("child.guardian"))
    .join(", ");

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
      accessibilityLabel={[
        t("child.open", { name: child.name }),
        coParentNames && t("home.sharedWith", { names: coParentNames }),
      ]
        .filter(Boolean)
        .join(". ")}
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
          {coParents.length > 0 ? (
            <View style={{ alignItems: "center", maxWidth: 104, gap: 2 }}>
              <View style={{ flexDirection: "row" }}>
                {coParents.slice(0, 3).map((parent, index) => (
                  <Avatar
                    key={parent.userId}
                    uri={parent.avatarUrl}
                    name={parent.name}
                    size={30}
                    color={parent.color ?? undefined}
                    ring={coParents.length > 1}
                    style={{ marginLeft: index === 0 ? 0 : -10 }}
                  />
                ))}
              </View>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {coParentNames}
              </AppText>
            </View>
          ) : null}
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
  const { data: guardians = {} } = useChildGuardians(
    children.map((child) => child.id),
  );

  const [sheetVisible, setSheetVisible] = useState(false);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Onboarding: after the first child exists, offer the co-parent invite once.
  const [inviteChild, setInviteChild] = useState<Child | null>(null);
  const [inviteSent, setInviteSent] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const { data: searchResults, message: searchMessage } = useFamilySearch(
    children.map((child) => ({
      id: child.id,
      name: child.name,
      color: child.color ?? null,
    })),
    searchOpen ? searchTerm : "",
  );

  const childWithoutCoParent = children.find(
    (child) => (guardians[child.id]?.length ?? 1) <= 1,
  );
  const { data: pending = [] } = useChildGuardianInvites(childWithoutCoParent?.id);
  const queryClient = useQueryClient();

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
      setFormError(t("childSettings.giveName"));
      return;
    }
    if (birthDate && !isValidBirthDate(birthDate)) {
      setFormError(t("childSettings.invalidBirthday"));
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
          if (child) openInvite(child as Child);
        },
        onError: (error) => {
          if (error instanceof Error && error.message === "duplicate-child-name") {
            setFormError(t("home.duplicate"));
          } else if (
            error instanceof Error &&
            error.message === "invalid-birth-date"
          ) {
            setFormError(t("childSettings.invalidBirthday"));
          } else {
            setFormError(t("home.addFailed"));
          }
        },
      },
    );
  };

  const openInvite = (child: Child) => {
    setInviteChild(child);
    setInviteSent(null);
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
            onRefresh={() => {
              void refetch();
              void queryClient.invalidateQueries({ queryKey: ["childInvites"] });
              void queryClient.invalidateQueries({ queryKey: ["childGuardians"] });
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Invitations need an answer, so they go above everything (DOP-193). */}
        <CoParentInvites />

        {!isLoading ? (
          <TodaySummary
            childRefs={children.map((child) => ({
              id: child.id,
              name: child.name,
              color: child.color ?? null,
            }))}
          />
        ) : null}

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
                  {pending.length ? t("childSettings.invitePending") : t("home.shareBody")}
                </AppText>
              </View>
            </View>
            <Button
              label={pending.length ? t("childSettings.title") : t("home.sendInvite")}
              variant="secondary"
              onPress={() => pending.length
                ? router.push({ pathname: "/child/child-settings", params: {
                    childId: childWithoutCoParent.id, childName: childWithoutCoParent.name,
                  } })
                : openInvite(childWithoutCoParent)}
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
                coParents={(guardians[child.id] ?? []).filter(
                  (parent) => parent.userId !== userId,
                )}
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
        title={t("home.searchFamily")}
      >
        <Field
          label=""
          value={searchTerm}
          onChangeText={setSearchTerm}
          placeholder={t("home.searchPlaceholder")}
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

      <Sheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title={t("home.addChild")}
        subtitle={t("home.addHint")}
        footer={
          <Button
            label={t("home.addChild")}
            size="lg"
            loading={addChild.isPending}
            onPress={handleAddChild}
          />
        }
      >
        <Field
          label={t("childSettings.name")}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setFormError(null);
          }}
          placeholder={t("home.firstName")}
          autoCapitalize="words"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleAddChild}
        />

        <DateField
          label={t("childSettings.dob")}
          mode="wheels"
          value={birthDate}
          onChange={setBirthDate}
          maximumDate={new Date()}
          minimumDate={new Date(1900, 0, 1)}
          allowClear
          hint={t("home.birthHint")}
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
        title={inviteSent ? t("home.sent") : t("home.shareWith", { name: inviteChild?.name ?? "" })}
        footer={
          <Button
            label={inviteSent ? t("common.done") : t("chat.notNow")}
            variant={inviteSent ? "primary" : "ghost"}
            onPress={() => setInviteChild(null)}
          />
        }
      >
        {inviteSent ? (
          <AppText variant="body">
            {t("childSettings.inviteNotice", { name: inviteSent })}
          </AppText>
        ) : inviteChild ? (
          <CoParentInviteForm
            userId={userId}
            childId={inviteChild.id}
            onInvited={setInviteSent}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}
