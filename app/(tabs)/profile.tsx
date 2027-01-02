import { alertFailed } from "@/lib/alertNotSaved";
import { PageTip } from "@/components/PageTip";
import { PARENT_COLOR_PALETTE } from "@/constants/ParentColors";
import { ageLabel, calculateAge, formatBirthDate, isValidBirthDate } from "../../lib/dateUtils";
import { MyChildren } from "@/components/MyChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useUpdateUserProfile, useUserProfile } from "@/hooks/queries/useUserProfile";
import { whoHasColor } from "@/lib/calendar/guardianColors";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Card,
  DateField,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
  showHint,
} from "../../components/ui";
import { supabase, rpcUntyped } from "../../lib/supabase";
import {
  describeImageUploadError,
  prepareImageUpload,
} from "../../lib/imageUpload";
import { ensurePhotoPermission } from "../../lib/photoPermission";
import { getCountry } from "../../lib/country";
import { minimumAge } from "../../lib/minimumAge";
import { usesSwish } from "../../lib/paymentMethod";
import { useLanguage, type TranslationKey } from "../../lib/i18n";
import type { UserProfile } from "../../lib/types";

const COLOUR_NAME_KEYS: Record<string, TranslationKey> = {
  Ocean: "profile.colourOcean",
  Sky: "profile.colourSky",
  Jade: "profile.colourJade",
  Forest: "profile.colourForest",
  Amber: "profile.colourAmber",
  Vermillion: "profile.colourVermillion",
  Brick: "profile.colourBrick",
  Orchid: "profile.colourOrchid",
  Iris: "profile.colourIris",
  Bronze: "profile.colourBronze",
  Graphite: "profile.colourGraphite",
  Lagoon: "profile.colourLagoon",
};

function InfoRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  /** Leave out for what cannot be changed. */
  onChange?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 56,
        paddingVertical: spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <AppText variant="callout" tone="secondary" style={{ width: 110 }}>
        {label}
      </AppText>
      <AppText variant="callout" style={{ flex: 1 }} numberOfLines={2}>
        {value}
      </AppText>
      {onChange ? (
        <Button
          label={t("profile.change")}
          accessibilityLabel={`${t("profile.change")}: ${label}`}
          size="sm"
          variant="ghost"
          onPress={onChange}
        />
      ) : null}
    </View>
  );
}

