import { CHILD_COLOR_SWATCHES } from "@/constants/ChildColors";
import { ageLabel, formatBirthDate, isValidBirthDate } from "@/lib/dateUtils";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useDeleteChild } from "@/hooks/queries/useChildren";
import {
  useChildGuardianInvites,
  useInviteChildGuardian,
  useInviteChildGuardianById,
  useRevokeChildInvite,
} from "@/hooks/queries/useChildInvites";
import type { Child, UserSearchResult } from "@/lib/types";
import { looksLikeEmail, searchProfiles } from "@/lib/profileSearch";
import { CoParentSuggestions } from "@/components/CoParentSuggestions";
import { useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Share, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Card,
  DateField,
  Field,
  ScreenHeader,
  Section,
} from "../../../components/ui";
import { supabase } from "@/lib/supabase";
import {
  describeImageUploadError,
  prepareImageUpload,
} from "@/lib/imageUpload";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { inviteLink } from "@/lib/appLinks";

interface Parent {
  user_id: string;
  email: string;
  display_name: string | null;
  first_name: string;
  last_name: string;
}

interface ChildSettingsProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
  onChildUpdated?: () => void;
}

export default function ChildSettings({
  childName,
  childId,
  onBack,
  onChildUpdated,
}: ChildSettingsProps) {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const params = useLocalSearchParams<{ childName?: string; childId?: string }>();
  const initialChildName =
    childName ?? (typeof params.childName === "string" ? params.childName : "");
  const resolvedChildId = childId ?? (typeof params.childId === "string" ? params.childId : "");
  const handleBack = onBack ?? (() => router.back());

  const { data: currentUser } = useCurrentUser();
  const deleteChild = useDeleteChild(currentUser?.id);
  const queryClient = useQueryClient();
  const inviteGuardian = useInviteChildGuardian(resolvedChildId);
  const inviteGuardianById = useInviteChildGuardianById(resolvedChildId);
  const { data: pendingInvites = [] } = useChildGuardianInvites(resolvedChildId);
  const revokeInvite = useRevokeChildInvite(resolvedChildId);

  const [loading, setLoading] = useState(true);
  const [parents, setParents] = useState<Parent[]>([]);
  const [searchEmail, setSearchEmail] = useState("");
  const [searching, setSearching] = useState(false);
  const [parentError, setParentError] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [inviteMatches, setInviteMatches] = useState<UserSearchResult[]>([]);

  const [editingChild, setEditingChild] = useState(false);
  const [currentChildName, setCurrentChildName] = useState(initialChildName);
  const [editedName, setEditedName] = useState(initialChildName);
  const [editedBirthDate, setEditedBirthDate] = useState("");
  const [childBirthDate, setChildBirthDate] = useState("");
  const [childAvatarUrl, setChildAvatarUrl] = useState<string | null>(null);
  const [childColor, setChildColor] = useState<string | null>(null);
  const [savingChild, setSavingChild] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingColor, setSavingColor] = useState(false);

  const updateChildCache = (updates: Partial<Child>) => {
    queryClient.setQueryData<Child>(["child", resolvedChildId], (current) =>
      current ? { ...current, ...updates } : current,
    );
    queryClient.invalidateQueries({ queryKey: ["children", currentUser?.id] });
    queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
  };

  useEffect(() => {
    fetchParents();
    fetchChildInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedChildId]);

  const fetchParents = async () => {
    setLoading(true);
    const { data: links, error: linkError } = await supabase
      .from("user_children")
      .select("user_id")
      .eq("child_id", resolvedChildId);

    if (linkError) {
      setLoading(false);
      return;
    }

    const userIds = (links ?? []).map((row) => row.user_id);
    if (userIds.length === 0) {
      setParents([]);
      setLoading(false);
      return;
    }

    const { data: profiles } = await supabase
      .from("user_profiles")
      .select("user_id, email, display_name, first_name, last_name")
      .in("user_id", userIds);

    setParents(profiles ?? []);
    setLoading(false);
  };

  const fetchChildInfo = async () => {
    const { data } = await supabase
      .from("children")
      .select("name, date_of_birth, avatar_url, color")
      .eq("id", resolvedChildId)
      .single();

    if (!data) return;
    setCurrentChildName(data.name);
    setEditedName(data.name);
    setChildBirthDate(data.date_of_birth || "");
    setEditedBirthDate(data.date_of_birth || "");
    setChildAvatarUrl(data.avatar_url || null);
    setChildColor(data.color || null);
  };

  const handleSelectChildColor = async (color: string | null) => {
    if (savingColor || color === childColor) return;
    setSavingColor(true);
    const { error } = await supabase
      .from("children")
      .update({ color })
      .eq("id", resolvedChildId);
    setSavingColor(false);

    if (error) {
      Alert.alert(t("childSettings.colourError"), t("common.tryAgain"));
      return;
    }

    setChildColor(color);
    updateChildCache({ color });
    onChildUpdated?.();
  };

  const handlePickChildAvatar = async () => {
    if (!(await ensurePhotoPermission())) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
    });

    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    if (!asset.uri) return;

    setUploadingAvatar(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw userError;

      const { bytes, contentType, extension } = await prepareImageUpload(asset);
      const path = `${userData.user.id}/children/${resolvedChildId}/avatar-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, bytes, { contentType, upsert: true });
      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
      if (!urlData?.publicUrl) throw new Error("No public URL");

      const { error: updateError } = await supabase
        .from("children")
        .update({ avatar_url: urlData.publicUrl })
        .eq("id", resolvedChildId);
      if (updateError) throw updateError;

      setChildAvatarUrl(urlData.publicUrl);
      updateChildCache({ avatar_url: urlData.publicUrl });
      onChildUpdated?.();
    } catch (error) {
      Alert.alert(t("childSettings.pictureError"), describeImageUploadError(error));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveChild = async () => {
    if (!editedName.trim()) {
      Alert.alert(t("childSettings.nameNeeded"), t("childSettings.giveName"));
      return;
    }

    if (editedBirthDate && !isValidBirthDate(editedBirthDate)) {
      Alert.alert(
        t("childSettings.checkDate"),
        t("childSettings.invalidBirthday"),
      );
      return;
    }

    setSavingChild(true);
    const { error } = await supabase
      .from("children")
      .update({
        name: editedName.trim(),
        date_of_birth: editedBirthDate || null,
      })
      .eq("id", resolvedChildId);
    setSavingChild(false);

    if (error) {
      Alert.alert(t("childSettings.saveError"), t("common.tryAgain"));
      return;
    }

    setCurrentChildName(editedName.trim());
    setChildBirthDate(editedBirthDate);
    updateChildCache({ name: editedName.trim(), date_of_birth: editedBirthDate || null });
    setEditingChild(false);
    onChildUpdated?.();
  };

  const describeInviteStatus = (
    status: string,
    displayName?: string,
  ): boolean => {
    if (status === "invited") {
      setSearchEmail("");
      setInviteMatches([]);
      setInviteNotice(
        t("childSettings.inviteNotice", { name: displayName ?? t("childSettings.they") }),
      );
      return true;
    }
    if (status === "already_guardian") {
      setParentError(t("childSettings.alreadyAccess"));
    } else if (status === "not_found") {
      setParentError(t("childSettings.notFound"));
    } else if (status === "not_allowed") {
      setParentError(t("childSettings.notAllowed"));
    } else {
      setParentError(t("childSettings.inviteFailed"));
    }
    return false;
  };

  const inviteResolvedUser = async (userIdToInvite: string, name: string) => {
    setSearching(true);
    setParentError(null);
    try {
      const { status, displayName } = await inviteGuardianById.mutateAsync(
        userIdToInvite,
      );
      describeInviteStatus(status, displayName ?? name);
    } catch {
      setParentError(t("childSettings.inviteFailed"));
    } finally {
      setSearching(false);
    }
  };

  const handleInviteParent = async () => {
    const value = searchEmail.trim();
    if (!value) {
      setParentError(t("childSettings.enterEmail"));
      return;
    }

    setSearching(true);
    setParentError(null);
    setInviteNotice(null);
    setInviteMatches([]);

    try {
      if (looksLikeEmail(value)) {
        const { status, displayName } = await inviteGuardian.mutateAsync(value);
        describeInviteStatus(status, displayName);
        return;
      }

      // DOP-166: accept @username / username, not just e-mail.
      const results = await searchProfiles(value, currentUser?.id ?? "");
      if (results.length === 0) {
        setParentError(t("childSettings.notFoundEmail"));
        return;
      }
      if (results.length === 1) {
        await inviteResolvedUser(results[0].user_id, results[0].display_name);
        return;
      }
      setInviteMatches(results);
      setParentError(`Which “${value}” did you mean? Pick one below.`);
    } catch {
      setParentError(t("childSettings.inviteFailed"));
    } finally {
      setSearching(false);
    }
  };

  const handleRemoveParent = (parent: Parent) => {
    if (parents.length <= 1) {
      Alert.alert(t("childSettings.lastParent"), t("childSettings.lastParentBody"));
      return;
    }

    Alert.alert(
      t("childSettings.removeAccessTitle"),
      t("childSettings.removeAccessBody", {
        name: parent.display_name || parent.email,
        child: currentChildName,
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("messages.remove"),
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase
              .from("user_children")
              .delete()
              .eq("user_id", parent.user_id)
              .eq("child_id", resolvedChildId);
            if (error) {
              Alert.alert(t("childSettings.removeFailed"), t("common.tryAgain"));
              return;
            }
            fetchParents();
          },
        },
      ],
    );
  };

  const handleDeleteChild = () => {
    Alert.alert(
      t("childSettings.deleteTitle", { name: currentChildName }),
      t("childSettings.deleteBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () =>
            deleteChild.mutate(resolvedChildId, {
              onSuccess: () => router.replace("/(tabs)"),
              onError: () => Alert.alert(t("childSettings.deleteFailed"), t("common.tryAgain")),
            }),
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title={t("childSettings.title")}
          subtitle={currentChildName}
          showBack
          onBack={handleBack}
        />
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 32,
        }}
      >
        <Section title={t("childSettings.details")}>
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("childSettings.changePhoto")}
                onPress={handlePickChildAvatar}
                disabled={uploadingAvatar}
              >
                <Avatar uri={childAvatarUrl} name={currentChildName} size={72} />
                <View
                  style={{
                    position: "absolute",
                    right: -2,
                    bottom: -2,
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: colors.primary,
                    borderWidth: 3,
                    borderColor: colors.surface,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {uploadingAvatar ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <Ionicons name="camera" size={13} color={colors.onPrimary} />
                  )}
                </View>
              </Pressable>
              <View style={{ flex: 1 }}>
                <AppText variant="subhead">{currentChildName}</AppText>
                <AppText variant="footnote" tone="secondary">
                  {formatBirthDate(childBirthDate)
                    ? `${formatBirthDate(childBirthDate)} · ${ageLabel(childBirthDate)}`
                    : t("childSettings.birthdayNotSet")}
                </AppText>
              </View>
            </View>

            <View style={{ marginTop: spacing.lg }}>
              {editingChild ? (
                <>
                  <Field
                    label={t("childSettings.name")}
                    value={editedName}
                    onChangeText={setEditedName}
                    autoCapitalize="words"
                  />
                  <DateField
                    label={t("childSettings.dob")}
                    value={editedBirthDate}
                    onChange={setEditedBirthDate}
                    maximumDate={new Date()}
                    minimumDate={new Date(1900, 0, 1)}
                    allowClear
                  />
                  <View style={{ flexDirection: "row", gap: spacing.md }}>
                    <Button
                      label={t("common.cancel")}
                      variant="ghost"
                      onPress={() => {
                        setEditedName(currentChildName);
                        setEditedBirthDate(childBirthDate);
                        setEditingChild(false);
                      }}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label={t("common.save")}
                      loading={savingChild}
                      onPress={handleSaveChild}
                      style={{ flex: 1 }}
                    />
                  </View>
                </>
              ) : (
                <Button
                  label={t("childSettings.editDetails")}
                  variant="secondary"
                  icon="pencil"
                  onPress={() => {
                    setEditedName(currentChildName);
                    setEditedBirthDate(childBirthDate);
                    setEditingChild(true);
                  }}
                />
              )}
            </View>
          </Card>
        </Section>

        <Section
          title={t("childSettings.calendarColour")}
          description={t("childSettings.colourDescription", { name: currentChildName })}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("childSettings.automaticColour")}
              accessibilityState={{ selected: childColor === null }}
              onPress={() => handleSelectChildColor(null)}
              disabled={savingColor}
              style={{
                paddingHorizontal: spacing.md,
                height: 40,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: childColor === null ? colors.ink : colors.line,
              }}
            >
              <AppText variant="caption" tone="secondary">
                Auto
              </AppText>
            </Pressable>
            {CHILD_COLOR_SWATCHES.map((swatch) => (
              <Pressable
                key={swatch}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${swatch}`}
                accessibilityState={{ selected: childColor === swatch }}
                onPress={() => handleSelectChildColor(swatch)}
                disabled={savingColor}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: swatch,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: childColor === swatch ? 3 : 0,
                  borderColor: colors.ink,
                }}
              >
                {childColor === swatch ? (
                  <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                ) : null}
              </Pressable>
            ))}
          </View>
        </Section>

        <Section
          title={t("childSettings.parents")}
          description={t("childSettings.parentsDescription")}
        >
          <Card padded={false}>
            {loading ? (
              <View style={{ padding: spacing.xl, alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              parents.map((parent, index) => (
                <View
                  key={parent.user_id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    padding: spacing.lg,
                    borderBottomWidth: index === parents.length - 1 ? 0 : 1,
                    borderBottomColor: colors.line,
                  }}
                >
                  <Avatar
                    name={parent.display_name || parent.first_name}
                    size={40}
                    color={colors.primarySoft}
                  />
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout">
                      {parent.display_name || `${parent.first_name} ${parent.last_name}`}
                      {parent.user_id === currentUser?.id ? t("childSettings.you") : ""}
                    </AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={1}>
                      {parent.email}
                    </AppText>
                  </View>
                  {parents.length > 1 ? (
                    <IconButtonTrash
                      label={t("childSettings.removeAccess")}
                      onPress={() => handleRemoveParent(parent)}
                    />
                  ) : null}
                </View>
              ))
            )}

            <View
              style={{
                padding: spacing.lg,
                borderTopWidth: parents.length ? 1 : 0,
                borderTopColor: colors.line,
                gap: spacing.sm,
              }}
            >
              {pendingInvites.map((invite) => (
                <View
                  key={invite.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                  }}
                >
                  <Avatar name={invite.email} size={40} color={colors.primarySoft} />
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout" numberOfLines={1}>
                      {invite.email}
                    </AppText>
                    <AppText variant="caption" tone="secondary">
                      {t("childSettings.invitePending")}
                    </AppText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("childSettings.shareInvite")}
                    hitSlop={8}
                    onPress={() =>
                      Share.share({
                        message: t("childSettings.inviteShareMessage", { name: currentChildName, link: inviteLink(invite.id) }),
                      })
                    }
                    style={{
                      width: 36,
                      height: 36,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons
                      name="share-outline"
                      size={18}
                      color={colors.primary}
                    />
                  </Pressable>
                  <IconButtonTrash
                    label={t("childSettings.cancelInvite")}
                    onPress={() =>
                      revokeInvite.mutate(invite.id, {
                        onError: () =>
                          Alert.alert(t("childSettings.cancelFailed"), t("common.tryAgain")),
                      })
                    }
                  />
                </View>
              ))}

              <AppText variant="footnote" tone="secondary">
                {t("childSettings.inviteHint")}
              </AppText>
              <Field
                label=""
                value={searchEmail}
                onChangeText={(value) => {
                  setSearchEmail(value);
                  setParentError(null);
                  setInviteNotice(null);
                  setInviteMatches([]);
                }}
                error={parentError}
                placeholder={t("childSettings.invitePlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={handleInviteParent}
                containerStyle={{ marginBottom: 0 }}
              />
              <Button
                label={t("childSettings.sendInvite")}
                variant="secondary"
                icon="person-add-outline"
                loading={searching}
                onPress={handleInviteParent}
              />
              {inviteMatches.map((match) => (
                <Pressable
                  key={match.user_id}
                  accessibilityRole="button"
                  accessibilityLabel={t("childSettings.inviteName", { name: match.display_name })}
                  onPress={() =>
                    void inviteResolvedUser(match.user_id, match.display_name)
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    paddingVertical: spacing.sm,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.line,
                  }}
                >
                  <Avatar
                    uri={match.avatar_url}
                    name={match.display_name}
                    size={36}
                  />
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {match.display_name}
                    {match.username ? ` · @${match.username}` : ""}
                  </AppText>
                  <Ionicons
                    name="person-add-outline"
                    size={20}
                    color={colors.primary}
                  />
                </Pressable>
              ))}
              <CoParentSuggestions
                userId={currentUser?.id}
                childId={resolvedChildId}
                onInvited={(name) =>
                  setInviteNotice(
                    `${name} will see your invite next time they open DoPlan.`,
                  )
                }
              />
              {inviteNotice ? (
                <AppText variant="footnote" tone="primary">
                  {inviteNotice}
                </AppText>
              ) : null}
            </View>
          </Card>
        </Section>

        <Section title={t("childSettings.removeChild")}>
          <Button
            label={`Delete ${currentChildName}`}
            variant="danger"
            icon="trash-outline"
            loading={deleteChild.isPending}
            onPress={handleDeleteChild}
          />
        </Section>
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}

function IconButtonTrash({
  onPress,
  label = undefined,
}: {
  onPress: () => void;
  label?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
    </Pressable>
  );
}
