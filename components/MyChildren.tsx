import { useQueryClient } from "@tanstack/react-query";
import { ConnectParents } from "@/components/ConnectParents";
import { useCodesReady } from "@/hooks/queries/useInviteCodes";
import { ChildActions } from "@/components/ChildActions";
import { CodeSheet } from "@/components/CodeSheet";
import { CoParentInviteForm } from "@/components/CoParentInviteForm";
import { CopyFromChildSheet } from "@/components/CopyFromChildSheet";
import { FamilySchedule } from "@/components/FamilySchedule";
import { getChildCalendarColor } from "@/constants/ChildColors";
import {
  useChildGuardians,
  useMyChildInvites,
  type ChildGuardian,
} from "@/hooks/queries/useChildInvites";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useIsKid } from "@/hooks/queries/useKids";
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { ageLabel, isValidBirthDate, shortWhen, toDate } from "@/lib/dateUtils";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { LayoutAnimation, Pressable, View } from "react-native";
import {
  AppText,
  Avatar,
  Button,
  DateField,
  EmptyState,
  ErrorState,
  Field,
  RowGroup,
  Sheet,
  SkeletonRow,
} from "./ui";

interface ChildCardProps {
  child: Child;
  /** The other guardians, so it is clear who the child is shared with. */
  coParents: ChildGuardian[];
  /** Folded out, with everything about the child under the name. */
  open: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}

function ChildCard({ child, coParents, open, onPress, children }: ChildCardProps) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: upcoming } = useUpcomingEvents(child.id);
  const next = upcoming?.[0];
  const color = getChildCalendarColor(child.id, child.color);

  const age = ageLabel(child.date_of_birth);
  const coParentNames = coParents
    .map((parent) => parent.name || t("child.guardian"))
    .join(", ");

  const nextStart = toDate(next?.startTime);
  const nextLabel = nextStart ? shortWhen(nextStart) : null;

  return (
    <View style={{ flexDirection: "row" }}>
      <View style={{ width: 5, backgroundColor: color }} />
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={[
            child.name,
            coParentNames && t("home.sharedWith", { names: coParentNames }),
          ]
            .filter(Boolean)
            .join(". ")}
          onPress={onPress}
          style={({ pressed }) => ({ padding: spacing.md, opacity: pressed ? 0.9 : 1 })}
        >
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
            <Ionicons
              name={open ? "chevron-up" : "chevron-down"}
              size={18}
              color={colors.inkTertiary}
            />
          </View>

          {!upcoming ? null : next ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                marginTop: spacing.xs,
                // In line with the name: the lines are between the children.
                marginLeft: 52 + spacing.md,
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
                marginTop: spacing.xs,
                // In line with the name: the lines are between the children.
                marginLeft: 52 + spacing.md,
              }}
            >
              <Ionicons name="calendar-outline" size={15} color={colors.inkTertiary} />
              <AppText variant="footnote" tone="muted" style={{ flex: 1 }}>
                {t("home.nothingScheduled")}
              </AppText>
            </View>
          )}
        </Pressable>
        {children}
      </View>
    </View>
  );
}

/** What is gathered for all children. */
function FamilyTile({
  icon,
  title,
  hint,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  /** For the whole family when nothing else is said. */
  hint?: string;
  onPress: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint ?? t("expenses.family")}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.lg,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <Ionicons name={icon} size={24} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText
          variant="callout"
          weight="600"
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {title}
        </AppText>
        <AppText
          variant="caption"
          tone="secondary"
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {hint ?? t("expenses.family")}
        </AppText>
      </View>
    </Pressable>
  );
}