export default function ProfileScreen() {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const { t } = useLanguage();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: profile, isLoading } = useUserProfile(userId);
  const updateProfile = useUpdateUserProfile(userId);

  // From the search on Home. `at` tells two searches for the same child apart.
  const { childId, at } = useLocalSearchParams<{ childId?: string; at?: string }>();
  const openChild = useMemo(
    () => (childId ? { id: childId, at } : undefined),
    [childId, at],
  );

  // Two who share a child are told apart by their colours.
  const { data: children = [] } = useChildren(userId);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const others = Object.values(guardians)
    .flat()
    .filter((person) => !person.isKid && person.userId !== userId);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editedProfile, setEditedProfile] = useState<UserProfile | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Username is deliberately hard to change (DOP-166): the server enforces
  // uniqueness and a 180-day cooldown via change_username().
  const queryClient = useQueryClient();
  const [usernameOpen, setUsernameOpen] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSaving, setUsernameSaving] = useState(false);

  const handleChangeUsername = async () => {
    const wanted = usernameDraft.trim();
    if (!wanted) {
      setUsernameError(t("profile.usernameRequired"));
      return;
    }

    setUsernameSaving(true);
    setUsernameError(null);
    try {
      const { data, error } = await rpcUntyped<{ status?: string; wait_days?: number }>(
        "change_username",
        { p_username: wanted },
      );
      if (error) throw error;

      const status = data?.status;
      if (status === "ok") {
        queryClient.invalidateQueries({ queryKey: ["userProfile", userId] });
        setUsernameOpen(false);
        return;
      }
      if (status === "taken") {
        setUsernameError(t("profile.usernameTaken"));
      } else if (status === "too_soon") {
        const waitDays = data?.wait_days ?? 0;
        setUsernameError(
          waitDays === 1
            ? t("profile.usernameCooldownDay")
            : t("profile.usernameCooldown", { count: `${waitDays}` }),
        );
      } else if (status === "invalid") {
        setUsernameError(t("profile.usernameInvalid"));
      } else {
        setUsernameError(t("profile.usernameChangeFailed"));
      }
    } catch {
      setUsernameError(t("profile.usernameChangeFailed"));
    } finally {
      setUsernameSaving(false);
    }
  };

  const handlePickProfileImage = async () => {
    if (!(await ensurePhotoPermission())) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
    });

    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    if (!asset.uri || !currentUser) return;

    setUploadingAvatar(true);
    try {
      const { bytes, contentType, extension } = await prepareImageUpload(asset);
      const filePath = `${currentUser.id}/avatar-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, bytes, { contentType, upsert: true });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
      if (!data?.publicUrl) throw new Error("Could not create image URL.");

      await updateProfile.mutateAsync({ avatar_url: data.publicUrl });
    } catch (error) {
      Alert.alert(t("profile.pictureError"), describeImageUploadError(error));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const startEditing = () => {
    if (!profile) return;
    setEditedProfile(profile);
    setEditMode(true);
  };

  const saveDetails = () => {
    if (!editedProfile) return;
    const age = calculateAge(editedProfile.birth_date);
    const needed = minimumAge(getCountry());
    if (editedProfile.birth_date !== profile?.birth_date && age !== null && age < needed) {
      Alert.alert(t("profile.checkDate"), t("auth.tooYoung", { age: String(needed) }));
      return;
    }
    updateProfile.mutate(
      {
        display_name: editedProfile.display_name,
        first_name: editedProfile.first_name,
        last_name: editedProfile.last_name,
        phone_number: editedProfile.phone_number,
        birth_date: editedProfile.birth_date,
        age: age ?? editedProfile.age,
      },
      {
        onSuccess: () => setEditMode(false),
        onError: () => alertFailed(t("profile.saveError")),
      },
    );
  };

  const handlePickCalendarColor = (color: string) => {
    if (profile?.color === color) return;
    const taker = whoHasColor(others, color);
    if (taker) {
      showHint(t("profile.colourTaken", { name: taker.name || t("child.guardian") }));
      return;
    }
    updateProfile.mutate({ color }, {
      onError: () =>
        alertFailed(t("profile.colourError")),
    });
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
        <ScreenHeader title={t("profile.title")} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
        <ScreenHeader title={t("profile.title")} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <AppText variant="body" tone="secondary" align="center">
            {t("profile.loadError")}
          </AppText>
        </View>
      </View>
    );
  }

  const displayProfile = editMode && editedProfile ? editedProfile : profile;
  const name =
    displayProfile.display_name ||
    [displayProfile.first_name, displayProfile.last_name].filter(Boolean).join(" ") ||
    t("profile.yourProfile");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title={t("profile.title")}
          large
          right={
            <IconButton
              icon="settings-outline"
              label={t("settings.title")}
              onPress={() => router.push("/settings")}
            />
          }
        />
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + insets.bottom + 24,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.lg,
            paddingHorizontal: spacing.sm,
            marginBottom: spacing.xl,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("profile.changePicture")}
            onPress={handlePickProfileImage}
            disabled={uploadingAvatar}
          >
            <Avatar uri={displayProfile.avatar_url} name={name} size={60} />
            <View
              style={{
                position: "absolute",
                right: -4,
                bottom: -4,
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: colors.primary,
                borderWidth: 2,
                borderColor: colors.canvas,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="camera" size={12} color={colors.onPrimary} />
              )}
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${t("profile.myDetails")}`}
            accessibilityState={{ expanded: detailsOpen }}
            disabled={editMode}
            onPress={() => setDetailsOpen((open) => !open)}
            style={{
              flex: 1,
              minHeight: 60,
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
            }}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="subhead" numberOfLines={1}>
                {name}
              </AppText>
              <AppText variant="footnote" tone="secondary" numberOfLines={1}>
                {profile.username ? `@${profile.username}` : profile.email}
              </AppText>
            </View>
            {editMode ? null : (
              <Ionicons
                name={detailsOpen ? "chevron-up" : "chevron-down"}
                size={20}
                color={colors.inkSecondary}
              />
            )}
          </Pressable>
        </View>

        {detailsOpen && !editMode ? (
          <Card
            padded={false}
            style={{ marginBottom: spacing.xl, paddingHorizontal: spacing.lg }}
          >
            <InfoRow
              label={t("profile.name")}
              value={
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
                t("common.notSet")
              }
              onChange={startEditing}
            />
            <InfoRow label={t("profile.email")} value={profile.email} />
            <InfoRow
              label={t("profile.username")}
              value={profile.username ? `@${profile.username}` : t("common.notSet")}
              onChange={() => {
                setUsernameDraft("");
                setUsernameError(null);
                setUsernameOpen(true);
              }}
            />
            <InfoRow
              label={t("profile.phone")}
              value={profile.phone_number || t("common.notSet")}
              onChange={startEditing}
            />
            <InfoRow
              label={t("profile.birthday")}
              value={formatBirthDate(profile.birth_date) ?? t("common.notSet")}
              onChange={startEditing}
            />
            <InfoRow label={t("profile.age")} value={ageLabel(profile.birth_date)} />
            <View style={{ gap: spacing.md, paddingVertical: spacing.lg }}>
              <AppText variant="callout" tone="secondary">
                {t("profile.calendarColour")}
              </AppText>
              <AppText variant="footnote" tone="secondary">
                {t("profile.calendarColourDescription")}
                {PARENT_COLOR_PALETTE.some(({ value }) => whoHasColor(others, value))
                  ? ` ${t("profile.colourCrossed")}`
                  : ""}
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
                {PARENT_COLOR_PALETTE.map((option) => {
                  const selected = displayProfile.color === option.value;
                  const taken = !selected && !!whoHasColor(others, option.value);
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="button"
                      accessibilityLabel={t(COLOUR_NAME_KEYS[option.name] ?? "profile.calendarColour")}
                      accessibilityState={{ selected, disabled: taken }}
                      onPress={() => handlePickCalendarColor(option.value)}
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 24,
                        backgroundColor: taken ? `${option.value}4D` : option.value,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: selected ? 3 : 0,
                        borderColor: colors.ink,
                      }}
                    >
                      {taken ? <Ionicons name="close" size={24} color={colors.ink} /> : null}
                      {selected ? <Ionicons name="checkmark" size={20} color="#FFFFFF" /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </Card>
        ) : null}

        {editMode && editedProfile ? (
          <Card style={{ marginBottom: spacing.xxl }}>
            <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
              {t("profile.editDetails")}
            </AppText>
            <Field
              label={t("profile.displayName")}
              value={editedProfile.display_name ?? ""}
              onChangeText={(value) => setEditedProfile({ ...editedProfile, display_name: value })}
              autoCapitalize="words"
            />
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Field
                label={t("profile.firstName")}
                value={editedProfile.first_name ?? ""}
                onChangeText={(value) => setEditedProfile({ ...editedProfile, first_name: value })}
                autoCapitalize="words"
                containerStyle={{ flex: 1 }}
              />
              <Field
                label={t("profile.lastName")}
                value={editedProfile.last_name ?? ""}
                onChangeText={(value) => setEditedProfile({ ...editedProfile, last_name: value })}
                autoCapitalize="words"
                containerStyle={{ flex: 1 }}
              />
            </View>
            <Field
              label={t("profile.phone")}
              value={editedProfile.phone_number ?? ""}
              onChangeText={(value) => setEditedProfile({ ...editedProfile, phone_number: value })}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              hint={usesSwish(getCountry()) ? t("profile.phoneSwish") : undefined}
              placeholder={t("common.optional")}
            />
            <DateField
              label={t("profile.birthday")}
              mode="wheels"
              value={editedProfile.birth_date ?? ""}
              onChange={(value) => {
                if (value && !isValidBirthDate(value)) {
                  Alert.alert(t("profile.checkDate"), t("profile.invalidBirthday"));
                  return;
                }
                setEditedProfile({ ...editedProfile, birth_date: value });
              }}
              maximumDate={new Date()}
              minimumDate={new Date(1900, 0, 1)}
            />
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button
                label={t("common.cancel")}
                variant="ghost"
                onPress={() => setEditMode(false)}
                style={{ flex: 1 }}
              />
              <Button
                label={t("common.save")}
                onPress={saveDetails}
                loading={updateProfile.isPending}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : null}

        <PageTip tip="profile" style={{ marginBottom: spacing.xl }} />
        <MyChildren userId={userId} openChild={openChild} />
      </KeyboardAwareScrollView>

      <Sheet
        visible={usernameOpen}
        onClose={() => setUsernameOpen(false)}
        title={t("profile.changeUsername")}
        subtitle={t("profile.changeUsernameSubtitle")}
        footer={
          <Button
            label={t("profile.saveUsername")}
            loading={usernameSaving}
            onPress={handleChangeUsername}
          />
        }
      >
        <Field
          label={t("profile.newUsername")}
          value={usernameDraft}
          onChangeText={(value) => {
            setUsernameDraft(value);
            setUsernameError(null);
          }}
          error={usernameError}
          placeholder={t("profile.usernamePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
        />
        <AppText variant="footnote" tone="secondary">
          {t("profile.usernameRules")}
        </AppText>
      </Sheet>

      <KeyboardToolbar />
    </View>
  );
}
