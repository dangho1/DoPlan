import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import {
  AppText,
  Avatar,
  Button,
  DateField,
  EmptyState,
  Field,
  IconButton,
  Screen,
  Sheet,
} from "../../components/ui";
import { CHILD_COLOR_SWATCHES } from "../../constants/ChildColors";
import { CoParentInvites } from "../../components/CoParentInvites";
import { ageLabel, isValidBirthDate } from "../../lib/dateUtils";

interface ChildCardProps {
  child: Child;
  index: number;
  onPress: () => void;
}

function ChildCard({ child, index, onPress }: ChildCardProps) {
  const { colors, radius, spacing } = useTheme();
  const { data: upcoming } = useUpcomingEvents(child.id);
  const next = upcoming?.[0];
  const color = child.color || CHILD_COLOR_SWATCHES[index % CHILD_COLOR_SWATCHES.length];

  const age = ageLabel(child.date_of_birth);

  const nextLabel = next
    ? `${next.startTime.toLocaleDateString(undefined, {
        weekday: "short",
      })} · ${next.startTime.toLocaleTimeString([], {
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
              Nothing scheduled yet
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
  const tabBarHeight = useBottomTabBarHeight();

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: profile } = useUserProfile(userId);

  const { data: children = [], isLoading, refetch, isRefetching } = useChildren(userId);
  const addChild = useAddChild(userId);

  const [sheetVisible, setSheetVisible] = useState(false);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const displayName = profile?.first_name || profile?.display_name || "";
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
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
        onSuccess: () => {
          setSheetVisible(false);
          setName("");
          setBirthDate("");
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
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </AppText>
          <AppText variant="headline" style={{ marginTop: 2 }} numberOfLines={1}>
            {displayName ? `${greeting}, ${displayName}` : greeting}
          </AppText>
        </View>
        <IconButton icon="add" label="Add a child" onPress={openAddChild} filled />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 24,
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
        <CoParentInvites />

        {isLoading ? (
          <View style={{ paddingVertical: 80, alignItems: "center" }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : children.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="Add your first child"
            message="Their calendar, activities, contacts and shared costs live here."
            actionLabel="Add a child"
            onAction={openAddChild}
          />
        ) : (
          <>
            <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
              {children.length === 1 ? "Your child" : "Your children"}
            </AppText>

            {children.map((child, index) => (
              <ChildCard
                key={child.id}
                child={child}
                index={index}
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
              label="Add another child"
              variant="ghost"
              icon="add"
              onPress={openAddChild}
              style={{ marginTop: spacing.sm }}
            />
          </>
        )}
      </ScrollView>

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
    </Screen>
  );
}
