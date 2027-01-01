import { alertFailed } from "@/lib/alertNotSaved";
import { ImageViewer } from "@/components/chat/ImageViewer";
import { useChatMedia, type ChatMedia } from "@/hooks/queries/useChatMedia";
import { useConversation } from "@/hooks/queries/useConversations";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { readDepartures } from "@/lib/chat/departures";
import { groupByMonth, splitChatMedia } from "@/lib/chat/media";
import { getLocale, useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  EmptyState,
  ErrorState,
  ScreenHeader,
  Segmented,
} from "../../../components/ui";

const COLUMNS = 3;
const GAP = 3;
const MAX_WIDTH = 760;

/** Every photo and file sent in one chat, in one place. */
export default function ChatMediaScreen() {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const { width } = useWindowDimensions();
  const { conversationId, friendId, title } = useLocalSearchParams<{
    conversationId?: string;
    friendId?: string;
    title?: string;
  }>();

  const { data: currentUser } = useCurrentUser();
  const currentUserId = currentUser?.id;
  const { data: conversation } = useConversation(conversationId, currentUserId);
  const {
    data: media = [],
    isLoading,
    isError,
    refetch,
  } = useChatMedia(
    currentUserId,
    friendId ?? "",
    conversationId,
    conversation?.cleared_at ?? null,
    !conversationId || !!conversation,
  );

  const [tab, setTab] = useState<"photos" | "files">("photos");
  const [open, setOpen] = useState<ChatMedia | null>(null);
  const { photos, files } = useMemo(() => splitChatMedia(media), [media]);
  const groups = useMemo(
    () => groupByMonth(tab === "photos" ? photos : files),
    [files, photos, tab],
  );

  const contentWidth = Math.min(width, MAX_WIDTH) - spacing.page * 2;
  const tile = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const describe = (item: ChatMedia) => {
    const sender =
      item.sender_id === currentUserId
        ? t("chat.you")
        : (conversation?.members.find((member) => member.user_id === item.sender_id)
            ?.display_name ??
          readDepartures(conversation?.departures)?.find(
            (departure) => departure.user_id === item.sender_id,
          )?.name ??
          (conversationId ? t("chat.unknown") : title || t("chat.unknown")));
    const day = new Date(item.created_at ?? 0).toLocaleDateString(getLocale(), {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${sender} · ${day}`;
  };

  const openFile = (item: ChatMedia) => {
    const failed = () => alertFailed(t("chat.fileOpenFailed"));
    if (!item.url) return failed();
    Linking.openURL(item.url).catch(failed);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("chat.media")}
        subtitle={title || undefined}
        showBack
        backFallback="/(tabs)/friends"
      />
      <View
        style={{
          paddingHorizontal: spacing.page,
          paddingBottom: spacing.md,
          maxWidth: MAX_WIDTH,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <Segmented
          options={[
            { value: "photos", label: t("chat.mediaPhotos"), count: photos.length },
            { value: "files", label: t("chat.mediaFiles"), count: files.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {isLoading || (conversationId && !conversation && !isError) ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxxl }} />
      ) : isError && media.length === 0 ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: spacing.page,
            paddingBottom: tabBarHeight + spacing.xl,
            maxWidth: MAX_WIDTH,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          {groups.length === 0 ? (
            <EmptyState
              icon={tab === "photos" ? "images-outline" : "document-attach-outline"}
              title={t(tab === "photos" ? "chat.noPhotos" : "chat.noFiles")}
              message={t(tab === "photos" ? "chat.noPhotosBody" : "chat.noFilesBody")}
            />
          ) : null}
          {groups.map((group) => (
            <View key={group.key} style={{ marginBottom: spacing.xl }}>
              <AppText variant="label" tone="secondary" style={{ paddingHorizontal: spacing.sm, marginBottom: spacing.sm }}>
                {group.date.toLocaleDateString(getLocale(), { month: "long", year: "numeric" })}
              </AppText>
              {tab === "photos" ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
                  {group.items.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="imagebutton"
                      accessibilityLabel={t("chat.openImage", { name: describe(item) })}
                      disabled={!item.url}
                      onPress={() => setOpen(item)}
                      style={{
                        width: tile,
                        height: tile,
                        borderRadius: radius.sm,
                        overflow: "hidden",
                        backgroundColor: colors.surfaceSunken,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {item.url ? (
                        <Image
                          source={{ uri: item.url }}
                          style={{ width: tile, height: tile }}
                          resizeMode="cover"
                        />
                      ) : (
                        <Ionicons name="image-outline" size={24} color={colors.inkTertiary} />
                      )}
                    </Pressable>
                  ))}
                </View>
              ) : (
                group.items.map((item) => {
                  const name = item.attachment_name || t("chat.attachmentPreview");
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={t("chat.openFile", { name })}
                      onPress={() => openFile(item)}
                      style={({ pressed }) => ({
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.md,
                        paddingVertical: spacing.md,
                        borderBottomWidth: 1,
                        borderBottomColor: colors.line,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <Ionicons name="document-outline" size={24} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <AppText variant="callout" numberOfLines={1}>
                          {name}
                        </AppText>
                        <AppText variant="caption" tone="secondary" numberOfLines={1}>
                          {describe(item)}
                        </AppText>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
                    </Pressable>
                  );
                })
              )}
            </View>
          ))}
        </ScrollView>
      )}

      <ImageViewer
        url={open?.url ?? null}
        name={open ? describe(open) : undefined}
        type={open?.attachment_type}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}