/** Your children, and how to add one and share it with a co-parent. */
export function MyChildren({
  userId,
  onlyWhenEmpty = false,
  openChild,
}: {
  userId: string | undefined;
  /** A child found in the search, to fold out. A new object folds it out again. */
  openChild?: { id: string };
  /** For Home: nothing once there is a child, but the way to add the first one. */
  onlyWhenEmpty?: boolean;
}) {
  const router = useRouter();
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const isKid = useIsKid();
  const { canShareCosts, newGroup } = useSharedCosts(userId);
  const {
    data: children = [],
    isPending,
    isError: childrenFailed,
    refetch,
  } = useChildren(userId);
  const addChild = useAddChild(userId);
  const { data: invitesToMe = [] } = useMyChildInvites();
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  // Somebody may have said yes to a child since the last time.
  const queryClient = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: ["childGuardians"] }, { cancelRefetch: false });
    }, [queryClient]),
  );

  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    if (openChild) setOpenId(openChild.id);
  }, [openChild]);

  const toggleChild = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
    setOpenId((current) => (current === id ? null : id));
  };

  const codesReady = useCodesReady(userId);
  const [codeOpen, setCodeOpen] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Onboarding: after the first child exists, offer the co-parent invite once.
  const [inviteChild, setInviteChild] = useState<Child | null>(null);
  const [inviteSent, setInviteSent] = useState<string | null>(null);

  // Then, for a second child, what could be the same as for the first.
  const [newChild, setNewChild] = useState<Child | null>(null);
  const [copying, setCopying] = useState(false);

  const { household, hasCustody } = useHousehold();
  // Whoever has the children alone is not asked for another parent. The way to
  // share a child is still in the child's settings.
  const invites = household !== "alone";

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
          if (child) {
            if (invites) openInvite(child as Child);
            if (children.length > 0) {
              setNewChild(child as Child);
              // Otherwise it comes after the invite.
              if (!invites) setTimeout(() => setCopying(true), 450);
            }
          }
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

  const closeInvite = () => {
    const isNew = !!newChild && inviteChild?.id === newChild.id;
    setInviteChild(null);
    // iOS shows one sheet at a time, so let this one slide away first.
    if (isNew && !copying) setTimeout(() => setCopying(true), 450);
  };

  return (
    <View>
        {isPending && offline ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={t("offline.nothingSaved")}
            message={t("offline.nothingSavedBody")}
          />
        ) : isPending ? (
          <View>
            <SkeletonRow />
            <SkeletonRow />
          </View>
        ) : childrenFailed && children.length === 0 ? (
          <ErrorState
            title={t("home.failedTitle")}
            onRetry={() => refetch()}
          />
        ) : children.length === 0 && invitesToMe.length > 0 ? (
          // The children are in the invite. Adding them here would make doubles.
          <EmptyState
            icon="mail-open-outline"
            title={t("start.answerTitle")}
            message={t("start.answerBody")}
          />
        ) : children.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={t(household && household !== "none" ? "home.addYourChildren" : "start.welcome")}
            message={t(household && household !== "none" ? "home.addYourChildrenBody" : "start.welcomeBody")}
            actionLabel={t("home.addChild")}
            onAction={() => router.push("/start")}
            otherLabel={codesReady ? t("invite.haveCode") : undefined}
            onOther={() => setCodeOpen(true)}
          />
        ) : onlyWhenEmpty ? null : (
          <>
            <AppText
              variant="subhead"
              style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.md }}
            >
              {isKid ? t("kid.family") : children.length === 1 ? t("home.child") : t("home.children")}
            </AppText>

            {hasCustody && !isKid ? <FamilySchedule userId={userId} /> : null}

            <RowGroup style={{ marginBottom: spacing.md }}>
              {children.map((child) => (
                <ChildCard
                  key={child.id}
                  child={child}
                  coParents={(guardians[child.id] ?? []).filter(
                    (parent) => parent.userId !== userId,
                  )}
                  open={openId === child.id}
                  onPress={() => toggleChild(child.id)}
                >
                  {openId === child.id ? <ChildActions child={child} userId={userId} /> : null}
                </ChildCard>
              ))}
            </RowGroup>

            <View style={{ flexDirection: "row", gap: spacing.md, marginBottom: spacing.md }}>
              {children.length > 1 || (canShareCosts && !isKid) ? (
                <FamilyTile
                  icon="wallet-outline"
                  title={t("expenses.title")}
                  onPress={() => router.push("/child/family-expenses")}
                />
              ) : null}
              <FamilyTile
                icon="people-outline"
                title={t("contacts.title")}
                onPress={() => router.push("/contacts")}
              />
            </View>

            {isKid ? null : (
              <Button
                label={t("home.addAnother")}
                variant="ghost"
                icon="add"
                onPress={openAddChild}
                style={{ marginTop: spacing.sm }}
              />
            )}
          </>
        )}

        {/* Costs need no child, only somebody to share them with. */}
        {!isPending && children.length === 0 && canShareCosts && !onlyWhenEmpty ? (
          <View style={{ flexDirection: "row", marginTop: spacing.md }}>
            <FamilyTile
              icon="wallet-outline"
              title={t("expenses.title")}
              hint={t("expenses.shareHint")}
              onPress={() =>
                router.push({ pathname: "/child/economics", params: { childId: newGroup.id } })
              }
            />
          </View>
        ) : null}
        {isPending || onlyWhenEmpty ? null : (
          <ConnectParents userId={userId} style={{ marginTop: spacing.md }} />
        )}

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

        {codesReady ? (
          <Button
            label={t("invite.haveCode")}
            icon="ticket-outline"
            variant="ghost"
            onPress={() => {
              setSheetVisible(false);
              // iOS shows one sheet at a time, so let this one slide away first.
              setTimeout(() => setCodeOpen(true), 450);
            }}
          />
        ) : null}

        {formError ? (
          <AppText variant="footnote" tone="danger">
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      <CodeSheet visible={codeOpen} onClose={() => setCodeOpen(false)} />

      <Sheet
        visible={!!inviteChild}
        onClose={closeInvite}
        title={inviteSent ? t("home.sent") : t("home.shareWith", { name: inviteChild?.name ?? "" })}
        footer={
          <Button
            label={inviteSent ? t("common.done") : t("chat.notNow")}
            variant={inviteSent ? "primary" : "ghost"}
            onPress={closeInvite}
          />
        }
      >
        {inviteSent ? (
          <AppText variant="body">
            {t("childSettings.inviteNotice", { name: inviteSent })}
          </AppText>
        ) : inviteChild ? (
          <CoParentInviteForm
            simple
            userId={userId}
            childId={inviteChild.id}
            onInvited={setInviteSent}
            onLeave={closeInvite}
          />
        ) : null}
      </Sheet>

      {newChild ? (
        <CopyFromChildSheet
          visible={copying}
          onClose={() => {
            setCopying(false);
            setTimeout(() => setNewChild(null), 450);
          }}
          userId={userId}
          target={newChild}
        />
      ) : null}
    </View>
  );
}
