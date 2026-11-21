import { PARENT_COLOR_PALETTE } from "@/constants/ParentColors";
import { ageLabel, calculateAge, formatBirthDate, isValidBirthDate } from "../../lib/dateUtils";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useUpdateUserProfile, useUserProfile } from "@/hooks/queries/useUserProfile";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import React, { useState } from "react";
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
  Section,
} from "../../components/ui";
import { supabase } from "../../lib/supabase";
import type { UserProfile } from "../../lib/types";

function InfoRow({
  label,
  value,
  last,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        paddingVertical: 14,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.line,
      }}
    >
      <AppText variant="callout" tone="secondary" style={{ width: 110 }}>
        {label}
      </AppText>
      <AppText variant="callout" style={{ flex: 1 }} numberOfLines={2}>
        {value}
      </AppText>
    </View>
  );
}

export default function ProfileScreen() {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: profile, isLoading } = useUserProfile(userId);
  const updateProfile = useUpdateUserProfile(userId);

  const [editMode, setEditMode] = useState(false);
  const [editedProfile, setEditedProfile] = useState<UserProfile | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const getAvatarFileExtension = (asset: ImagePicker.ImagePickerAsset) => {
    const fromName = asset.fileName?.split(".").pop()?.toLowerCase();
    if (fromName) return fromName;
    const fromMime = asset.mimeType?.split("/").pop()?.toLowerCase();
    if (fromMime) return fromMime;
    return "jpg";
  };

  const handlePickProfileImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Photo access needed", "Allow photo access to change your picture.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    if (!asset.uri || !currentUser) return;

    setUploadingAvatar(true);
    try {
      const response = await fetch(asset.uri);
      const body = await response.arrayBuffer();
      const filePath = `${currentUser.id}/avatar-${Date.now()}.${getAvatarFileExtension(asset)}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, body, {
          contentType: asset.mimeType || "image/jpeg",
          upsert: true,
        });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
      if (!data?.publicUrl) throw new Error("Could not create image URL.");

      await updateProfile.mutateAsync({ avatar_url: data.publicUrl });
    } catch {
      Alert.alert("Couldn't update picture", "Please try again.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleEditPress = () => {
    if (editMode && editedProfile) {
      updateProfile.mutate(
        {
          display_name: editedProfile.display_name,
          first_name: editedProfile.first_name,
          last_name: editedProfile.last_name,
          phone_number: editedProfile.phone_number,
          birth_date: editedProfile.birth_date,
          age: calculateAge(editedProfile.birth_date) ?? editedProfile.age,
        },
        {
          onSuccess: () => setEditMode(false),
          onError: () => Alert.alert("Couldn't save", "Please try again."),
        },
      );
      return;
    }
    if (profile) {
      setEditedProfile(profile);
      setEditMode(true);
    }
  };

  const handlePickCalendarColor = (color: string) => {
    if (profile?.color === color) return;
    updateProfile.mutate({ color }, {
      onError: () =>
        Alert.alert("Couldn't save colour", "Please try again."),
    });
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
        <ScreenHeader title="Profile" />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
        <ScreenHeader title="Profile" />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <AppText variant="body" tone="secondary" align="center">
            We couldn&apos;t load your profile. Pull down to try again.
          </AppText>
        </View>
      </View>
    );
  }

  const displayProfile = editMode && editedProfile ? editedProfile : profile;
  const name =
    displayProfile.display_name ||
    [displayProfile.first_name, displayProfile.last_name].filter(Boolean).join(" ") ||
    "Your profile";

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title="Profile"
          large
          right={
            <>
              <IconButton icon="settings-outline" label="Settings" onPress={() => router.push("/settings")} />
              <IconButton
                icon={editMode ? "checkmark" : "pencil"}
                label={editMode ? "Save profile" : "Edit profile"}
                onPress={handleEditPress}
                disabled={updateProfile.isPending}
              />
            </>
          }
        />
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: insets.bottom + 32,
        }}
      >
        <View style={{ alignItems: "center", marginTop: spacing.sm, marginBottom: spacing.xxl }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change profile picture"
            onPress={handlePickProfileImage}
            disabled={uploadingAvatar}
          >
            <Avatar uri={displayProfile.avatar_url} name={name} size={96} />
            <View
              style={{
                position: "absolute",
                right: -2,
                bottom: -2,
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: colors.primary,
                borderWidth: 3,
                borderColor: colors.canvas,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="camera" size={15} color={colors.onPrimary} />
              )}
            </View>
          </Pressable>

          <AppText variant="headline" align="center" style={{ marginTop: spacing.md }}>
            {name}
          </AppText>
          <AppText variant="footnote" tone="secondary">
            {profile.email}
          </AppText>
        </View>

        {editMode && editedProfile ? (
          <Card style={{ marginBottom: spacing.xxl }}>
            <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
              Edit details
            </AppText>
            <Field
              label="Display name"
              value={editedProfile.display_name ?? ""}
              onChangeText={(value) => setEditedProfile({ ...editedProfile, display_name: value })}
              autoCapitalize="words"
            />
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Field
                label="First name"
                value={editedProfile.first_name ?? ""}
                onChangeText={(value) => setEditedProfile({ ...editedProfile, first_name: value })}
                autoCapitalize="words"
                containerStyle={{ flex: 1 }}
              />
              <Field
                label="Last name"
                value={editedProfile.last_name ?? ""}
                onChangeText={(value) => setEditedProfile({ ...editedProfile, last_name: value })}
                autoCapitalize="words"
                containerStyle={{ flex: 1 }}
              />
            </View>
            <Field
              label="Phone"
              value={editedProfile.phone_number ?? ""}
              onChangeText={(value) => setEditedProfile({ ...editedProfile, phone_number: value })}
              keyboardType="phone-pad"
              placeholder="Optional"
            />
            <DateField
              label="Birthday"
              value={editedProfile.birth_date ?? ""}
              onChange={(value) => {
                if (value && !isValidBirthDate(value)) {
                  Alert.alert("Check the date", "Enter a valid birthday.");
                  return;
                }
                setEditedProfile({ ...editedProfile, birth_date: value });
              }}
              maximumDate={new Date()}
              minimumDate={new Date(1900, 0, 1)}
            />
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button
                label="Cancel"
                variant="ghost"
                onPress={() => setEditMode(false)}
                style={{ flex: 1 }}
              />
              <Button
                label="Save"
                onPress={handleEditPress}
                loading={updateProfile.isPending}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : (
          <Card padded={false} style={{ marginBottom: spacing.xxl, paddingHorizontal: spacing.lg }}>
            <InfoRow
              label="Name"
              value={
                [profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Not set"
              }
            />
            <InfoRow label="Email" value={profile.email} />
            <InfoRow label="Phone" value={profile.phone_number || "Not set"} />
            <InfoRow
              label="Birthday"
              value={formatBirthDate(profile.birth_date) ?? "Not set"}
            />
            <InfoRow label="Age" value={ageLabel(profile.birth_date)} last />
          </Card>
        )}

        <Section
          title="Your calendar colour"
          description="This marks the days you're responsible for on every calendar you share."
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            {PARENT_COLOR_PALETTE.map((option) => {
              const selected = displayProfile.color === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.name}
                  accessibilityState={{ selected }}
                  onPress={() => handlePickCalendarColor(option.value)}
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    backgroundColor: option.value,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: selected ? 3 : 0,
                    borderColor: colors.ink,
                  }}
                >
                  {selected ? <Ionicons name="checkmark" size={20} color="#FFFFFF" /> : null}
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Button
          label={editMode ? "Save changes" : "Edit profile"}
          variant={editMode ? "primary" : "secondary"}
          icon={editMode ? "checkmark" : "pencil"}
          onPress={handleEditPress}
          loading={updateProfile.isPending}
        />
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
